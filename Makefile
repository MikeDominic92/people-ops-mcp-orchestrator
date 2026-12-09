# GuardFlow reviewer contract.
#   make verify      backend tests + 50-case eval gate + confidentiality scan + frontend build + Playwright
#   make verify-pg   PostgreSQL 16 parity: compose up, seed SQLite and PG16, compare receipt-chain heads
# Vite 8 allows one preview server per project, so stop any running `vite preview` before verify-e2e.
PY ?= python
PREVIEW_PORT ?= 4173

.PHONY: install verify verify-backend verify-frontend verify-e2e verify-pg diagrams

install:
	$(PY) -m pip install -r requirements.txt
	cd frontend && npm ci
	cd e2e && npm ci

verify-backend:
	$(PY) -m pytest backend/tests -q
	$(PY) evals/run_eval.py
	$(PY) scripts/check_confidentiality.py

verify-frontend:
	cd frontend && npm run typecheck && npm run build
	@test "$$(find frontend/dist -name '*.map' | wc -l)" -eq 0 || (echo "sourcemaps found in dist" && exit 1)

verify-e2e: verify-frontend
	cd frontend && (node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port $(PREVIEW_PORT) > /dev/null 2>&1 & echo $$! > ../.preview.pid)
	sleep 2
	cd e2e && BASE_URL=http://127.0.0.1:$(PREVIEW_PORT) npx playwright test; status=$$?; kill $$(cat ../.preview.pid); rm -f ../.preview.pid; exit $$status

verify: verify-backend verify-e2e

verify-pg:
	docker compose up --build --wait db
	PG_URL=postgresql://app:app@127.0.0.1:5432/guardflow $(PY) scripts/pg_parity.py

diagrams:
	$(PY) scripts/generate_svg_diagram.py
	node scripts/render_arch_png.mjs
