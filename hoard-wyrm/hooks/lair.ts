// What the dragon remembers and how it reads what Claude did. Pure.

import { type Breed, BREED_NAMES, type Face, type Guest, type Stage } from './art'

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

/** What one day brought. */
export type Tally = { gold: number; commits: number; passes: number; fails: number }
export type Entry = { at: number; text: string }
/** The history the lair shows, under its own key of `$.store`. */
export type Chronicle = { days: Record<string, Tally>; entries: Entry[] }

export const BLANK: Chronicle = { days: {}, entries: [] }
const NO_TALLY: Tally = { gold: 0, commits: 0, passes: 0, fails: 0 }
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
    if (/^\d{4}-\d\d-\d\d$/.test(day) && isRecord(tally)) days[day] = { gold: counted(tally.gold), commits: counted(tally.commits), passes: counted(tally.passes), fails: counted(tally.fails) }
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
    const held = days[day] ?? NO_TALLY
    days[day] = { gold: held.gold + tally.gold, commits: held.commits + tally.commits, passes: held.passes + tally.passes, fails: held.fails + tally.fails }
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
export const tallyOn = ({ days }: Chronicle, at: number): Tally => days[dayOf(at)] ?? NO_TALLY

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
const hash = (text: string) => [...text].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16777619) >>> 0, 2166136261)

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

// Only where a command begins: `pip install pytest` and `git commit -m "fix npm test"` run no tests.
const TEST_RUN = new RegExp(
  '(?:^|[;&|(\\n])\\s*(?:\\w+=\\S*\\s+)*' +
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
const HIDES_EXIT = /[|;\n]/
const FAILURES = /\b[1-9]\d* (?:tests? )?(?:failed|failing|failures?|fail|errors?)\b|\b(?:fail(?:ed|ures?)?|errors?):? [1-9]|\bBUILD FAIL/i
// Case matters: `fail 0` is how Node says that nothing did.
const FAILURE_MARK = /(?:^|\s)FAIL(?:ED)?\b/
const PASSES = /\b[1-9]\d* (?:tests? )?pass(?:ed|ing)?\b|\bpass(?:ed)?:? [1-9]|\btest result: ok|\bBUILD SUCCESS|^ok\s/im

const COMMIT = /(?:^|[;&|(\n])\s*git (?:-\S+ (?:(?:"[^"]*"|'[^']*'|[^\s-]\S*) )?)*commit\b/
// What git prints for a commit it made: `[main 1a2b3c4] Subject`.
const COMMITTED = /^\[[^\]\n]+ [0-9a-f]{7,40}\] /m

export type Outcome = 'pass' | 'fail' | 'commit' | 'plain'

/** How a shell command that ended without a tool error went. */
export function outcomeOf(command: string, output: string): Outcome {
  const text = command.trim()
  const other = COMMIT.test(text) && COMMITTED.test(output) ? 'commit' : 'plain'
  if (!TEST_RUN.test(text)) return other
  // Its own exit code said it passed, whatever words it printed.
  if (!HIDES_EXIT.test(text)) return 'pass'
  if (FAILURES.test(output) || FAILURE_MARK.test(output)) return 'fail'

  return PASSES.test(output) ? 'pass' : other
}
