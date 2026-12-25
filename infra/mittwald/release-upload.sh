#!/usr/bin/env bash
# Build Rapla 2.0 for https://yvn-orga.de/rapla/, package a SHA-256-verified
# release bundle, and upload it via SSH/rsync to Mittwald /home/p-kgnqd7/html/rapla-2/.
#
# Usage:
#   bash infra/mittwald/release-upload.sh [--ops]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT_DIR"

SSH_KEY="${RAPLA_SSH_KEY:-$HOME/.ssh/mittwald_rapla_ed25519}"
SSH_TARGET="${RAPLA_SSH_TARGET:-yogavidyaseminarplanung@gmail.com@a-q5avdn@ssh.schmalge.project.host}"
REMOTE_ROOT="/home/p-kgnqd7/html/rapla-2"

echo "==> 1/3 Typecheck & Mittwald build (/rapla)..."
(cd rapla-frontend && npm run check && npm run build:mittwald)

echo "==> 2/3 Packaging verified Mittwald release..."
release="$(mktemp -d /tmp/rapla-priv.XXXXXXXX)"
chmod 700 "$release"
node infra/mittwald/compose.mjs "$release" --release "$@"

echo "==> 3/3 Uploading to Mittwald ($REMOTE_ROOT)..."
rsync -avz -e "ssh -i $SSH_KEY -o IdentitiesOnly=yes -o BatchMode=yes" \
  "$release"/rapla-* \
  "$SSH_TARGET:$REMOTE_ROOT/"

ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$SSH_TARGET" \
  "chmod 755 $REMOTE_ROOT/rapla-* && chmod 644 $REMOTE_ROOT/rapla-*/app.tgz"

echo ""
echo "Upload complete! Next step in mStudio (Container -> Stacks -> Rapla -> Compose bearbeiten):"
echo "Update ONLY rapla-app volumes & command using:"
echo "  $release/release.json"
cat "$release/release.json"
