import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { BREED_NAMES, cellsOf, paint, paintSky, skyRows } from './art'
import { barsOf, BLANK, chronicleFrom, dragonOf, hoardOf, isSearch, join, lairFrom, moodOf, nextStageAt, noted, outcomeOf, projectOf, runawayFrom, stageOf, tallyOn, treasuresOf } from './lair'
import { paintLair, skyOf } from './scene'

const band = (props: { isWorking?: boolean; bodyColumns?: number; maxRows?: number } = {}) =>
  ({
    plugin: 'hoard-wyrm',
    component: 'AbovePrompt',
    requestId: 'above',
    surface: 'terminal',
    props: { hasSurvey: false, isWorking: true, isCollapsed: false, maxRows: 20, bodyColumns: 100, scroll: { offset: 0, bodyRows: 19 }, view: {}, ...props },
  }) as const

const cases = [
  ['its hoard is as wide as the terminal', {}, 100, 9],
  ['a very wide terminal does not spread it for ever', { bodyColumns: 220 }, 130, 9],
  ['a short terminal gets a small one', { maxRows: 9 }, 100, 7],
  ['a shorter one gets the smallest', { maxRows: 7 }, 86, 6],
  ['a narrow terminal gets a small one', { bodyColumns: 50 }, 50, 8],
  ['a narrower one still gets one', { bodyColumns: 45 }, 45, 7],
  ['too narrow for any gets none', { bodyColumns: 39 }, undefined],
  ['too short for any gets none', { maxRows: 6 }, undefined],
  ['an idle session gets none', { isWorking: false }, undefined],
] as const

for (const [name, props, columns, rows] of cases) {
  test(name, async ($, on) => {
    on('ui.render', ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>engine</Text>
    })
    const ui = await $.ui.mount(band(props))
    const raster = await ui.find({ type: 'Raster' })
    expect(raster?.props.columns).toBe(columns)
    expect(raster?.props.rows).toBe(rows)
    if (columns === undefined) expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
    await ui.unmount()
  })
}

test('every pose packs to a full grid at every size', () => {
  for (const [columns, rows] of [[52, 9], [130, 9], [111, 9], [46, 8], [100, 7], [40, 6]] as const) {
    for (const stage of ['egg', 'whelp', 'wyrm', 'elder', 'ancient'] as const) {
      for (let i = 0; i < 14; i++) {
        const cells = cellsOf(
          paint(columns, { time: i * 0.7, fire: i % 3 ? 0 : 1, hoard: i / 14, stage, lean: (i % 7) - 3, roar: i / 14, love: i / 5, whelps: i % 4, isAway: i === 13, treasures: i % 5, coins: { age: i / 10, count: i, seed: i }, breed: BREED_NAMES[i % 6], face: (['awake', 'drowsy', 'asleep', 'cross'] as const)[i % 4], isAlert: i % 5 === 0, guest: { kind: (['mouse', 'knight', 'bat'] as const)[i % 3]!, age: i / 2 } }, rows * 2),
        )
        expect(cells.length).toBe(columns * rows * 16)
      }
    }
  }
})

for (const [columns, rows] of [[52, 9], [111, 9], [130, 9], [46, 8], [40, 7], [40, 6]] as const) {
  test(`the wings never touch the top of a ${columns} x ${rows} picture`, () => {
    for (const stage of ['whelp', 'wyrm', 'elder', 'ancient'] as const) {
      // One whole wingbeat: they beat twice in the 36 frames of the loop.
      for (let i = 0; i < 18; i++) {
        const { pixels } = paint(columns, { time: i / 5 + 0.01, fire: 0, hoard: 0.5, stage }, rows * 2)
        // The left half holds the wings; an ancient one's crown may stand in the top row.
        expect(pixels.slice(0, Math.floor(columns * 0.5)).some(color => color >= 0)).toBe(false)
      }
    }
  })
}

test('the sky packs to a full strip wherever the flier is', () => {
  for (const stage of ['whelp', 'wyrm', 'elder', 'ancient'] as const) {
    for (const x of [-60, -20, 0, 70, 95, 140]) {
      expect(cellsOf(paintSky(100, stage, x, 1.3)).length).toBe(100 * skyRows(stage) * 16)
    }
  }
})

test('test runs are told apart from other commands, and passes from failures', () => {
  const cases = [
    ['npm test', 'retries after 3 failed attempts\n5 passed, 0 failed', 'pass'],
    ['CI=1 npx vitest run', '', 'pass'],
    ['uv run pytest -q', '', 'pass'],
    ['./gradlew :app:test', '', 'pass'],
    ['npm run test:unit', '', 'pass'],
    ['cd app && pytest -q | tail -5', '2 failed, 10 passed', 'fail'],
    ['pytest | tail', 'no tests ran in 0.01s', 'plain'],
    ['node --test | tail', 'pass 8\nfail 0', 'pass'],
    ['node --test | tail', 'pass 7\nfail 1', 'fail'],
    ['go test ./... | tail', 'FAIL\texample.com/x', 'fail'],
    ['go test ./... | tail', 'ok  \texample.com/x\t0.1s', 'pass'],
    ['cargo test | tail', 'test result: ok. 5 passed; 0 failed', 'pass'],
    ['cargo test | tail', 'error: could not compile', 'plain'],
    ['mvn test | tail', 'Tests run: 4, Failures: 0, Errors: 2\nBUILD FAILURE', 'fail'],
    ['npm test 2>&1 | tail', 'npm error Missing script: "test"', 'plain'],
    ['pip install pytest', '', 'plain'],
    ['npm install -D vitest', '', 'plain'],
    ['which jest', '', 'plain'],
    ['grep -rn pytest .', '', 'plain'],
    ['git commit -m "fix npm test"', '', 'plain'],
    ['cat jest.config.js', '', 'plain'],
    ['git status', '', 'plain'],
    ['git add -A && git commit -m "x\n\ny" && git push', '[main 1a2b3c4] x\n 1 file changed', 'commit'],
    ['git -C app commit -m x; git status', '[main (root-commit) 1a2b3c4] x', 'commit'],
    ['git -C "C:/My Repo" commit -m x', '[main 1a2b3c4] x', 'commit'],
    ['git --no-pager commit -m x', '[main 1a2b3c4] x', 'commit'],
    ['git commit -m x', 'nothing to commit, working tree clean', 'plain'],
    ['git log --grep commit', '[main 1a2b3c4] x', 'plain'],
  ] as const
  for (const [command, output, outcome] of cases) expect(`${command}: ${outcomeOf(command, output)}`).toBe(`${command}: ${outcome}`)
})

test('a damaged lair reads as an empty one', () => {
  const empty = { gold: 0, pets: 0, treats: 0, flights: 0 }
  for (const stored of [undefined, null, 'gold', [], { gold: 'lots', pets: -4, treats: NaN }]) expect(lairFrom(stored)).toEqual(empty)
  expect([0, 19, 20, 299, 300].map(stageOf)).toEqual(['egg', 'egg', 'whelp', 'whelp', 'wyrm'])
})

test('it goes on growing after it is grown, and so does the hoard', () => {
  expect([4_999, 5_000, 49_999, 50_000].map(stageOf)).toEqual(['wyrm', 'elder', 'elder', 'ancient'])
  expect([0, 300, 5_000, 50_000].map(nextStageAt)).toEqual([20, 5_000, 50_000, undefined])
  expect([0, 999, 1_000, 2_500, 10_000, 25_000].map(treasuresOf)).toEqual([0, 0, 1, 2, 3, 4])
  const heaps = [0, 34, 300, 5_000, 50_000].map(hoardOf)
  expect(heaps).toEqual([...heaps].sort((a, b) => a - b))
  expect([heaps[0], heaps[4], hoardOf(9e9)]).toEqual([0, 1, 1])
})

test('MCP tools that read are sniffed out, and those that change things are not', () => {
  const reads = ['Read', 'mcp__a_b-c__get_section', 'mcp__pi__piaf_get_elements', 'mcp__x__sql_query', 'mcp__x__outlook_email_search', 'mcp__x__getJiraIssue', 'mcp__x__whoami', 'mcp__x__take_screenshot']
  const writes = ['Edit', 'get_section', 'mcp__x__apply_change', 'mcp__x__plan_update_section', 'mcp__x__plan_scratch_query_run', 'mcp__get__start_timer', 'mcp__x__getaway', 'mcp__x__find_and_replace', 'mcp__x__execute_sql_query', 'mcp__x__delete_query', 'mcp__x__editJiraIssue']
  expect(reads.filter(tool => !isSearch(tool))).toEqual([])
  expect(writes.filter(isSearch)).toEqual([])
})

test('a commit is worth more than another call, and a treasure is announced', async ($, on) => {
  const { toasts } = world(on, 996)
  await $.session.start(start)
  await $.tool.call({ tool: 'Bash', command: 'git commit -m "Fix it"' })
  expect(toasts).toEqual(['Something glints in the hoard: a golden chalice.'])
  await $.turn.complete({ turnId: 'a', isAborted: false, durationMs: 1000, answer: 'done', reason: 'answer' })
  const ui = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /gold/ }))?.text).toBe('1001 gold, 3999 more to become an elder')
  await ui.unmount()
})

test('the dragon keeps moving when one turn runs straight into the next, and stops when idle', async ($, on) => {
  const clock = mock.clock(on)
  let blits = 0
  on('ui.blit', () => {
    blits++
    return { value: {} }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: 'done' }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(band())
  await clock.advance(1000)
  expect(blits).toBe(10)

  // The band is not drawn again between these two: its props never changed.
  await $.turn.complete({ turnId: 'a', isAborted: false, durationMs: 1000, answer: 'done', reason: 'answer' })
  await $.turn.start({ turnId: 'b', text: '' })
  await clock.advance(1000)
  expect(blits).toBe(20)
  await ui.unmount()

  const idle = await $.ui.mount(band({ isWorking: false }))
  await clock.advance(1000)
  expect(blits).toBe(20)
  await idle.unmount()
})

/** The engine beneath the mod, holding `gold` in the store. */
const world = (on: On, gold: number, hasStore = true, { timer, root }: { timer?: object; root?: string } = {}) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  const sites = new Set<string>()
  if (hasStore) mock.store(on, { lair: { gold, pets: 0, treats: 0, flights: 0 } })
  on('ui.blit', (_, e) => {
    sites.add(e.requestId)
    return { value: {} }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  if (hasStore) on('command.register', () => ({ value: { command: 'wyrm' } }))
  on('agent.list', () => ({ value: [] }))
  mock.env(on, { USERPROFILE: 'C:/Users/me' })
  on('fs.read', (_, e) => (timer && e.path.replaceAll('\\', '/').endsWith('/.claude/cache/harvest-timer.json') ? { value: JSON.stringify(timer) } : { deny: 'missing' }))
  on('session.repo', () => ({ value: root === undefined ? null : { root, remote: null, internal: false, name: null } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 100 }, rateLimits: [] } }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: 'done' }))
  on('tool.call', (_, e) => (e.tool === 'Bash' && e.command === 'false' ? { isError: true, result: 'no', text: 'no' } : { result: {}, text: e.tool === 'Bash' && e.command.startsWith('git commit') ? '[main 1a2b3c4] Fix it' : 'ok' }))
  return { clock, toasts, sites }
}

const lairPane = { plugin: 'hoard-wyrm', component: 'Pane', requestId: 'wyrm-lair', props: { title: 'Lair', isFocused: false, bodyColumns: 70, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as const
const underlay = { plugin: 'hoard-wyrm', component: 'Underlay', requestId: 'site:underlay', surface: 'terminal', props: { columns: 120, rows: 40, isWorking: true, view: {} } } as const
const flyCommand = { command: 'wyrm', args: 'fly', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } } as const
const start = { cwd: '/', surface: 'terminal', isInteractive: true } as const

test('gold is kept: calls that work earn it, a failed one does not, and the egg hatches', async ($, on) => {
  const { toasts } = world(on, 18)
  await $.session.start(start)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.tool.call({ tool: 'Bash', command: 'false' })
  expect(toasts.length).toBe(0)
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  expect(toasts.length).toBe(1)
  await $.turn.complete({ turnId: 'a', isAborted: false, durationMs: 1000, answer: 'done', reason: 'answer' })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...lairPane, surface })
    expect((await ui.find({ type: 'Text', text: /gold/ }))?.text).toBe('29 gold, 271 more to grow up')
    expect((await ui.find({ type: 'Raster' })) !== undefined).toBe(surface === 'terminal')
    await ui.unmount()
  }
})

test('petting and feeding from the lair are counted', async ($, on) => {
  world(on, 400)
  await $.session.start(start)
  const ui = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  await ui.press({ key: 'pet' })
  await ui.press({ key: 'feed' })
  await ui.press({ key: 'feed' })
  await ui.unmount()
  const again = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  expect((await again.find({ type: 'Text', text: /Petted/ }))?.text).toBe('Petted 1, fed 2, flown 0')
  await again.unmount()
})

test('passing tests send it across the window, and it comes back', async ($, on) => {
  const { clock, sites } = world(on, 400)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start(start)
  const sky = await $.ui.mount(underlay)
  expect(await sky.find({ type: 'Raster' })).toBeUndefined()
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  await clock.advance(3000)
  expect(sites.has('site:underlay')).toBe(true)
  expect((await sky.find({ type: 'Raster' }))?.props.columns).toBe(120)
  await clock.advance(6000)
  expect(await sky.find({ type: 'Raster' })).toBeUndefined()
  await sky.unmount()
})

test('an egg stays put, and so does a dragon with no sky', async ($, on) => {
  world(on, 0)
  await $.session.start(start)
  expect((await $.command.run(flyCommand)).text).toMatch(/Eggs do not fly/)
  for (let i = 0; i < 20; i++) await $.tool.call({ tool: 'Bash', command: 'ls' })
  expect((await $.command.run(flyCommand)).text).toMatch(/no sky/)
})

test('the lair in the terminal keeps moving while another device draws it too', async ($, on) => {
  const { clock, sites } = world(on, 400)
  await $.session.start(start)
  const terminal = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  const phone = await $.ui.mount({ ...lairPane, surface: 'mobile' })
  await clock.advance(300)
  expect(sites.has('wyrm-lair')).toBe(true)
  await phone.unmount()
  await terminal.unmount()
})

test('gold earned while a save is under way is saved too', async ($, on) => {
  const { clock } = world(on, 400, false)
  on('command.register', () => ({ value: { command: 'wyrm' } }))
  // A store slow enough that every press lands while an earlier write is under way.
  let written: unknown = { gold: 400, pets: 0, treats: 0, flights: 0 }
  let version = 1
  on('store.get', (_, e) => (e.key === 'lair' ? { value: written, version } : { value: undefined, version: 0 }))
  on('store.set', async (_, e) => {
    await clock.sleep(50)
    if (e.key !== 'lair') return { value: { isSet: true, version: 1 } }
    written = e.value
    return { value: { isSet: true, version: ++version } }
  })
  await $.session.start(start)
  const ui = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  const presses = Promise.all([ui.press({ key: 'pet' }), ui.press({ key: 'feed' }), $.tool.call({ tool: 'Bash', command: 'ls' }), ui.press({ key: 'pet' })])
  const ended = $.turn.complete({ turnId: 'a', isAborted: false, durationMs: 1000, answer: 'done', reason: 'answer' })
  await clock.advance(1000)
  await Promise.all([presses, ended])
  expect(written).toEqual({ gold: 401, pets: 2, treats: 1, flights: 0 })
  await ui.unmount()
})

test('the cave fills its grid at any hour and size', () => {
  for (const [width, height] of [[40, 24], [76, 40], [140, 60]] as const) {
    for (const hour of [0, 4.9, 6, 12.5, 19, 23.9]) {
      const { pixels } = paintLair(width, height, hour, { time: hour, fire: 0, hoard: 0.5, whelps: 3, treasures: 4 })
      expect(pixels.length).toBe(width * height)
      expect(pixels.some(color => color < 0)).toBe(false)
    }
  }
  expect([0, 5, 12, 20, 21].map(skyOf)).toEqual(['night', 'dawn', 'day', 'dusk', 'night'])
})

test('what matters most sets the mood', () => {
  const calm = { isWaiting: false, isRunaway: false, context: 0, fails: 0, isResting: false }
  expect(moodOf(calm)).toBe('content')
  expect(moodOf({ ...calm, fails: 3 })).toBe('sulking')
  expect(moodOf({ ...calm, fails: 3, context: 70 })).toBe('sleepy')
  expect(moodOf({ ...calm, isRunaway: true, context: 70 })).toBe('cross')
  expect(moodOf({ ...calm, isRunaway: true, isResting: true, isWaiting: true })).toBe('waiting')
})

test('only a fresh timer that ran too long is a runaway', () => {
  const timer = { running: true, project: 'Den', hours: 18.9, checked: 1_000 }
  expect(runawayFrom(JSON.stringify(timer), 1_060_000)).toEqual({ hours: 18.9, project: 'Den' })
  for (const other of [{ ...timer, hours: 9.9 }, { ...timer, running: false }, { running: true }, null, []]) expect(runawayFrom(JSON.stringify(other), 1_060_000)).toBeUndefined()
  expect(runawayFrom(JSON.stringify(timer), 9_000_000)).toBeUndefined()
  expect(runawayFrom('{ half', 0)).toBeUndefined()
})

test('a project always gets the same dragon, however its folder is spelled', () => {
  expect(projectOf('C:\\Work\\App\\')).toBe(projectOf('c:/work/app'))
  expect(dragonOf('c:/work/app')).toEqual(dragonOf('c:/work/app'))
  expect(dragonOf(undefined)).toEqual({ name: 'Cinder', breed: 'red' })
  const breeds = new Set(Array.from({ length: 60 }, (_, i) => dragonOf(`c:/work/app${i}`).breed))
  expect(breeds.size).toBe(BREED_NAMES.length)
})

test('the history adds up, is trimmed, and survives damage', () => {
  const noon = new Date(2026, 11, 23, 12).getTime()
  const day = 86_400_000
  const story = join(noted(noon, { gold: 3 }, ['b']), join(noted(noon - day, { gold: 8 }, ['a']), noted(noon, { gold: 1, commits: 1 })))
  expect(tallyOn(story, noon)).toEqual({ gold: 4, commits: 1, passes: 0, fails: 0 })
  expect(story.entries.map(entry => entry.text)).toEqual(['a', 'b'])
  expect(barsOf(story, noon, 3)).toBe('·█▄')
  let long = BLANK
  for (let i = 0; i < 80; i++) long = join(long, noted(noon + i * day, { gold: 1 }, [`${i}`]))
  expect([Object.keys(long.days).length, long.entries.length, long.entries.at(-1)?.text]).toEqual([60, 40, '79'])
  for (const damaged of [undefined, 'x', [], { days: { soon: { gold: 1 } }, entries: [null, { at: 'x' }] }]) expect(chronicleFrom(damaged)).toEqual(BLANK)
  expect(chronicleFrom(JSON.parse(JSON.stringify(story)))).toEqual(story)
})

test('it says when the context is heavy, once, and again after it was cleared', async ($, on) => {
  const { toasts } = world(on, 400)
  await $.session.start(start)
  const measure = (percent?: number) => $.session.measure({ context: { window: 100, percent }, rateLimits: [], changed: ['context'] })
  for (const percent of [60, 86, undefined, 90, 20, 88]) await measure(percent)
  expect(toasts.filter(text => /yawns/.test(text)).length).toBe(2)
})

test('it grumbles once about a timer left running, and shows it in the lair', async ($, on) => {
  const { clock, toasts } = world(on, 400, true, { timer: { running: true, project: 'Den', hours: 18.94, checked: 0 }, root: 'C:/work/app' })
  await $.session.start(start)
  await clock.advance(180_000)
  expect(toasts.filter(text => /grumbles/.test(text))).toEqual(['The wyrm grumbles: a timer has run 18.9 hours on Den.'])
  const ui = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /cross about a timer/ })).toBeDefined()
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await ui.unmount()
  const again = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  expect(await again.find({ type: 'Text', text: /waiting for an answer/ })).toBeDefined()
  await again.unmount()
})

test('a guest comes when whistled for, a knight leaves gold, and the lair remembers', async ($, on) => {
  const { clock } = world(on, 400)
  await $.session.start(start)
  const say = (args: string) => $.command.run({ ...flyCommand, args })
  expect((await say('whistle')).text).toBe('Someone is coming.')
  expect((await say('whistle')).text).toBe('Nobody comes.')
  await clock.advance(8000)
  expect((await say('whistle')).text).toBe('Someone is coming.')
  await clock.advance(8000)
  const ui = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /gold,/ }))?.text).toMatch(/^405 gold/)
  expect(await ui.find({ type: 'Text', text: /knight came/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /mouse made off/ })).toBeDefined()
  await ui.unmount()
})

test('a colour is chosen, given back, and treasures can be picked up', async ($, on) => {
  world(on, 3000, true, { root: 'C:/work/app' })
  await $.session.start(start)
  const { name, breed } = dragonOf(projectOf('C:/work/app'))
  expect((await $.command.run({ ...flyCommand, args: 'Frost' })).text).toBe(`${name} is frost now.`)
  expect((await $.command.run({ ...flyCommand, args: 'own' })).text).toBe(`${name} is ${breed} now.`)
  const ui = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  await ui.press({ key: 'treasure-1' })
  await ui.unmount()
  const again = await $.ui.mount({ ...lairPane, surface: 'terminal' })
  expect(await again.find({ type: 'Text', text: /2,500 calls/ })).toBeDefined()
  expect(await again.find({ key: 'treasure-2' })).toBeUndefined()
  await again.unmount()
})

test('it answers its command even when nothing can be read back', async ($, on) => {
  world(on, 0, false)
  const commands: string[] = []
  on('store.get', () => ({ deny: 'broken' }))
  on('command.register', (_, e) => {
    commands.push(e.name)
    return { value: { command: 'wyrm' } }
  })
  await $.session.start(start)
  expect(commands).toEqual(['wyrm'])
})
