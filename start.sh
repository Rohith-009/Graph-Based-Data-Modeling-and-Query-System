#!/usr/bin/env bash
# start.sh — Start both backend and frontend with one command.
# Usage: chmod +x start.sh && ./start.sh

set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"

echo ""
echo "  ⬡  GraphQ — starting up"
echo ""

# ── Backend ────────────────────────────────────────────────────────────────────
cd "$ROOT/backend"

if [ ! -f ".env" ]; then
  echo "  ⚠  No .env found. Copying from .env.example…"
  cp .env.example .env
  echo "  →  Edit backend/.env and add your GEMINI_API_KEY, then re-run."
  exit 1
fi

if ! python3 -c "import fastapi" 2>/dev/null; then
  echo "  →  Installing Python dependencies…"
  pip install -r requirements.txt -q
fi

echo "  →  Starting FastAPI backend on http://localhost:8000"
uvicorn main:app --reload --port 8000 &
BACKEND_PID=$!

# ── Frontend ───────────────────────────────────────────────────────────────────
cd "$ROOT/frontend"

if [ ! -d "node_modules" ]; then
  echo "  →  Installing frontend dependencies…"
  npm install --silent
fi

echo "  →  Starting React frontend on http://localhost:3000"
npm run dev &
FRONTEND_PID=$!

echo ""
echo "  ✓  GraphQ running:"
echo "     Frontend → http://localhost:3000"
echo "     Backend  → http://localhost:8000"
echo "     API docs → http://localhost:8000/docs"
echo ""
echo "  Press Ctrl+C to stop both servers."
echo ""

# Wait for either process to exit
trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit" INT TERM
wait $BACKEND_PID $FRONTEND_PID
