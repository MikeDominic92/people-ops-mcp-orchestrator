"""GuardFlow FastAPI application: frozen REST contract + static frontend serving."""
from __future__ import annotations

import importlib.util
import json
import mimetypes
import threading
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from . import __version__
from .config import APP_NAME, EVALS_DIR, FRONTEND_DIST, ROLES, SEED, get_settings
from .db import adversarial_cases, jload, make_engine, sops
from .profiles import PROFILE_ORDER, load_profiles
from .seed import ensure_seeded, seed
from .services import mcp_registry, pii_firewall, receipt_ledger, workflow_engine
from .services.workflow_engine import WorkflowError

# FileResponse otherwise depends on the host's MIME database.
mimetypes.add_type("text/vtt", ".vtt")
mimetypes.add_type("video/webm", ".webm")
mimetypes.add_type("image/webp", ".webp")


class RedactRequest(BaseModel):
    text: str = Field(..., max_length=20000)
    actor_role: str | None = "people_ops"
    profile_id: str | None = None


class InvokeRequest(BaseModel):
    role: str
    tool_name: str
    arguments: dict[str, Any] | None = None
    profile_id: str | None = None


class RunRequest(BaseModel):
    profile_id: str | None = None
    actor_role: str | None = None
    title: str | None = None
    input_text: str = Field(..., max_length=20000)
    idempotency_key: str | None = None


class DecideRequest(BaseModel):
    workflow_id: str
    decision: str
    reviewer_role: str | None = "people_ops"
    reviewer_name: str | None = None
    notes: str | None = None
    edited_checklist: list[Any] | None = None


def _load_eval_module():
    spec = importlib.util.spec_from_file_location("guardflow_run_eval", EVALS_DIR / "run_eval.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def create_app(database_url: str | None = None, auto_seed: bool = True) -> FastAPI:
    settings = get_settings(database_url)
    engine = make_engine(settings.database_url)
    if auto_seed:
        ensure_seeded(engine)
    write_lock = threading.Lock()  # serializes ledger appends (SQLite + multi-worker safety)

    app = FastAPI(title=f"{APP_NAME} API", version=__version__,
                  description="Internal People & Workflow AI control plane: PII firewall, read-first MCP, RBAC, human gate, SHA-256 receipts.")
    app.state.engine = engine
    app.state.settings = settings
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://127.0.0.1:5173", "http://localhost:5173", "http://127.0.0.1:4173", "http://localhost:4173"],
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @app.exception_handler(WorkflowError)
    async def _workflow_error(_: Request, exc: WorkflowError):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})

    def tx():
        return engine.begin()

    @app.get("/api/health")
    def health():
        with engine.connect() as conn:
            chain = receipt_ledger.verify_chain(conn, include_receipts=False)
        return {
            "status": "ok",
            "app": APP_NAME,
            "version": __version__,
            "llm_mode": settings.llm_mode,
            "db_mode": settings.db_mode,
            "default_profile": settings.default_profile,
            "seed": SEED,
            "receipt_chain": {"valid": chain["valid"], "total_receipts": chain["total_receipts"], "head_hash": chain["head_hash"]},
        }

    @app.get("/api/profiles")
    def profiles():
        data = load_profiles()
        return {"default_profile": settings.default_profile, "profiles": [data[p] for p in PROFILE_ORDER]}

    @app.post("/api/demo/reset")
    def demo_reset():
        with write_lock:
            result = seed(engine)
        return {"status": "reset", "seed": SEED, "counts": result["counts"], "receipt_chain_valid": result["receipt_chain_valid"]}

    @app.get("/api/workflows")
    def workflows(profile: str | None = Query(default=None)):
        pid = profile if profile in load_profiles() else None
        with engine.connect() as conn:
            runs = workflow_engine.list_runs(conn, pid)
            adv = [dict(r._mapping) for r in conn.execute(select(adversarial_cases).order_by(adversarial_cases.c.case_id))]
            sop_rows = []
            for r in conn.execute(select(sops).order_by(sops.c.sop_id)):
                d = dict(r._mapping)
                d["steps"] = jload(d["steps"], [])
                sop_rows.append(d)
        return {"profile_id": pid or "all", "runs": runs, "adversarial_cases": adv, "sops": sop_rows}

    @app.post("/api/pii/redact")
    def pii_redact(body: RedactRequest):
        report = pii_firewall.redact(body.text)
        with write_lock, tx() as conn:
            event_id = workflow_engine.record_pii_event(conn, report, body.actor_role or "people_ops", body.profile_id)
        return {
            "event_id": event_id,
            "raw_text": report["raw_text"],
            "redacted_text": report["redacted_text"],
            "redaction_count": report["redaction_count"],
            "leak_check_passed": report["leak_check_passed"],
            "categories_detected": report["categories_detected"],
            "tokens": report["tokens"],
            "diff_segments": report["diff_segments"],
            "redacted_sha256": report["redacted_sha256"],
            "duration_ms": report["duration_ms"],
        }

    @app.get("/api/mcp/tools")
    def mcp_tools(role: str = Query(default="people_ops")):
        with engine.connect() as conn:
            recent = mcp_registry.recent_invocations(conn, limit=20)
        return {
            "role": role,
            "role_known": role in ROLES,
            "available_roles": [{"role": r, **mcp_registry.ROLE_INFO[r], "scopes": mcp_registry.scopes_for_role(r)} for r in ROLES],
            "tools": mcp_registry.list_tools(role),
            "recent_invocations": recent,
        }

    @app.post("/api/mcp/invoke")
    def mcp_invoke(body: InvokeRequest):
        with write_lock, tx() as conn:
            return mcp_registry.invoke(conn, body.role, body.tool_name, body.arguments or {}, body.profile_id)

    @app.post("/api/workflows/run")
    def workflows_run(body: RunRequest):
        with write_lock, tx() as conn:
            return workflow_engine.run_workflow(
                conn,
                input_text=body.input_text,
                profile_id=body.profile_id,
                actor_role=body.actor_role,
                title=body.title,
                idempotency_key=body.idempotency_key,
            )

    @app.post("/api/workflows/decide")
    def workflows_decide(body: DecideRequest):
        with write_lock, tx() as conn:
            return workflow_engine.decide(
                conn,
                workflow_id=body.workflow_id,
                decision=body.decision,
                reviewer_role=body.reviewer_role,
                reviewer_name=body.reviewer_name,
                notes=body.notes,
                edited_checklist=body.edited_checklist,
            )

    @app.get("/api/evals/latest")
    def evals_latest():
        latest = EVALS_DIR / "results" / "latest.json"
        if latest.exists():
            return json.loads(latest.read_text(encoding="utf-8"))
        try:
            report = _load_eval_module().run_all()
        except Exception as exc:  # pragma: no cover - surfaced to the client
            raise HTTPException(status_code=500, detail=f"eval harness failed: {exc}") from exc
        try:
            latest.parent.mkdir(parents=True, exist_ok=True)
            latest.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        except OSError:
            pass
        return report

    @app.get("/api/receipts/verify")
    def receipts_verify():
        with engine.connect() as conn:
            return receipt_ledger.verify_chain(conn)

    _mount_frontend(app)
    return app


def _mount_frontend(app: FastAPI) -> None:
    dist: Path = FRONTEND_DIST
    index = dist / "index.html"

    @app.get("/", include_in_schema=False)
    def root():
        if index.exists():
            return FileResponse(index)
        return {
            "app": APP_NAME,
            "message": "GuardFlow API is running. Frontend not built yet: run `npm --prefix frontend ci && npm --prefix frontend run build`, or use the Vite dev server on :5173.",
            "docs": "/docs",
            "health": "/api/health",
        }

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")
        if not index.exists():
            raise HTTPException(status_code=404, detail="Frontend not built")
        candidate = (dist / full_path).resolve()
        if dist.resolve() in candidate.parents and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index)


def get_app() -> FastAPI:
    """Uvicorn factory: `uvicorn backend.app.main:get_app --factory`."""
    return create_app()
