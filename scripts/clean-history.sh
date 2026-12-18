#!/bin/sh
# S-05: Rewrites git history in a MIRROR clone to remove leaked SQLite DBs and
# env files. NEVER run this on the working repository or force-push the shared
# remote without owner approval. Usage: sh scripts/clean-history.sh /path/to/mirror.git
set -e
MIRROR="${1:-}"
if [ -z "$MIRROR" ]; then
  echo "Usage: sh scripts/clean-history.sh /path/to/fresh-mirror.git" >&2
  echo "Create the mirror first: git clone --mirror <repo-url> botler-mirror.git" >&2
  exit 1
fi
cd "$MIRROR"
if [ ! -d .git ] && [ ! -f HEAD ]; then
  echo "ERROR: $MIRROR does not look like a git mirror/bare repository" >&2
  exit 1
fi
if command -v git-filter-repo >/dev/null 2>&1; then
  echo "[clean-history] using git-filter-repo"
  git filter-repo --force \
    --path-glob '*.db' --path-glob '*.db-wal' --path-glob '*.db-shm' --path-glob '*.sqlite' --path-glob '*.sqlite3' \
    --path-glob '.env' --path-glob '.env.*' --path-glob 'db/**' --path-glob 'prisma/prisma/**' \
    --invert-paths
elif command -v java >/dev/null 2>&1 && [ -n "$BFG_JAR" ] && [ -f "$BFG_JAR" ]; then
  echo "[clean-history] using BFG jar $BFG_JAR"
  java -jar "$BFG_JAR" --delete-files '*.db' --delete-files '*.sqlite' --delete-files '.env*' .
  git reflog expire --expire=now --all
  git gc --prune=now --aggressive
else
  echo "ERROR: git-filter-repo (or BFG_JAR + java) is required. Install with: pipx install git-filter-repo" >&2
  exit 1
fi
echo "[clean-history] done on mirror. Next steps (manual, coordinated):"
echo "  1. Verify history: git log --all --stat | grep -E '\\.db|\\.env' || echo clean"
echo "  2. Rotate ALL credentials that ever touched the leaked DBs/.env (see OWNER_ACTIONS.md)."
echo "  3. Push to a NEW remote or force-push after all collaborators stop: git push --force --all <new-remote-url> && git push --force --tags <new-remote-url>"
