#!/usr/bin/env node
/**
 * render-report — turn a report input JSON into a self-contained client report page:
 * KPI strip, workflow pipeline with clickable status tiles, chip filters, text search,
 * "recent activity" slider and, per row, an expandable "Details" panel.
 *
 *   node render-report.js input.json [--root <tickets dir>] [--lang it] > out.html
 *   cat input.json | node render-report.js > out.html
 *
 * Input JSON (see references/report-input.example.json):
 *   lang, title ("Eyebrow — Heading" splits in two), subtitle, hint, footer,
 *   cards    [{ n, l, style: "alta|ok|wait" }]            general counters only
 *   sections [{ title, pill:{text,style}, columns:[...], closed?:true, rows:[{
 *       id, cells:[area], title, badges:[{text,style}], desc, details, tail:[requester, date],
 *       status, waiting, related, created, closedOn, updated, requester }] }]
 *   weekly   { to, max, ignore:[ids], notes:{id:text} }   enables the activity slider
 * `status`, `waiting`, `related`, `created`, `closedOn`, `updated` and the requester of closed
 * rows are filled in by `tk report-prepare` — do not write them by hand.
 *
 * UI language and labels: `lang` / `statusLabels` / `statusHints` / `reportStrings` in the
 * project's tickets/_config.json (found via --root, or by walking up from the input file and
 * the cwd); --lang overrides. Precedence: --lang > config.lang > input.lang > "en".
 * Dictionaries live in report-i18n.js.
 *
 * `title`/`desc`/`footer` accept a small inline-HTML subset; `details` is trusted HTML written
 * by hand (not escaped); everything else is escaped. Icons are inlined (lucide-icons.json, ISC).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { dictFor, allValues, known } = require('./report-i18n');

/** Same root rule as tk.js: a dir holding _config.json, or a tickets/ subdir that does. */
function findConfig(start, explicit) {
  const tryDir = d => {
    for (const c of [d, path.join(d, 'tickets')]) {
      const f = path.join(c, '_config.json');
      if (fs.existsSync(f)) return f;
    }
    return null;
  };
  if (explicit) return tryDir(path.resolve(explicit));
  for (const from of start) {
    let dir = path.resolve(from);
    for (;;) {
      const f = tryDir(dir);
      if (f) return f;
      const up = path.dirname(dir);
      if (up === dir) break;
      dir = up;
    }
  }
  return null;
}

/** Quote a string as a single-quoted JS literal (the client script is built from the dictionary). */
const jsq = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

// Per-render state, set by setup().
let T, FLOW, PAUSE, META, CLOSED_COLS, AREA_COLS, REQ_COLS, KPI_ICONS;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// \u0001 is the marker for allowed inline tags: never use plain spaces here,
// isolated numbers in the text would be taken for markers and become `undefined`.
const ALLOWED_INLINE = /<\/?(?:code|strong|em|b|i|br)\s*\/?>/gi;
function rich(s) {
  if (s == null) return '';
  const keep = [];
  const marked = String(s).replace(ALLOWED_INLINE, m => `\u0001${keep.push(m) - 1}\u0001`);
  return esc(marked).replace(/\u0001(\d+)\u0001/g, (_, i) => keep[+i]);
}
const plain = s => String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

// Lucide icons (ISC), extracted by extract-lucide.js: the page stays self-contained, no CDN.
const ICONS = JSON.parse(fs.readFileSync(require('path').join(__dirname, 'lucide-icons.json'), 'utf8'));
const ic = (name, cls) => `<svg class="ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

// Ticket workflow, in order. `key` = status in the tickets (tk); labels/hints come from the dictionary.
const FLOW_DEF = [
  { key: 'new', emoji: '🆕', icon: 'sparkles' },
  { key: 'in-progress', emoji: '🛠️', icon: 'hammer' },
  { key: 'review', emoji: '🔍', icon: 'clipboard-check' },
  { key: 'to-install', emoji: '📦', icon: 'package-check' },
  { key: 'feedback', emoji: '💬', icon: 'message-circle-more' },
  { key: 'closed', emoji: '✅', icon: 'circle-check' },
];

function setup(lang, cfg) {
  T = dictFor(lang, cfg);
  FLOW = FLOW_DEF.map(f => Object.assign({}, f, T.status[f.key]));
  // Not a status: a flag valid at any stage (paused, information missing).
  PAUSE = Object.assign({ key: 'waiting', emoji: '⏸️', icon: 'circle-pause' }, T.pause);
  META = Object.fromEntries([...FLOW, PAUSE].map(m => [m.key, m]));
  // Inputs are language-agnostic: a column or card is recognised by its label in any dictionary.
  CLOSED_COLS = allValues(d => d.col.closedOn);
  AREA_COLS = allValues(d => d.col.area);
  REQ_COLS = allValues(d => d.col.requester);
  KPI_ICONS = {};
  for (const [k, icon] of Object.entries({ open: ['📂', 'layers'], high: ['🔥', 'flame'], closedPeriod: ['✅', 'circle-check'], closedTotal: ['🏁', 'circle-check'] }))
    allValues(d => d.kpi[k]).forEach(label => { KPI_ICONS[label] = icon; });
  const cardLabel = cfg && cfg.reportStrings && cfg.reportStrings.kpi;
  if (cardLabel) for (const [k, icon] of Object.entries({ open: ['📂', 'layers'], high: ['🔥', 'flame'], closedPeriod: ['✅', 'circle-check'], closedTotal: ['🏁', 'circle-check'] }))
    if (cardLabel[k]) KPI_ICONS[cardLabel[k]] = icon;
}
const secClosed = sec => !!sec.closed || (sec.columns || []).some(c => CLOSED_COLS.has(c));
const hasCol = (sec, set) => (sec.columns || []).some(c => set.has(c));
const stPill = (key, extra) => `<span class="stp st-${key}${extra ? ' ' + extra : ''}"><span class="em" aria-hidden="true">${META[key].emoji}</span>${esc(META[key].label)}</span>`;

const CSS = `
:root{
  --bg:#f4f6fa;--surface:#fff;--surface-2:#eef2f8;--ink:#0d233f;--ink-soft:#4a5c73;--line:#d5dde9;
  --brand:#333b8e;--brand-tint:#e6e8f6;--link:#2a3290;--green:#5d8a14;--green-tint:#e9f3d4;
  --high:#c02626;--high-tint:#fde8e8;--mid:#8a5a00;--mid-tint:#fdf1d6;
  --s1:#333b8e;--s2:#93c23d;--s3:#96b9de;--s4:#f59f0a;--s5:#8a94a8;--s6:#1f4775;--s7:#c4cde0;--s8:#d9534f;
  --hl:#ffe066;--hl-ink:#000;
  --font:"Inter",system-ui,-apple-system,"Segoe UI",sans-serif;
}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){
  --bg:#08111f;--surface:#0f1c31;--surface-2:#15253d;--ink:#eaf0f8;--ink-soft:#9fb0c6;--line:#263a58;
  --brand:#96b9de;--brand-tint:#1a2a4d;--link:#9db8ff;--green:#a8d14f;--green-tint:#1f2e12;
  --high:#ff8a84;--high-tint:#3a1a22;--mid:#f6c453;--mid-tint:#3a2e12;
  --s1:#6a74d8;--s4:#f6c453;--s8:#ff8a84;--s7:#3a4c6d;color-scheme:dark}}
:root[data-theme="dark"]{
  --bg:#08111f;--surface:#0f1c31;--surface-2:#15253d;--ink:#eaf0f8;--ink-soft:#9fb0c6;--line:#263a58;
  --brand:#96b9de;--brand-tint:#1a2a4d;--link:#9db8ff;--green:#a8d14f;--green-tint:#1f2e12;
  --high:#ff8a84;--high-tint:#3a1a22;--mid:#f6c453;--mid-tint:#3a2e12;
  --s1:#6a74d8;--s4:#f6c453;--s8:#ff8a84;--s7:#3a4c6d;color-scheme:dark}
*{box-sizing:border-box}
:root{--on:#fff;
  --st-new:#333b8e;--st-new-bg:#e6e8f6;--st-in-progress:#1f4775;--st-in-progress-bg:#dbe8f6;
  --st-review:#6b3fa0;--st-review-bg:#efe6f9;--st-to-install:#9a5b00;--st-to-install-bg:#fdecc8;
  --st-feedback:#0f766e;--st-feedback-bg:#d6f1ed;--st-closed:#4d7a0f;--st-closed-bg:#e4f1cb;
  --st-waiting:#b4420c;--st-waiting-bg:#ffe4d2}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--on:#08111f;
  --st-new:#9aa4ff;--st-new-bg:#1f2652;--st-in-progress:#8fc0ee;--st-in-progress-bg:#12304f;
  --st-review:#c9a6f5;--st-review-bg:#2f2049;--st-to-install:#f6c453;--st-to-install-bg:#3a2e12;
  --st-feedback:#5fd3c6;--st-feedback-bg:#0f3430;--st-closed:#a8d14f;--st-closed-bg:#1f2e12;
  --st-waiting:#ffa56b;--st-waiting-bg:#3d2412}}
:root[data-theme="dark"]{--on:#08111f;
  --st-new:#9aa4ff;--st-new-bg:#1f2652;--st-in-progress:#8fc0ee;--st-in-progress-bg:#12304f;
  --st-review:#c9a6f5;--st-review-bg:#2f2049;--st-to-install:#f6c453;--st-to-install-bg:#3a2e12;
  --st-feedback:#5fd3c6;--st-feedback-bg:#0f3430;--st-closed:#a8d14f;--st-closed-bg:#1f2e12;
  --st-waiting:#ffa56b;--st-waiting-bg:#3d2412}
.st-new{--c:var(--st-new);--cb:var(--st-new-bg)}.st-in-progress{--c:var(--st-in-progress);--cb:var(--st-in-progress-bg)}
.st-review{--c:var(--st-review);--cb:var(--st-review-bg)}.st-to-install{--c:var(--st-to-install);--cb:var(--st-to-install-bg)}
.st-feedback{--c:var(--st-feedback);--cb:var(--st-feedback-bg)}.st-closed{--c:var(--st-closed);--cb:var(--st-closed-bg)}
.st-waiting{--c:var(--st-waiting);--cb:var(--st-waiting-bg)}
.ic{width:1.05em;height:1.05em;flex:none;vertical-align:-.15em}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font);font-size:14px;line-height:1.5}
.wrap{max-width:1080px;margin:0 auto;padding-block:32px 48px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));display:flex;flex-direction:column;gap:28px}
h1,h2,h3,p{margin:0}
h1{font-size:1.6rem;line-height:2rem;font-weight:700;letter-spacing:-.01em;text-wrap:balance}
h2{font-size:1.05rem;font-weight:600;display:flex;align-items:center;gap:10px}
.eyebrow{font-size:.72rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--brand)}
.meta{color:var(--ink-soft);font-size:.85rem}
:focus-visible{outline:2px solid var(--link);outline-offset:2px}
header{display:flex;flex-direction:column;gap:6px}

.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.kpi{padding:16px 18px;display:flex;flex-direction:column;gap:2px;min-width:0;background:var(--surface);position:relative}
.kpi .kic{position:absolute;right:14px;top:14px;color:var(--ink-soft);opacity:.55}.kpi .kic .ic{width:22px;height:22px}
.kpi b{font-size:1.95rem;line-height:2.2rem;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.kpi span{font-size:.72rem;font-weight:500;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-soft)}
.kpi.high b{color:var(--high)}.kpi.done b{color:var(--green)}.kpi.zero b{color:var(--ink-soft)}

.panel{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:18px 20px;display:flex;flex-direction:column;gap:14px}
.panel-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline}
.bar{display:flex;height:14px;border-radius:4px;overflow:hidden;gap:2px}
.bar i{display:block;min-width:4px}
.legend{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:6px 24px;margin:0;padding:0;list-style:none}
.legend li{display:flex;align-items:center;gap:8px;font-size:.82rem;min-width:0}
.legend .sw{width:10px;height:10px;border-radius:2px;flex:none}
.legend .n{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums}

.toolbar{display:none;flex-direction:column;gap:12px}
.js .toolbar{display:flex}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.field{flex:1 1 280px;min-width:0;position:relative}
.field.small{flex:0 0 160px}
input[type=text]{width:100%;height:38px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--ink);padding:0 34px 0 12px;font:inherit}
.field.small input{padding-right:12px}
input::placeholder{color:var(--ink-soft)}
.field .x{position:absolute;right:4px;top:50%;transform:translateY(-50%);border:0;background:none;color:var(--ink-soft);cursor:pointer;font-size:18px;line-height:1;padding:4px 8px}
.field .x[hidden]{display:none}
.jmsg{flex-basis:100%;font-size:.8rem;color:var(--high)}.jmsg:empty{display:none}
.chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.chips .lab{font-size:.72rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-soft);width:96px;flex:none}
.chip{font:inherit;font-size:.8rem;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:6px;padding:4px 10px;cursor:pointer;display:inline-flex;gap:6px;align-items:center}
.chip em{font-style:normal;color:var(--ink-soft);font-variant-numeric:tabular-nums}
.chip:hover{background:var(--surface-2)}
.chip[aria-pressed="true"]{background:var(--brand);border-color:var(--brand);color:#fff}
.chip[aria-pressed="true"] em{color:#dfe3ff}
:root[data-theme="dark"] .chip[aria-pressed="true"]{color:#08111f}
:root[data-theme="dark"] .chip[aria-pressed="true"] em{color:#1a2a4d}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .chip[aria-pressed="true"]{color:#08111f}:root:not([data-theme="light"]) .chip[aria-pressed="true"] em{color:#1a2a4d}}
.linkbtn{font:inherit;font-size:.82rem;background:none;border:0;color:var(--link);text-decoration:underline;cursor:pointer;padding:0}
.linkbtn[hidden]{display:none}
.count{color:var(--ink-soft);font-size:.82rem;margin-right:auto}

section{display:flex;flex-direction:column;gap:12px}
section.fhide,.t.fhide{display:none}
.pill{font-size:.72rem;font-weight:600;border-radius:999px;padding:1px 9px;font-variant-numeric:tabular-nums}
.pill.high{background:var(--high-tint);color:var(--high)}
.pill.mid{background:var(--mid-tint);color:var(--mid)}
.pill.ok{background:var(--green-tint);color:var(--green)}
.pill.wait{background:var(--surface-2);color:var(--ink-soft)}
.list{background:var(--surface);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.cols,.t{display:grid;grid-template-columns:56px 76px 168px minmax(0,1fr) 150px 92px;gap:0 16px;padding:14px 20px;align-items:start}
.cols{background:var(--surface-2);font-size:.7rem;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--ink-soft);padding-block:10px}
.t{border-top:1px solid var(--line);scroll-margin-top:16px}
.t:hover{background:color-mix(in srgb,var(--surface-2) 55%,var(--surface))}
.id{font-weight:600;color:var(--link);font-variant-numeric:tabular-nums;text-decoration:none}
.id:hover{text-decoration:underline}
.area{justify-self:start;font-size:.72rem;font-weight:600;border-radius:4px;padding:1px 7px;background:var(--brand-tint);color:var(--brand)}
.area.none{background:transparent;color:var(--ink-soft)}
.title{font-weight:600;line-height:1.4;text-wrap:pretty}
.title .pill{margin-left:6px;vertical-align:1px;white-space:nowrap}
.desc{color:var(--ink-soft);margin-top:2px;max-width:68ch}
.who,.when{color:var(--ink-soft);font-size:.85rem;font-variant-numeric:tabular-nums}
.when.nd{opacity:.7}
.body{min-width:0;display:flex;flex-direction:column;gap:8px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em;background:var(--surface-2);padding:1px 5px;border-radius:4px}

details.more{align-self:stretch}
details.more>summary{cursor:pointer;list-style:none;display:inline-flex;gap:6px;align-items:center;font-size:.75rem;font-weight:600;color:var(--link);border:1px solid var(--line);border-radius:6px;padding:2px 10px}
details.more>summary::-webkit-details-marker{display:none}
details.more>summary::before{content:"+";font-weight:700}
details.more[open]>summary::before{content:"−"}
details.more>summary:hover{background:var(--surface-2)}
details.more[open]>summary{margin-bottom:10px}
.det{background:var(--surface-2);border-radius:8px;padding:12px 14px;font-size:.9rem}
.det p{margin:0 0 9px}.det p:last-child{margin-bottom:0}
.det ul{margin:0 0 9px;padding-left:18px}.det li{margin:2px 0}
.det .lbl{display:block;font-size:.68rem;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--ink-soft);margin:12px 0 5px}
.det .lbl:first-child{margin-top:0}
.det .tblwrap{overflow-x:auto;margin:0 0 10px}
.det table{border-collapse:collapse;background:var(--surface);border:1px solid var(--line);border-radius:6px}
.det th,.det td{text-align:left;padding:5px 10px;font-size:.82rem;white-space:nowrap;border-bottom:1px solid var(--line)}
.det tr:last-child td{border-bottom:0}
.det th{background:var(--surface-2);font-size:.68rem;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-soft)}
.det .num{text-align:right;font-variant-numeric:tabular-nums}
.det ul.rels{list-style:none;padding:0;margin:0}
.det ul.rels li{margin:3px 0}
.det a.rel{color:var(--link);text-decoration:none}
.det a.rel:hover{text-decoration:underline}
.det a.rel b,.det .rel-off b{font-variant-numeric:tabular-nums}
.det .rel-off{color:var(--ink-soft)}
.det .warn{color:var(--high);font-weight:600}.det .good{color:var(--green);font-weight:600}

.t.flash{animation:flash 2.2s ease-out}
.totop{position:fixed;right:16px;bottom:16px;width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--brand);color:#fff;font-size:1.3rem;line-height:1;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25);display:none;align-items:center;justify-content:center;z-index:50;padding:0}
.js .totop.show{display:flex}
.totop:hover{filter:brightness(1.1)}
:root[data-theme="dark"] .totop{color:#08111f}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .totop{color:#08111f}}
.slider{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.slider label{font-size:.85rem;font-weight:600}
.slider input[type=range]{flex:1;min-width:180px;max-width:360px;accent-color:var(--brand)}
.slider output{font-size:.85rem;font-weight:600;min-width:9em;font-variant-numeric:tabular-nums}
.wkbtn{font:inherit;font-size:.85rem;font-weight:600;border:1px solid var(--brand);background:var(--brand-tint);color:var(--brand);border-radius:6px;padding:5px 12px;cursor:pointer;display:inline-flex;gap:8px;align-items:center}
.wkbtn em{font-style:normal;font-variant-numeric:tabular-nums}
.wkbtn[aria-expanded="true"]{background:var(--brand);color:#fff}
.week{background:var(--surface);border:1px solid var(--brand);border-radius:12px;padding:18px 20px;display:flex;flex-direction:column;gap:16px}
.week[hidden]{display:none}
.week h2{margin:0;font-size:1.05rem}
.wk-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px}
.wk-col h3{margin:0 0 8px;font-size:.78rem;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-soft);display:flex;gap:8px;align-items:center}
.wk-col h3 .wk-sub{font-weight:500;letter-spacing:0;text-transform:none;font-size:.8rem}
.wk-col h3 b{font-size:1.1rem;color:var(--ink);letter-spacing:0}
.wk-col ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px}
.wk-col li{font-size:.86rem;line-height:1.4}
.wk-col li a{color:var(--link);font-weight:600;text-decoration:none}
.wk-col li a:hover{text-decoration:underline}
.wk-col li .wn{display:block;color:var(--ink-soft);font-size:.82rem;margin-top:2px}
.wk-col li .area{margin-left:4px}
.wk-empty{font-size:.84rem;color:var(--ink-soft)}
@keyframes flash{from{background:var(--mid-tint)}to{background:transparent}}
::highlight(srch){background:var(--hl);color:var(--hl-ink)}
.empty{padding:28px 20px;text-align:center;color:var(--ink-soft)}
#fempty{text-align:center;color:var(--ink-soft)}
footer{color:var(--ink-soft);font-size:.78rem;border-top:1px solid var(--line);padding-top:14px}

@media (max-width:720px){
  .cols{display:none}
  .t,.closed .t{grid-template-columns:auto auto 1fr;gap:8px 12px;padding:14px 16px}
  .t .stcell{flex-direction:row;flex-wrap:wrap}
  .t .body{grid-column:1/-1;grid-row:2}
  .t .who{grid-column:1/3;grid-row:3}
  .t .when{grid-column:3;grid-row:3;text-align:right}
  .t .when::before{content:attr(data-lbl) " "}
  .chips .lab{width:100%}
  .field.small{flex:1 1 100%}
  .count{margin-right:0;flex-basis:100%}
}
/* status pills, pipeline tiles, status chips */
.stp{display:inline-flex;align-items:center;gap:6px;font-size:.78rem;font-weight:700;line-height:1.2;padding:3px 11px 3px 8px;border-radius:999px;background:var(--cb);color:var(--c);border:1px solid color-mix(in srgb,var(--c) 35%,transparent);white-space:nowrap}
.stp .em{font-size:1rem;line-height:1}
.stcell{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
.panel.pipeline{gap:16px}
.flow{display:flex;gap:6px;align-items:stretch}
.flow .arrow{align-self:center;color:var(--ink-soft);flex:none;display:flex;opacity:.6}.flow .arrow .ic{width:18px;height:18px}
.tile{flex:1 1 0;min-width:0;font:inherit;text-align:left;cursor:pointer;background:var(--cb);color:var(--ink);border:2px solid transparent;border-radius:12px;padding:12px 14px;display:grid;grid-template-columns:auto 1fr;grid-template-areas:"i n" "l l" "h h";gap:2px 10px;align-items:center}
.tile{align-content:start}
.tile .ti{grid-area:i;width:36px;height:36px;border-radius:50%;background:var(--c);color:var(--on);display:flex;align-items:center;justify-content:center}.tile .ti .ic{width:19px;height:19px}
.tile b{grid-area:n;justify-self:end;font-size:1.9rem;line-height:1;font-weight:700;font-variant-numeric:tabular-nums;color:var(--c)}
.tile .tl{grid-area:l;margin-top:8px;font-weight:700;font-size:.86rem;line-height:1.25}
.tile .th{grid-area:h;font-size:.72rem;color:var(--ink-soft);line-height:1.3}
.tile:hover{border-color:color-mix(in srgb,var(--c) 50%,transparent)}
.tile[aria-pressed="true"]{border-color:var(--c);box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 25%,transparent)}
.tile.zero b{opacity:.4}
.pauserow{display:flex;gap:14px;align-items:center;flex-wrap:wrap;border-top:1px dashed var(--line);padding-top:14px}
.pauserow .tile{flex:0 0 auto;min-width:230px;grid-template-columns:auto 1fr auto;grid-template-areas:"i l n" "i h n";gap:0 12px}
.pauserow .tile .tl{margin-top:0}
.chip.st{border-left:4px solid var(--c);background:var(--cb)}
.chips .chip.st .em{font-size:.95rem;line-height:1}
.chips .chip.st[aria-pressed="true"]{background:var(--c);border-color:var(--c);color:var(--on)}
.chips .chip.st[aria-pressed="true"] em{color:var(--on);opacity:.85}
.chips .lab{display:inline-flex;gap:6px;align-items:center;width:118px}
.field .si{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--ink-soft);pointer-events:none;display:flex}
#fq{padding-left:34px}
.linkbtn{display:inline-flex;gap:5px;align-items:center}
.slider label{display:inline-flex;gap:6px;align-items:center}
@media (max-width:980px){.flow{display:grid;grid-template-columns:repeat(3,1fr)}.flow .arrow{display:none}}
@media (max-width:520px){.flow{grid-template-columns:repeat(2,1fr)}}
@media (prefers-reduced-motion:no-preference){.t,.chip,details.more>summary{transition:background .15s}}
@media print{.toolbar,.totop{display:none!important}.week{break-inside:avoid}.t.fhide,section.fhide{display:grid}details.more:not([open])>summary{display:none}}
`;

function rowMeta(r, sec) {
  const closed = secClosed(sec);
  // `status` / `waiting` come from `tk report-prepare`; a row without them is a new ticket
  const status = closed ? 'closed' : (META[r.status] && r.status !== 'waiting' ? r.status : 'new');
  const waiting = !closed && !!r.waiting;
  const area = (hasCol(sec, AREA_COLS) && r.cells && r.cells[0] ? String(r.cells[0]) : '')
    .split(/\s*[+,\/]\s*/).map(x => x.trim()).filter(x => x && x !== '—');
  const req = closed ? plain(r.requester || '') : (hasCol(sec, REQ_COLS) && r.tail && r.tail[0] ? plain(r.tail[0]) : '');
  return { status, waiting, area, req, closed };
}

let TITLES = new Map();
function relatedBlock(r) {
  const ids = (r.related || []).map(String);
  if (!ids.length) return '';
  const items = ids.map(id => TITLES.has(id)
    ? `<li><a class="rel" href="#t${esc(id)}"><b>#${esc(id)}</b> ${esc(TITLES.get(id))}</a></li>`
    : `<li><span class="rel-off"><b>#${esc(id)}</b> ${esc(T.relatedOff)}</span></li>`).join('');
  return `<span class="lbl">${esc(T.related)}</span><ul class="rels">${items}</ul>`;
}

let WEEK = null;
function weekSetup(d) {
  const w = d.weekly;
  if (!w || !w.to) return null;
  return { to: w.to, max: w.max || 30, notes: w.notes || {}, ignore: new Set((w.ignore || []).map(String)) };
}
function weekAttrs(r, sec) {
  if (!WEEK) return '';
  const closedSec = secClosed(sec);
  const note = WEEK.notes[String(r.id)] || r.desc || '';
  return ` data-cr="${esc(r.created || '')}" data-cl="${closedSec ? esc(r.closedOn || '') : ''}" data-up="${closedSec || WEEK.ignore.has(String(r.id)) ? '' : esc(r.updated || '')}" data-wt="${esc(plain(r.title))}" data-wn="${esc(plain(note))}"`;
}
function renderWeek() {
  if (!WEEK) return '';
  return `<section class="week" id="week" hidden aria-live="polite"><div class="panel-head"><h2 id="wkh"></h2><span class="meta">${esc(T.weekHint)}</span></div><div class="wk-cols" id="wkc"></div></section>`;
}

function renderRow(r, sec) {
  const m = rowMeta(r, sec);
  const areaTxt = (r.cells && r.cells[0]) ? plain(r.cells[0]) : '';
  const area = `<span class="area${areaTxt && areaTxt !== '—' ? '' : ' none'}">${areaTxt && areaTxt !== '—' ? esc(areaTxt) : '—'}</span>`;
  const badges = (r.badges || []).map(b => `<span class="pill ${esc(b.style || 'wait')}">${esc(b.text)}</span>`).join('');
  const stcell = `<div class="stcell">${stPill(m.status)}${m.waiting ? stPill('waiting') : ''}</div>`;
  const details = r.details
    ? `<details class="more"><summary>${esc(T.details)}</summary><div class="det">${r.details}${relatedBlock(r)}</div></details>` : '';
  const tail = r.tail || [];
  const who = `<span class="who">${m.closed ? esc(r.requester || '—') : rich(tail[0] || '—')}</span>`;
  const date = m.closed ? tail[0] : tail[1];
  const when = `<span class="when${date && date !== 'N/A' ? '' : ' nd'}" data-lbl="${esc(m.closed ? T.col.closedOn : T.col.openedOn)}">${date && date !== 'N/A' ? esc(plain(date)) : esc(T.nd)}</span>`;
  return `<div class="t" id="t${esc(r.id)}" data-stato="${m.status}" data-pausa="${m.waiting ? 1 : 0}" data-area="${esc(m.area.join('|'))}" data-req="${esc(m.req)}" ${weekAttrs(r, sec)}>
<a class="id" href="#t${esc(r.id)}">${esc(r.id)}</a>${area}${stcell}
<div class="body"><div><div class="title">${rich(r.title || '')}${badges ? ' ' + badges : ''}</div>${r.desc ? `<div class="desc">${rich(r.desc)}</div>` : ''}</div>${details}</div>
${who}${when}</div>`;
}

function renderSection(s) {
  const st = (s.pill && s.pill.style) || 'media';
  const cls = { alta: 'high', media: 'mid', ok: 'ok', wait: 'wait' }[st] || 'mid';
  const pill = s.pill ? `<span class="pill ${cls}">${esc(s.pill.text)}</span>` : '';
  const closed = secClosed(s);
  const C = T.col;
  const head = `<span>${esc(C.id)}</span><span>${esc(C.area)}</span><span>${esc(C.status)}</span><span>${esc(C.title)}</span><span>${esc(C.requester)}</span><span>${esc(closed ? C.closedOn : C.openedOn)}</span>`;
  const rows = (s.rows || []).map(r => renderRow(r, s)).join('\n');
  return `<section class="sec${closed ? ' closed' : ''}"><h2>${esc(s.title)} ${pill}</h2>
<div class="list"><div class="cols">${head}</div>
${rows || `<div class="empty">${esc(T.emptySection)}</div>`}</div></section>`;
}

function collect(d) {
  const stato = new Map(), area = new Map(), req = new Map();
  const add = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  let total = 0, pausa = 0;
  for (const s of d.sections || []) for (const r of s.rows || []) {
    const m = rowMeta(r, s); total++;
    add(stato, m.status); if (m.waiting) pausa++;
    m.area.forEach(a => add(area, a)); if (m.req) add(req, m.req);
  }
  return { stato, area, req, total, pausa };
}

// general counters only: the workflow counters live in the pipeline panel
function renderKpis(d) {
  return (d.cards || []).map(c => {
    const cls = c.style === 'alta' ? 'high' : c.style === 'ok' ? 'done' : (c.style === 'wait' || Number(c.n) === 0) ? 'zero' : '';
    const k = KPI_ICONS[c.l];
    return `<div class="kpi ${cls}" role="listitem">${k ? `<span class="kic">${ic(k[1])}</span>` : ''}<b>${esc(c.n)}</b><span>${k ? k[0] + ' ' : ''}${esc(c.l)}</span></div>`;
  }).join('');
}

function renderPipeline(c) {
  const tile = (m, n, label, hint, f) =>
    `<button type="button" class="tile st-${m.key}${n ? '' : ' zero'}" data-f="${f}" data-v="${f === 'stato' ? m.key : 1}" aria-pressed="false" title="${esc(T.tileTitle)}${esc(m.label)}"><span class="ti">${ic(m.icon)}</span><b>${n}</b><span class="tl"><span aria-hidden="true">${m.emoji}</span> ${esc(label)}</span><span class="th">${esc(hint)}</span></button>`;
  const flow = FLOW.map(f => tile(f, c.stato.get(f.key) || 0, f.label, f.hint, 'stato'))
    .join(`<span class="arrow" aria-hidden="true">${ic('chevron-right')}</span>`);
  const bar = FLOW.filter(f => c.stato.get(f.key))
    .map(f => `<i class="st-${f.key}" style="flex:${c.stato.get(f.key)};background:var(--c)" title="${esc(f.label)}: ${c.stato.get(f.key)}"></i>`).join('');
  return `<div class="panel pipeline">
<div class="panel-head"><h2>${ic('layers')} ${esc(T.pipelineTitle)}</h2><span class="meta">${esc(T.pipelineMeta(c.total))}</span></div>
<div class="flow" role="group" aria-label="${esc(T.flowAria)}">${flow}</div>
<div class="bar" role="img" aria-label="${esc(T.barAria(c.total))}">${bar}</div>
<div class="pauserow">${tile(PAUSE, c.pausa, PAUSE.label, PAUSE.hint, 'pausa')}<span class="meta">${PAUSE.emoji} ${T.pauseNote(esc(PAUSE.label))}</span></div>
</div>`;
}

function renderToolbar(d, c) {
  const all = [];
  for (const s of d.sections || []) for (const r of s.rows || []) all.push(r);
  const opts = all.sort((a, b) => Number(b.id) - Number(a.id))
    .map(r => `<option value="${esc(r.id)}">${esc(plain(r.title).slice(0, 90))}</option>`).join('');
  const byName = (a, b) => a[0].localeCompare(b[0], T.locale);
  const group = (label, key, icon, entries) => entries.length < 2 ? '' :
    `<div class="chips" data-key="${key}"><span class="lab">${ic(icon)} ${label}</span>` +
    entries.map(([k, n]) => `<button type="button" class="chip" aria-pressed="false" data-f="${key}" data-v="${esc(k)}">${esc(k)} <em>${n}</em></button>`).join('') + '</div>';
  const chip = (m, n, f) => `<button type="button" class="chip st st-${m.key}" aria-pressed="false" data-f="${f}" data-v="${f === 'stato' ? m.key : 1}"><span class="em" aria-hidden="true">${m.emoji}</span> ${esc(m.label)} <em>${n}</em></button>`;
  const stato = `<div class="chips" data-key="stato"><span class="lab">${ic('list-filter')} ${esc(T.col.status)}</span>` +
    FLOW.filter(f => c.stato.get(f.key)).map(f => chip(f, c.stato.get(f.key), 'stato')).join('') +
    (c.pausa ? chip(PAUSE, c.pausa, 'pausa') : '') + '</div>';
  return `<div class="toolbar" role="search">
<div class="row">
<div class="field"><span class="si">${ic('search')}</span><input id="fq" type="text" autocomplete="off" spellcheck="false" placeholder="${esc(T.searchPlaceholder)}" aria-label="${esc(T.searchAria)}"><button type="button" class="x" id="fqclear" aria-label="${esc(T.clearAria)}" hidden>&times;</button></div>
<div class="field small"><input id="fjump" type="text" inputmode="numeric" list="tids" autocomplete="off" placeholder="${esc(T.jumpPlaceholder)}" aria-label="${esc(T.jumpAria)}"></div>
<datalist id="tids">${opts}</datalist><div class="jmsg" id="jmsg" role="status"></div>
</div>
${WEEK ? `<div class="row slider"><label for="fdays">${ic('calendar-clock')} ${esc(T.activity)}</label><input type="range" id="fdays" min="0" max="${WEEK.max}" step="1" value="0" data-to="${esc(WEEK.to)}" aria-describedby="fdaysout"><output id="fdaysout" for="fdays">${esc(T.allTickets)}</output></div>` : ''}
${stato}
${group(esc(T.col.area), 'area', 'tag', [...c.area].sort(byName))}
${group(esc(T.col.requester), 'req', 'user', [...c.req].sort((a, b) => b[1] - a[1] || byName(a, b)))}
<div class="row"><span class="count" id="fcount" aria-live="polite">${c.total} ${esc(T.ticketsNoun)}</span>
<button class="linkbtn" id="fopen" type="button">${ic('chevrons-up-down')} ${esc(T.expandAll)}</button>
<button class="linkbtn" id="fclose" type="button">${ic('chevrons-down-up')} ${esc(T.collapseAll)}</button>
<button class="linkbtn" id="freset" type="button" hidden>${ic('rotate-ccw')} ${esc(T.resetFilters)}</button></div>
</div>`;
}

// Client-side script. Strings come from the dictionary through jsq(), so the output for a given
// language is a plain static script.
const makeJS = () => `
(function(){
  document.documentElement.classList.add('js');
  var sel={stato:[],area:[],req:[],pausa:[]}, fd=document.getElementById('fdays'), fdo=document.getElementById('fdaysout'), wp=document.getElementById('week'), days=0, rows=[].slice.call(document.querySelectorAll('.t[data-stato]')),
      secs=[].slice.call(document.querySelectorAll('section.sec')), cnt=document.getElementById('fcount'),
      rst=document.getElementById('freset'), q=document.getElementById('fq'), qx=document.getElementById('fqclear'),
      jump=document.getElementById('fjump'), jmsg=document.getElementById('jmsg'), empty=document.getElementById('fempty'),
      terms=[], saved=null,
      hl=(window.CSS&&CSS.highlights&&window.Highlight)?new Highlight():null;
  if(hl) CSS.highlights.set('srch',hl);
  function has(a,v){return a.indexOf(v)>=0}
  function fold(s){var o='',i,c,b;for(i=0;i<s.length;i++){c=s.charAt(i);b=c.normalize('NFD').charAt(0).toLowerCase();o+=(b.length===1?b:c);}return o}
  rows.forEach(function(tr){tr._d=tr.querySelector('details.more');tr._t=fold(tr.textContent);tr._dt=tr._d?fold(tr._d.textContent):'';});
  function paint(){
    if(!hl) return; hl.clear(); if(!terms.length) return;
    rows.forEach(function(tr){
      if(tr.classList.contains('fhide')) return;
      var w=document.createTreeWalker(tr,NodeFilter.SHOW_TEXT,null),n;
      while((n=w.nextNode())){
        var t=fold(n.nodeValue);
        terms.forEach(function(term){
          var i=t.indexOf(term),r;
          while(i>=0){r=document.createRange();r.setStart(n,i);r.setEnd(n,i+term.length);hl.add(r);i=t.indexOf(term,i+term.length);}
        });
      }
    });
  }
  function apply(){
    var shown=0,any=sel.stato.length||sel.area.length||sel.req.length||sel.pausa.length||days>0||terms.length;
    rows.forEach(function(tr){
      var a=tr.getAttribute('data-area').split('|'),ok=true;
      if(sel.stato.length&&!has(sel.stato,tr.getAttribute('data-stato'))) ok=false;
      if(ok&&sel.pausa.length&&tr.getAttribute('data-pausa')!=='1') ok=false;
      if(ok&&sel.req.length&&!has(sel.req,tr.getAttribute('data-req'))) ok=false;
      if(ok&&sel.area.length&&!sel.area.some(function(x){return has(a,x)})) ok=false;
      if(ok&&days>0&&!acts(tr).length) ok=false;
      if(ok&&terms.length&&!terms.every(function(t){return tr._t.indexOf(t)>=0})) ok=false;
      tr.classList.toggle('fhide',!ok); if(ok) shown++;
      if(tr._d&&terms.length) tr._d.open=ok&&terms.some(function(t){return tr._dt.indexOf(t)>=0});
    });
    secs.forEach(function(s){
      var n=s.querySelectorAll('.t[data-stato]:not(.fhide)').length,p=s.querySelector('h2 .pill');
      s.classList.toggle('fhide',n===0);
      if(p){if(!p.hasAttribute('data-orig')) p.setAttribute('data-orig',p.textContent);p.textContent=any?n:p.getAttribute('data-orig');}
    });
    cnt.textContent=any?shown+${jsq(T.of)}+rows.length+${jsq(' ' + T.ticketsNoun)}:rows.length+${jsq(' ' + T.ticketsNoun)};
    rst.hidden=!any; empty.hidden=shown>0; qx.hidden=!q.value; paint();
  }
  function setTerms(v){
    var nt=fold(v).split(' ').filter(Boolean);
    if(nt.length&&!terms.length) saved=rows.map(function(tr){return tr._d?tr._d.open:false});
    if(!nt.length&&terms.length&&saved){rows.forEach(function(tr,i){if(tr._d) tr._d.open=saved[i];});saved=null;}
    terms=nt; apply();
  }
  function resetAll(){
    sel={stato:[],area:[],req:[],pausa:[]}; if(fd){fd.value=0;days=0;weekUI();}
    [].slice.call(document.querySelectorAll('[data-f]')).forEach(function(b){b.setAttribute('aria-pressed','false')});
    q.value=''; setTerms('');
  }
  document.addEventListener('click',function(e){
    var b=e.target.closest('[data-f]'); if(!b) return;
    var k=b.getAttribute('data-f'),v=b.getAttribute('data-v'),i=sel[k].indexOf(v);
    if(i>=0) sel[k].splice(i,1); else sel[k].push(v);
    [].slice.call(document.querySelectorAll('[data-f="'+k+'"]')).forEach(function(x){if(x.getAttribute('data-v')===v) x.setAttribute('aria-pressed',i<0);});
    apply();
  });
  rst.addEventListener('click',resetAll);
  q.addEventListener('input',function(){setTerms(q.value)});
  q.addEventListener('keydown',function(e){if(e.key==='Escape'){q.value='';setTerms('');}});
  qx.addEventListener('click',function(){q.value='';setTerms('');q.focus();});
  document.addEventListener('keydown',function(e){
    var t=e.target&&e.target.tagName;
    if(e.key==='/'&&t!=='INPUT'&&t!=='TEXTAREA'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();q.focus();q.select();}
  });
  function setAll(o){rows.forEach(function(tr){if(tr._d&&!tr.classList.contains('fhide')) tr._d.open=o;});}
  document.getElementById('fopen').addEventListener('click',function(){setAll(true)});
  document.getElementById('fclose').addEventListener('click',function(){setAll(false)});
  function go(v){
    v=String(v).replace(/[^0-9]/g,''); jmsg.textContent=''; if(!v) return;
    var tr=document.getElementById('t'+v);
    if(!tr){jmsg.textContent=${jsq(T.notInReport[0])}+v+${jsq(T.notInReport[1])};return;}
    if(tr.classList.contains('fhide')) resetAll();
    if(tr._d) tr._d.open=true;
    var calm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    tr.scrollIntoView({block:'center',behavior:calm?'auto':'smooth'});
    tr.classList.remove('flash'); void tr.offsetWidth; tr.classList.add('flash');
    if(history.replaceState) history.replaceState(null,'','#t'+v);
  }
  jump.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();go(jump.value);}});
  jump.addEventListener('change',function(){go(jump.value)});
  jump.addEventListener('input',function(){jmsg.textContent=''});
  jump.addEventListener('focus',function(){jump.select()});
  function fmt(i){return ${T.dateFmt === 'dmy' ? "i.slice(8,10)+'/'+i.slice(5,7)+'/'+i.slice(0,4)" : 'i'}}
  function acts(tr){
    if(!fd) return [];
    var to=fd.getAttribute('data-to'),from=new Date(new Date(to+'T00:00:00Z').getTime()-days*86400000).toISOString().slice(0,10),
        cr=tr.getAttribute('data-cr'),cl=tr.getAttribute('data-cl'),up=tr.getAttribute('data-up'),o=[];
    function inw(x){return x&&x>=from&&x<=to}
    if(inw(cr)) o.push('new'); if(inw(cl)) o.push('closed'); if(inw(up)&&!inw(cr)) o.push('mod');
    return o;
  }
  function esc(t){return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
  function weekUI(){
    if(!fd) return;
    var to=fd.getAttribute('data-to');
    fd.style.setProperty('--v',days);
    fdo.textContent=days>0?${jsq(T.lastPre)}+days+(days===1?${jsq(T.day)}:${jsq(T.days)}):${jsq(T.allTickets)};
    wp.hidden=days===0; if(days===0) return;
    var from=new Date(new Date(to+'T00:00:00Z').getTime()-days*86400000).toISOString().slice(0,10),
        g={new:[],mod:[],closed:[]};
    rows.forEach(function(tr){acts(tr).forEach(function(a){g[a].push(tr)})});
    document.getElementById('wkh').textContent=${jsq(T.rangeFrom)}+fmt(from)+${jsq(T.rangeTo)}+fmt(to)+' ('+days+(days===1?${jsq(T.day)}:${jsq(T.days)})+')';
    // a ticket opened and closed inside the window counts as new but is listed only under closed
    function col(l,k){
      var all=g[k].length,list=k==='new'?g[k].filter(function(tr){return acts(tr).indexOf('closed')<0}):g[k],
          h='<div class="wk-col"><h3><b>'+all+'</b> '+l+(list.length<all?'<span class="wk-sub">'+(list.length===0?${jsq(T.wkAllClosed)}:all-list.length===1?${jsq(T.wkOfWhichClosedOne)}:${jsq(T.wkOfWhichClosed[0])}+(all-list.length)+${jsq(T.wkOfWhichClosed[1])})+'</span>':'')+'</h3>';
      if(!list.length) return h+(all?'</div>':'<p class="wk-empty">${jsq(T.wkNone).slice(1, -1)}</p></div>');
      return h+'<ul>'+list.map(function(tr){var id=tr.id.slice(1),a=tr.querySelector('.area');
        return '<li><a href="#t'+id+'">#'+id+'</a> '+esc(tr.getAttribute('data-wt'))+(a&&!a.classList.contains('none')?'<span class="area">'+esc(a.textContent)+'</span>':'')+'<span class="wn">'+esc(tr.getAttribute('data-wn'))+'</span></li>'}).join('')+'</ul></div>';
    }
    document.getElementById('wkc').innerHTML=col(${jsq(T.wkNew)},'new')+col(${jsq(T.wkMod)},'mod')+col(${jsq(T.wkClosed)},'closed');
  }
  if(fd) fd.addEventListener('input',function(){days=+fd.value;weekUI();apply();});
  var tt=document.getElementById('totop');
  function ttShow(){tt.classList.toggle('show',(window.pageYOffset||document.documentElement.scrollTop)>80)}
  window.addEventListener('scroll',ttShow,{passive:true}); ttShow();
  tt.addEventListener('click',function(){var calm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;window.scrollTo({top:0,behavior:calm?'auto':'smooth'});});
  function fromHash(){var m=/^#t([0-9]+)$/.exec(location.hash);if(m){jump.value=m[1];go(m[1]);}}
  window.addEventListener('hashchange',fromHash); fromHash();
})();`;

function render(d, lang, cfg) {
  setup(lang, cfg);
  TITLES = new Map();
  WEEK = weekSetup(d);
  for (const s of d.sections || []) for (const r of s.rows || []) TITLES.set(String(r.id), plain(r.title));
  const c = collect(d);
  const [eyebrow, h1] = String(d.title || '').includes(' — ')
    ? String(d.title).split(' — ') : ['', d.title];
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(d.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<header>
  ${eyebrow ? `<span class="eyebrow">${esc(eyebrow)}</span>` : ''}
  <h1>${esc(h1)}</h1>
  <p class="meta">${rich(d.subtitle)}</p>
  ${d.hint ? `<p class="meta">${rich(d.hint)}</p>` : ''}
</header>

<div class="kpis" role="list" aria-label="${esc(T.kpiAria)}">${renderKpis(d)}</div>
${renderPipeline(c)}
${renderToolbar(d, c)}
${renderWeek()}
<p id="fempty" hidden>${esc(T.noMatch)}</p>
${(d.sections || []).map(renderSection).join('\n')}
${d.footer ? `<footer>${rich(d.footer)}</footer>` : ''}
</div>
<button type="button" class="totop" id="totop" aria-label="${esc(T.toTopAria)}" title="${esc(T.toTopTitle)}">&#8593;</button>
<script>${makeJS()}</script>
</body>
</html>
`;
}

// ---------------------------------------------------------------- main

function main() {
  const argv = process.argv.slice(2), flags = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' || argv[i] === '--lang') flags[argv[i].slice(2)] = argv[++i];
    else pos.push(argv[i]);
  }
  const src = pos[0] ? fs.readFileSync(pos[0], 'utf8') : fs.readFileSync(0, 'utf8');
  let data;
  try { data = JSON.parse(src); }
  catch (e) { process.stderr.write('render-report: invalid JSON — ' + e.message + '\n'); process.exit(1); }

  let cfg = {};
  const cfgFile = findConfig(pos[0] ? [path.dirname(path.resolve(pos[0])), process.cwd()] : [process.cwd()], flags.root);
  if (cfgFile) {
    try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); }
    catch (e) { process.stderr.write('render-report: invalid _config.json — ' + e.message + '\n'); process.exit(1); }
  } else if (flags.root) {
    process.stderr.write('render-report: no _config.json under ' + flags.root + '\n'); process.exit(1);
  }
  const lang = flags.lang || cfg.lang || data.lang || 'en';
  if (!known(lang)) process.stderr.write('render-report: no dictionary for lang "' + lang + '", using en (add one in report-i18n.js)\n');
  process.stdout.write(render(data, lang, cfg));
}

main();
