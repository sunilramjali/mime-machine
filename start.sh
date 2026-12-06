#!/usr/bin/env bash
# Start Mime Machine: FastAPI on :8000, Next.js on :3000.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
mkdir -p /tmp/mime-machine

if [ ! -d .venv ]; then
  echo "Creating Python environment (first run)…"
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
fi

if [ ! -d frontend/node_modules ]; then
  echo "Installing frontend dependencies…"
  (cd frontend && npm install)
fi

if ! curl -sf http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
  echo "Starting backend on http://127.0.0.1:8000 …"
  .venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000 \
    > /tmp/mime-machine/backend.log 2>&1 &
  BACKEND_PID=$!
  trap 'kill "$BACKEND_PID" 2>/dev/null || true' EXIT
else
  echo "Backend already running on :8000."
fi

echo "Building the frontend…"
(cd frontend && npm run build)

echo "Open http://localhost:3000 — Ctrl+C stops the frontend."
echo "For phones, use the public HTTPS URL that forwards to port 3000."
cd frontend
npm run start
