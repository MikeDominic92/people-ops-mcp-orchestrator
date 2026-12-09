# GuardFlow API image. Build context: repository root.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_LLM_MODE=mock \
    APP_DEFAULT_PROFILE=deepgram-people-ai-ops

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY run.py tokens.json ./
COPY backend ./backend
COPY profiles ./profiles
COPY scripts ./scripts
COPY evals ./evals

RUN useradd --create-home --uid 10001 guardflow && chown -R guardflow /app
USER guardflow

EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=2).status == 200 else 1)"

CMD ["uvicorn", "backend.app.main:get_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
