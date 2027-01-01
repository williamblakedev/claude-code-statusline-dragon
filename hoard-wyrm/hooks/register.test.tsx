import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { BREED_NAMES, paintSky, skyRows } from './art'
import { BARE, bondOf, bought, cared, denFrom, findWare, MEDALS, purseOf, questsOn, settle, WARES, wearing } from './den'
import { paintFireworks, writable } from './fx'
import { barsOf, BLANK, captionOf, chronicleFrom, dayOf, dragonOf, hasCommitted, hasMerged, hasOpened, hasPushed, jobOf, NO_TALLY, programOf, streakOf, sum, weatherOf, hoardOf, isSearch, join, lairFrom, moodOf, nextStageAt, noted, outcomeOf, projectOf, runawayFrom, stageOf, tallyOn, treasuresOf } from './lair'
import { fullest, isSpoilt, spareFrom, spareName } from './keep'
import { captionCells, cellsOf, svgOf } from './pixels'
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
    const raster = await ui.find({ key: 'wyrm' })
    expect(raster?.props.columns).toBe(columns)
    expect(raster?.props.rows).toBe(rows)
    if (columns === undefined) expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
    await ui.unmount()
  })
}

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
    ['git commit -m "fix npm test"', '', 'commit'],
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
  expect((await ui.find({ type: 'Text', text: /gold/ }))?.text).toMatch(/^10\d\d gold, 39\d\d more to become an elder$/)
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
const world = (on: On, gold: number, hasStore = true, { timer, root, den, home = { USERPROFILE: 'C:/Users/me' }, files }: { files?: Map<string, string>; timer?: object; root?: string; den?: object; home?: Record<string, string> } = {}) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  const sites = new Set<string>()
  const words: string[] = []
  if (hasStore) mock.store(on, { lair: { gold, pets: 0, treats: 0, flights: 0 }, ...(den && { den }) })
  const sounds: string[] = []
  const chimes: string[] = []
  on('audio.play', (_, e) => {
    sounds.push(String(e.clip.asset))
    return { value: undefined }
  })
  on('process.run', (_, e) => {
    chimes.push(String(e.argv?.[0]))
    return { deny: 'none here' }
  })
  on('ui.blit', (_, e) => {
    sites.add(e.requestId)
    if (e.key === 'wyrm-says' && 'cells' in e) {
      const cells = new Uint32Array(Uint8Array.from(atob(e.cells ?? ''), letter => letter.charCodeAt(0)).buffer)
      words.push(Array.from({ length: cells.length / 3 }, (_, i) => String.fromCodePoint(cells[i * 3]!)).join('').trim())
    }
    return { value: {} }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  if (hasStore) on('command.register', () => ({ value: { command: 'wyrm' } }))
  on('agent.list', () => ({ value: [] }))
  mock.env(on, home)
  const slashed = (path: string) => path.replaceAll('\\', '/')
  on('fs.list', (_, e) => ({ value: [...(files?.keys() ?? [])].filter(path => path.startsWith(`${slashed(e.path)}/`)).map(path => ({ name: path.slice(e.path.length + 1), kind: 'file' as const, size: 1, mtimeMs: 0, isLink: false })) }))
  on('fs.rename', (_, e) => {
    files?.set(slashed(e.to), files.get(slashed(e.from))!)
    files?.delete(slashed(e.from))
    return { value: undefined }
  })
  on('fs.write', (_, e) => {
    files?.set(slashed(e.path), e.text)
    return { value: undefined }
  })
  on('fs.read', (_, e) => (files?.has(slashed(e.path)) ? { value: files.get(slashed(e.path))! } : timer && e.path.replaceAll('\\', '/').endsWith('/.claude/cache/harvest-timer.json') ? { value: JSON.stringify(timer) } : { deny: 'missing' }))
  on('session.repo', () => ({ value: root === undefined ? null : { root, remote: null, internal: false, name: null } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 100 }, rateLimits: [] } }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: 'done' }))
  on('tool.call', async (_, e) => {
    const command = e.tool === 'Bash' ? e.command : ''
    if (command.endsWith('slow')) await clock.sleep(5000)
    return command === 'false' || command === 'npm test -- broken' ? { isError: true, result: 'no', text: 'no' } : { result: {}, text: command.startsWith('git commit -m') ? '[main 1a2b3c4] Fix it' : command.startsWith('gh pr create') ? 'https://github.com/a/b/pull/7' : command.startsWith('git commit -q') ? '' : 'ok' }
  })
  return { clock, toasts, sites, words, sounds, chimes }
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
  await clock.advance(5000)
  await Promise.all([presses, ended])
  // Petting it may be one of that day's quests.
  const paid = questsOn(dayOf(0)).some(quest => quest.id === 'scratch') ? 10 : 0
  expect(written).toEqual({ gold: 401 + paid, pets: 2, treats: 1, flights: 0 })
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
  expect(tallyOn(story, noon)).toMatchObject({ gold: 4, commits: 1, passes: 0, fails: 0 })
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

const say = (args: string) => ({ ...flyCommand, args })
const tallied = (part: object) => sum(NO_TALLY, part)

test('the shop sells a thing once, for gold that is there, and what is spent is never lost to growth', () => {
  expect(bought(BARE, 'party', 39)).toBe(BARE)
  const one = bought(BARE, 'party', 100)
  expect([one.hat, purseOf(one, 100)]).toEqual(['party', 60])
  expect(bought(one, 'party', 1000)).toBe(one)
  expect(bought(one, 'santa', 100)).toBe(one)
  expect(wearing(one, 'halo')).toBe(one)
  expect('hat' in wearing(one, undefined)).toBe(false)
  expect([findWare('Wizard Hat')?.id, findWare('books')?.id, findWare('helm')?.id, findWare('')]).toEqual(['wizard', 'books', 'viking', undefined])
  expect(new Set(WARES.map(ware => ware.id)).size).toBe(WARES.length)
})

test('a damaged den reads as a bare one, and a sound one comes back whole', () => {
  for (const stored of [undefined, 'x', [], { owned: { crown: 1, party: 'free' }, hat: 'halo', bond: -3, care: 4, done: [1], deeds: { edits: 'x' }, medals: { fake: 1 } }]) expect(denFrom(stored)).toEqual(BARE)
  const den = { ...bought(BARE, 'party', 100), bond: 12, isMuted: true, medals: { smith: 5 }, deeds: tallied({ edits: 100 }) }
  expect(denFrom(JSON.parse(JSON.stringify(den)))).toEqual(den)
})

test('the bond grows by the day, not by the click', () => {
  let den = BARE
  for (let i = 0; i < 50; i++) den = cared(den, '2026-12-27', 'pet')
  expect(den.bond).toBe(5)
  den = cared(den, '2026-12-28', 'pet')
  expect(den.bond).toBe(8)
  expect([0, 9, 10, 30, 75, 150, 900].map(bond => bondOf(bond).at)).toEqual([0, 0, 10, 30, 75, 150, 150])
})

test('quests are the same all day, and are paid once', () => {
  const now = new Date(2026, 11, 27, 12).getTime()
  const day = dayOf(now)
  expect(questsOn(day)).toEqual(questsOn(day))
  expect(new Set(Array.from({ length: 40 }, (_, i) => questsOn(dayOf(now + i * 86_400_000)).map(quest => quest.id)).flat()).size).toBe(10)
  const today = tallied(Object.fromEntries(Object.keys(NO_TALLY).map(deed => [deed, 99])))
  const seen = { now, tallyOf: () => today, streak: 0, feats: new Set<never>() }
  const first = settle(BARE, NO_TALLY, seen)
  expect([first.quests.length, first.den.quests, first.den.bond, first.gift]).toEqual([3, 3, 15, bondOf(15).gift])
  expect(settle(first.den, NO_TALLY, seen).quests).toEqual([])
  expect(settle(first.den, NO_TALLY, { ...seen, now: now + 86_400_000 }).quests.length).toBe(3)
})

test('every medal can be won, once', () => {
  const now = new Date(2026, 11, 27, 12).getTime()
  const rich = { ...BARE, bond: 150, quests: 25, owned: Object.fromEntries(WARES.map(ware => [ware.id, ware.price])) }
  const seen = { now, tallyOf: () => NO_TALLY, streak: 30, feats: new Set(['comeback', 'owl', 'swarm'] as const) }
  const { den, medals } = settle(rich, tallied({ edits: 100, searches: 500, passes: 100, commits: 100 }), seen)
  expect(medals.length).toBe(MEDALS.length)
  expect(settle(den, NO_TALLY, seen).medals).toEqual([])
})

test('a streak counts days in a row, and today does not break it', () => {
  const noon = new Date(2026, 11, 27, 12).getTime()
  const back = (...days: number[]) => days.reduce((all, day) => join(all, noted(noon - day * 86_400_000, { gold: 1 })), BLANK)
  expect([back(), back(0), back(1, 2), back(0, 1, 2), back(0, 2), back(2)].map(story => streakOf(story, noon))).toEqual([0, 1, 2, 3, 1, 0])
})

test('it says what it does, and never what a command was given', () => {
  const says = (tool: string, input: object) => jobOf(tool, { ...input }).says
  expect(says('Edit', { file_path: '/a/b/art.ts' })).toBe('forging art.ts')
  expect(says('Read', { file_path: 'C:\\x\\y.md' })).toBe('reading y.md')
  expect(says('Bash', { command: 'cd app && npm test' })).toBe('running tests')
  expect(says('Bash', { command: 'git add -A && git commit -m x && git push' })).toBe('pushing')
  expect(says('Bash', { command: 'TOKEN=secret curl -H "Authorization: abc" https://x' })).toBe('running curl')
  expect(['cd a; ./gradlew build', '"$X" y', 'export A=b\nmake all', '', 'KEY="two words" node x.js'].map(programOf)).toEqual(['gradlew', 'a command', 'make', 'a command', 'node'])
  for (const command of ['TOKEN=$(echo hunter2 | base64) curl x', 'PASSWORD="abc;hunter2 x" psql', 'export PASSWORD="abc;hunter2 x"', 'K=`a|hunter2` x', 'K=a\\ hunter2 x', 'cd a; K="x\\";hunter2" y', 'A=(b hunter2 c)', "K='a\nhunter2' x", 'cd a && cat <<E\nhunter2\nE']) expect(programOf(command)).not.toMatch(/hunter2/)
  expect([jobOf('WebSearch', {}).kind, jobOf('Agent', {}).kind, jobOf('mcp__x__get_section', {}).kind, jobOf('mcp__x__save', {}).kind]).toEqual(['web', 'call', 'sniff', 'use'])
  expect([captionOf('x', 2), captionOf('x', 42.9), captionOf('x', 125, 2)]).toEqual(['x', 'x · 42s', 'x +2 · 2m05s'])
})

test('only a push that sent something is a push', () => {
  const cases = [['git push', 'a..b main -> main', true], ['git push -u origin x 2>&1 | tail -1', '', true], ['git push --dry-run', '', false], ['git push -n | cat', '', false], ['git push 2>&1 | tail -n 5', '', true], ['git push', 'Everything up-to-date', false], ['git push', ' ! [rejected] main', false], ['git stash push', '', false], ['echo git push', '', false]] as const
  for (const [command, output, sent] of cases) expect(`${command}: ${hasPushed(command, output)}`).toBe(`${command}: ${sent}`)
})

test('the weather outside follows the session', () => {
  const calm = { fails: 0, context: 0, hasJustPassed: false, breed: 'red' } as const
  expect([calm, { ...calm, fails: 1 }, { ...calm, fails: 3 }, { ...calm, hasJustPassed: true }, { ...calm, context: 80 }, { ...calm, breed: 'frost' as const }].map(weatherOf)).toEqual(['clear', 'rain', 'storm', 'rainbow', 'fog', 'snow'])
})

const pairsOf = (cells: string) => {
  const words = new Uint32Array(Uint8Array.from(atob(cells), letter => letter.charCodeAt(0)).buffer)
  const pairs = new Set<string>()
  for (let i = 0; i < words.length; i += 3) pairs.add(`${words[i + 1]}:${words[i + 2]}`)
  return pairs.size
}

test('the cave with everything in it is full, and small enough for every surface', () => {
  const decor = new Set(['mushrooms', 'banner', 'crystals', 'fireflies', 'books', 'aurora'] as const)
  for (const weather of ['clear', 'rain', 'storm', 'fog', 'snow', 'rainbow'] as const) {
    for (const hour of [0, 6, 12, 19]) {
      const pose = { time: 7.1, fire: 1, hoard: 1, whelps: 3, treasures: 4, stage: 'ancient', breed: 'sapphire' } as const
      const { pixels } = paintLair(140, 60, hour, pose, { weather, decor })
      expect(pixels.some(color => color < 0)).toBe(false)
      // A terminal paints 1024 pairs of colors at once.
      expect(pairsOf(cellsOf(paintLair(140, 60, hour, pose, { weather, decor })))).toBeLessThan(1024)
      expect(svgOf(paintLair(96, 42, hour, pose, { weather, decor })).length).toBeLessThan(131_072)
    }
  }
})

test('words fit the row and the sky they are written on', () => {
  expect(captionCells('reading “x”.ts', 40, 0).length).toBe(40 * 16)
  expect(captionCells('a name far too long for it', 9, 0).length).toBe(9 * 16)
  expect([writable('ship it! 🚀', 100), writable('abcdef', 16), writable('🚀', 100)]).toEqual(['SHIP IT!', 'ABC', ''])
  expect(cellsOf(paintSky(80, 'ancient', 60, 2, 'frost', { hat: 'halo', hasSparks: true, text: 'HELLO' })).length).toBe(80 * skyRows('ancient') * 16)
  for (let time = 0; time < 7; time += 0.3) expect(cellsOf(paintFireworks(90, time)).length).toBe(90 * 14 * 16)
})

test('on a Mac it chimes after a long turn, and not when muted', async ($, on) => {
  const { sounds, chimes } = world(on, 400, true, { home: { HOME: '/Users/me' } })
  const long = { turnId: 'a', isAborted: false, durationMs: 40_000, answer: 'done', reason: 'answer' } as const
  await $.session.start(start)
  await $.turn.complete(long)
  expect([sounds, chimes]).toEqual([['sounds/chime.wav'], []])
  expect((await $.command.run(say('mute'))).text).toBe('It will be quiet.')
  await $.turn.complete(long)
  expect(sounds.length).toBe(1)
})

test('on Windows, Windows chimes; and a session nobody sits at is silent', async ($, on) => {
  const { sounds, chimes } = world(on, 400)
  const long = { turnId: 'a', isAborted: false, durationMs: 40_000, answer: 'done', reason: 'answer' } as const
  await $.session.start(start)
  await $.turn.complete(long)
  expect([sounds.length, chimes.length]).toEqual([0, 1])
  await $.session.start({ ...start, isInteractive: false })
  await $.turn.complete(long)
  expect(chimes.length).toBe(1)
})

test('a hat is bought and worn from the shop, on every surface', async ($, on) => {
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    if (surface === 'terminal') {
      world(on, 500)
      await $.session.start(start)
      expect((await $.command.run(say('buy halo'))).text).toMatch(/5500 more to go/)
      await $.command.run(say('shop'))
    }
    const ui = await $.ui.mount({ ...lairPane, surface })
    if (surface === 'terminal') await ui.press({ key: 'ware-wizard' })
    await ui.unmount()
    const again = await $.ui.mount({ ...lairPane, surface })
    expect((await again.find({ type: 'Text', text: /to spend/ }))?.text).toMatch(/^100 gold/)
    expect((await again.find({ key: 'ware-wizard' }))?.props.label).toBe('Take off')
    for (const page of ['quests', 'medals', 'lair', 'shop']) await again.press({ key: `page-${page}` })
    await again.unmount()
  }
  expect((await $.command.run(say('wear none'))).text).toBe('Its head is bare.')
  expect((await $.command.run(say('wear viking'))).text).toMatch(/do not have/)
  expect((await $.command.run(say('wear wizard'))).text).toBe('It wears the Wizard hat.')
})

test('the lair is a picture where there is no Raster', async ($, on) => {
  world(on, 400)
  await $.session.start(start)
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...lairPane, surface })
    expect((await ui.find({ type: 'Svg' }))?.props.source).toMatch(/^<svg/)
    await ui.unmount()
  }
})

test('tricks take trust, and then the sky is written on', async ($, on) => {
  const { clock, sites } = world(on, 400, true, { den: { bond: 29 } })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start(start)
  const sky = await $.ui.mount(underlay)
  expect((await $.command.run(say('trick'))).text).toMatch(/smoke rings/)
  expect((await $.command.run(say('write hello'))).text).toMatch(/bond of 30, and yours is 29/)
  await $.command.run(say('pet'))
  expect((await $.command.run(say('fireworks'))).text).toMatch(/bond of 75/)
  expect((await $.command.run(say('write hello'))).text).toBe('It takes off to write HELLO.')
  await clock.advance(1000)
  expect(sites.has('site:underlay')).toBe(true)
  // Across the window, and then as long again as the words hang there.
  await clock.advance(4000)
  expect(await sky.find({ type: 'Raster' })).toBeDefined()
  await clock.advance(3000)
  expect(await sky.find({ type: 'Raster' })).toBeUndefined()
  await sky.unmount()
})

test('two sessions spending at once cannot spend the same gold', async ($, on) => {
  // The other session bought the wizard hat after this one last looked.
  const { clock } = world(on, 450, false)
  on('command.register', () => ({ value: { command: 'wyrm' } }))
  let looks = 0
  let written: unknown
  on('store.get', (_, e) => {
    if (e.key === 'lair') return { value: { gold: 450 }, version: 1 }
    if (e.key !== 'den') return { value: undefined, version: 0 }
    return { value: looks++ === 0 ? {} : { owned: { wizard: 400 } }, version: 1 }
  })
  on('store.set', (_, e) => {
    if (e.key === 'den') written = e.value
    return { value: { isSet: true, version: 2 } }
  })
  await $.session.start(start)
  expect((await $.command.run(say('buy santa'))).text).toMatch(/could not be bought/)
  expect((written as { owned: object }).owned).toEqual({ wizard: 400 })
  await clock.advance(100)
})

test('tests that pass after three failed runs win a medal, whatever was fixed between', async ($, on) => {
  const { toasts } = world(on, 400)
  await $.session.start(start)
  for (let i = 0; i < 3; i++) {
    await $.tool.call({ tool: 'Bash', command: 'npm test -- broken' })
    await $.tool.call({ tool: 'Bash', command: 'ls' })
  }
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  await $.turn.complete({ turnId: 'a', isAborted: false, durationMs: 1000, answer: 'done', reason: 'answer' })
  expect(toasts.filter(text => /Phoenix/.test(text)).length).toBe(1)
})

test('the words over it say what it is at, and then how that went', async ($, on) => {
  const { clock, words } = world(on, 400)
  await $.session.start(start)
  const ui = await $.ui.mount(band())
  const run = $.tool.call({ tool: 'Bash', command: 'npm test -- slow' })
  await clock.advance(5000)
  await run
  await clock.advance(200)
  expect(words).toContain('running tests')
  expect(words).toContain('running tests · 4s')
  expect(words.at(-1)).toMatch(/^tests pass ✓ \+10$/)
  await ui.unmount()
})

test('a quest finished before midnight is paid after it, and a lagging clock pays nothing twice', () => {
  const late = new Date(2026, 11, 28, 0, 3).getTime()
  const full = tallied(Object.fromEntries(Object.keys(NO_TALLY).map(deed => [deed, 99])))
  const tallyOf = (day: string) => (day === '2026-12-27' ? full : NO_TALLY)
  const seen = { now: late, tallyOf, streak: 0, feats: new Set<never>() }
  for (const day of ['2026-12-27', '2026-12-20']) {
    const { den, quests } = settle({ ...BARE, day }, NO_TALLY, seen)
    expect([quests.length, den.day, den.done]).toEqual([3, '2026-12-28', []])
    expect(settle(den, NO_TALLY, { ...seen, now: late - 600_000 })).toMatchObject({ quests: [], den: { day: '2026-12-28' } })
    expect(settle(den, NO_TALLY, seen).quests).toEqual([])
  }
})

test('a purchase the store refused is kept and saved later, and gold of other sessions counts', async ($, on) => {
  world(on, 380, false)
  on('command.register', () => ({ value: { command: 'wyrm' } }))
  let isBroken = true
  let gold = 380
  let written: unknown
  on('store.get', (_, e) => (e.key === 'lair' ? { value: { gold }, version: 1 } : e.key === 'den' ? { value: written, version: 1 } : { value: undefined, version: 0 }))
  on('store.set', (_, e) => {
    if (e.key === 'den') {
      if (isBroken) return { deny: 'busy' }
      written = e.value
    }
    return { value: { isSet: true, version: 2 } }
  })
  await $.session.start(start)
  gold = 480
  expect((await $.command.run(say('buy wizard'))).text).toMatch(/is yours/)
  expect(written).toBeUndefined()
  isBroken = false
  await $.command.run(say('pet'))
  expect(written).toMatchObject({ owned: { wizard: 400 }, hat: 'wizard' })
})

test('a commit told to be quiet still counts, unless git says it made none', () => {
  const cases = [
    ['git commit -qm x', '', true],
    ['git add -A; git commit -q -F - <<\'E\'\nDon\'t stop\nE\ngit push -q 2>&1 | tail -1', '', true],
    ['git commit -qam "a; b" -m "c" | cat', 'warning: LF will be replaced by CRLF', true],
    ['git -c core.autocrlf=false commit -q -m x; git status -sb', '## main', true],
    ['git commit -m x > /dev/null; ls', 'a', true],
    ['git commit -qm x; git status', 'On branch main\nnothing to commit, working tree clean', false],
    ['git commit -qm x; ls', 'error: pathspec', false],
    ['git commit -m x | tail -1', ' 1 file changed', false],
    ['git commit --dry-run -q; ls', '', false],
    ['gh pr merge 4 --match-head-commit abc -q; ls', '', false],
    ['cat > a.sh <<E\ngit commit -qm x\nE', '', false],
    ['echo "\ngit commit -qm x"', '', false],
    ['echo $((1<<n))\ngit commit -qm x', '', true],
    ['git commit -qm x 2>&1 | tail -5', 'husky - pre-commit hook exited with code 1', false],
    ['git -c a=b -C "C:/My Repo" commit -qm x; ls', '', true],
  ] as const
  for (const [command, output, made] of cases) expect(`${command}: ${hasCommitted(command, output)}`).toBe(`${command}: ${made}`)
})

test('pull requests opened and merged are told from those that were not', () => {
  const url = 'https://github.com/a/b/pull/7'
  expect(hasOpened('gh pr create --title "x" --body "y"', url)).toBe(true)
  expect(hasOpened('gh pr create --title x | tail -1', 'a pull request for branch "x" already exists:\n' + url)).toBe(false)
  expect(hasOpened('gh pr view 7 --json url', url)).toBe(false)
  expect(hasMerged('CONFIRMED_BY_USER=1 gh pr merge 7 --squash', '')).toBe(true)
  expect(hasMerged('gh pr merge 7 --squash; ls', 'X Pull request a/b#7 is not mergeable: the base branch policy prohibits the merge.')).toBe(false)
  for (const said of ['! Pull request a/b#7 was already merged', '--merge, --rebase, or --squash required when not running interactively', 'unknown flag: --squish', 'error connecting to api.github.com', 'To get started with GitHub CLI, please run:  gh auth login']) expect(hasMerged('gh pr merge 7 2>&1 | tail -3', said)).toBe(false)
  for (const how of ['--auto', '--help']) expect(hasMerged(`gh pr merge 7 ${how}`, '')).toBe(false)
  expect(hasMerged('echo "gh pr merge 7"', '')).toBe(false)
})

test('a longer line is named by a program it knows, and still shows nothing else', () => {
  const says = (command: string) => jobOf('Bash', { command }).says
  expect(['S=/tmp/x; cd $S && node a.mjs', 'cat a | jq .b', 'for i in 1 2; do curl x; done', "python - <<'E'\nprint('x')\nE", 'mkdir -p a', 'frobnicate --now'].map(says)).toEqual(['node', 'jq', 'curl', 'python', 'mkdir', 'frobnicate'].map(name => `running ${name}`))
  expect(['cd a && npm run build', 'gh pr merge 7', 'gh pr create --title x', 'git push && gh pr merge 7'].map(says)).toEqual(['building', 'merging', 'opening a pull request', 'merging'])
  expect(jobOf('PowerShell', { command: '$x = 1; Get-ChildItem C:/' }).says).toBe('running Get-ChildItem')
  expect(says("Set-Content a @'\nit's\nGet-Hunter2\n'@")).toBe('running Set-Content')
  expect(says('$x = "say `"hi\nGet-Hunter2')).not.toMatch(/Hunter2/)
  for (const command of ['K="a" hunter2 x', "K='it''s'; hunter2; ls", 'cd "a\\" ; hunter2', '$(hunter2) | y', 'K=x; hunter2']) expect(says(command)).not.toMatch(/hunter2/)
})

test('a merge earns the most, and a quiet commit what any commit does', async ($, on) => {
  const { clock, words } = world(on, 400)
  await $.session.start(start)
  const ui = await $.ui.mount(band())
  for (const command of ['git commit -qm x', 'gh pr create --title x', 'gh pr merge 7 --squash']) {
    await $.tool.call({ tool: 'Bash', command })
    await clock.advance(200)
  }
  for (const said of ['committed ✓ +5', 'pull request open ↑ +6', 'merged ✓ +16']) expect(words).toContain(said)
  await ui.unmount()
})

test('a spare is read only when it is whole, and the fullest one wins', () => {
  const spare = (at: number, gold: number) => spareFrom(JSON.stringify({ at, kept: { lair: { gold } } }))
  expect([undefined, '', '\0\0\0', '{"at":1}', '{"at":1,"kept":{"lair":{"gold":0}}}'].map(spareFrom)).toEqual([undefined, undefined, undefined, undefined, undefined])
  expect(fullest([spare(1, 10), undefined, spare(2, 30), spare(3, 20)])?.kept).toEqual({ lair: { gold: 30 } })
  expect(['\0\0', '', '{"lair":', '{}\n\t '].map(isSpoilt)).toEqual([true, true, true, false])
})

const STORE_FILE = 'C:/Users/me/.claude/plugins/store/hoard-wyrm_x-1.json'
const spareFile = (day: number) => `C:/Users/me/.claude/backups/${spareName(day)}`

/** A store that refuses everything while `isRefusing` says so. */
const shaky = (on: On, held: Record<string, unknown>, isRefusing: (e: { key: string; isSetting: boolean }) => boolean) => {
  const versions: Record<string, number> = {}
  on('command.register', () => ({ value: { command: 'wyrm' } }))
  on('store.get', (_, e) => (isRefusing({ key: e.key, isSetting: false }) ? { deny: 'refused' } : { value: held[e.key], version: e.key in held ? (versions[e.key] ?? 1) : 0 }))
  on('store.set', (_, e) => {
    if (isRefusing({ key: e.key, isSetting: true })) return { deny: 'refused' }
    const version = e.key in held ? (versions[e.key] ?? 1) : 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    held[e.key] = e.value
    versions[e.key] = version + 1
    return { value: { isSet: true, version: version + 1 } }
  })
}
const goldIn = (value: unknown) => lairFrom(value).gold
const ended = (turnId: string) => ({ turnId, isAborted: false, durationMs: 1000, answer: 'done', reason: 'answer' }) as const

test('a save full of nothing is moved aside, and the fullest copy put back', async ($, on) => {
  const files = new Map([
    [STORE_FILE, '\0\0\0\0'],
    ['C:/Users/me/.claude/plugins/store/other_x-1.json', '\0\0'],
    [spareFile(1), JSON.stringify({ at: 1, kept: { lair: { gold: 100 } } })],
    [spareFile(2), JSON.stringify({ at: 2, kept: { lair: { gold: 350, pets: 4 }, den: { bond: 12 } } })],
    [spareFile(3), '\0\0\0'],
  ])
  const { toasts, clock } = world(on, 0, false, { files })
  const held: Record<string, unknown> = {}
  shaky(on, held, () => files.has(STORE_FILE))
  const started = $.session.start(start)
  await clock.advance(1000)
  await started
  expect(held).toEqual({ lair: { gold: 350, pets: 4 }, den: { bond: 12 } })
  expect(toasts.filter(text => /went back to its copy/.test(text)).length).toBe(1)
  expect([...files.keys()].filter(path => path.startsWith(`${STORE_FILE}.spoilt-`)).length).toBe(1)
  expect(files.has('C:/Users/me/.claude/plugins/store/other_x-1.json')).toBe(true)
})

test('a save a little behind its copy goes back to it, and is not counted twice', async ($, on) => {
  const files = new Map([[spareFile(4), JSON.stringify({ at: 1, kept: { lair: { gold: 42_000 } } })]])
  world(on, 0, false, { files })
  const held: Record<string, unknown> = { lair: { gold: 41_990 } }
  shaky(on, held, () => false)
  await $.session.start(start)
  expect(goldIn(held.lair)).toBe(42_000)
})

test('a copy that could not be put back is kept, and put back by the next session', async ($, on) => {
  const today = spareFile(new Date(0).getDay())
  const files = new Map([[today, JSON.stringify({ at: 1, kept: { lair: { gold: 42_000 } } })]])
  const { toasts, clock } = world(on, 0, false, { files })
  const held: Record<string, unknown> = {}
  let isStarting = true
  shaky(on, held, ({ isSetting }) => isSetting && isStarting)
  const started = $.session.start(start)
  await clock.advance(5000)
  await started
  expect(toasts.filter(text => /cannot save/.test(text)).length).toBe(1)

  isStarting = false
  for (const turnId of ['a', 'b']) {
    await $.tool.call({ tool: 'Bash', command: 'ls' })
    await $.turn.complete(ended(turnId))
  }
  const little = goldIn(held.lair)
  expect(little).toBeGreaterThan(0)
  expect(little).toBeLessThan(1_000)
  expect(goldIn(spareFrom(files.get(today))?.kept.lair)).toBe(42_000)

  await $.session.start(start)
  expect(goldIn(held.lair)).toBe(42_000)
})

test('a session that recovers late does not undo what was bought since', async ($, on) => {
  const files = new Map([[spareFile(4), JSON.stringify({ at: 1, kept: { lair: { gold: 42_000 }, den: { bond: 5 } } })]])
  world(on, 0, false, { files })
  const held: Record<string, unknown> = {}
  const bought = { bond: 5, owned: { party: 40 } }
  let reads = 0
  // The other session finishes between this one's look at the gold and its first write.
  shaky(on, held, ({ key, isSetting }) => {
    if (isSetting && key === 'den' && reads++ === 0) Object.assign(held, { lair: { gold: 42_000 }, den: bought })
    return false
  })
  await $.session.start(start)
  expect(held).toEqual({ lair: { gold: 42_000 }, den: bought })
})

test('what is kept is copied when a turn ends, and a save with more is never replaced', async ($, on) => {
  const files = new Map([[spareFile(1), JSON.stringify({ at: 9e12, kept: { lair: { gold: 399 } } })]])
  world(on, 400, true, { files })
  await $.session.start(start)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.turn.complete(ended('a'))
  const gold = goldIn(spareFrom(files.get(spareFile(new Date(0).getDay())))?.kept.lair)
  expect(gold).toBeGreaterThan(400)
  expect(gold).toBeLessThan(700)
})

test('it says once when it cannot save', async ($, on) => {
  const { toasts } = world(on, 0, false)
  on('command.register', () => ({ value: { command: 'wyrm' } }))
  on('store.get', () => ({ deny: 'busy' }))
  on('store.set', () => ({ deny: 'busy' }))
  await $.session.start(start)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  for (const turnId of ['a', 'b']) await $.turn.complete({ turnId, isAborted: false, durationMs: 1000, answer: 'done', reason: 'answer' })
  expect(toasts.filter(text => /cannot save/.test(text)).length).toBe(1)
})
