// What a dragon breathes, wears and sends for, and what it writes on the sky. Pure.

import { ART_HEIGHT, blank, clamp, CLEAR, cover, dot, FLAME, noise, pick, type Picture, type Point, type Ramp, stamp } from './pixels'

// ---------- breath ----------

type BreathKind = 'flame' | 'venom' | 'lightning' | 'arcane' | 'shards'
export type Breath = { kind: BreathKind; ramp: Ramp }

const WHITE_HOT = 0xf4fbff
/** Seen from the mouth: how far along a point is, 0 to 1, and how far off the middle line. */
type Jet = { x: number; y: number; far: number; off: number; time: number; heat: number }

const jets: Record<BreathKind, (jet: Jet, ramp: Ramp) => number> = {
  /** Rolling tongues, hot at the mouth, breaking up at the far end. */
  flame: ({ x, y, far, off, time, heat }, ramp) => {
    const roll = Math.sin(x * 0.9 - time * 13) * 0.8 + Math.sin(x * 0.45 - time * 8 + 2) * 0.9
    const spread = (1.1 + far * 6) * (1 + heat * 0.35)
    const torn = noise(Math.floor(x * 1.1 - time * 15), Math.floor(y * 1.1)) * far * 0.7
    const light = 1 - Math.abs(off - roll * far * 1.2) / spread - torn - far * 0.25

    if (light <= 0.02) return CLEAR

    // Kept up for long, it burns white from the mouth outward.
    return light > 1.25 - heat * 0.65 ? WHITE_HOT : pick(ramp, light * (1.15 + heat * 0.25))
  },
  /** A slow, heavy cloud full of bubbles. */
  venom: ({ x, y, far, off, time, heat }, ramp) => {
    const billow = Math.sin(x * 0.5 - time * 5) * 1.4 + Math.sin(x * 0.23 - time * 3) * 1.2
    const spread = (1 + far * 8) * (1 + heat * 0.3)
    const light = 1 - Math.abs(off - billow * far) / spread - far * 0.35
    const clump = noise(Math.floor(x * 0.55 - time * 7), Math.floor(y * 0.55 + time))

    if (light < clump * (0.25 + far * 0.6)) return CLEAR

    return clump > 0.86 ? ramp[ramp.length - 1]! : pick(ramp, light * 0.9 + clump * 0.2)
  },
  /** Bolts that jump twelve times a second. */
  lightning: ({ x, far, off, time, heat }, ramp) => {
    const beat = Math.floor(time * 12)
    const bolt = (which: number, reach: number) => {
      const knee = (n: number) => (noise(n + which * 50, beat) - 0.5) * reach * Math.min(1, far * 3)
      const at = x / 4
      const n = Math.floor(at)

      return Math.abs(off - knee(n) - (knee(n + 1) - knee(n)) * (at - n))
    }
    const near = Math.min(bolt(0, 6), far > 0.25 ? bolt(1, 13) + 0.4 : 9, heat > 0.3 ? bolt(2, 15) + 0.2 : 9)

    return near < 0.65 ? ramp[ramp.length - 1]! : near < 1.2 ? ramp[3]! : near < 2 && noise(Math.floor(x), beat) > 0.45 ? ramp[1]! : CLEAR
  },
  /** Two strands wound about each other, shedding stars. */
  arcane: ({ x, y, far, off, time, heat }, ramp) => {
    const wide = 0.6 + far * (4 + heat * 1.5)
    const turn = x * 0.42 - time * 11
    const near = Math.min(Math.abs(off - Math.sin(turn) * wide), Math.abs(off + Math.sin(turn) * wide))
    const isFront = Math.cos(turn) > 0

    if (near < 0.95 - far * 0.2) return pick(ramp, (isFront ? 0.98 : 0.55) - far * 0.25)
    if (Math.abs(off) < wide * 0.8 && noise(Math.floor(x - time * 14), Math.floor(y)) > 0.94 - heat * 0.05) return ramp[ramp.length - 1]!

    return Math.abs(off) < 0.5 && far < 0.5 ? ramp[1]! : CLEAR
  },
  /** Splinters of ice in a thin mist. */
  shards: ({ x, y, far, off, time, heat }, ramp) => {
    const spread = 1 + far * 7
    const edge = Math.abs(off) / spread
    if (edge > 1) return CLEAR
    const row = Math.floor(y)
    // Each row flies at its own speed, so the splinters pass one another.
    const splinter = noise(Math.floor((x - time * (26 + noise(row, 4) * 16)) / 3), row)

    if (splinter > 0.5 + far * 0.28 - heat * 0.12) return pick(ramp, 1.05 - edge * 0.5 - far * 0.3)

    return noise(Math.floor(x * 0.7 - time * 9), row) > 0.55 + far * 0.35 ? ramp[1]! : CLEAR
  },
}

/** A breath from the mouth to `to`, or as far as the picture goes. `heat`, 0 to 1, grows while one job keeps it at it. */
export function paintBreath(picture: Picture, scale: number, { time, fire, heat = 0, size = 1, to, breath }: { time: number; fire: number; heat?: number; size?: number; to?: number; breath: Breath }, [mouthX, mouthY]: Point) {
  const right = Math.min(picture.width / scale, to ?? Infinity)
  const reach = (right - mouthX) * Math.min(1, fire * 1.15) * (to === undefined ? size : 1)
  if (reach <= 0) return
  // Aimed at something near, it falls steeper and stays narrow.
  const fall = to === undefined ? 2.6 : 3.4
  const jet = jets[breath.kind]

  cover(picture, scale, [mouthX, 0, right, ART_HEIGHT], (x, y) => {
    const far = (x - mouthX) / reach

    return far > 1 ? CLEAR : jet({ x, y, far: to === undefined ? far : far * 0.4, off: (y - mouthY - far * fall) / size, time, heat }, breath.ramp)
  })
}

// ---------- at work ----------

const ANVIL = ['aaaaaa', ' AAAA ', '  AA  ', ' AAAA ']
export const ANVIL_X = 62

/** An anvil on the floor, and what flies off it. */
export function paintAnvil(picture: Picture, scale: number, shift: number, time: number, isStruck: boolean, sparks: Ramp) {
  const left = Math.round((ANVIL_X + shift) * scale)
  const top = picture.height - ANVIL.length
  stamp(picture, left, top, ANVIL, { a: isStruck ? sparks[3]! : 0x9aa3ad, A: 0x59616b })
  if (!isStruck) return

  for (let i = 0; i < 9; i++) {
    const age = (time * 1.9 + noise(i, 1)) % 1
    const x = left + 2 + (noise(i, Math.floor(time * 1.9 + noise(i, 1))) - 0.3) * 18 * age
    dot(picture, x, top - 1 - (age - age * age) * (14 + i), pick(sparks, 1.1 - age * 0.7))
  }
}

const RAVEN = [['k   k  ', ' kkkkky', '   kk  '], ['       ', ' kkkkky', 'k kkk  ']]
const RAVEN_SECONDS = 2.6

/** A raven to the edge of the world and back, a letter in its claws on the way home. */
export function paintRaven(picture: Picture, age: number, nose: number) {
  const round = (age / RAVEN_SECONDS) % 2
  const isHomeward = round >= 1
  const along = isHomeward ? 2 - round : round
  const x = Math.round(nose + 3 + (picture.width - nose + 4) * along)
  const y = Math.round(picture.height * (0.3 - Math.sin(along * Math.PI) * 0.12))
  const wings = RAVEN[Math.floor(age * 7) % 2]!
  stamp(picture, x, y, isHomeward ? wings.map(row => [...row].reverse().join('')) : wings, { k: 0x7d8bb0, y: 0xe0ab52 })
  if (isHomeward) stamp(picture, x + 2, y + 3, ['ww', 'wr'], { w: 0xf4ead0, r: 0xe0405a })
}

/** A push: a fireball hurled off the edge, trailing embers. */
export const COMET_SECONDS = 1.6
export function paintComet(picture: Picture, scale: number, age: number, [mouthX, mouthY]: Point, ramp: Ramp) {
  const at = (then: number): Point => [(mouthX + then * then * 34 + then * 22) * scale, (mouthY - Math.sin(Math.min(1, then / 1.1) * Math.PI) * 6 + then) * scale]

  for (let i = 14; i >= 0; i--) {
    const then = age - i * 0.035
    if (then < 0) continue
    const [x, y] = at(then)
    const light = 1 - i / 15
    if (i === 0) stamp(picture, Math.round(x) - 1, Math.round(y) - 1, [' a ', 'aba', ' a '], { a: ramp[4]!, b: ramp[5]! })
    else dot(picture, x, y + (noise(i, Math.floor(age * 20)) - 0.5) * i * 0.35, pick(ramp, light))
  }
}

/** Three smoke rings, one through the other. */
export const RING_SECONDS = 4
export function paintRings(picture: Picture, scale: number, age: number, [x, y]: Point) {
  for (let i = 0; i < 3; i++) {
    const old = age - i * 0.55
    if (old < 0 || old > 2.6) continue
    const middle = x + 1 + old * (15 - i * 2)
    const tall = 1.2 + old * 2.3
    const color = old < 0.9 ? 0xd8cfc0 : old < 1.7 ? 0x9b9285 : 0x625b50

    cover(picture, scale, [middle - tall, y - tall - 2, middle + tall, y + tall + 2], (px, py) => {
      const gone = Math.hypot((px - middle) / 0.45, py - y + old) / tall

      return gone > 0.72 && gone < 1.12 ? color : CLEAR
    })
  }
}

// ---------- hats ----------

type HatArt = { rows: readonly string[]; left: number }
const HATS = {
  party: { rows: ['  Y  ', '  P  ', ' PCP ', ' CPC ', 'PCPCP'], left: -4 },
  santa: { rows: ['W RR  ', ' RRRR ', ' RRRRR', ' WWWWW'], left: -5 },
  wizard: { rows: ['   U  ', '  UU  ', '  UYU ', ' UUUU ', 'UUUUUU'], left: -5 },
  viking: { rows: ['W    W', 'WW  WW', ' SSSS ', 'SSGGSS'], left: -5 },
  tophat: { rows: [' KKK ', ' KKK ', ' RRR ', 'KKKKK'], left: -4 },
  halo: { rows: [' YYYY ', 'Y    Y', ' YYYY ', '      '], left: -4 },
  crown: { rows: ['G G G', 'GRGRG'], left: -3 },
} as const satisfies Record<string, HatArt>
const HAT_COLORS = { Y: 0xffe27a, P: 0xf0567c, C: 0x5cc9e0, R: 0xe0405a, W: 0xf6f1e6, U: 0x6a4fd0, S: 0x9aa7b4, G: 0xffdc74, K: 0x565a72 }
export type Hat = keyof typeof HATS

/** Sets a hat down with its brim just over the eye at `x`, `y`, in whole pixels; short of room, it loses its tip. */
export function paintHat(picture: Picture, hat: Hat, x: number, y: number) {
  const { rows, left } = HATS[hat]
  stamp(picture, x + left, y - 1 - rows.length, rows, HAT_COLORS)
}

// ---------- the sky ----------

// Three bits to a row, five rows to a letter.
const FONT: Record<string, string> = {
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644',
  Q: '25563', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247',
  0: '75557', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34757', 7: '71222', 8: '75757', 9: '75716',
  '!': '22202', '?': '61202', '.': '00002', ',': '00024', '-': '00700', '+': '02720', '/': '11244', ':': '02020', "'": '22000', '#': '57575', '<': '12421', '>': '42124', ' ': '00000',
}
const LETTER = 4
export const WRITING_SECONDS = 2.5

/** What of `text` can be written on a sky this wide. */
export const writable = (text: string, columns: number) =>
  [...text.toUpperCase()].filter(letter => FONT[letter] !== undefined).join('').trim().slice(0, Math.max(0, Math.floor((columns - 4) / LETTER)))

/** Words in smoke: each puff appears once the tail at `tail` is past it. */
export function paintWriting(picture: Picture, text: string, tail: number, ramp: Ramp) {
  const size = text.length * LETTER * 2 <= picture.width - 4 ? 2 : 1
  const left = Math.floor((picture.width - text.length * LETTER * size) / 2)
  const top = Math.floor((picture.height - 5 * size) / 2)

  for (let i = 0; i < text.length; i++) {
    const rows = FONT[text[i]!] ?? FONT[' ']!
    for (let y = 0; y < 5 * size; y++) {
      for (let x = 0; x < 3 * size; x++) {
        if (!(Number(rows[Math.floor(y / size)]) & (4 >> Math.floor(x / size)))) continue
        const px = left + i * LETTER * size + x
        const since = tail - px
        // Fresh puffs glow and settle into smoke.
        if (since > 0) dot(picture, px, top + y, since < 5 ? ramp[5]! : since < 14 ? ramp[4]! : since < 30 ? ramp[3]! : noise(px, y) > 0.35 ? 0xe9e2d4 : 0xc9c0b0)
      }
    }
  }
}

export const FIREWORK_ROWS = 14
export const FIREWORK_SECONDS = 6
const SHELLS: readonly Ramp[] = [FLAME, [0x123a6e, 0x1f62b8, 0x3a8df0, 0x7dbdff, 0xc2e2ff, 0xffffff], [0x4d1560, 0x82259e, 0xb845d6, 0xdd86f2, 0xf2c4ff, 0xffffff], [0x12502c, 0x1f8048, 0x34b868, 0x7ce09c, 0xc4f7d2, 0xffffff]]

export function paintFireworks(columns: number, time: number): Picture {
  const sky = blank(columns, FIREWORK_ROWS * 2)

  for (let i = 0; i < 11; i++) {
    const age = time - i * 0.42
    if (age < 0 || age > 1.9) continue
    const x = columns * (0.1 + noise(i, 3) * 0.8)
    const y = sky.height * (0.25 + noise(i, 5) * 0.25)
    const ramp = SHELLS[i % SHELLS.length]!

    // Up on a spark, then out.
    if (age < 0.4) {
      const up = sky.height - (sky.height - y) * (age / 0.4)
      dot(sky, x, up, ramp[5]!)
      dot(sky, x, up + 1, ramp[3]!)
      continue
    }
    const open = age - 0.4
    const reach = (5 + noise(i, 8) * 5) * (1 - Math.exp(-open * 3.5))
    for (let k = 0; k < 26; k++) {
      const angle = (k / 26) * 2 * Math.PI
      const far = reach * (k % 2 ? 1 : 0.6)
      if (open > 0.9 && noise(k, Math.floor(time * 12)) > 0.55) continue
      // Each star drags a short tail.
      for (const back of [1.8, 0.9, 0]) dot(sky, x + Math.cos(angle) * Math.max(0, far - back) * 1.25, y + Math.sin(angle) * Math.max(0, far - back) + open * open * 3, pick(ramp, clamp(1.1 - open * 0.45 - back * 0.25, 0.2, 1)))
    }
  }

  return sky
}
