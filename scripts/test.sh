#!/usr/bin/env bash
set -euo pipefail

echo "=========================================================="
echo "SWI Independent Runtime - Running Verification & Tests"
echo "=========================================================="

echo "[1/3] Running Typecheck & Lint..."
npm run lint

echo "[2/3] Running Unit, Integration & Offline Tests..."
npm run test

echo "[3/3] Running Adversarial & Authority Boundary Tests..."
npm run test:adversarial

echo "All SWI tests passed successfully."
