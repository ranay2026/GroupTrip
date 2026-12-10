#!/usr/bin/env bash
# Scans every git-tracked file for things that must never be committed.
# Exit 0 = clean, 1 = hits. Run from anywhere: bash scripts/secret-scan.sh
# A line may opt out with the marker "secret-scan:allow" (use only for
# documenting a pattern). @example.com addresses are fine.
set -u
cd "$(git rev-parse --show-toplevel)" || exit 2

# Patterns need a realistic length, so docs that merely name "sk-ant-" pass.
PATTERNS=(
  'sk-ant-[A-Za-z0-9_-]{20,}'
  'sb_secret_[A-Za-z0-9_-]{20,}'
  'eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}'
  '(SERVICE_ROLE_KEY|SECRET_KEY|ANTHROPIC_API_KEY|service_role)[[:space:]]*[:=][[:space:]]*["'"'"']?[A-Za-z0-9_.-]{20,}'
  '(api[_-]?key|secret|token|password)[[:space:]]*[:=][[:space:]]*["'"'"'][A-Za-z0-9_./+-]{24,}["'"'"']'
  '@(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|aol|proton|protonmail)\.(com|me)'
)

hits=0
while IFS= read -r -d '' f; do
  [ -f "$f" ] || continue
  grep -Iq . "$f" 2>/dev/null || continue   # skip binary/empty
  for p in "${PATTERNS[@]}"; do
    out=$(grep -nEi -- "$p" "$f" 2>/dev/null | grep -v 'secret-scan:allow' || true)
    if [ -n "$out" ]; then
      while IFS= read -r line; do
        # Report location and pattern only, never the matched text.
        echo "HIT $f:${line%%:*}  pattern: $p"
      done <<< "$out"
      hits=1
    fi
  done
done < <(git ls-files -z)

if [ "$hits" -ne 0 ]; then
  echo "secret-scan: FAILED. Remove the value (and rotate it if it was real)."
  exit 1
fi
echo "secret-scan: clean"
