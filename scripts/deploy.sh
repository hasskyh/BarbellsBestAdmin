#!/usr/bin/env bash
# One-time VM setup: system packages, Node.js, PM2, project dependencies.
# Run this FROM INSIDE the project directory on the VM (Ubuntu 22.04/24.04).
# It does NOT start the bot — see the README-less instructions you were
# given alongside this script for the first-run QR pairing step, which is
# deliberately manual.

# Finally got to use it!

set -euo pipefail

if [ "$(id -u)" -eq 0 ]; then
    SUDO=""
else
    SUDO="sudo"
fi

echo "== 1/4: system packages =="
$SUDO apt-get update -y
$SUDO apt-get install -y curl git

echo "== 2/4: Node.js 20.x (Baileys requires >=20) =="
NODE_MAJOR=$(command -v node >/dev/null 2>&1 && node -v | sed 's/v//' | cut -d. -f1 || echo 0)
if [ "$NODE_MAJOR" -lt 20 ]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | $SUDO bash -
    $SUDO apt-get install -y nodejs
fi
node -v
npm -v

echo "== 3/4: PM2 =="
if ! command -v pm2 >/dev/null 2>&1; then
    $SUDO npm install -g pm2
fi
pm2 -v

echo "== 4/4: project dependencies =="
if [ ! -f package.json ]; then
    echo "package.json not found — run this script from inside the BarbellAdmin project directory." >&2
    exit 1
fi
npm install

if [ ! -f .env ]; then
    echo ""
    echo "No .env found yet. Create one (see .env.example) with:"
    echo "  GIPHY_API_KEY, SERPAPI_KEY, OWNER_ID, LIV_ID"
    echo "before pairing the bot."
fi

echo ""
echo "System setup done. Next steps (manual, on purpose):"
echo "  1. node index.js         # foreground — scan the QR, wait for 'online', then Ctrl+C"
echo "  2. pm2 start ecosystem.config.cjs && pm2 save"
echo "  3. pm2 startup           # then run the sudo command it prints, then 'pm2 save' again"
