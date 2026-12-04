#!/usr/bin/env bash
set -euo pipefail

echo "=========================================================="
echo "SWI Independent Application Server"
echo "=========================================================="

export PORT="${PORT:-3000}"
export HOST="${HOST:-0.0.0.0}"

echo "Starting server on http://${HOST}:${PORT}"
npm run dev
