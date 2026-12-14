// Writes tokens.css from tokens.json, so the website's tokens are edited in one
// place. Run `npm run design:tokens` after changing tokens.json, and commit both.
// `--check` only compares: it fails when tokens.css is out of date.
import { readFile, writeFile } from 'node:fs/promises'

const ROOT = new URL('../', import.meta.url)
const SOURCE = new URL('tokens.json', ROOT)
const OUTPUT = new URL('tokens.css', ROOT)
const THEMES = ['dark', 'light']

/** `{ink}` points at another token; anything else is a value. */
function cssValue(value) {
  return value.replace(/\{([a-z0-9-]+)\}/g, 'var(--$1)')
}

/** A token's value in one theme: themed tokens hold `{ dark, light }`. */
function valueIn(token, theme) {
  const value = typeof token.value === 'object' ? token.value[theme] : token.value
  if (value === undefined) throw new Error(`Token "${token.name}" has no ${theme} value`)
  return cssValue(String(value))
}

function themeBlock(tokens, theme) {
  const selector = theme === 'dark' ? ':root,\n[data-theme="dark"]' : '[data-theme="light"]'
  const lines = tokens.flatMap(({ title, list }) => [
    `  /* ${title} */`,
    ...list.map((token) => `  --${token.name}: ${valueIn(token, theme)};`),
  ])
  return `${selector} {\n  color-scheme: ${theme};\n${lines.join('\n')}\n}`
}

function rootBlock(tokens) {
  const groups = Object.entries(tokens).map(
    ([title, list]) => `  /* ${title} */\n${list.map(({ name, value }) => `  --${name}: ${value};`).join('\n')}`,
  )
  return `:root {\n${groups.join('\n')}\n}`
}

/** A type style's size: fluid styles give their clamp() in the usage note. */
function fontSize(style) {
  return style.usage?.match(/clamp\([^)]*\)/)?.[0] ?? style.fontSize
}

function typeClasses(type) {
  const rules = type.groups.flatMap((group) => [
    `  /* ${group.name} */`,
    ...group.styles
      // A -phone style is its fluid style's floor at 390px, already inside the clamp().
      .filter((style) => !style.name.endsWith('-phone'))
      .map((style) => {
        const font = `${style.fontWeight} ${fontSize(style)}/${style.lineHeight} var(--font-${group.family})`
        const uppercase = group.family === 'display' ? ' text-transform: uppercase;' : ''
        return `  .type-${style.name} { font: ${font}; letter-spacing: ${style.letterSpacing ?? '0'};${uppercase} }`
      }),
  ])
  return `@layer components {\n${rules.join('\n')}\n}`
}

function buildTokens(tokens) {
  const themed = [
    { title: 'colour', list: tokens.color.tokens },
    { title: 'shadow', list: tokens.shadow.tokens },
  ]
  const fixed = {
    spacing: tokens.spacing.tokens,
    radius: tokens.radius.tokens,
    layout: tokens.layout.tokens,
    duration: tokens.duration.tokens,
    easing: tokens.easing.tokens,
    blur: tokens.blur.tokens,
    opacity: tokens.opacity.tokens,
    'type families': Object.entries(tokens.type.families).map(([name, value]) => ({ name: `font-${name}`, value })),
  }
  return [
    `/* Capann tokens, generated from tokens.json by scripts/build-tokens.mjs.`,
    `   Do not edit: change tokens.json, then run \`npm run design:tokens\`. */`,
    '',
    ...THEMES.map((theme) => `${themeBlock(themed, theme)}\n`),
    `${rootBlock(fixed)}\n`,
    `/* Type styles. Fluid styles run from their -phone floor (390px) to their full`,
    `   size (1440px). In the components layer, so a utility class can still adjust one. */`,
    `${typeClasses(tokens.type)}\n`,
  ].join('\n')
}

const css = buildTokens(JSON.parse(await readFile(SOURCE, 'utf8')))

if (process.argv.includes('--check')) {
  const current = await readFile(OUTPUT, 'utf8').catch(() => '')
  if (current !== css) {
    console.error('tokens.css is out of date: run `npm run design:tokens`.')
    process.exit(1)
  }
  console.log('tokens.css matches tokens.json.')
} else {
  await writeFile(OUTPUT, css)
  console.log('Wrote packages/design/tokens.css.')
}
