# GuardFlow reviewer contract.
#   make verify      backend tests + 50-case eval gate + confidentiality scan + frontend build + Playwright + MCP app
#   make verify-pg   PostgreSQL 16 parity: compose up, seed SQLite and PG16, compare receipt-chain heads
PY ?= python
PREVIEW_PORT ?= 4173

.PHONY: install verify verify-backend verify-frontend verify-e2e verify-mcp verify-pg diagrams

install:
	$(PY) -m pip install -r requirements.txt
	cd frontend && npm ci
	cd e2e && npm ci
	cd mcp-app && npm ci

verify-backend:
	$(PY) -m pytest backend/tests -q
	$(PY) evals/run_eval.py
	$(PY) scripts/check_confidentiality.py

verify-frontend:
	cd frontend && npm run typecheck && npm run build
	@test "$$(find frontend/dist -name '*.map' | wc -l)" -eq 0 || (echo "sourcemaps found in dist" && exit 1)

verify-e2e: verify-frontend
	# Use the URL Vite actually bound, even when another preview occupies the preferred port.
	cd frontend && node --input-type=module -e "\
		import { preview } from 'vite'; \
		import { spawn } from 'node:child_process'; \
		import { once } from 'node:events'; \
		const server = await preview({ preview: { host: '127.0.0.1', port: $(PREVIEW_PORT) } }); \
		try { \
			const env = { ...process.env, BASE_URL: server.resolvedUrls.local[0] }; \
			const tests = spawn('npm', ['test'], { cwd: '../e2e', env, stdio: 'inherit' }); \
			const [status] = await once(tests, 'exit'); \
			process.exitCode = status ?? 1; \
		} finally { await server.close(); }"

verify-mcp:
	cd mcp-app && npm run build && npm test

verify: verify-backend verify-e2e verify-mcp

verify-pg:
	docker compose up --build --wait db
	PG_URL=postgresql://app:app@127.0.0.1:5432/guardflow $(PY) scripts/pg_parity.py

diagrams:
	$(PY) scripts/generate_svg_diagram.py
	node scripts/render_arch_png.mjs
