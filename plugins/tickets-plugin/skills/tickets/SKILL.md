---
name: tickets
description: "File-based ticket management — markdown tickets with YAML frontmatter in tickets/, closed ones in tickets/done/. Use when the user asks about tickets: open tickets, ticket status, create/close/link a ticket, ticket report or client status page, or refers to a ticket by number. A ticket is just a ticket, identified by a number; phase, kind and area are tags."
trigger: /tickets
---

# tickets

Lightweight ticket tracker made of plain markdown files, one per ticket, versionable
alongside the project it belongs to. Works in any repo, any client, any language.

**A ticket is just a ticket.** Its identity is a **plain number** — no prefix, no series,
no letter codes. There is no notion of "area", "subsystem", "kind" or "phase" in the
schema: all of that is `tags`, free strings the tooling never interprets. Per-project
vocabulary lives in `_config.json`, not in this skill.

When a project has historically used prefixed IDs (`POST-118`, `BUG-004`), the prefix was
always a phase or a category — migrate it to a tag and keep the number.

## Layout

```
<project>/tickets/
├── _config.json                 # per-project config (optional but recommended)
├── 163-<slug>.md                # open tickets (id zero-padded to idPad)
└── done/
    └── 162-<slug>.md            # closed
```

## Ticket file

```markdown
---
id: 163
title: Receipt 0160238810 — units confirmed but missing from stock
tags: [backend, bug]
priority: high
requester: Jane Roe
assignee: N/A
created: 2026-07-30
due: 2026-08-14
closed: N/A
status: in-progress
related: [152, 157]
---

# 163 — Receipt 0160238810: units confirmed but missing from stock

## Description
...free markdown: analysis, SQL, tables, timelines, to-do checklists...
```

**The schema is English; the prose is not.** Field names, vocabularies and CLI flags are
always English, whatever language the project speaks. Titles, bodies and report text are
written in the project's language — for an Italian client, an Italian body under an
English `title:` key is exactly right.

- `id` — a plain integer, unique across open and closed. `tk` allocates it as `max + 1`;
  never invent one. Filenames zero-pad it (`idPad`, default 3) so they sort numerically.
- `tags` — lowercase, `-` for spaces. Anything: `bug`, `backend`, `frontend`, `quote`.
- `priority` — from `priorities` in `_config.json`; **first entry is the most urgent**.
- `status` — from `statuses`; **first is the open state, last is the closed one**. Default workflow:
  `new` → `in-progress` → `review` → `to-install` → `feedback` → `closed`
  (new · being worked on · worked on, being reviewed · reviewed, ready to install · installed, awaiting
  the requester's feedback · closed). A project can use a different list in `_config.json`.
- `waiting` — optional flag, **not a status**: `waiting: true` = paused because information is missing,
  valid at any stage. Absent = not paused; never `N/A`, never on a closed ticket. Set with `tk wait <id>`
  (`--off` to resume) or `tk set <id> waiting=true|-`; `tk close` clears it.
- `created` / `closed` — ISO dates, or `N/A`. Unset values are the literal `N/A`, never empty.
- `due` — **target resolution date**, ISO or `N/A`. Optional: it is the one field a project
  may drop from `fields` in `_config.json`, and tickets written before it existed only
  raise a warning (`validate --fix` backfills `due: N/A`). Never invent one — set it only
  when the requester or the plan actually names a date. An open ticket past its `due` is
  **overdue**; closed tickets never are.
- `related` is **bidirectional** — always link both ways (`tk link` does it).
- The body heading for a new ticket comes from `bodySection` (default `Description`).

## The `tk` CLI

Always use it instead of hand-editing frontmatter or eyeballing `ls` for the next ID.

```bash
SK="${CLAUDE_PLUGIN_ROOT:-$HOME/.claude}/skills/tickets"   # plugin install, or standalone skill
TK="$SK/scripts/tk.js"

node $TK list                                  # open, sorted priority → date desc
node $TK list --tag backend,bug --json
node $TK list --done --since 2026-07-17
node $TK list --grep 'inbound' --all
node $TK list --overdue                        # open, past due
node $TK list --due-in 7 --sort due            # due within a week, nearest first
node $TK list --no-due                         # open with no target date
node $TK show 163
node $TK tags                                  # tag census with counts

node $TK new --title "..." --tags backend,bug --requester "Jane Roe" --priority high --due 2026-08-14
node $TK set 163 priority=medium status=review
node $TK wait 163                              # pause (info missing); --off resumes; list --waiting filters
node $TK due 163 2026-08-14                    # target date; `-` clears it, no arg shows it
node $TK tag 163 frontend                        # --remove to drop
node $TK link 163 157                          # both directions
node $TK close 163                             # stamps date, moves to done/
node $TK reopen 163

node $TK validate            # errors only, exit 1 if any
node $TK validate --warn     # + incomplete-data warnings
node $TK validate --fix      # normalize aliases/tags, reciprocate relations, fix filenames
node $TK stats
```

`tk` finds `tickets/` by walking up from the cwd; `--root <dir>` overrides.

## Workflows

### "quali sono i ticket aperti?"

`node $TK list`. Present as a bullet list in the user's language, priority high → low,
newest first within a priority. Flag any status that is neither the first nor the last
(e.g. `in-progress`, `review`) and any ticket with `waiting` explicitly. Do **not** dump the raw table.

Mention `due` only where it exists: flag **overdue** tickets first (`tk list --overdue`),
then anything due inside a week. Say nothing about tickets with `due: N/A` — no date is
not a late date.

**Refer to a ticket by its bare number** — `163`, or `#163` where a bare numeral would be
ambiguous. Never re-attach a phase or category prefix (`POST-163`): that information is a
tag, and repeating it in the identifier is exactly the coupling this schema removes.

### New ticket

Ask only for what is missing and cannot be inferred. Then `tk new`, then open the file
and write a real body — the CLI only scaffolds the frontmatter and a stub section titled
after `bodySection`. Keep the analysis (queries run, findings, a to-do checklist) inside the file:
the ticket is the record, the conversation is not.

### Due dates

`tk due <id> <YYYY-MM-DD>`, or `--due` on `tk new`. A `due` earlier than `created` is
refused; `tk due <id> -` clears it. When the user asks "cosa scade?" / "what's late?",
use `tk list --overdue` and `tk list --due-in N --sort due`, never a hand-scan of the
files. `tk stats` reports `overdue`, `due_next_7d` and `no_due`.

### Closing

`tk close <id>`. Before closing, make sure the body says **what was actually done** —
a closed ticket with no resolution note is worthless three months later.

### Report / client status page

The numbers are computed, the prose is written, the page is rendered — three steps.

1. **Data.** `node $TK report-data > data.json` — counts (including `overdue`, `due_next_7d` and
   `by_status`), the open list already sorted, the tickets closed inside the window, and each
   ticket's raw body with its `due` / `overdue` / `waiting` flags.
2. **Input.** Build a **render input JSON** (shape in `references/report-input.example.json`):
   one client-facing paragraph (`desc`) per ticket, from its body, plus — for each **open** ticket
   and the most recent closed ones — a `details` panel with the full analysis (trusted HTML:
   `<span class="lbl">`, `<p>`, `<ul>`, `<code>`, `<div class="tblwrap"><table>`; `class="num"`
   on numeric cells, `<span class="warn|good">`). **When a previous input exists, start from
   it**: copy the latest one, then update `subtitle`, `cards`, `weekly.to`, the new/closed rows and
   the counters in the pills — the prose already written is reused, not rewritten.
   Then let the tickets fill in the rest:
   ```bash
   node $TK report-prepare input.json > input.prepared.json
   ```
   It writes `related`, `created`, `closedOn`, `updated` (file mtime — run it on the machine where
   the tickets are edited, a fresh clone resets it), `requester` of closed rows, `status` and
   `waiting` on every row, drops badges that merely restate a status and removes workflow
   counters from `cards` (the pipeline panel shows them). Never write those by hand.
3. **Render.**
   ```bash
   node "$SK/scripts/render-report.js" input.prepared.json > report.html
   ```
   One HTML page (the only external resource is the Inter font from Google Fonts, with a system-font
   fallback): KPI strip, status pipeline whose tiles are filters, "on hold" tile for the
   `waiting` flag, status/area/requester chips, text search (also inside details), "go to ticket n°",
   recent-activity slider (`weekly` block), `+ Details` panel per row, deep links `#t<id>`.
   `weekly.ignore` lists tickets touched only for maintenance; `weekly.notes` the one-line summary
   per modified ticket (drop stale notes every report). `lang`, status labels and any UI string
   come from `_config.json` (see *Customizing language and labels*).

### Publishing the report

Default — **standard artifact**, no host or deploy script assumed:

- If the AI tool running the skill has an artifact/page publishing tool, publish `report.html`
  with it (e.g. publish_version / publish_files in Claude), following that tool's own page rules.
  **Re-publish to the same artifact** on every update so the shared link stays valid: after the
  first publish, write the artifact link in `report.url` in `_config.json` and republish to that
  artifact next time (nothing else remembers it between sessions).
- If there is no such tool, save the HTML to a file (`report.file` from `_config.json`, else
  `tickets/report/<name>.html`) and tell the user its absolute path. Do not invent a host.

Opt-in custom publishing — only when `_config.json` has `report.host`:

```bash
scp report.html <report.host>:<report.path>/<report.file>
ssh <report.host> chmod 644 <report.path>/<report.file>
```
**Always reuse the same filename** — the URL (`report.url`) was already shared. Preview first
under a hidden name if the page is live, and keep a dated backup of the previous file. Anything
beyond that (notification mail, commit routine, recipients) is the **project's own procedure**,
documented in the project's `CLAUDE.md` or `tickets/report/README.md` — never in this skill.

Client-facing rules for the prose:
- strip server paths, DB table/column names, internal links, agent/service names
- keep business identifiers: article codes, SSCC, delivery numbers, movement codes
- tickets whose `requester` is in `people.internal` are shown as `people.internalLabel`
  (`tk report-data` and `tk report-prepare` already do this substitution)
- state facts, not blame; no speculation about causes unless it's been confirmed
- the report has no due-date column: when a ticket has a `due`, say it in its `desc` ("target:
  2026-08-14") and mark overdue ones with a badge (`{ "text": "Overdue", "style": "alta" }`).
  Never present a missing date as a deadline of any kind.
- closed tickets: keep `details` only on the latest ~10 closed (rewritten as an outcome: report,
  findings, fix, what was not done); drop it from older ones to keep the file light

### Customizing language and labels

The report UI is **English by default**; `lang` in `_config.json` (or `--lang`) picks another
dictionary. Precedence: `--lang` > `_config.json` `lang` > input `lang` > `en`. Bundled: `en`, `it`.

When the user wants another language or different wording, do it in the project, not in the code:

- **Rename a status / change its hint:** `"statusLabels": { "feedback": "Installed" }`,
  `"statusHints": { "feedback": "waiting for the client" }`. Keys are the status names; `waiting`
  is the on-hold flag.
- **Change any other UI string:** `"reportStrings": { "col": { "requester": "Client" }, "details": "More" }`
  (same keys as `scripts/report-i18n.js`; objects merge, arrays and strings replace). Keys that are
  functions in the dictionary (`pauseNote`, `pipelineMeta`, `barAria`) take a string with a
  placeholder: `"pipelineMeta": "{n} tickets this period"`, `"pauseNote": "{label} is a flag"`.
- **A whole new language:** add a block to `DICTS` in `scripts/report-i18n.js` (copy `en`, translate,
  set `locale` and `dateFmt`), then set `lang` to its code. Unknown `lang` falls back to `en` with a warning.
- Column headers and card labels in an input JSON are recognised in any bundled language, so an
  input written for one language still renders in another.

### Migrating an existing project

The default workflow changed: `new → in-progress → review → to-install → feedback → closed`,
with **`waiting` as a flag** (`waiting: true`), not a status. There are no automatic aliases —
`tk validate` reports every old value as an error with the fix. To migrate:

1. Decide the mapping for each old status and note it down. Typical:

   | old | new |
   | --- | --- |
   | `open` | `new` |
   | `in-progress` | `in-progress` |
   | `waiting` | the real stage (usually `in-progress`, or `new`) **plus** `waiting: true` |
   | `closed` | `closed` |

   A project that keeps its own `statuses` list in `_config.json` keeps working with `tk`, **but the
   report pipeline only knows the default stages** (`new … feedback`, plus `closed`): any other open
   status is drawn as `new`, and `tk report-prepare` warns about each such ticket. Either adopt the
   default workflow or accept that the pipeline does not reflect the custom stages.
2. Back up / commit first, then rewrite the tickets. For each open ticket:
   `node $TK set <id> status=<new status>`, and for formerly-waiting ones `node $TK wait <id>`.
   Bulk: `node $TK list --status open --json` to get the ids, then loop `tk set`.
   Closed tickets already have `status: closed` — leave them.
3. `node $TK validate` until it reports 0 errors (`--fix` repairs aliases, tags, filenames and
   reciprocal links, **not** statuses).
4. Reports: keep the old input JSONs; `tk report-prepare` rewrites `status`/`waiting`. If the old
   report had cards or badges for the old statuses, `report-prepare` drops them. Set `lang` in
   `_config.json` if the report must stay in a language other than English.

## Config

`<project>/tickets/_config.json`, copied from `references/config.example.json`. Every
field is optional. What it controls:

| key | effect |
| --- | --- |
| `name`, `title` | report headings |
| `lang` | report UI language (`en` default, `it` bundled; see *Customizing language and labels*) |
| `statusLabels`, `statusHints` | rename a status / change its hint in the report (`waiting` = on-hold flag) |
| `reportStrings` | override any other report UI string (same keys as `scripts/report-i18n.js`) |
| `idPad` | zero-padding width for filenames (default 3) |
| `priorities` | vocabulary **and sort order** (first = most urgent) |
| `statuses` | allowed `status` values (first = open, last = closed); default `new, in-progress, review, to-install, feedback, closed` |
| `fields` | frontmatter schema; drop `due` from it to stop tracking due dates |
| `bodySection` | heading of the stub section in a new ticket body |
| `knownTags` | typo guard; empty = anything allowed |
| `tagLabels` | display names for tags in the report |
| `people.internal` / `internalLabel` | who gets anonymized in client reports |
| `people.aliases` | `"Jane" → "Jane Roe"`, applied by `new`/`set`/`validate --fix` |
| `report.file`, `report.windowDays` | output filename, recent-closed window in days |
| `report.host`, `report.path`, `report.url` | **opt-in** custom publishing by scp; absent = standard artifact / file |
| `report.legacyBadges` | extra badge texts `report-prepare` drops because they only restate a status |

## Bootstrapping a new project

```bash
mkdir -p tickets/done
cp "$SK/references/config.example.json" tickets/_config.json
$EDITOR tickets/_config.json
```

Then add to the project's `CLAUDE.md` only what is genuinely project-specific: the
public report URL and any convention the config can't express. Everything else is here.

## Rules

- Never hand-write an ID — `tk new` / `tk next-id` allocate it.
- Never write a prefixed ID (`POST-163`) anywhere, in files or in replies. Numbers only.
- Never edit frontmatter by hand when a `tk` command exists for it.
- Run `tk validate` after any bulk change.
- Closed tickets live in `done/`; the closed `status` and the directory must agree.
- Never delete a ticket. Close it, or fix it.
- Never guess a `due` date. Unknown means `N/A`.
