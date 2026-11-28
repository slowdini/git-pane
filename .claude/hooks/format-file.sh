#!/bin/sh
# PostToolUse hook for Edit and Write. Formats and lints the edited file with
# biome, and sends anything biome can't fix back to Claude (exit 2). Files
# outside the project, and files biome ignores, pass through untouched.
set -u

root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}"
file=$(jq -r '.tool_input.file_path // empty')

case "$file" in
  "$root"/*) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

biome="$root/node_modules/.bin/biome"
[ -x "$biome" ] || exit 0

cd "$root" || exit 0
if ! out=$("$biome" check --write --no-errors-on-unmatched --files-ignore-unknown=true "$file" 2>&1); then
  printf 'biome found problems it could not fix in %s:\n%s\n' "$file" "$out" >&2
  exit 2
fi
