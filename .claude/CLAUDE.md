# git-pane

[README.md](../README.md) covers what the mod does and how to validate and test it.

The plugin itself lives in `plugin/`, and installs get only that folder. Keep `package.json` and other dev tooling out of it: Claude Code runs `npm ci` in an installed plugin that has a `package.json`.

Branch from `dev` and open pull requests against it. `main` is the release branch that installers get; [RELEASE.md](../RELEASE.md) covers releases and hotfixes.

## Design artifacts

Two private claude.ai artifacts hold the pane's design. They open only for people they're shared with.

- **Design system:** https://claude.ai/artifact/XW4cXAHtdMQrDC89rFDkSb
  - Start with `project/README.md`. It covers the principles, the theme-key color mapping, spacing, width tiers, controls and glyphs.
  - It also has a verification table recording what each surface (desktop app, terminal) actually draws.
  - There's a guide and a preview for each component, and `components/index.d.ts` lists the props.
- **Screen specs:** https://claude.ai/artifact/BukBueJqmLZWzPdmDQybyV
  - A Design canvas showing the docked pane in the desktop app and in the terminal, annotated zone by zone.
  - Notes on the canvas cover the inline and widget forms.

Read them with the Artifact tool's `read` action, not a web fetch. If the read fails because you don't have access, say so. Don't fill in the design from memory.

### When to read them

Read the design system before changing how the pane looks or is laid out. That includes:

- zones, controls, colors, spacing, glyphs and width tiers in `plugin/hooks/view.tsx`
- file sections in `plugin/hooks/sections.tsx`
- width handling in `plugin/hooks/layout.ts`
- anything that makes part of the pane appear, disappear or change height. Every zone keeps its place and height in every state; the design system's _Hold the space_ principle says how, and `plugin/hooks/stable.test.tsx` checks it.

Mods draw differently on each surface. Check the verification table before relying on a control or prop. If the table doesn't cover it, first try it in a throwaway session mod, and never commit that mod. The plugin-authoring skill covers how to make one. Then add the result to the table.

### Keeping them current

The code is what ships. When a change makes an artifact wrong, update the artifact as part of the same work:

- the component's guide and preview
- `project/README.md`, including the color mapping and verification table
- the tokens, if a value changed
- the matching screen-spec board

To update one, read it first, edit its files, then republish it to the same URL. Each artifact's `SKILL.md` holds its type's instructions for editing it. The canvas keeps its own copy of the design system's tokens in `project/ds/gitpane/tokens.json`. Copy them again whenever the tokens change.

If you replace an artifact instead of updating it, change its link here.

The repository is public and the design is not. Don't copy the artifacts' content (tokens, previews, specs or screenshots) into issues, pull requests or committed files.
