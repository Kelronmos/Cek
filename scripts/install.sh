#!/usr/bin/env bash
set -euo pipefail

echo "=========================================================="
echo "SWI Independent Runtime - Installing Dependencies"
echo "=========================================================="

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is required but not installed." >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm is required but not installed." >&2
  exit 1
fi

echo "Node version: $(node -v)"
echo "npm version:  $(npm -v)"

npm ci || npm install

echo "Dependencies successfully installed."
