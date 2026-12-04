#!/usr/bin/env bash
# Extracts the plain text of an approved protocol PDF into protocols/ (git-ignored: the text is
# confidential High Rise IP and belongs in the server secret store, not the repo) and prints the
# SHA-256 to record in protocols/manifest.json.
# Usage: scripts/protocol-extract.sh <pdf> <name> <version>
set -euo pipefail
pdf="$1"; name="$2"; version="$3"
out="$(dirname "$0")/../protocols/${name}-${version}.txt"
pdftotext "$pdf" - \
  | sed 's/\f//g' \
  | grep -vE '^HIGH RISE CREDIT ACADEMY / MASTER PROTOCOL V[0-9.]+$' \
  | grep -vE '^[0-9]{1,2}$' \
  | cat -s > "$out"
echo "text:   $out"
echo "sha256: $(sha256sum "$out" | cut -d' ' -f1)"
echo "pdf sha256: $(sha256sum "$pdf" | cut -d' ' -f1)"
