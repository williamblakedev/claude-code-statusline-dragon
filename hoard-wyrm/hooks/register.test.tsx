import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { cellsOf, paint, paintSky, skyRows } from './art'
import { hoardOf, isSearch, lairFrom, nextStageAt, outcomeOf, stageOf, treasuresOf } from './lair'

const band = (props: { isWorking?: boolean; bodyColumns?: number; maxRows?: number } = {}) =>
  ({
    plugin: 'hoard-wyrm',
    component: 'AbovePrompt',
    requestId: 'above',
    surface: 'terminal',
    props: { hasSurvey: false, isWorking: true, isCollapsed: false, maxRows: 20, bodyColumns: 100, scroll: { offset: 0, bodyRows: 19 }, view: {}, ...props },
  }) as const

const cases = [
  ['a roomy terminal gets the large dragon', {}, 60],
  ['a short terminal gets the small one', { maxRows: 8 }, 40],
  ['a narrow terminal gets the small one', { bodyColumns: 50 }, 40],
  ['too narrow for either gets none', { bodyColumns: 39 }, undefined],
  ['too short for either gets none', { maxRows: 6 }, undefined],
  ['an idle session gets none', { isWorking: false }, undefined],
] as const

for (const [name, props, columns] of cases) {
  test(name, async ($, on) => {
    on('ui.render', ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>engine</Text>
    })
    const ui = await $.ui.mount(band(props))
    const raster = await ui.find({ type: 'Raster' })
    expect(raster?.props.columns).toBe(columns)
    if (columns === undefined) expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
    await ui.unmount()
  })
}

test('every pose packs to a full grid at both sizes', () => {
  for (const [columns, rows] of [[60, 9], [40, 6]] as const) {
    for (const stage of ['egg', 'whelp', 'wyrm', 'elder', 'ancient'] as const) {
      for (let i = 0; i < 14; i++) {
        const cells = cellsOf(
          paint(columns, { time: i * 0.7, fire: i % 3 ? 0 : 1, hoard: i / 14, stage, lean: (i % 7) - 3, roar: i / 14, love: i / 5, whelps: i % 4, isAway: i === 13, treasures: i % 5, coins: { age: i / 10, count: i, seed: i } }),
        )
        expect(cells.length).toBe(columns * rows * 16)
      }
    }
  }
})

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
const world = (on: On, gold: number, hasStore = true) => {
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
  on('command.register', () => ({ value: { command: 'wyrm' } }))
  on('agent.list', () => ({ value: [] }))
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
  // A store slow enough that every press lands while an earlier write is under way.
  let written: unknown = { gold: 400, pets: 0, treats: 0, flights: 0 }
  let version = 1
  on('store.get', () => ({ value: written, version }))
  on('store.set', async (_, e) => {
    await clock.sleep(50)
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
