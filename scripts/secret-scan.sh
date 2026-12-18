#!/bin/sh
# Secret / forbidden-file scan for tracked files (CI + pre-commit).
set -e
FAIL=0

# 1) No database or env files tracked
BAD=$(git ls-files | grep -E '(^|/)(\.env($|\.)|[^/]+\.(db|sqlite3?|db-wal|db-shm|db-journal))$' | grep -v '\.env\.example' || true)
if [ -n "$BAD" ]; then
  echo "ERROR: forbidden database/env files are tracked in git:" >&2
  echo "$BAD" >&2
  FAIL=1
fi

# 2) High-confidence secret patterns in tracked text files
PATTERNS='(sk-[A-Za-z0-9_-]{24,}|sk-or-v1-[A-Za-z0-9]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|ghp_[A-Za-z0-9]{30,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)'
MATCHES=$(git grep -nE "$PATTERNS" -- ':!package-lock.json' ':!node_modules' ':!*.md' ':!tests/fixtures' 2>/dev/null || true)
if [ -n "$MATCHES" ]; then
  echo "ERROR: possible secret values found in tracked files:" >&2
  echo "$MATCHES" | sed -E 's/(.{0,140}).*/\1…/' >&2
  FAIL=1
fi

# 3) Real .env must not be committed (checked above); warn if .env contains live-looking keys locally (never print values)
if [ -f .env ]; then
  if grep -qE '(sk-[A-Za-z0-9_-]{24,}|AIza[0-9A-Za-z_-]{35})' .env 2>/dev/null; then
    echo "WARN: .env appears to contain live API keys — keep it untracked and rotate if ever pushed." >&2
  fi
fi

if [ "$FAIL" -ne 0 ]; then exit 1; fi
echo "secret-scan: OK (no tracked DB/env files or high-confidence secrets)"
