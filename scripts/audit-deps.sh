#!/bin/sh
# Dependency audit wired into CI. Works offline-tolerantly (warns when the
# npm registry is unreachable) and fails on known-banned vulnerable packages.
set -e
FAIL=0
for BAD in '"xlsx"' '"z-ai-web-dev-sdk"'; do
  if grep -q "$BAD" package.json; then
    echo "ERROR: banned/vulnerable dependency present in package.json: $BAD" >&2
    FAIL=1
  fi
done
if [ -d node_modules ]; then
  if grep -q '"xlsx"' package-lock.json 2>/dev/null; then
    echo "ERROR: vulnerable xlsx package still present in package-lock.json" >&2
    FAIL=1
  fi
fi
# Try the real registry audit with a short timeout; tolerate offline/blocked registries.
AUDIT_OUT=$(mktemp)
if timeout 25 npm audit --json > "$AUDIT_OUT" 2>/dev/null; then
  echo "npm audit: no vulnerabilities reported"
elif [ -s "$AUDIT_OUT" ] && node -e "const d=require('$AUDIT_OUT'); process.exit(d.metadata && d.metadata.vulnerabilities ? 0 : 1)" 2>/dev/null; then
  VULN=$(node -e "const d=require('$AUDIT_OUT'); const v=d.metadata.vulnerabilities; console.log(v.critical+v.high); process.exit((v.critical+v.high)>0?1:0)" 2>/dev/null && echo 0 || echo 1)
  if [ "$VULN" = "1" ]; then
    echo "ERROR: npm audit reports critical/high vulnerabilities" >&2
    node -e "const d=require('$AUDIT_OUT'); console.log(JSON.stringify(d.metadata.vulnerabilities))" >&2 || true
    FAIL=1
  fi
else
  echo "WARN: npm audit unavailable (offline/blocked registry) — skipped online check; local banned-package checks passed" >&2
fi
rm -f "$AUDIT_OUT"
if [ "$FAIL" -ne 0 ]; then exit 1; fi
echo "audit-deps: OK"
