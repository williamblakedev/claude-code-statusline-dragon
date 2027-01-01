// What the dragon remembers and how it reads what Claude did. Pure.

import { type Breed, BREED_NAMES, type Face, type Guest, type Stage } from './art'
import type { Weather } from './scene'

/** Kept across sessions, under one key of `$.store`. */
export type Lair = { gold: number; pets: number; treats: number; flights: number }

export const EMPTY: Lair = { gold: 0, pets: 0, treats: 0, flights: 0 }

const HATCH_GOLD = 20
const GROWN_GOLD = 300
// A busy day earns one or two thousand.
const ELDER_GOLD = 5_000
const ANCIENT_GOLD = 50_000
/** Gold at which each treasure turns up in the hoard. */
const TREASURES_AT = [1_000, 2_500, 10_000, 25_000]

export const stageOf = (gold: number): Stage =>
  gold < HATCH_GOLD ? 'egg' : gold < GROWN_GOLD ? 'whelp' : gold < ELDER_GOLD ? 'wyrm' : gold < ANCIENT_GOLD ? 'elder' : 'ancient'
export const nextStageAt = (gold: number) => [HATCH_GOLD, GROWN_GOLD, ELDER_GOLD, ANCIENT_GOLD].find(at => gold < at)
/** 0 to 1, full when the dragon is ancient; each tenfold adds about as much height as the last. */
export const hoardOf = (gold: number) => Math.min(1, Math.log1p(gold / HATCH_GOLD) / Math.log1p(ANCIENT_GOLD / HATCH_GOLD))
export const treasuresOf = (gold: number) => TREASURES_AT.filter(at => gold >= at).length

/** What was stored, with anything missing or malformed read as 0. */
export function lairFrom(stored: unknown): Lair {
  const from = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>
  const count = (key: keyof Lair) => {
    const value = from[key]

    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
  }

  return { gold: count('gold'), pets: count('pets'), treats: count('treats'), flights: count('flights') }
}

export const add = (a: Lair, b: Lair): Lair => ({
  gold: a.gold + b.gold,
  pets: a.pets + b.pets,
  treats: a.treats + b.treats,
  flights: a.flights + b.flights,
})

const DEEDS = ['gold', 'commits', 'passes', 'fails', 'edits', 'searches', 'runs', 'webs', 'pushes', 'pets', 'treats'] as const
/** What one day brought. */
export type Tally = Record<(typeof DEEDS)[number], number>
export type Entry = { at: number; text: string }
/** The history the lair shows, under its own key of `$.store`. */
export type Chronicle = { days: Record<string, Tally>; entries: Entry[] }

export const BLANK: Chronicle = { days: {}, entries: [] }
const tallyFrom = (count: (deed: keyof Tally) => number) => Object.fromEntries(DEEDS.map(deed => [deed, count(deed)])) as Tally
export const NO_TALLY: Tally = tallyFrom(() => 0)
export const sum = (a: Tally, b: Partial<Tally>): Tally => tallyFrom(deed => a[deed] + (b[deed] ?? 0))
const KEPT_DAYS = 60
const KEPT_ENTRIES = 40

export const dayOf = (ms: number) => {
  const date = new Date(ms)

  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const counted = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)

/** What was stored, without whatever in it is malformed. */
export function chronicleFrom(stored: unknown): Chronicle {
  const from = isRecord(stored) ? stored : {}
  const days: Record<string, Tally> = {}
  for (const [day, tally] of Object.entries(isRecord(from.days) ? from.days : {})) {
    if (/^\d{4}-\d\d-\d\d$/.test(day) && isRecord(tally)) days[day] = tallyFrom(deed => counted(tally[deed]))
  }
  const entries = (Array.isArray(from.entries) ? from.entries : []).filter(
    (entry): entry is Entry => isRecord(entry) && typeof entry.at === 'number' && Number.isFinite(entry.at) && typeof entry.text === 'string',
  )

  return { days, entries }
}

/** Both histories in one, trimmed to what is kept. */
export function join(a: Chronicle, b: Chronicle): Chronicle {
  const days = { ...a.days }
  for (const [day, tally] of Object.entries(b.days)) {
    days[day] = sum(days[day] ?? NO_TALLY, tally)
  }

  return {
    days: Object.fromEntries(Object.entries(days).sort(([x], [y]) => (x < y ? -1 : 1)).slice(-KEPT_DAYS)),
    entries: [...a.entries, ...b.entries].sort((x, y) => x.at - y.at).slice(-KEPT_ENTRIES),
  }
}

export const noted = (at: number, tally: Partial<Tally>, texts: readonly string[] = []): Chronicle => ({
  days: { [dayOf(at)]: { ...NO_TALLY, ...tally } },
  entries: texts.map(text => ({ at, text })),
})
export const tallyOf = ({ days }: Chronicle, day: string): Tally => days[day] ?? NO_TALLY
export const tallyOn = (chronicle: Chronicle, at: number): Tally => tallyOf(chronicle, dayOf(at))

/** Days in a row that brought gold, up to `at`; a day not worked yet does not end it. */
export function streakOf(chronicle: Chronicle, at: number): number {
  const today = new Date(at)
  const isGolden = (back: number) => tallyOn(chronicle, new Date(today.getFullYear(), today.getMonth(), today.getDate() - back, 12).getTime()).gold > 0
  let back = isGolden(0) ? 0 : 1
  const from = back
  while (isGolden(back)) back++

  return back - from
}

const BARS = '▁▂▃▄▅▆▇█'
/** Gold earned on each of the last `count` days, as bars; a day without any is a dot. */
export function barsOf(chronicle: Chronicle, now: number, count: number): string {
  const today = new Date(now)
  const golds = Array.from({ length: count }, (_, i) => {
    // By calendar date at noon, so a change of clocks neither skips a day nor repeats one.
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - count + 1 + i, 12)

    return tallyOn(chronicle, day.getTime()).gold
  })
  const most = Math.max(1, ...golds)

  return golds.map(gold => (gold === 0 ? '·' : BARS[Math.ceil((gold / most) * BARS.length) - 1])).join('')
}

const NAMES = ['Ashgar', 'Brimtail', 'Cindral', 'Dravik', 'Emberlyn', 'Fafnyr', 'Glimmer', 'Hearthor', 'Ignara', 'Kaldrix', 'Morwyrm', 'Nyxara', 'Obrin', 'Pyrrha', 'Quillon', 'Rukhar', 'Skarn', 'Tindra', 'Umbrix', 'Vesper']
export const hash = (text: string) => [...text].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16777619) >>> 0, 2166136261)

/** One name for a folder however Windows or a shell spells it. */
export const projectOf = (root: string) => root.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
export const isBreed = (word: unknown): word is Breed => BREED_NAMES.some(name => name === word)
/** The dragon a project has; outside any project, the red one. */
export function dragonOf(project: string | undefined): { name: string; breed: Breed } {
  if (project === undefined) return { name: 'Cinder', breed: 'red' }
  const n = hash(project)

  return { name: NAMES[n % NAMES.length]!, breed: BREED_NAMES[Math.floor(n / NAMES.length) % BREED_NAMES.length]! }
}

/** Context use, in percent, at which it nods off, and at which it says so. */
export const DROWSY_AT = 70
export const HEAVY_AT = 85
const SULKS_AFTER = 3

export type Senses = { isWaiting: boolean; isRunaway: boolean; context: number; fails: number; isResting: boolean }
export type Mood = 'waiting' | 'resting' | 'cross' | 'sleepy' | 'sulking' | 'content'

/** What matters most to it now. */
export function moodOf({ isWaiting, isRunaway, context, fails, isResting }: Senses): Mood {
  if (isWaiting) return 'waiting'
  if (isResting) return 'resting'
  if (isRunaway) return 'cross'
  if (context >= DROWSY_AT) return 'sleepy'

  return fails >= SULKS_AFTER ? 'sulking' : 'content'
}
export const FACES: Record<Mood, Face> = { waiting: 'awake', resting: 'asleep', cross: 'cross', sleepy: 'drowsy', sulking: 'drowsy', content: 'awake' }

/** A timer left running this long was forgotten. */
const RUNAWAY_HOURS = 10
const STALE_SECONDS = 3600
/** What the timer file says, if it is fresh and the timer has run too long. */
export function runawayFrom(text: string, now: number): { hours: number; project: string } | undefined {
  let held: unknown
  try {
    held = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isRecord(held) || held.running !== true || typeof held.hours !== 'number' || typeof held.checked !== 'number') return undefined
  if (now / 1000 - held.checked > STALE_SECONDS || held.hours < RUNAWAY_HOURS) return undefined

  return { hours: held.hours, project: typeof held.project === 'string' ? held.project : '' }
}

export const TREASURES = [
  { name: 'a golden chalice', label: 'Chalice', lore: 'Never been drunk from. The dragon checks it for dust every evening.' },
  { name: 'a sword, point down in the gold', label: 'Sword', lore: 'Its last owner ran 2,500 calls and left in a hurry.' },
  { name: 'a treasure chest', label: 'Chest', lore: 'Locked. It rattles when a test fails.' },
  { name: 'a great blue gem', label: 'Gem', lore: 'Hold it to the light and you can see every commit you ever made.' },
] as const

export const GUESTS: Record<Guest, { told: string; gold: number }> = {
  mouse: { told: 'A mouse made off with a coin.', gold: 0 },
  knight: { told: 'A knight came for the hoard, and left 5 gold behind in the rush.', gold: 5 },
  bat: { told: 'A bat passed through.', gold: 0 },
}

const SEARCH_TOOLS = new Set(['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch', 'ToolSearch', 'LSP'])
// An MCP tool is judged by its own name: `get_section`, `piaf_get_elements`, `getJiraIssue`, `sql_query`.
const MCP_READ =
  /^(?:[a-z]+_)?(?:get|list|search|find|describe|read|check|validate|preview|browse|fetch|query|screenshot|whoami)(?=_|[A-Z]|$)|_(?:search|query|screenshot|snapshot)$/
// Unless it also says it changes something: `find_and_replace`, `delete_query`.
const MCP_WRITE = /(?:^|_)(?:add|apply|create|delete|edit|execute|insert|plan|remove|replace|save|set|update|write)(?=_|[A-Z]|$)/

export function isSearch(tool: string): boolean {
  if (!tool.startsWith('mcp__')) return SEARCH_TOOLS.has(tool)
  const name = tool.slice(tool.lastIndexOf('__') + 2)

  return MCP_READ.test(name) && !MCP_WRITE.test(name)
}

const stripped = (command: string) =>
  command
    .replace(/\$\(\([^\n]*?\)\)/g, '0')
    .replace(/@'\r?\n[\s\S]*?\n'@|@"\r?\n[\s\S]*?\n"@/g, '""')
    .replace(/(?<!<)<<-?[ \t]*(["']?)([A-Za-z_]\w*)\1([^\n]*)(?:\n(?![ \t]*\2[ \t\r]*(?:\n|$|\)))[^\n]*)*(?:\n[ \t]*\2(?=[ \t\r]*(?:\n|$|\))))?/g, ' $3')
    .replace(/\\[\s\S]|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|(^|[\s;])#[^\n]*/g, (all, before?: string) => (all[0] === "'" || all[0] === '"' ? '""' : all[0] === '\\' ? all : (before ?? '')))
    .trim()
let latest = { command: '', code: '' }
/** A command line without its here-documents, comments and what it quotes: only the commands themselves. */
export const codeOf = (command: string) => {
  // Each call asks this of one command several times.
  if (latest.command !== command) latest = { command, code: stripped(command) }

  return latest.code
}

// Where a command begins, past what it sets: `pip install pytest` and `git commit -m "fix npm test"` run no tests.
const BEGINS = '(?:^|[;&|({\\n]|\\b(?:then|do|else)[ \\t])[ \\t]*(?:\\w+=\\S*[ \\t]+)*'
const TEST_RUN = new RegExp(
  BEGINS +
    '(?:(?:npx|bunx|yarn|pnpm exec|poetry run|uv run|bundle exec|(?:python3?|py) -m|time|timeout \\S+)\\s+)*' +
    '(?:[^\\s;&|("\']*[\\\\/])?(?:' +
    [
      '(?:npm|pnpm|yarn|bun)(?: run)? test',
      'pytest',
      'vitest',
      'jest',
      'playwright test',
      '(?:cargo|go|dotnet|deno|swift) test',
      'node --test',
      'claude plugin test',
      '(?:gradle|gradlew|mvn|mvnw)(?:\\.bat|\\.cmd)? (?:[^\\s;&|]+ )*?[^\\s;&|]*test',
      'rspec',
      'phpunit',
      'ctest',
    ].join('|') +
    ')(?![\\w.-])',
)
// After any of these, the exit code can be another command's.
const HIDES_EXIT = /[|;\n]|(?<![&>])&(?![&>\d])/
const FAILURES = /\b[1-9]\d* (?:tests? )?(?:failed|failing|failures?|fail|errors?)\b|\b(?:fail(?:ed|ures?)?|errors?):? [1-9]|\bBUILD FAIL/i
// Case matters: `fail 0` is how Node says that nothing did.
const FAILURE_MARK = /(?:^|\s)FAIL(?:ED)?\b/
const PASSES = /\b[1-9]\d* (?:tests? )?pass(?:ed|ing)?\b|\bpass(?:ed)?:? [1-9]|\btest result: ok|\bBUILD SUCCESS|^ok\s/im

const GIT = `${BEGINS}git (?:-\\S+ (?:[^\\s-]\\S* )?)*`
const COMMIT = new RegExp(`${GIT}commit\\b(?![^\\n;|&]*\\s--dry-run\\b)`)
// What git prints for a commit it made: `[main 1a2b3c4] Subject`.
const COMMITTED = /^\[[^\]\n]+ [0-9a-f]{7,40}\] /m
const NOT_COMMITTED = /\bnothing (?:added )?to commit\b|\bno changes added to commit\b/
// Told to be quiet, git prints nothing for a commit it made, and still says why it made none.
const QUIET_COMMIT = /\bcommit\b[^\n;|&]*\s(?:--quiet|-[a-zA-Z]*q[a-zA-Z]*|[12&]?>\s*\/dev\/null)(?=[\s;|&]|$)/
const REFUSED = /^(?:error|fatal): |\bhooks? (?:\S+ )?(?:exited|failed)\b|\bscript failed\b/m

export function hasCommitted(command: string, output: string): boolean {
  const code = codeOf(command)
  if (!COMMIT.test(code)) return false
  if (COMMITTED.test(output)) return true
  if (NOT_COMMITTED.test(output)) return false

  return !HIDES_EXIT.test(code) || (QUIET_COMMIT.test(code) && !REFUSED.test(output))
}

export type Outcome = 'pass' | 'fail' | 'commit' | 'plain'

/** How a shell command that ended without a tool error went. */
export function outcomeOf(command: string, output: string): Outcome {
  const code = codeOf(command)
  const other = hasCommitted(command, output) ? 'commit' : 'plain'
  if (!TEST_RUN.test(code)) return other
  // Its own exit code said it passed, whatever words it printed.
  if (!HIDES_EXIT.test(code)) return 'pass'
  if (FAILURES.test(output) || FAILURE_MARK.test(output)) return 'fail'

  return PASSES.test(output) ? 'pass' : other
}

/** A push that sent something; what git says of it may be cut off by a pipe. */
const PUSH = new RegExp(`${GIT}push\\b(?![^;&|\\n]*\\s(?:--dry-run|-n)\\b)`)
export const isPush = (command: string) => PUSH.test(codeOf(command))
export const hasPushed = (command: string, output: string) => isPush(command) && !/Everything up-to-date|\[rejected\]|^error:|^fatal:/m.test(output)

const OPENS = new RegExp(`${BEGINS}gh pr create\\b(?![^;&|\\n]*\\s--dry-run\\b)`)
/** A pull request opened: GitHub's tool prints its address. */
export const hasOpened = (command: string, output: string) => OPENS.test(codeOf(command)) && /\/pull\/\d+/.test(output) && !/\bpull request .*already exists/.test(output)

const MERGES = new RegExp(`${BEGINS}gh pr merge\\b(?![^;&|\\n]*\\s(?:--(?:auto|disable-auto|help)|-h)\\b)`)
/** A pull request merged: GitHub's tool says nothing of it outside a terminal, and says why when it was not. */
export const hasMerged = (command: string, output: string) => MERGES.test(codeOf(command)) && !/\bnot mergeable\b|\balready merged\b|\brequired when not running interactively\b|^unknown (?:flag|shorthand|command)|^accepts at most|^error connecting to|\bgh auth login\b|\bGraphQL: |\bfailed to merge\b|\bno pull requests found\b|^HTTP [45]\d\d/im.test(output)

const BUILDS = new RegExp(`${BEGINS}(?:npx )?(?:[^\\s;&|("']*[\\\\/])?(?:(?:npm|pnpm|yarn|bun)(?: run)? build|(?:next|vite|cargo|go|dotnet|docker) build|(?:gradle|gradlew|mvn|mvnw)(?:\\.bat|\\.cmd)? (?:[^\\s;&|]+ )*(?:build|assemble|package))\\b`)

/** How the dragon helps: nose down, a raven sent, fire on an anvil, fire at large, a call, or a puff. */
export type JobKind = 'sniff' | 'web' | 'forge' | 'run' | 'call' | 'use'
export type Job = { kind: JobKind; says: string }

const fileOf = (path: unknown) => (typeof path === 'string' ? (path.split(/[\\/]/).filter(Boolean).at(-1) ?? '') : '')
const PROGRAM = /^[\w.+-]{1,24}$/
const NO_PROGRAM = /^(?:cd|export|source|set|\.\s|#|\w+=)/
const names = (words: string) => new Set(words.split(' '))
/** Programs it knows by name. Only these are named from inside a longer line, so a wrong guess at its quoting can show nothing else. */
const KNOWN = names(
  'adb ansible aws az bash bun bunx bundle cargo claude cmake code composer conda convert curl deno docker dotnet esbuild eslint ffmpeg ffprobe fd find flutter gcc gcloud gh git go godot gradle gradlew helm identify ' +
    'java javac jq kubectl lighthouse make magick mvn mvnw mypy next nmap node npm npx openssl perl php pip pip3 playwright pnpm poetry powershell powershell.exe prettier psql pwsh py python python3 rails rake redis-cli rg rojo rsync ' +
    'ruby ruff rustc schtasks scp sqlite3 ssh svelte-check swift tailscale tar terraform tsc tsx unzip uv uvx vercel vite vitest vlt wget winget wrangler wsl yarn zip',
)
/** Named only when a line has nothing better: they hand text to the rest. */
const SMALL = names('awk cat chmod cmp cp cut date diff du echo file grep head kill ls mkdir mv ping printf pwd rm sed sleep sort stat tail tasklist tee touch tr wc which xargs')
const CMDLET = names(
  'Add-Type Compress-Archive ConvertFrom-Json ConvertTo-Json Copy-Item Expand-Archive Export-Csv Format-List Format-Table Get-Acl Get-AppxPackage Get-ChildItem Get-CimInstance Get-Command Get-Content Get-Date Get-Disk ' +
    'Get-EventLog Get-FileHash Get-Item Get-ItemProperty Get-Module Get-NetAdapter Get-NetIPAddress Get-NetTCPConnection Get-PhysicalDisk Get-Process Get-PSDrive Get-ScheduledTask Get-ScheduledTaskInfo Get-Service Get-Volume ' +
    'Get-WinEvent Get-WmiObject Import-Csv Import-Module Invoke-RestMethod Invoke-WebRequest Measure-Object Move-Item New-Item New-Object Out-File Register-ScheduledTask Remove-Item Rename-Item Resolve-Path Restart-Service ' +
    'Select-Object Select-String Set-Content Set-ItemProperty Set-Location Set-ScheduledTask Sort-Object Start-Process Start-ScheduledTask Start-Service Start-Sleep Stop-Process Stop-Service Test-NetConnection Test-Path ' +
    'Unregister-ScheduledTask Wait-Process Write-Host Write-Output',
)
const LEADS = /^(?:(?:\w+=\S*|if|then|do|else|while|until|time|env|sudo|nohup|exec|!|timeout\s+(?:-\S+\s+)*\S+)\s+)+/
/**
 * The program a command line comes down to, past the folder it moves to and what it sets; never its arguments.
 * This is no shell, so whatever it does not know is only `a command`: a guess could show a secret.
 */
export function programOf(command: string): string {
  const words = codeOf(command)
    .split(/&&|\|\||[;\n|&(){}`]/)
    .map(part => fileOf(part.trim().replace(LEADS, '').split(/\s/)[0]))
  const word = words.find(word => KNOWN.has(word) || CMDLET.has(word))
  if (word !== undefined) return word.replace(/\.exe$/, '')

  // One it does not know, but the line begins with it in plain sight.
  const line = command.trim()
  const first = line.split(/[\s;&|]/)[0] ?? ''
  if (/^[\w./+-]+$/.test(first) && !NO_PROGRAM.test(line) && PROGRAM.test(fileOf(first))) return fileOf(first)

  return words.find(word => SMALL.has(word)) ?? 'a command'
}

const saysOf = (command: string): string => {
  const code = codeOf(command)
  if (TEST_RUN.test(code)) return 'running tests'
  if (MERGES.test(code)) return 'merging'
  if (OPENS.test(code)) return 'opening a pull request'
  if (PUSH.test(code)) return 'pushing'
  if (COMMIT.test(code)) return 'committing'

  return BUILDS.test(code) ? 'building' : `running ${programOf(command)}`
}

export function jobOf(tool: string, input: Readonly<Record<string, unknown>>): Job {
  const on = (verb: string, path: unknown, otherwise: string) => (fileOf(path) ? `${verb} ${fileOf(path)}` : otherwise)

  switch (tool) {
    case 'Edit':
    case 'Write':
      return { kind: 'forge', says: on('forging', input.file_path, 'forging') }
    case 'NotebookEdit':
      return { kind: 'forge', says: on('forging', input.notebook_path, 'forging') }
    case 'Read':
      return { kind: 'sniff', says: on('reading', input.file_path, 'reading') }
    case 'WebSearch':
    case 'WebFetch':
      return { kind: 'web', says: 'a raven is out on the web' }
    case 'Agent':
    case 'Task':
      return { kind: 'call', says: 'calling a little one' }
    case 'Bash':
    case 'PowerShell': {
      return { kind: 'run', says: saysOf(typeof input.command === 'string' ? input.command : '') }
    }
  }
  if (isSearch(tool)) return { kind: 'sniff', says: tool.startsWith('mcp__') ? 'asking around' : 'on the scent' }

  return { kind: 'use', says: 'hard at work' }
}

/** What it is doing and for how long, once that is worth saying. */
export function captionOf(says: string, seconds: number, others = 0): string {
  const whole = Math.floor(seconds)
  const long = whole < 3 ? '' : whole < 60 ? ` · ${whole}s` : ` · ${Math.floor(whole / 60)}m${String(whole % 60).padStart(2, '0')}s`

  return `${says}${others > 0 ? ` +${others}` : ''}${long}`
}

/** Failures bring rain and then a storm, a full context fog, and passing tests a rainbow. */
export const weatherOf = ({ fails, context, hasJustPassed, breed }: { fails: number; context: number; hasJustPassed: boolean; breed: Breed }): Weather =>
  fails >= SULKS_AFTER ? 'storm' : fails > 0 ? 'rain' : hasJustPassed ? 'rainbow' : context >= DROWSY_AT ? 'fog' : breed === 'frost' ? 'snow' : 'clear'
