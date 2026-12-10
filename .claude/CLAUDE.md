# git-pane

[README.md](../README.md) covers what the mod does and how to validate and test it.

The plugin itself lives in `plugin/`, and installs get only that folder. Keep `package.json` and other dev tooling out of it: Claude Code runs `npm ci` in an installed plugin that has a `package.json`.

Branch from `dev` and open pull requests against it. `main` is the release branch that installers get; [RELEASE.md](../RELEASE.md) covers releases and hotfixes.

Write commit messages and pull request titles as [Conventional Commits](https://www.conventionalcommits.org/): `type: summary`, such as `feat: delete branches from the pane` or `docs: record the framed layout`.

## Design

The pane's design lives in [`design/`](../design/), outside `plugin/`, so installs never get it.

- **Design system:** start with [design/README.md](../design/README.md). It covers the principles, the theme-key color mapping, spacing, width tiers, controls and glyphs, and lists the folder's other files.
  - It also has a verification table recording what each surface (desktop app, terminal) actually draws.
  - There's a guide and a preview for each component in `design/components/`, and `design/components/index.d.ts` lists the props.
  - `design/tokens.json` holds the tokens, each with a usage note.
- **Screen specs:** `design/screens/` has the docked pane in the desktop app and in the terminal, annotated zone by zone, and notes on the inline and widget forms.

The guides, `design/README.md` and `tokens.json` hold the rules; the previews and screen boards only draw them. Don't fill in the design from memory.

### When to read it

Read the design system before changing how the pane looks or is laid out. That includes:

- zones, controls, colors, spacing, glyphs and width tiers in `plugin/hooks/view.tsx`
- the bands, the Rules and the framed and stacked forms in `plugin/hooks/frame.tsx`
- file sections in `plugin/hooks/sections.tsx`, and the file row in `plugin/hooks/file-row.tsx`
- the branch row in `plugin/hooks/branch-row.tsx`
- the PR slot in `plugin/hooks/pr-row.tsx`
- the sync bar in `plugin/hooks/sync-bar.tsx`
- width and height handling in `plugin/hooks/layout.ts`, and the file list's scrolling in `plugin/hooks/scroll.ts`
- anything that makes part of the pane appear, disappear or change height. Every zone keeps its place and height in every state; the design system's _Hold the space_ principle says how, and `plugin/hooks/stable.test.tsx` checks it.

Mods draw differently on each surface. Check the verification table before relying on a control or prop. If the table doesn't cover it, first try it in a throwaway session mod, and never commit that mod. The plugin-authoring skill covers how to make one. Then add the result to the table.

### Keeping it current

The code is what ships. When a change makes the design wrong, update the design in the same pull request:

- the component's guide and preview, and its props in `design/components/index.d.ts`
- `design/README.md`, including the color mapping and verification table
- `design/tokens.json`, if a value changed, then `npm run design` to regenerate `design/tokens.css`
- the matching screen board in `design/screens/`, or its notes
- `design/index.html`, when a component is added, renamed or removed
