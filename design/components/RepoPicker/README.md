# RepoPicker

Picks which repository the pane shows. Everything below it belongs to that repository alone.

**Provide**: the session's repositories (`root`, `name`), the active root, the width tier, and an `onSelect` that stores the active root in `$.state` for redraws and in `$.store` for the next session.

**Use it** when the session has two or more repositories. With one, draw its name as a `heading` Text instead, with no Select.

- `<Select key="repo" label="Repo" options={repos.map(r => ({ value: r.root, label: r.name }))} value={active} />`. Option labels show the name while the value stays the root (verified on both surfaces).
- Desktop draws `Repo` to the left of a pill as wide as the name. The terminal draws `Repo: git-pane ▾`.
- The default active repo is the session's own (the first one found).
- At **narrow**, drop `label`.
- Don't go back to stacked repo sections. The widget (Glance) is where every repo shows at once.
