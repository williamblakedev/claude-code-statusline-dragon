import { expect, test } from 'claude-code/testing'
import { BREED_NAMES, paint, paintSky, skyRows } from './art'
import { cellsOf } from './pixels'

for (const [columns, rows] of [[52, 9], [130, 9], [111, 9], [46, 8], [100, 7], [40, 6]] as const) {
  test(`every pose packs to a full grid of ${columns} x ${rows}`, () => {
    for (const stage of ['egg', 'whelp', 'wyrm', 'elder', 'ancient'] as const) {
      for (let i = 0; i < 14; i++) {
        const cells = cellsOf(
          paint(columns, { time: i * 0.7, fire: i % 3 ? 0 : 1, hoard: i / 14, stage, lean: (i % 7) - 3, roar: i / 14, love: i / 5, whelps: i % 4, isAway: i === 13, treasures: i % 5, coins: { age: i / 10, count: i, seed: i }, breed: BREED_NAMES[i % 6], face: (['awake', 'drowsy', 'asleep', 'cross'] as const)[i % 4], isAlert: i % 5 === 0, heat: i / 14, hat: ([undefined, 'party', 'santa', 'wizard', 'viking', 'tophat', 'halo'] as const)[i % 7], isForging: i % 4 === 1, raven: i % 3 ? undefined : i / 2, comet: i / 9, rings: i / 4, guest: { kind: (['mouse', 'knight', 'bat'] as const)[i % 3]!, age: i / 2 } }, rows * 2),
        )
        expect(cells.length).toBe(columns * rows * 16)
      }
    }
  })
}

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
