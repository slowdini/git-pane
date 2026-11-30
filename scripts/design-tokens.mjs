// Writes design/tokens.css from design/tokens.json, so the previews in design/
// open in a browser with no build step. Run `npm run design` after changing
// tokens.json. With --check it writes nothing and fails if tokens.css is stale.
import { readFileSync, writeFileSync } from 'node:fs'

const source = new URL('../design/tokens.json', import.meta.url)
const target = new URL('../design/tokens.css', import.meta.url)
const tokens = JSON.parse(readFileSync(source, 'utf8'))

// A color written "{name}" refers to another color token.
const cssValue = value => value.replace(/^\{(.+)\}$/, 'var(--$1)')

const themes = tokens.color.themes
const declarations = new Map(themes.map(theme => [theme.id, []]))
const root = declarations.get(themes[0].id)

for (const [name, family] of Object.entries(tokens.type.families)) {
  root.push(`--font-${name}: ${family};`)
}
for (const { name, value } of tokens.spacing.tokens) {
  root.push(`--${name}: ${value};`)
}
// Motion's times, which the previews' loader animation reads. Its glyphs are
// written into bundle.css, since a CSS animation can't step through a string.
for (const { name, value } of tokens.motion.tokens) {
  if (/^\d+ms$/.test(value)) root.push(`--${name}: ${value};`)
}
// A plain string is the first theme's value. A theme with no value of its own
// keeps the first theme's, so only the first theme's block declares it.
for (const { name, value } of tokens.color.tokens) {
  const byTheme = typeof value === 'string' ? { [themes[0].id]: value } : value
  for (const theme of themes) {
    if (byTheme[theme.id] !== undefined) {
      declarations.get(theme.id).push(`--${name}: ${cssValue(byTheme[theme.id])};`)
    }
  }
}

const blocks = themes.map((theme, index) => {
  const selector = index === 0 ? ':root' : `:root[data-theme="${theme.id}"]`
  const body = declarations
    .get(theme.id)
    .map(line => `  ${line}`)
    .join('\n')
  return `/* ${theme.name} */\n${selector} {\n${body}\n}\n`
})

const css = `/* Generated from tokens.json by scripts/design-tokens.mjs. Run npm run design instead of editing. */\n\n${blocks.join('\n')}`

if (process.argv.includes('--check')) {
  let current = ''
  try {
    current = readFileSync(target, 'utf8')
  } catch {}
  if (current !== css) {
    console.error('design/tokens.css is out of date with tokens.json. Run npm run design.')
    process.exit(1)
  }
} else {
  writeFileSync(target, css)
}
