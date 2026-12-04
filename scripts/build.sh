#!/usr/bin/env bash
set -euo pipefail

echo "=========================================================="
echo "SWI Independent Runtime - Building Application"
echo "=========================================================="

npm run build

echo "Build complete. Distribution files located in ./dist"
