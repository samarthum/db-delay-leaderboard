#!/bin/bash
# Monthly fallback for zugmonitor's history (systemd user timer gp-fallback.timer, daily 05:30 UTC on the 2nd-10th).
#   fallback.sh [YYYY-MM]   (default: the last finished month)
# - piebro has published the month: build ours anyway and diff it against his (EXCEPT ALL both ways). IDENTICAL keeps
#   proving fused.py; DIFFERENT exits 1 (his scripts probably changed: re-check fused.py before trusting a fallback).
# - Not published by the 3rd: build ours and attach it to the GitHub release `monthly-fallback`; the repo's
#   scripts/compute.py lists release files newer than piebro's newest, so the 07:37 UTC monthly job picks it up.
# Code lives here (scripts/selfbuild); data, state and log live in $GP_WORK (default ~/gp-selfbuild).
# State per month in $GP_WORK/state (YYYY-MM.verified / .uploaded / .different). Log: $GP_WORK/fallback.log.
set -euo pipefail
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
HERE=$(cd "$(dirname "$0")" && pwd)
B=${GP_WORK:-$HOME/gp-selfbuild}
REPO=samarthum/db-delay-leaderboard
TAG=monthly-fallback
exec > >(tee -a "$B/fallback.log") 2>&1
MONTH=${1:-$(date -u -d "$(date -u +%Y-%m-01) - 1 day" +%Y-%m)}
Y=${MONTH%-*}; M=${MONTH#*-}
OURS=$B/fast/data-$MONTH.parquet
THEIRS=$B/published/monthly_processed_data/data-$MONTH.parquet
HF=https://huggingface.co/datasets/piebro/deutsche-bahn-data/resolve/main/monthly_processed_data/data-$MONTH.parquet
mkdir -p "$B/state" "$B/fast" "$(dirname "$THEIRS")"
echo "== $(date -u +%FT%TZ) $MONTH"

[ -e "$B/state/$MONTH.verified" ] && { echo "already verified"; exit 0; }
[ -e "$B/state/$MONTH.different" ] && { echo "DIFFERENT earlier; see log, fix fused.py, delete the .different file"; exit 1; }

build() { [ -s "$OURS" ] || "$HERE/month.sh" "$Y" "$M" 14; }
cleanup_raw() { rm -rf "$B/piebro/raw_data/year=$Y/month=$((10#$M))"; }

code=$(curl -sIL -o /dev/null -w '%{http_code}' "$HF")
if [ "$code" = 200 ]; then
  build
  if [ ! -s "$THEIRS" ]; then curl -sfL -o "$THEIRS.part" "$HF"; mv -f "$THEIRS.part" "$THEIRS"; fi
  res=$("$B/piebro/.venv/bin/python" "$HERE/verify_final.py" "$OURS" "$THEIRS")
  echo "$res"
  if [ "$(echo "$res" | tail -1)" = IDENTICAL ]; then
    touch "$B/state/$MONTH.verified"
    cleanup_raw
    # piebro's file now wins in compute.py; drop ours from the release so it holds only months he lacks.
    gh release delete-asset "$TAG" "data-$MONTH.parquet" -R "$REPO" -y 2>/dev/null || true
    # Keep only the two newest months of each kind on disk.
    ls -1 "$B"/fast/data-*.parquet | head -n -2 | xargs -r rm -f
    ls -1 "$(dirname "$THEIRS")"/data-*.parquet | head -n -2 | xargs -r rm -f
  else
    echo "$res" > "$B/state/$MONTH.different"
    exit 1
  fi
elif [ -z "${1:-}" ] && [ "$(date -u +%-d)" -lt 3 ]; then
  echo "piebro has not published $MONTH yet (HTTP $code); waiting until the 3rd"
else
  [ -e "$B/state/$MONTH.uploaded" ] && { echo "fallback already uploaded; waiting for piebro"; exit 0; }
  echo "piebro has not published $MONTH (HTTP $code): building our own"
  build
  gh release view "$TAG" -R "$REPO" > /dev/null 2>&1 || gh release create "$TAG" -R "$REPO" --prerelease \
    --title "Monthly fallback data" \
    --notes "Self-built monthly files for months piebro/deutsche-bahn-data has not published yet. Built from his raw_data; verified identical to his published months. Read by scripts/compute.py."
  gh release upload "$TAG" "$OURS" -R "$REPO" --clobber
  touch "$B/state/$MONTH.uploaded"
fi
