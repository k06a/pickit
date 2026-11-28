#!/bin/bash
# Publishes what the background dictionary work has finished, as a new version. Safe to run any time:
#   1. votes on chunks whose two translation passes are complete but which nobody has voted on yet
#      (a chunk that already has a final file is left to its editor)
#   2. writes them into the language columns of dicts/<group>/<theme>/<age>.csv
#   3. if the dictionaries changed: build --release, unit tests, commit, tag v<version>, push
# Loop: tools/refresh.sh --loop  (every 5 minutes; the last result goes to build/dict/refresh.log)
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.nvm/versions/node/v24.14.1/bin:$PATH"
LOG=build/dict/refresh.log
once() {
  local V=build/dict/vote voted=0
  for f in $V/in/*.tsv; do
    id=$(basename "$f" .tsv); n=$(grep -c . "$f")
    langs=""
    for l in es fr pt it de uk be tr id fil zh ja ko vi th ar fa ur sw bn hi mr pa ta te; do
      [ -f "$V/final/$l.$id.tsv" ] && continue
      [ "$(grep -c . "$V/a/$l.$id.tsv" 2>/dev/null)" -ge "$n" ] 2>/dev/null && [ "$(grep -c . "$V/b/$l.$id.tsv" 2>/dev/null)" -ge "$n" ] 2>/dev/null && langs="$langs $l"
    done
    [ -n "$langs" ] && node tools/dict-vote.mjs compare "$id" $langs > /dev/null && voted=$((voted + $(echo $langs | wc -w)))
  done
  # someone is editing the project (anything but the translations changed): publish nothing now, try next time
  if [ -n "$(git status --porcelain | grep -v ' dicts/.*\.csv$')" ]; then echo "$(date '+%H:%M') work in progress, skipped" >> $LOG; return; fi
  node tools/dict-vote.mjs assemble > /dev/null
  if git diff --quiet -- dicts && [ -z "$(git ls-files --others --exclude-standard dicts)" ]; then
    echo "$(date '+%H:%M') nothing new (voted $voted chunk×language)" >> $LOG; return
  fi
  [ -f .git/index.lock ] && { echo "$(date '+%H:%M') git busy, next time" >> $LOG; return; }
  node tools/build.mjs --release > /tmp/pickit-refresh-build.log 2>&1 || { git checkout -- VERSION; echo "$(date '+%H:%M') BUILD FAILED" >> $LOG; return; }
  npm test > /tmp/pickit-refresh-test.log 2>&1 || { git checkout -- VERSION index.html; echo "$(date '+%H:%M') TESTS FAILED, not published" >> $LOG; return; }
  local v; v=$(cat VERSION)
  local cov; cov=$(grep -o 'card language coverage: .*' /tmp/pickit-refresh-build.log | cut -c25-)
  git add dicts VERSION index.html && git commit -q -m "Dictionaries $v: translations as of $(date '+%Y-%m-%d %H:%M')

Card language coverage:$cov

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" && git tag -a "v$v" -m "PICKIT $v" && git push -q origin HEAD && git push -q origin "v$v" \
    && echo "$(date '+%H:%M') published v$v (voted $voted chunk×language)" >> $LOG || echo "$(date '+%H:%M') PUSH FAILED" >> $LOG
}
if [ "$1" = "--loop" ]; then
  while [ ! -f build/dict/refresh.stop ]; do once; sleep 300; done
  rm -f build/dict/refresh.stop
else once; fi
