# tickets

A [Claude Code](https://claude.com/claude-code) skill that turns a folder of markdown files into
a working ticket tracker — versionable alongside the project it belongs to, in any repo, any
language.

A ticket is just a ticket. Its identity is a **plain number** — no prefix, no series, no letter
codes. Phase, kind and area are `tags`, free strings the tooling never interprets. Per-project
vocabulary (priorities, statuses, known tags, people, report target) lives in
`tickets/_config.json`.

## Layout

```
<project>/tickets/
├── _config.json       # per-project config (optional)
├── 163-<slug>.md      # open tickets
└── done/
    └── 162-<slug>.md  # closed tickets
```

Each ticket is YAML frontmatter (`id`, `title`, `tags`, `priority`, `requester`, `assignee`,
`created`, `due`, `closed`, `status`, `related`) followed by free markdown — analysis, SQL,
tables, timelines, checklists. The ticket file is the record; the conversation is not.

`due` is the target resolution date (ISO or `N/A`) — an open ticket past it is **overdue**.
It is the only optional field: drop it from `fields` in `_config.json` to stop tracking due
dates, and old tickets without it only warn (`validate --fix` backfills `due: N/A`).

## The `tk` CLI

```bash
SK="${CLAUDE_PLUGIN_ROOT:-$HOME/.claude}/skills/tickets"
TK="$SK/scripts/tk.js"

node $TK list                       # open, sorted priority → date desc
node $TK list --tag backend,bug --json
node $TK list --done --since 2026-07-17
node $TK list --overdue                       # open, past due
node $TK list --due-in 7 --sort due           # due within a week, nearest first
node $TK show 163
node $TK tags                       # tag census with counts

node $TK new --title "..." --tags backend,bug --requester "Jane Doe" --priority high
node $TK set 163 priority=medium status=review
node $TK wait 163                   # pause (info missing); --off resumes; list --waiting filters
node $TK due 163 2026-08-14         # target date; `-` clears it, no arg shows it
node $TK tag 163 frontend            # --remove to drop
node $TK link 163 157               # bidirectional
node $TK close 163                  # stamps date, moves to done/
node $TK reopen 163

node $TK validate [--warn|--fix]
node $TK stats
node $TK report-data                # JSON input for the report
node $TK report-prepare input.json  # fill related/dates/status/waiting into a report input
```

`tk` finds `tickets/` by walking up from the cwd; `--root <dir>` overrides.

## Reports

The numbers are computed, the prose is written, the page is rendered:

1. `node $TK report-data > data.json` — counts (`overdue`, `due_next_7d`, `by_status`), sorted open
   list, tickets closed in the window, each ticket's raw body and flags.
2. Build a render-input JSON (shape in `references/report-input.example.json`) with one
   client-facing paragraph per ticket and an optional expandable `details` analysis, then let the
   tickets fill in the rest: `node $TK report-prepare input.json > prepared.json`
   (related tickets, dates, `status`, `waiting`).
3. `node "$SK/scripts/render-report.js" prepared.json > report.html`

The output is a single HTML page (only external resource: the Inter font from Google Fonts, with a system-font fallback): status pipeline with clickable filters, an
on-hold tile for the `waiting` flag, chip filters, text search, recent-activity slider and a
`+ Details` panel per ticket. The UI is English by default; `lang`, `statusLabels`, `statusHints`
and `reportStrings` in `_config.json` change language and labels (more languages: `scripts/report-i18n.js`).

Publishing: by default the page is published as a standard artifact by the AI tool, or saved to a
file when none is available. Setting `report.host` / `report.path` / `report.url` in `_config.json`
opts in to scp publishing to your own host, always reusing the same filename.

Client-facing prose strips server paths, DB identifiers and internal service names, keeps business
identifiers (article codes, SSCC, delivery numbers), anonymizes internal requesters via
`people.internal`, and states facts without speculating about causes.

## Statuses

Default workflow: `new` → `in-progress` → `review` → `to-install` → `feedback` → `closed`.
`waiting` is **not** a status but a flag (`waiting: true`) valid at any stage: `tk wait <id>` pauses,
`--off` resumes, `tk list --waiting` filters, `tk close` clears it. Projects written for the old
`open / waiting` set: see "Migrating an existing project" in `SKILL.md`.

## Requirements

`node` on PATH. Nothing else — no dependencies, no install step. `scp`/`ssh` only if you opt in to publishing to your own host.

## Bootstrapping a project

```bash
mkdir -p tickets/done
cp "$SK/references/config.example.json" tickets/_config.json
$EDITOR tickets/_config.json
```

## License

`scripts/lucide-icons.json` contains icon paths extracted from [Lucide](https://lucide.dev) (ISC License).

MIT — see `LICENSE`.
