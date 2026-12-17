#!/usr/bin/env node
// Prints current Claude Code session info + ready-to-copy commands. Read-only.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const sessionId = process.env.CLAUDE_CODE_SESSION_ID || '';
const cwd = process.cwd();
const home = os.homedir();
const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');

function sh(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
}
const fmt = (n) => n.toLocaleString('en-US');
const tilde = (p) => (p.startsWith(home) ? '~' + p.slice(home.length) : p);
const q = (p) => (/^[\w@%+=:,./~-]+$/.test(p) ? p : `'${p.replace(/'/g, `'\\''`)}'`);

// --- locate transcript -----------------------------------------------------
function findTranscript() {
  if (!sessionId) return '';
  const projects = path.join(configDir, 'projects');
  const direct = path.join(projects, cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`);
  if (fs.existsSync(direct)) return direct;
  try {
    for (const d of fs.readdirSync(projects)) {
      const p = path.join(projects, d, `${sessionId}.jsonl`);
      if (fs.existsSync(p)) return p;
    }
  } catch { /* no projects dir */ }
  return '';
}

const transcript = findTranscript();
const warnings = [];
if (!sessionId) warnings.push('CLAUDE_CODE_SESSION_ID not set: not running inside a Claude Code session?');
else if (!transcript) warnings.push('Transcript not found yet (session not persisted, or --no-session-persistence).');

// --- parse transcript ------------------------------------------------------
const t = {
  title: '', name: '', model: '', permissionMode: '', started: null, last: null,
  userMsgs: 0, assistantMsgs: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0,
  ctx: 0, forkedFrom: '', cwdInFile: '',
};
let size = 0;
if (transcript) {
  size = fs.statSync(transcript).size;
  for (const line of fs.readFileSync(transcript, 'utf8').split('\n')) {
    if (!line) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.timestamp) {
      const ts = Date.parse(o.timestamp);
      if (!Number.isNaN(ts)) { t.started = t.started ?? ts; t.last = ts; }
    }
    if (o.cwd && !t.cwdInFile) t.cwdInFile = o.cwd;
    if (o.forkedFrom && !t.forkedFrom) t.forkedFrom = o.forkedFrom.sessionId || String(o.forkedFrom);
    switch (o.type) {
      case 'ai-title': t.title = o.aiTitle || o.title || t.title; break;
      case 'custom-title': t.name = o.customTitle || o.title || t.name; break;
      case 'permission-mode': t.permissionMode = o.permissionMode || t.permissionMode; break;
      case 'user':
        if (!o.isSidechain && !o.isMeta && o.message && o.message.role === 'user') t.userMsgs++;
        break;
      case 'assistant': {
        if (o.isSidechain || !o.message) break;
        t.assistantMsgs++;
        if (o.message.model && o.message.model !== '<synthetic>') t.model = o.message.model;
        const u = o.message.usage;
        if (u) {
          t.input += u.input_tokens || 0;
          t.output += u.output_tokens || 0;
          t.cacheRead += u.cache_read_input_tokens || 0;
          t.cacheWrite += u.cache_creation_input_tokens || 0;
          t.ctx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
        }
        break;
      }
      default:
    }
  }
}

// --- environment -----------------------------------------------------------
const version = (process.env.CLAUDE_CODE_EXECPATH || '').match(/versions\/([\d.]+)/)?.[1]
  || (process.env.AI_AGENT || '').match(/_(\d+-\d+-\d+)_/)?.[1]?.replace(/-/g, '.') || '';
const gitRoot = sh('git', ['rev-parse', '--show-toplevel']);
const branch = gitRoot ? sh('git', ['rev-parse', '--abbrev-ref', 'HEAD']) : '';
const isWorktree = gitRoot && sh('git', ['rev-parse', '--path-format=absolute', '--git-dir']) !== sh('git', ['rev-parse', '--path-format=absolute', '--git-common-dir']);
let gitDiff = '';
if (gitRoot) {
  const stat = sh('git', ['diff', '--shortstat']);
  const ins = (stat.match(/(\d+) insertion/) || [])[1] || '0';
  const del = (stat.match(/(\d+) deletion/) || [])[1] || '0';
  let staged = 0, unstaged = 0, untracked = 0;
  for (const l of sh('git', ['status', '--porcelain']).split('\n')) {
    if (!l) continue;
    if (l.startsWith('??')) { untracked++; continue; }
    if (l[0] !== ' ') staged++;
    if (l[1] !== ' ') unstaged++;
  }
  const parts = [];
  if (ins !== '0' || del !== '0') parts.push(`+${ins}-${del}`);
  if (staged) parts.push(`●${staged}`);
  if (unstaged) parts.push(`~${unstaged}`);
  if (untracked) parts.push(`?${untracked}`);
  gitDiff = parts.join(' ');
}
const bridge = process.env.CLAUDE_CODE_BRIDGE_SESSION_ID || '';
const effort = process.env.CLAUDE_EFFORT || '';

// --- output ----------------------------------------------------------------
const out = [];
const row = (k, v) => v && out.push(`| ${k} | ${v} |`);
const id = sessionId || '<session-id>';
const dir = q(t.cwdInFile || cwd);

// one-line summary, same spirit as a status line; colour dots work in any renderer
const shortModel = (() => {
  const m = t.model.replace(/^claude-/, '').replace(/-\d{8}$/, '').match(/^([a-z]+)-(\d+(?:-\d+)*)/);
  return m ? `${m[1]}-${m[2].replace(/-/g, '.')}` : t.model;
})();
const fmtK = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n));
const ctxMax = t.ctx > 200000 ? 1000000 : 200000; // window size is not in the transcript: assume 200k, 1M once exceeded
const ctxPct = Math.round((t.ctx / ctxMax) * 100);
const dot = ctxPct < 50 ? '🟢' : ctxPct < 80 ? '🟡' : '🔴';
const bar = '█'.repeat(Math.min(10, Math.round(ctxPct / 10))).padEnd(10, '░');
const sep = '  ·  ';
const line1 = [
  t.name || t.title ? `📝 ${t.name || t.title}` : '',
  t.ctx ? `${dot} CTX ${ctxPct}% ${bar} ${fmtK(t.ctx)}/${fmtK(ctxMax)}` : '',
].filter(Boolean).join(sep);
const line2 = [
  shortModel && `🤖 ${shortModel}`,
  effort && `🧠 ${effort}`,
  `📁 ${path.basename(cwd)}`,
  gitRoot && `⎇ ${branch}${isWorktree ? ' (wt)' : ''}${gitDiff ? ' ' + gitDiff : ''}`,
].filter(Boolean).join(sep);
out.push('```', ...[line1, line2].filter(Boolean), '```', '');

out.push('## ℹ️ Session', '', '| | |', '|---|---|');
row('ID', `\`${sessionId}\``);
row('Title', t.name || t.title);
row('Model', t.model && `\`${t.model}\``);
row('Effort', effort);
row('Permission mode', t.permissionMode);
row('Claude Code', version);
row('Directory', `\`${tilde(t.cwdInFile || cwd)}\``);
row('Git', gitRoot && `\`${branch}\`${isWorktree ? ' (worktree)' : ''}`);
row('Transcript', transcript && `\`${tilde(transcript)}\` (${(size / 1024).toFixed(0)} KB)`);
row('Forked from', t.forkedFrom && `\`${t.forkedFrom}\``);
row('Web session', bridge && `https://claude.ai/code/${bridge.replace(/^cse_/, 'session_')}`);
if (t.started) {
  const mins = Math.round(((t.last ?? t.started) - t.started) / 60000);
  row('Started', new Date(t.started).toLocaleString('it-IT'));
  row('Duration', mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`);
}
row('Messages', transcript && `${t.userMsgs} user / ${t.assistantMsgs} assistant`);
if (t.input + t.output + t.cacheRead + t.cacheWrite > 0) {
  row('Context (last request)', `~${fmt(t.ctx)} tokens`);
  row('Tokens total', `in ${fmt(t.input)} · out ${fmt(t.output)} · cache read ${fmt(t.cacheRead)} · cache write ${fmt(t.cacheWrite)}`);
}
for (const w of warnings) out.push('', `⚠️ ${w}`);

out.push('', '## 💻 Shell commands', '', '```bash',
  '# resume this exact session (from its project dir)',
  `cd ${dir} && claude --resume ${id}`,
  '',
  '# fork: new session ID, history copied, original untouched',
  `cd ${dir} && claude --resume ${id} --fork-session`,
  '',
  '# fork with a display name',
  `cd ${dir} && claude --resume ${id} --fork-session -n "<name>"`,
  '',
  '# resume in the background, then manage it',
  `cd ${dir} && claude --bg --resume ${id}`,
  'claude agents                 # list background sessions',
  'claude attach <id|name>       # reattach to one',
  'claude logs <id|name>         # recent terminal output',
  'claude stop <id>              # stop (conversation is kept)',
  '',
  '# most recent session in the current directory',
  'claude --continue',
  '',
  '# pick from a list / search by text or name',
  'claude --resume',
  'claude --resume "<search term>"',
  '',
  '# resume the session linked to a PR',
  'claude --from-pr <number|url>',
  '',
  '# resume in a fresh git worktree',
  `claude --resume ${id} --fork-session --worktree <name>`,
  '```');

out.push('', '## ⌨️ In-session commands', '',
  '| Command | Does |', '|---|---|',
  '| `/resume` | switch to another session |',
  '| `/rename <name>` | name this session (shows in `/resume`) |',
  '| `/context` | context window breakdown |',
  '| `/compact [focus]` | summarize history to free context |',
  '| `/cost` | usage and cost of this session |',
  '| `/rewind` | roll back conversation/code to a checkpoint |',
  '| `/export` | export the conversation |',
  '| `/clear` | start a fresh conversation |',
  '| `/model` · `/effort` | change model / reasoning effort |',
  '| `/permissions` | allow/deny rules |',
  '| `/mcp` · `/plugin` | MCP servers / plugins |',
  '| `/memory` | edit memory files |',
  '| `/doctor` | installation health check |');

console.log(out.join('\n'));
