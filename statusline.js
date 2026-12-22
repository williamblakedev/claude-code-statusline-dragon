#!/usr/bin/env node
// Claude Code status line. Reads the session JSON on stdin, prints two lines:
//   1: model · dir · git · session stats
//   2: context / 5h / 7d meters, with burn-rate forecasts for the rate limits, and prompt-cache state
// In narrow windows line 2 switches to a compact form, then both lines drop their least important parts.
// Set CLAUDE_STATUSLINE_DUMP=<path> to write the raw input JSON there for debugging.

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let d = {};
  try { d = JSON.parse(raw); } catch {}
  if (process.env.CLAUDE_STATUSLINE_DUMP) {
    try { fs.writeFileSync(process.env.CLAUDE_STATUSLINE_DUMP, raw); } catch {}
  }
  try { process.stdout.write(render(d)); } catch (e) { process.stdout.write('statusline error: ' + e.message); }
});

// ---------- styling ----------
// 24-bit colour throughout; palette is a soft pastel-on-dark set.
const esc = (code) => `\x1b[${code}m`;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const fg = ([r, g, b]) => (s) => `${esc(`38;2;${r};${g};${b}`)}${s}${esc(39)}`;
const c = (h) => fg(hex(h));
const bold = (s) => `${esc(1)}${s}${esc(22)}`;
const italic = (s) => `${esc(3)}${s}${esc(23)}`;

// Warm amber palette — matches ~/.claude/themes/amber.json.
const P = {
  text: '#e8e0d0', subtle: '#9a9284', faint: '#5c564c', track: '#2e2a24',
  amber: '#f2a93b', light: '#ffc966', gold: '#e8cf7a',
  sage: '#9cc47a', orange: '#e8834a', red: '#e5604d',
};

// Gradient: each character takes a colour from an amber→gold→bone band. It is
// deliberately still: redraws are too far apart to read as movement.
const SHIMMER = ['#f2a93b', '#ffc966', '#e8cf7a', '#e8e0d0', '#e8cf7a', '#ffc966', '#f2a93b'].map(hex);
function shimmer(text) {
  const chars = [...text];
  return chars.map((ch, i) => {
    const x = i / Math.max(chars.length, 8);
    const p = x * (SHIMMER.length - 1);
    const k = Math.floor(p), f = p - k;
    const a = SHIMMER[k], b = SHIMMER[Math.min(k + 1, SHIMMER.length - 1)];
    return fg(a.map((v, j) => Math.round(v + (b[j] - v) * f)))(ch);
  }).join('');
}

// Real lunar phase. Southern-hemisphere view: the lit side is mirrored, so the
// waxing glyphs are swapped for the waning ones.
function moon() {
  const synodic = 29.530588853;
  const age = (((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % synodic + synodic) % synodic;
  const north = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
  const south = ['🌑', '🌘', '🌗', '🌖', '🌕', '🌔', '🌓', '🌒'];
  return south[Math.round((age / synodic) * 8) % 8];
}
const dim = c(P.subtle);
const SEP = c(P.faint)(' ╱ ');
const color = {
  model: c(P.amber), session: c(P.gold), dir: c(P.light), branch: c(P.sage), dirty: c(P.orange),
  ahead: c(P.gold), add: c(P.sage), del: c(P.red), cost: c(P.gold), style: c(P.gold),
  ok: c(P.sage), warn: c(P.gold), hot: c(P.orange), crit: c(P.red),
};

// Continuous heat ramp: sage → gold → amber → orange → red.
const RAMP = [P.sage, P.gold, P.amber, P.orange, P.red].map(hex);
function rampAt(t) {
  const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(Math.floor(x), RAMP.length - 2);
  const f = x - i;
  return RAMP[i].map((v, k) => Math.round(v + (RAMP[i + 1][k] - v) * f));
}
const heat = (pct) => fg(rampAt(pct / 100));

// Rail meter: a dark groove with a gradient-lit fill. Each lit cell takes the
// ramp colour of its own position, so the bar shows how far into the red you are.
// A half-cell lands as a "╸" cap, leaving a crisp notch before the groove resumes.
function bar(pct, width = 10) {
  const p = Math.max(0, Math.min(100, pct));
  const halves = Math.round((p / 100) * width * 2);
  const full = Math.floor(halves / 2);
  const groove = c(P.track);
  let s = '';
  for (let i = 0; i < width; i++) {
    const tone = fg(rampAt((i + 0.5) / width));
    if (i < full) s += tone('━');
    else if (i === full && halves % 2) s += bold(tone('╸'));
    else s += groove('━');
  }
  return s;
}

// ---------- formatting helpers ----------
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : null);

function dur(ms) {
  if (ms == null || ms < 0) return '';
  const m = Math.floor(ms / 60000);
  if (m < 1) return `${Math.max(1, Math.round(ms / 1000))}s`;
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h${String(m % 60).padStart(2, '0')}m`;
  return `${Math.floor(h / 24)}d${h % 24}h`;
}

function tokens(n) {
  if (n == null) return '';
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(n);
}

const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function whenLabel(t) {
  const now = new Date();
  const d = new Date(t);
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return clock(t);
  const days = Math.round((new Date(d.toDateString()) - new Date(now.toDateString())) / 864e5);
  if (days === 1) return `tmrw ${clock(t)}`;
  return `${d.toLocaleDateString([], { weekday: 'short' })} ${clock(t)}`;
}

// resets_at may arrive as epoch seconds, epoch ms or an ISO string.
function toMs(v) {
  if (v == null) return null;
  const n = num(v);
  if (n != null) return n < 1e12 ? n * 1000 : n;
  const p = Date.parse(v);
  return isNaN(p) ? null : p;
}

function shortPath(p) {
  if (!p) return '';
  const home = os.homedir().replace(/\\/g, '/');
  let s = p.replace(/\\/g, '/');
  if (s.toLowerCase().startsWith(home.toLowerCase())) s = '~' + s.slice(home.length);
  const parts = s.split('/').filter(Boolean);
  if (parts.length > 3) s = (s.startsWith('/') ? '/' : '') + [parts[0], '…', ...parts.slice(-2)].join('/');
  return s;
}

// ---------- git (single spawn) ----------
// Cached for a few seconds: the status line now refreshes on a timer too.
function git(cwd) {
  if (!cwd) return null;
  const cacheFile = path.join(os.tmpdir(), 'claude-statusline-git-' + require('crypto').createHash('sha1').update(cwd.toLowerCase()).digest('hex') + '.json');
  try {
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (Date.now() - cached.at < 4000) return cached.g;
  } catch {}
  const g = gitUncached(cwd);
  try { fs.writeFileSync(cacheFile, JSON.stringify({ at: Date.now(), g })); } catch {}
  return g;
}

function gitUncached(cwd) {
  let out;
  try {
    out = execFileSync('git', ['--no-optional-locks', 'status', '--porcelain=v2', '--branch'], {
      cwd, encoding: 'utf8', timeout: 800, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
    });
  } catch { return null; }
  const g = { branch: '', ahead: 0, behind: 0, staged: 0, modified: 0, untracked: 0, conflicts: 0 };
  for (const line of out.split('\n')) {
    if (line.startsWith('# branch.head ')) g.branch = line.slice(14);
    else if (line.startsWith('# branch.oid ') && !g.oid) g.oid = line.slice(13, 20);
    else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+) -(\d+)/);
      if (m) { g.ahead = +m[1]; g.behind = +m[2]; }
    } else if (line.startsWith('1 ') || line.startsWith('2 ')) {
      const xy = line.slice(2, 4);
      if (xy[0] !== '.') g.staged++;
      if (xy[1] !== '.') g.modified++;
    } else if (line.startsWith('u ')) g.conflicts++;
    else if (line.startsWith('? ')) g.untracked++;
  }
  if (g.branch === '(detached)') g.branch = `@${g.oid || 'detached'}`;
  return g;
}

function gitSegment(g) {
  if (!g) return '';
  let s = color.branch(`⎇ ${g.branch}`);
  const marks = [];
  if (g.conflicts) marks.push(color.crit(`!${g.conflicts}`));
  if (g.staged) marks.push(color.ok(`+${g.staged}`));
  if (g.modified) marks.push(color.dirty(`~${g.modified}`));
  if (g.untracked) marks.push(dim(`?${g.untracked}`));
  if (g.ahead) marks.push(color.ahead(`↑${g.ahead}`));
  if (g.behind) marks.push(color.hot(`↓${g.behind}`));
  if (marks.length) s += ' ' + marks.join(' ');
  else s += ' ' + color.ok('✓');
  return s;
}

// ---------- rate-limit forecasting ----------
// Compares usage against how much of the window has elapsed. If the current
// average burn rate would exhaust the limit before the window resets, show when.
function limitSegment(label, rl, windowMs, compact) {
  if (!rl) return '';
  const used = num(rl.used_percentage);
  if (used == null) return '';
  const resetAt = toMs(rl.resets_at);
  let s = compact
    ? `${dim(label)} ${bold(heat(used)(`${Math.round(used)}%`))}`
    : `${dim(label)} ${bar(used, 8)} ${bold(heat(used)(`${Math.round(used)}%`.padStart(4)))}`;
  if (!resetAt) return s;

  const now = Date.now();
  const left = resetAt - now;
  const elapsed = windowMs - left;
  if (left <= 0) return s;

  // Reset countdown is always shown, whatever the forecast says.
  const timer = ' ' + (used >= 100 ? color.crit : dim)(compact ? `↻ ${dur(left)}` : `↻ resets in ${dur(left)}`);

  if (used >= 100) return s + timer;

  // Need a little history before a forecast means anything.
  if (elapsed > windowMs * 0.05 && used > 0) {
    const rate = used / elapsed; // % per ms
    const hitIn = (100 - used) / rate;
    if (hitIn < left) {
      const tone = hitIn < 30 * 60000 ? color.crit : color.hot;
      return s + timer + ' ' + tone(`⚠ empty ~${whenLabel(now + hitIn)}`);
    }
    // Pace: >1 means burning faster than an even spread across the window.
    const pace = used / ((elapsed / windowMs) * 100);
    if (pace > 1.15) s += ' ' + color.warn(`×${pace.toFixed(1)} pace`);
  }
  return s + timer;
}

// ---------- prompt cache and pull request ----------
// Warm: time until the cache expires. Cold: how much the next message has to re-cache,
// which is the moment /clear or /compact pays off.
function cacheSegment(pc) {
  if (!pc || pc.caching_observed === false) return '';
  const expires = toMs(pc.expires_at);
  const left = expires == null ? null : expires - Date.now();
  if (pc.warm && (left == null || left > 0)) {
    const tone = left != null && left < 5 * 60000 ? color.warn : color.ok;
    return dim('cache ') + tone(left == null ? 'warm' : `warm ${dur(left)}`);
  }
  if (pc.warm == null && expires == null) return '';
  const again = num(pc.recache_tokens_if_cold);
  return dim('cache ') + color.hot('cold') + (again ? dim(` ${tokens(again)} to reload`) : '');
}

function prSegment(pr) {
  if (!pr || !pr.number) return '';
  const id = `${pr.kind === 'mr' ? 'MR !' : 'PR #'}${pr.number}`;
  const states = {
    approved: [color.ok, '✓ approved'], changes_requested: [color.crit, '✗ changes'],
    pending: [color.warn, '● pending'], draft: [dim, '○ draft'],
  };
  const st = states[pr.review_state];
  return color.session(id) + (st ? ' ' + st[0](st[1]) : '');
}

// ---------- fitting to the window ----------
const WIDE = /[\u1100-\u115f\u26a1\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\u{1f000}-\u{3ffff}]/u;
function width(s) {
  let w = 0;
  for (const ch of s.replace(/\x1b\[[0-9;]*m/g, '')) w += WIDE.test(ch) ? 2 : 1;
  return w;
}
// parts: [priority, text]. Keeps parts from the highest priority down while they fit, in their
// original order. The top one always stays; max 0 keeps everything.
function fit(parts, max) {
  const all = parts.filter(([, t]) => t);
  let kept = [];
  for (const part of [...all].sort((x, y) => y[0] - x[0])) {
    const next = all.filter((x) => x === part || kept.includes(x));
    if (!max || !kept.length || width(next.map(([, t]) => t).join(SEP)) <= max) kept = next;
  }
  return kept.map(([, t]) => t).join(SEP);
}

// ---------- main ----------
function render(d) {
  const cwd = d.workspace?.current_dir || d.cwd || process.cwd();
  const projectDir = d.workspace?.project_dir;
  const columns = num(process.env.COLUMNS);
  const max = columns ? Math.max(20, columns - 4) : 0; // 0 = unknown, never trim

  // Line 1: identity + place + session
  const l1 = [];
  let model = bold(shimmer(d.model?.display_name || d.model?.id || 'Claude'));
  const effort = d.effort?.level || d.reasoning_effort || d.model?.effort;
  if (effort) model += dim(` ${effort}`);
  if (d.fast_mode) model += ' ' + color.warn('⚡fast');
  l1.push([10, model]);
  if (d.session_name) l1.push([3, color.session(italic(d.session_name))]);

  let place = color.dir(shortPath(cwd));
  if (projectDir && path.resolve(projectDir) !== path.resolve(cwd)) {
    place = dim(path.basename(projectDir) + ' ▸ ') + place;
  }
  l1.push([9, place]);

  const g = gitSegment(git(cwd));
  if (g) l1.push([8, g]);
  l1.push([7, prSegment(d.pr)]);

  const cost = d.cost || {};
  const stats = [];
  const usd = num(cost.total_cost_usd);
  if (usd != null && usd > 0) stats.push(color.cost(`$${usd < 10 ? usd.toFixed(2) : usd.toFixed(1)}`));
  const add = num(cost.total_lines_added), del = num(cost.total_lines_removed);
  if (add || del) stats.push(`${color.add(`+${add || 0}`)} ${color.del(`-${del || 0}`)}`);
  const wall = num(cost.total_duration_ms), api = num(cost.total_api_duration_ms);
  if (wall) stats.push(dim(`⏲ ${dur(wall)}`));
  if (stats.length) l1.push([4, stats.join(' ')]);

  if (d.output_style?.name && d.output_style.name !== 'default') l1.push([2, color.style(`✎ ${d.output_style.name}`)]);
  if (d.vim?.mode) l1.push([6, d.vim.mode === 'INSERT' ? color.ok('-- INSERT --') : color.warn('-- NORMAL --')]);
  if (d.agent?.name) l1.push([5, color.style(`agent:${d.agent.name}`)]);
  l1.push([1, `${moon()} ${dim(clock(Date.now()))}`]);

  // Line 2: meters, full size if they fit and compact otherwise
  let l2 = meters(d, false);
  if (max && width(l2.map(([, t]) => t).filter(Boolean).join(SEP)) > max) l2 = meters(d, true);
  const second = fit(l2, max);
  return fit(l1, max) + (second ? '\n' + second : '');
}

function meters(d, compact) {
  const l2 = [];
  const cw = d.context_window || {};
  let ctxPct = num(cw.used_percentage);
  const size = num(cw.context_window_size);
  const cu = cw.current_usage;
  const usedTok = cu
    ? (num(cu.input_tokens) || 0) + (num(cu.cache_creation_input_tokens) || 0) + (num(cu.cache_read_input_tokens) || 0)
    : null;
  if (ctxPct == null && usedTok != null && size) ctxPct = (usedTok / size) * 100;
  if (ctxPct != null) {
    let s = compact
      ? `${dim('ctx')} ${bold(heat(ctxPct)(`${Math.round(ctxPct)}%`))}`
      : `${dim('ctx')} ${bar(ctxPct)} ${bold(heat(ctxPct)(`${Math.round(ctxPct)}%`.padStart(4)))}`;
    if (!compact && usedTok != null && size) s += dim(` ${tokens(usedTok)}/${tokens(size)}`);
    if (ctxPct >= 80) s += ' ' + color.crit('/compact soon');
    l2.push([10, s]);
  } else if (d.exceeds_200k_tokens) {
    l2.push([10, color.crit('ctx >200k')]);
  }

  const rl = d.rate_limits || {};
  l2.push([9, limitSegment('5h', rl.five_hour, 5 * 3600e3, compact)]);
  l2.push([7, limitSegment('7d', rl.seven_day, 7 * 864e5, compact)]);
  l2.push([8, cacheSegment(d.prompt_cache)]);
  return l2;
}
