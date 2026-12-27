#!/usr/bin/env bash
# Runs every workflow test on the built pdFU (site/), a few at a time. A test that fails is run once more on its
# own, because a busy machine can trip a timing; failing twice is a failure. Exit code 0 = all good.
# Usage: tests/workflows/run_all.sh [SHARD/SHARDS]    e.g. 2/6 runs the second sixth (used on GitHub)
#        ONLY="help tabs" tests/workflows/run_all.sh  runs just those
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$here/../.." && pwd)"
shard="${1:-1/1}"; k="${shard%/*}"; n="${shard#*/}"
port="${PORT:-8126}"; jobs="${JOBS:-3}"
export QP_URL="http://127.0.0.1:$port" LOGS="${LOGS:-$here/out/logs}" here
mkdir -p "$LOGS" "$here/out"; rm -f "$LOGS"/*.txt
[ -f "$here/fixtures/heavy_drawing.pdf" ] || python3 "$here/make_fixtures.py" || exit 1
[ -d "$here/out/hostile" ] || python3 "$here/make_hostile.py" || exit 1
[ -f "$here/fixtures/ad_boxes.pdf" ] || python3 "$here/make_autodetect.py" || exit 1
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$root/site" >/dev/null 2>&1 &
server=$!; trap 'kill $server 2>/dev/null' EXIT
for _ in $(seq 20); do curl -sf "$QP_URL/" >/dev/null && break; sleep 0.5; done
one() {
  local s=$SECONDS; timeout 600 node "$here/$1.js" > "$LOGS/$1.txt" 2>&1; local r=$?
  echo "$([ $r = 0 ] && echo ok || echo FAILED) $1 ($((SECONDS - s)) s)"; return $r
}
export -f one
# the long ones first and dealt out in turn, so the shards take about the same time
long="hostile hostile2 stylebar autodetect interrupt chain checklist ocrseparators ocrtables chain_forms tabs heavy redactsharp"
all="$long $(cd "$here" && ls *.js | sed 's/\.js$//' | grep -vxF -e qpmsg -e profile $(printf -- '-e %s ' $long))"
[ -z "${ONLY:-}" ] || all="$ONLY"
mine=$(echo $all | tr ' ' '\n' | awk -v k="$k" -v n="$n" '(NR - 1) % n == k - 1')
echo "$mine" | xargs -P "$jobs" -I{} bash -c 'one {} || touch "$LOGS/{}.failed"'
bad=0
for f in "$LOGS"/*.failed; do
  [ -e "$f" ] || continue
  t=$(basename "$f" .failed); rm "$f"; cp "$LOGS/$t.txt" "$LOGS/$t.first-try.txt"
  echo "again: $t"; one "$t" || { bad=$((bad + 1)); echo "first try:"; grep "FAIL" "$LOGS/$t.first-try.txt" | cut -c1-600; echo "again:"; grep "FAIL" "$LOGS/$t.txt" | cut -c1-600; tail -40 "$LOGS/$t.txt"; }
done
echo "$(echo "$mine" | wc -l) tests, $bad failed"
[ "$bad" = 0 ]
