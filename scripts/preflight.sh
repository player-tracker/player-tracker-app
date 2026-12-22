#!/usr/bin/env bash
# Preflight: prove the REMOTE, not a local branch, before reporting a merge as done.
#
# Three "it is on main" that were not is three too many. This clones main from GitHub into a
# temporary directory and runs the checks there, so a file that exists only in a working copy
# cannot pass.
#
# Usage:
#   scripts/preflight.sh                                  # the public repo
#   scripts/preflight.sh <git-url-or-path>                # another remote
#
# Exit code 0 means: main on the remote has every module file it imports, the import graph
# resolves, and the unit tests pass.
set -uo pipefail

REMOTE="${1:-https://github.com/player-tracker/player-tracker-app.git}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail=0

echo "== cloning $REMOTE =="
if ! git clone -q --depth 1 "$REMOTE" "$TMP/repo"; then
  echo "FAIL clone"
  exit 1
fi
cd "$TMP/repo" || exit 1
echo "HEAD $(git rev-parse --short HEAD) on $(git rev-parse --abbrev-ref HEAD)"

echo
echo "== module files the screens import =="
models=$(git ls-tree -r HEAD | grep -c 'web/modules/core/models/.*\.js$' || true)
echo "web/modules/core/models: ${models} file(s)"
git ls-tree -r HEAD | grep 'web/modules/core/models/' || echo "  (none)"
if [ "$models" -lt 3 ]; then
  echo "FAIL models/ is incomplete"
  fail=1
fi

echo
echo "== remote tip =="
remote_tip=$(git ls-remote "$REMOTE" refs/heads/main | cut -f1)
echo "origin/main: $remote_tip"
echo "local clone: $(git rev-parse HEAD)"
if [ "$remote_tip" != "$(git rev-parse HEAD)" ]; then
  echo "FAIL the remote main is not the commit this clone has"
  fail=1
fi

echo
echo "== import graph =="
if python3 scripts/verify-imports.py --local; then :; else fail=1; fi

echo
echo "== browser files parse =="
# A syntax error in the shell is a blank screen in production and no unit test sees it, because
# nothing in node loads a file that touches the DOM. Parse them here, as modules.
tmpdir=$(mktemp -d)
for f in web/app/shell.js web/app/offline.js web/sw.js web/modules/core/index.js; do
  target="$tmpdir/$(basename "$f" .js).mjs"
  cp "$f" "$target"
  if node --check "$target" >/dev/null 2>&1; then echo "  ok $f"; else echo "FAIL parse $f"; node --check "$target" || true; fail=1; fi
done
rm -rf "$tmpdir"

echo
echo "== unit tests (no network, no database) =="
if node --test tests/error-contract.test.mjs tests/test_money_and_hmac.test.mjs web/modules/core/tests/api.test.mjs 2>&1 | tail -8; then :; else fail=1; fi

echo
if [ "$fail" -ne 0 ]; then
  echo "PREFLIGHT FAILED - do not report this as merged."
  exit 1
fi
echo "PREFLIGHT PASSED on the remote."
