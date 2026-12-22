// What the dragon remembers and how it reads what Claude did. Pure.

import type { Stage } from './art'

/** Kept across sessions, under one key of `$.store`. */
export type Lair = { gold: number; pets: number; treats: number; flights: number }

export const EMPTY: Lair = { gold: 0, pets: 0, treats: 0, flights: 0 }

const HATCH_GOLD = 20
const GROWN_GOLD = 300
/** Gold at which the hoard is about two thirds of its full height. */
const HOARD_GOLD = 500

export const stageOf = (gold: number): Stage => (gold < HATCH_GOLD ? 'egg' : gold < GROWN_GOLD ? 'whelp' : 'wyrm')
export const nextStageAt = (gold: number) => [HATCH_GOLD, GROWN_GOLD].find(at => gold < at)
export const hoardOf = (gold: number) => 1 - Math.exp(-gold / HOARD_GOLD)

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
export const isSearch = (tool: string) => SEARCH_TOOLS.has(tool)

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

export type Outcome = 'pass' | 'fail' | 'plain'

/** How a shell command that ended without a tool error went. */
export function outcomeOf(command: string, output: string): Outcome {
  const text = command.trim()
  if (!TEST_RUN.test(text)) return 'plain'
  // Its own exit code said it passed, whatever words it printed.
  if (!HIDES_EXIT.test(text)) return 'pass'
  if (FAILURES.test(output) || FAILURE_MARK.test(output)) return 'fail'

  return PASSES.test(output) ? 'pass' : 'plain'
}
