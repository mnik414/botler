#!/bin/sh
# Restore a backup created by scripts/backup-db.sh (supports .gz and
# openssl-encrypted .gz.enc when BACKUP_ENCRYPTION_KEY is provided) and the
# matching receipts archive when present.
# Usage: sh scripts/restore-db.sh <backup-file> <target-db-path> [receipts-target-dir]
set -e
SRC="${1:-}"
TARGET="${2:-}"
RECEIPTS_TARGET="${3:-${RECEIPTS_DIR:-data/receipts}}"
if [ -z "$SRC" ] || [ -z "$TARGET" ]; then
  echo "Usage: sh scripts/restore-db.sh <backup-file(.gz|.gz.enc)> <target-db-path> [receipts-target-dir]" >&2
  exit 1
fi
if [ ! -f "$SRC" ]; then echo "ERROR: backup not found: $SRC" >&2; exit 1; fi
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

if [ "${SRC%.enc}" != "$SRC" ]; then
  if [ -z "$BACKUP_ENCRYPTION_KEY" ]; then echo "ERROR: BACKUP_ENCRYPTION_KEY required for encrypted backup" >&2; exit 1; fi
  openssl enc -d -aes-256-cbc -pbkdf2 -in "$SRC" -out "$TMP/db.gz" -pass env:BACKUP_ENCRYPTION_KEY
else
  cp "$SRC" "$TMP/db.gz"
fi
if [ "${SRC%.gz}" != "$SRC" ] || [ "${SRC%.enc}" != "$SRC" ]; then
  gzip -dc "$TMP/db.gz" > "$TMP/db.sqlite"
else
  cp "$TMP/db.gz" "$TMP/db.sqlite"
fi
echo "[restore] verifying integrity..."
if command -v sqlite3 >/dev/null 2>&1; then
  INTEGRITY=$(sqlite3 "$TMP/db.sqlite" "PRAGMA integrity_check;")
  if [ "$INTEGRITY" != "ok" ]; then echo "ERROR: backup integrity check failed: $INTEGRITY" >&2; exit 1; fi
fi
mkdir -p "$(dirname "$TARGET")"
if [ -f "$TARGET" ]; then cp "$TARGET" "$TARGET.pre-restore.$(date +%Y%m%d-%H%M%S)"; fi
cp "$TMP/db.sqlite" "$TARGET"
rm -f "$TARGET-wal" "$TARGET-shm" 2>/dev/null || true

# Restore matching receipts archive (db-YYYYMMDD-HHMMSS.sqlite.gz[.enc] → receipts-YYYYMMDD-HHMMSS.tar.gz[.enc])
BASE_NAME=$(basename "$SRC")
STAMP=$(printf '%s' "$BASE_NAME" | sed -E 's/^db-([0-9]{8}-[0-9]{6})\.sqlite.*/\1/')
DIR_NAME=$(dirname "$SRC")
for CAND in "$DIR_NAME/receipts-$STAMP.tar.gz" "$DIR_NAME/receipts-$STAMP.tar.gz.enc"; do
  if [ -f "$CAND" ]; then
    echo "[restore] restoring receipts from $CAND"
    if [ "${CAND%.enc}" != "$CAND" ]; then
      if [ -z "$BACKUP_ENCRYPTION_KEY" ]; then echo "ERROR: BACKUP_ENCRYPTION_KEY required for encrypted receipts backup" >&2; exit 1; fi
      openssl enc -d -aes-256-cbc -pbkdf2 -in "$CAND" -out "$TMP/receipts.tar.gz" -pass env:BACKUP_ENCRYPTION_KEY
      mkdir -p "$TMP/receipts_extract"
      tar -xzf "$TMP/receipts.tar.gz" -C "$TMP/receipts_extract"
    else
      mkdir -p "$TMP/receipts_extract"
      tar -xzf "$CAND" -C "$TMP/receipts_extract"
    fi
    mkdir -p "$RECEIPTS_TARGET"
    cp -R "$TMP/receipts_extract/." "$RECEIPTS_TARGET/"
    break
  fi
done
echo "[restore] restored to $TARGET. Start the app and verify GET /api/health (ok:true) and admin login."
