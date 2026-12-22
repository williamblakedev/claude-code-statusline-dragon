// What the dragon remembers and how it reads what Claude did. Pure.

import type { Stage } from './art'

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
