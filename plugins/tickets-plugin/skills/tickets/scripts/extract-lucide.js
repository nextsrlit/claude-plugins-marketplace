#!/usr/bin/env node
// Extracts the lucide icons used by the report (inner SVG markup) into lucide-icons.json,
// so the generated page is self-contained (no CDN). Lucide is ISC-licensed.
// Only needed to add icons: the generated lucide-icons.json is shipped with the plugin.
// Usage: node extract-lucide.js <path/to/node_modules/lucide-react>   (or LUCIDE_DIR=...)
const fs = require('fs')
const path = require('path')
const LUCIDE = process.argv[2] || process.env.LUCIDE_DIR
if (!LUCIDE) { console.error('usage: node extract-lucide.js <path/to/node_modules/lucide-react>'); process.exit(1) }
const NAMES = [
  'sparkles', 'hammer', 'clipboard-check', 'package-check', 'message-circle-more', 'circle-pause', 'circle-check',
  'search', 'x', 'chevrons-down-up', 'chevrons-up-down', 'rotate-ccw', 'calendar-clock', 'list-filter',
  'user', 'tag', 'chevron-right', 'arrow-up', 'flame', 'layers', 'info',
]
const out = {}
for (const n of NAMES) {
  const src = fs.readFileSync(path.join(LUCIDE, 'dist/esm/icons', n + '.mjs'), 'utf8')
  const at = src.indexOf('node:')
  if (at < 0) throw new Error('cannot parse ' + n)
  let i = src.indexOf('[', at), depth = 0, j = i
  for (; j < src.length; j++) {
    if (src[j] === '[') depth++
    else if (src[j] === ']' && --depth === 0) break
  }
  const nodes = (0, eval)('(' + src.slice(i, j + 1) + ')')
  out[n] = nodes.map(([tag, attrs]) => {
    const a = Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')
    return `<${tag} ${a}/>`
  }).join('')
}
fs.writeFileSync(path.join(__dirname, 'lucide-icons.json'), JSON.stringify(out, null, 1) + '\n')
console.error(`${Object.keys(out).length} icons written (lucide-react ${JSON.parse(fs.readFileSync(path.join(LUCIDE, 'package.json'), 'utf8')).version})`)
