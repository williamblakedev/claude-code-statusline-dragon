import { expect, mock, test } from 'claude-code/testing'
import { cellsOf, paint } from './art'

const band = (props: { isWorking?: boolean; bodyColumns?: number; maxRows?: number } = {}) =>
  ({
    plugin: 'hoard-wyrm',
    component: 'AbovePrompt',
    requestId: 'above',
    surface: 'terminal',
    props: { hasSurvey: false, isWorking: true, isCollapsed: false, maxRows: 20, bodyColumns: 100, scroll: { offset: 0, bodyRows: 19 }, view: {}, ...props },
  }) as const

const cases = [
  ['a roomy terminal gets the large dragon', {}, 72],
  ['a short terminal gets the small one', { maxRows: 9 }, 48],
  ['a narrow terminal gets the small one', { bodyColumns: 60 }, 48],
  ['too narrow for either gets none', { bodyColumns: 47 }, undefined],
  ['too short for either gets none', { maxRows: 7 }, undefined],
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
  for (const [columns, rows] of [[72, 11], [48, 7]] as const) {
    for (let time = 0; time < 30; time += 0.4) {
      const cells = cellsOf(paint(columns, { time, fire: (time * 3) % 1, hoard: time / 30 }))
      expect(cells.length).toBe(columns * rows * 16)
    }
  }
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
