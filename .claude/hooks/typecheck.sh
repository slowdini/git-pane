#!/bin/sh
# Stop hook. Typechecks the mod when TypeScript files have uncommitted changes,
# and sends errors back to Claude (exit 2) so it fixes them before finishing.
# When Claude is already continuing because of this hook, it lets the turn end,
# so it can't loop. It skips the check until Claude Code has written
# plugin/.claude-plugin/types/, which happens when it loads the mod.
set -u

input=$(cat)
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = true ] && exit 0

root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}"
cd "$root" || exit 0
[ -d plugin/.claude-plugin/types/claude-code ] || exit 0
[ -x node_modules/.bin/tsc ] || exit 0
git status --porcelain --untracked-files=all -- '*.ts' '*.tsx' | grep -q . || exit 0

if ! out=$(node_modules/.bin/tsc --noEmit -p plugin 2>&1); then
  printf 'The typecheck failed:\n%s\n' "$out" >&2
  exit 2
fi
