#!/bin/sh
# Consistent SQLite backup + receipt image archive with integrity check, gzip,
# optional AES-256 encryption (BACKUP_ENCRYPTION_KEY), retention pruning and
# offsite hook (BACKUP_UPLOAD_CMD receives each final backup path as $1).
# Usage: sh scripts/backup-db.sh [db-path] [backup-dir]
set -e
DB_PATH="${1:-${DATABASE_URL#file:}}"
DB_PATH="${DB_PATH:-prisma/prisma/dev.db}"
BACKUP_DIR="${2:-${BACKUP_DIR:-backups}}"
RECEIPTS_SRC="${RECEIPTS_DIR:-data/receipts}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
STAMP=$(date +%Y%m%d-%H%M%S)
OUT="$BACKUP_DIR/db-$STAMP.sqlite"
RECEIPTS_OUT=""

if [ ! -f "$DB_PATH" ]; then echo "ERROR: database not found: $DB_PATH" >&2; exit 1; fi
if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "ERROR: sqlite3 CLI is required for a consistent WAL-safe backup." >&2; exit 1
fi
mkdir -p "$BACKUP_DIR"
sqlite3 "$DB_PATH" ".backup '$OUT'"
INTEGRITY=$(sqlite3 "$OUT" "PRAGMA integrity_check;")
if [ "$INTEGRITY" != "ok" ]; then echo "ERROR: backup integrity check failed: $INTEGRITY" >&2; rm -f "$OUT"; exit 1; fi
gzip -f "$OUT"
OUT="$OUT.gz"
if [ -n "$BACKUP_ENCRYPTION_KEY" ]; then
  if ! command -v openssl >/dev/null 2>&1; then echo "ERROR: openssl required for BACKUP_ENCRYPTION_KEY" >&2; exit 1; fi
  openssl enc -aes-256-cbc -pbkdf2 -salt -in "$OUT" -out "$OUT.enc" -pass env:BACKUP_ENCRYPTION_KEY
  rm -f "$OUT"
  OUT="$OUT.enc"
fi

# Receipt images (payment proofs) are stored outside public/ and must be backed up
# together with the database so invoice receipt links keep working after restore.
if [ -d "$RECEIPTS_SRC" ]; then
  RECEIPTS_OUT="$BACKUP_DIR/receipts-$STAMP.tar.gz"
  tar -czf "$RECEIPTS_OUT" -C "$RECEIPTS_SRC" .
  if [ -n "$BACKUP_ENCRYPTION_KEY" ]; then
    openssl enc -aes-256-cbc -pbkdf2 -salt -in "$RECEIPTS_OUT" -out "$RECEIPTS_OUT.enc" -pass env:BACKUP_ENCRYPTION_KEY
    rm -f "$RECEIPTS_OUT"
    RECEIPTS_OUT="$RECEIPTS_OUT.enc"
  fi
fi

# Retention pruning (only our own archive prefixes)
if [ "$RETENTION_DAYS" -gt 0 ] 2>/dev/null; then
  find "$BACKUP_DIR" -type f \( -name 'db-*.sqlite*' -o -name 'receipts-*.tar.gz*' \) -mtime +"$RETENTION_DAYS" -delete 2>/dev/null || true
fi
echo "backup written: $OUT"
if [ -n "$RECEIPTS_OUT" ]; then echo "receipts backup written: $RECEIPTS_OUT"; fi
if [ -n "$BACKUP_UPLOAD_CMD" ]; then
  echo "[backup] running offsite upload hook..."
  sh -c "$BACKUP_UPLOAD_CMD \"$OUT\""
  if [ -n "$RECEIPTS_OUT" ]; then sh -c "$BACKUP_UPLOAD_CMD \"$RECEIPTS_OUT\""; fi
fi
