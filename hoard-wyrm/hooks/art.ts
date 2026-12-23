// The wyrm, painted as pixels: two to a terminal row, packed as half blocks. scene.ts builds its cave around this.
// Pure: a pose in, a picture out. Shapes are placed in a 72 x 25 space and scaled to fit its
// height; a wider picture makes the dragon longer, not larger.

export type Stage = 'egg' | 'whelp' | 'wyrm' | 'elder' | 'ancient'

export const BREED_NAMES = ['red', 'emerald', 'sapphire', 'amethyst', 'obsidian', 'frost'] as const
export type Breed = (typeof BREED_NAMES)[number]
/** What its eyes do; `cross` also steams. */
export type Face = 'awake' | 'drowsy' | 'asleep' | 'cross'
export type Guest = 'mouse' | 'knight' | 'bat'

export type Pose = {
  /** Seconds since the dragon woke; every idle movement follows it. */
  time: number
  /** 0 shut mouth, 1 full flame. */
  fire: number
  /** 0 a few coins, 1 a heap. */
  hoard: number
  stage?: Stage
  /** Whole steps from -LEAN_STEPS, recoiling, to LEAN_STEPS, nose to the ground. */
  lean?: number
  /** Seconds since a roar or a petting began; absent, neither. */
  roar?: number
  love?: number
  /** Coins on their way down to the hoard: seconds since they dropped, how many, and a number that scatters them. */
  coins?: { age: number; count: number; seed: number }
  /** Treasures standing in the hoard, in the order they are found. */
  treasures?: number
  /** Little ones beside the hoard. */
  whelps?: number
  breed?: Breed
  face?: Face
  /** Someone is waiting for an answer: a mark over its nose. */
  isAlert?: boolean
  /** Someone passing through, and how many seconds ago they came. */
  guest?: { kind: Guest; age: number }
  /** Off flying: only the hoard and the little ones are drawn. */
  isAway?: boolean
}

export const LEAN_STEPS = 3
export const MAX_WHELPS = 3

export type Picture = { width: number; height: number; pixels: Int32Array }

const ART_WIDTH = 72
/** Air above the body, for the wings to rise into. */
const HEADROOM = 3
const ART_HEIGHT = 22 + HEADROOM
const CLEAR = -1
/** Samples per pixel along each axis. */
const SAMPLES = 2

type Point = readonly [x: number, y: number]
type Knot = readonly [x: number, y: number, radius: number]
export type Ramp = readonly number[]

// Dark to light.
const BELLY: Ramp = [0x8a5a24, 0xb98236, 0xe0ab52, 0xf7cf7c]
const BONE: Ramp = [0x9c8455, 0xd6bf87, 0xfff0c4]
export const GOLD: Ramp = [0x6e4510, 0xa66f18, 0xd89a28, 0xf2b93b, 0xffdc74, 0xfff6cf]
const GEMS: Ramp = [0x3fc6a0, 0x5aa5ee, 0xd863b4]
export const FLAME: Ramp = [0x8f1d12, 0xd9401a, 0xff7a1f, 0xffb52e, 0xffe27a, 0xfffbe0]
/** Each breed's hide, near wing, far side and outline. */
const BREEDS: Record<Breed, { HIDE: Ramp; WING: Ramp; FAR: Ramp; OUTLINE: number }> = {
  red: {
    HIDE: [0x4a120f, 0x7a1f17, 0xa83222, 0xd04a2e, 0xee6f42, 0xffa062],
    WING: [0x4c1712, 0x6e2418, 0x96361f, 0xbd5229],
    FAR: [0x2c0d0c, 0x401410, 0x571c15, 0x6b2519],
    OUTLINE: 0x250807,
  },
  emerald: {
    HIDE: [0x0b3320, 0x14532f, 0x1f7a42, 0x2fa35a, 0x5cc97c, 0x9cecab],
    WING: [0x0e3a26, 0x17553a, 0x227a4c, 0x36a064],
    FAR: [0x08251a, 0x0e3424, 0x144530, 0x1b573b],
    OUTLINE: 0x06180f,
  },
  sapphire: {
    HIDE: [0x10224f, 0x183a80, 0x2356b0, 0x3a78d6, 0x69a2f0, 0xa9cfff],
    WING: [0x13234a, 0x1c3870, 0x27529c, 0x3a72c4],
    FAR: [0x0b1733, 0x112148, 0x182d5e, 0x203b76],
    OUTLINE: 0x070f24,
  },
  amethyst: {
    HIDE: [0x351250, 0x55207c, 0x7833a6, 0x9c4fcc, 0xc07de8, 0xe2b5ff],
    WING: [0x34144c, 0x4e2070, 0x6e3196, 0x9148bc],
    FAR: [0x200c30, 0x2f1346, 0x401b5c, 0x522574],
    OUTLINE: 0x180824,
  },
  obsidian: {
    HIDE: [0x1f1f28, 0x30303c, 0x464656, 0x606073, 0x85859a, 0xb8b8ca],
    WING: [0x3a0d12, 0x571419, 0x7a1e22, 0xa02c2c],
    FAR: [0x17171e, 0x20202a, 0x2b2b37, 0x373745],
    OUTLINE: 0x0c0c12,
  },
  frost: {
    HIDE: [0x3c5666, 0x5b7f92, 0x7fa8ba, 0xa6cbd9, 0xcbe6ef, 0xf0fbff],
    WING: [0x3a5a78, 0x4f7a9c, 0x6d9cbf, 0x93bfdc],
    FAR: [0x24384a, 0x304a60, 0x3e5e78, 0x4d7290],
    OUTLINE: 0x182630,
  },
}

export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
export const pick = (ramp: Ramp, light: number) => ramp[clamp(Math.floor(light * ramp.length), 0, ramp.length - 1)] ?? 0

/** A steady pseudo-random number from 0 to 1 for a pair of integers. */
export const noise = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453

  return n - Math.floor(n)
}

// The body repeats every LOOP_FRAMES frames, so each is drawn once and kept; drawing one is the costly part.
const LOOP_FRAMES = 36
const LOOP_SECONDS = 7.2
const FIRE_STEPS = 3
const MAX_BODIES = 1500
const bodies = new Map<string, Picture>()

// How the extra length of a wide picture is shared out, by where each part ends; the rest is air for the fire.
const STRETCHES = [{ from: 5, to: 23, share: 0.4 }, { from: 23, to: 38, share: 0.29 }, { from: 38, to: 47, share: 0.17 }] as const
/** Where `x` of the 72-wide dragon lands on one `extra` longer. */
const along = (x: number, extra: number) => STRETCHES.reduce((at, { from, to, share }) => at + clamp((x - from) / (to - from), 0, 1) * share * extra, x)
const scaleOf = (height: number) => height / ART_HEIGHT
const extraOf = (width: number, height: number) => width / scaleOf(height) - ART_WIDTH

/** Where a body stands: art space scaled by `size` about its feet. */
type Place = { size: number; x: number; y: number }
const placeOf = (stage: Stage, extra: number): Place => {
  const size = stage === 'whelp' ? 0.66 : 1

  return { size, x: along(34, extra) * (1 - size), y: 20 * (1 - size) + HEADROOM }
}
const put = ({ size, x, y }: Place, [px, py]: Point): Point => [x + px * size, y + py * size]

const headOf = (time: number, fire: number, lean: number, extra: number): Point => {
  const x = along(50, extra) + fire * 1.4
  const y = 5.6 + Math.sin((time * 2 * Math.PI) / LOOP_SECONDS) * 0.35 - fire * 0.5

  return lean < 0 ? [x + lean * 2, y - lean * 0.9] : [x + lean * 0.7, y + lean * 2.1]
}
const gapeOf = (fire: number) => 0.3 + fire * 3

export function paint(width: number, pose: Pose, height = heightOf(width)): Picture {
  const { time, fire, hoard, stage = 'wyrm', lean = 0, roar, love, coins, treasures = 0, whelps = 0, isAway = false, breed = 'red', face = 'awake', isAlert = false, guest } = pose
  const scale = scaleOf(height)
  const extra = extraOf(width, height)
  const place = placeOf(stage, extra)
  const step = Math.ceil(fire * FIRE_STEPS) / FIRE_STEPS
  const hasBody = stage !== 'egg' && !isAway
  const picture = hasBody ? bodyAt(width, height, time, step, lean, stage, breed, face) : blank(width, height)
  const at = (x: number, y: number) => {
    const [headX, headY] = headOf(time, step, lean, extra)

    return put(place, [headX + x, headY + y])
  }

  if (stage === 'egg') paintEgg(picture, scale, along(23, extra), time, lean !== 0 || love !== undefined || isAlert, breed)
  paintTreasures(picture, scale, hoard, treasures)
  paintWhelps(picture, time, whelps)
  paintHoard(picture, scale, time, hoard)
  if (guest) paintGuest(picture, scale, guest)
  if (coins) paintCoins(picture, scale, hoard, coins)
  if (hasBody) {
    if (fire > 0.05) paintFire(picture, scale, time, fire, at(5.6, 1.4 + gapeOf(step) * 0.35), place.size)
    else if (face === 'asleep' || face === 'drowsy') paintSnores(picture, scale, time, at(8, -1))
    else if (!isAlert) paintSmoke(picture, scale, time, at(7.6, -0.6), face === 'cross')
    if (roar !== undefined) paintRoar(picture, scale, roar, at(7, 1.5))
  }
  if (isAlert && !isAway && time % 1 < 0.7) {
    const [x, y] = stage === 'egg' ? ([along(23, extra) + 8, 4 + HEADROOM] as const) : at(10, -5)
    stamp(picture, Math.round(x * scale), Math.max(0, Math.round(y * scale)), ['WW', 'GG', 'GG', '  ', 'GG'], JEWELS)
  }
  if (love !== undefined && !isAway) paintHearts(picture, scale, love, stage === 'egg' ? [along(23, extra) + 11, 12 + HEADROOM] : at(13, 5))

  return picture
}

export const heightOf = (width: number) => 2 * Math.round((width * ART_HEIGHT) / ART_WIDTH / 2)
export const blank = (width: number, height: number): Picture => ({ width, height, pixels: new Int32Array(width * height).fill(CLEAR) })

/** A copy of the body for this pose, drawn at most once. */
function bodyAt(width: number, height: number, time: number, fire: number, lean: number, stage: Stage, breed: Breed, face: Face): Picture {
  const frame = Math.floor((time / LOOP_SECONDS) * LOOP_FRAMES) % LOOP_FRAMES
  const key = `${width}:${height}:${stage}:${breed}:${face}:${frame}:${fire}:${lean}`
  // A lair dragged through many widths would keep them all.
  if (bodies.size > MAX_BODIES) bodies.clear()
  const body = bodies.get(key) ?? paintBody(width, height, (frame / LOOP_FRAMES) * LOOP_SECONDS, fire, lean, stage, breed, face)
  bodies.set(key, body)

  return { ...body, pixels: body.pixels.slice() }
}

/** Copies a sprite of palette letters onto whole pixels; a space stays clear. One `isBehind` fills only what is clear. */
export function stamp(picture: Picture, left: number, top: number, rows: readonly string[], colors: Readonly<Record<string, number>>, isBehind = false) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = colors[row[x]!]
      const px = left + x
      const py = top + y

      if (color === undefined || px < 0 || py < 0 || px >= picture.width || py >= picture.height) continue
      if (!isBehind || picture.pixels[py * picture.width + px] === CLEAR) picture.pixels[py * picture.width + px] = color
    }
  })
}

const WHELP = ['      HH ', 'W    HHYH', ' WW  HHHL', 'H WWHHH  ', 'H HHHBB  ', ' HHHHBB  ', '  H  H   '] as const
// Each little one has its own color: hide, light, wing.
const LITTERS = [[0x3f9b6c, 0x8fdcae, 0x226044], [0x4a7fd0, 0xa6c8ff, 0x294a86], [0xa85cc4, 0xe2b0f2, 0x643378]] as const

function paintWhelps(picture: Picture, time: number, count: number) {
  LITTERS.slice(0, picture.width < 50 ? Math.min(count, 1) : count).forEach(([H, L, W], i) => {
    const hop = Math.sin(time * 5 + i * 2.1) > 0.55 ? 1 : 0
    const left = picture.width - 9 - i * 10
    stamp(picture, left, picture.height - WHELP.length - hop, WHELP, { H, L, W, B: BELLY[2]!, Y: 0xfff27a })
  })
}

const HEART = ['X X', 'XXX', ' X '] as const

function paintHearts(picture: Picture, scale: number, age: number, [x, y]: Point) {
  for (let i = 0; i < 3; i++) {
    const rise = age * 5 - i * 1.6

    if (rise > 0) stamp(picture, Math.round((x + (i - 1) * 5) * scale), Math.round((y - rise + 3) * scale), HEART, { X: i % 2 ? 0xff9db5 : 0xf0567c })
  }
}

/** Rings of sound spreading from the mouth. */
function paintRoar(picture: Picture, scale: number, age: number, [x, y]: Point) {
  cover(picture, scale, [x, 0, picture.width / scale, ART_HEIGHT], (px, py) => {
    const dx = px - x
    const dy = py - y
    const distance = Math.hypot(dx, dy)
    const isRing = Math.abs(dy) < dx * 0.9 && distance < age * 26 && (distance - age * 26) % 5 > -1.1

    return isRing ? pick(BONE, 1 - distance / 26) : CLEAR
  })
}

function paintEgg(picture: Picture, scale: number, middle: number, time: number, isStirring: boolean, breed: Breed) {
  const { HIDE, OUTLINE } = BREEDS[breed]
  // It rocks now and then, and at once when something happens near it.
  const tilt = isStirring || time % 5 < 0.9 ? Math.sin(time * 16) * 0.12 : 0

  cover(picture, scale, [middle - 9, 4 + HEADROOM, middle + 9, ART_HEIGHT], (x, y) => {
    const dy = y - 14 - HEADROOM
    const dx = x - middle + dy * tilt
    const wide = 5.2 + dy * 0.12
    const reach = (dx / wide) ** 2 + (dy / 7) ** 2

    if (reach > 1) return CLEAR
    if (reach > 0.8) return OUTLINE
    if (noise(Math.floor(dx * 0.7 + 40), Math.floor(dy * 0.7 + 40)) > 0.78) return HIDE[1]!

    return pick(HIDE, 0.72 - dx * 0.05 - dy * 0.05)
  })
}

/** Colors whole pixels of `picture` inside a box given in art space. */
function cover(picture: Picture, scale: number, box: readonly [number, number, number, number], at: (x: number, y: number) => number) {
  const [left, top, right, bottom] = box
  const { width, height, pixels } = picture

  for (let y = Math.max(0, Math.floor(top * scale)); y < Math.min(height, Math.ceil(bottom * scale)); y++) {
    for (let x = Math.max(0, Math.floor(left * scale)); x < Math.min(width, Math.ceil(right * scale)); x++) {
      const color = at((x + 0.5) / scale, (y + 0.5) / scale)

      if (color !== CLEAR) pixels[y * width + x] = color
    }
  }
}

/** How far the heap stands above the floor at `x`. */
const heapAt = (x: number, hoard: number, wide: number) => (1.4 + hoard * 4.4) * Math.max(0, 1 - (((x * HEAP_WIDTH) / wide - 23) / 25) ** 2) ** 0.8
const HEAP_WIDTH = 48
/** How wide the heap is under a dragon this long. */
const heapWidth = ({ width, height }: Picture) => along(HEAP_WIDTH, extraOf(width, height))

const JEWELS = { G: GOLD[4]!, D: GOLD[1]!, W: GOLD[5]!, S: 0xc9d3dc, s: 0x7f8b99, R: 0xe0405a, B: GEMS[1]!, b: 0x2f5f9e, T: 0x7a4a22 }
// Where each stands in art space, and its sprite; the heap is painted over their feet.
// Those behind show only where the dragon leaves a gap.
const TREASURES = [
  { x: 45.5, rows: ['GWG', 'GRG', ' G ', 'DGD'], isBehind: false },
  { x: 11, rows: [' R ', ' G ', 'GWG', ' S ', ' s ', ' S ', ' s ', ' S '], isBehind: true },
  { x: 52, rows: ['TGGGT', 'TTWTT', 'TTDTT', 'DDDDD'], isBehind: true },
  { x: 31, rows: [' W ', 'BWB', 'bBb', ' b '], isBehind: false },
] as const

function paintTreasures(picture: Picture, scale: number, hoard: number, count: number) {
  for (const { x: spot, rows, isBehind } of TREASURES.slice(0, count)) {
    const x = along(spot, extraOf(picture.width, picture.height))
    const foot = Math.min(picture.height, Math.round((ART_HEIGHT - heapAt(x, hoard, heapWidth(picture))) * scale) + 1)
    stamp(picture, Math.round(x * scale) - 1, foot - rows.length, rows, JEWELS, isBehind)
  }
}

/** Coins falling onto the heap, each gone once it lands. */
function paintCoins(picture: Picture, scale: number, hoard: number, { age, count, seed }: { age: number; count: number; seed: number }) {
  const wide = heapWidth(picture)

  for (let i = 0; i < count; i++) {
    const x = 6 + noise(seed, i) * (wide - 12)
    const fallen = age - noise(i, seed) * Math.min(0.6, count * 0.08)
    const y = 40 * fallen * fallen

    if (fallen < 0 || y > ART_HEIGHT - heapAt(x, hoard, wide)) continue
    stamp(picture, Math.round(x * scale), Math.round(y * scale), [fallen % 0.2 < 0.1 ? 'W' : 'G', 'G'], JEWELS)
  }
}

/** Coins with a slow glitter, a few gems, a ragged top. */
function paintHoard(picture: Picture, scale: number, time: number, hoard: number) {
  const wide = heapWidth(picture)

  cover(picture, scale, [0, 14 + HEADROOM, wide, ART_HEIGHT], (x, y) => {
    const column = Math.floor(x)
    const rise = heapAt(x, hoard, wide) + noise(column, 7) * 0.8
    const depth = y - (ART_HEIGHT - rise)

    if (depth < 0) return CLEAR

    const row = Math.floor(y)
    const seed = noise(column, row)

    if (seed > 0.98) return GEMS[Math.floor(noise(row, column) * GEMS.length)]!
    if (Math.sin(time * 2.2 + seed * 40) > 0.985) return GOLD[5]!

    return pick(GOLD, 0.5 + (seed - 0.5) * 0.4 + (depth < 1 ? 0.22 : -depth * 0.07))
  })
}

/** A cone of rolling tongues, hot at the mouth, breaking up at the far end. */
function paintFire(picture: Picture, scale: number, time: number, fire: number, [mouthX, mouthY]: Point, size: number) {
  const right = picture.width / scale
  const reach = (right - mouthX) * Math.min(1, fire * 1.15) * size

  cover(picture, scale, [mouthX, 0, right, ART_HEIGHT], (x, y) => {
    const far = (x - mouthX) / reach

    if (far > 1) return CLEAR

    const roll = Math.sin(x * 0.9 - time * 13) * 0.8 + Math.sin(x * 0.45 - time * 8 + 2) * 0.9
    const spread = (1.1 + far * 6) * size
    const off = Math.abs(y - mouthY - far * 2.6 - roll * far * 1.2) / spread
    const torn = noise(Math.floor(x * 1.1 - time * 15), Math.floor(y * 1.1)) * far * 0.7
    const heat = 1 - off - torn - far * 0.25

    return heat <= 0.02 ? CLEAR : pick(FLAME, heat * 1.15)
  })
}

/** Between breaths, a curl from the nostril. */
function paintSmoke(picture: Picture, scale: number, time: number, [nostrilX, nostrilY]: Point, isCross = false) {
  for (let i = 0; i < 3; i++) {
    const age = (time * (isCross ? 1.1 : 0.45) + i / 3) % 1
    const x = nostrilX + age * 7 + Math.sin(age * 7 + i) * 0.7
    const y = nostrilY - age * 4
    const size = age < 0.35 ? 0.4 : 0.9

    if (age < 0.85) cover(picture, scale, [x, y, x + size, y + 0.4], () => (isCross ? (age < 0.45 ? 0xd98a6a : 0x94483a) : age < 0.45 ? 0x8c8378 : 0x5c564c))
  }
}

/** Zs drifting up from a sleeping nose. */
function paintSnores(picture: Picture, scale: number, time: number, [x, y]: Point) {
  for (let i = 0; i < 2; i++) {
    const age = (time * 0.22 + i / 2) % 1
    const color = age < 0.6 ? 0xa9b8d6 : 0x66718c

    if (age < 0.9) stamp(picture, Math.round((x + age * 9) * scale), Math.round((y - age * 6) * scale), ['ZZZZ', '  Z ', ' Z  ', 'ZZZZ'], { Z: color })
  }
}

const GUESTS: Record<Guest, readonly string[]> = {
  mouse: [' m    ', 'mmmm p', ' m mp '],
  knight: ['   R ', '  SS ', '  Ss ', 'sTSS ', ' TSSB', '  SSB', '  s s'],
  bat: ['w   w', 'wwwww', '  w  '],
}
const GUEST_COLORS = { m: 0xa79a8c, p: 0xd58f8f, S: 0xc9d3dc, s: 0x7f8b99, R: 0xe0405a, T: 0xd6bf87, B: 0x3a78d6, w: 0xa48fc0, G: GOLD[4]! }
export const GUEST_SECONDS = 7
/** When a guest on foot stops, before running for it. */
export const GUEST_TURNS = 3.4

function paintGuest(picture: Picture, scale: number, { kind, age }: { kind: Guest; age: number }) {
  const rows = GUESTS[kind]

  if (kind === 'bat') {
    const isUp = age % 0.4 < 0.2
    const x = (1 - age / GUEST_SECONDS) * (picture.width + 6) - 6
    stamp(picture, Math.round(x), Math.round((4 + Math.sin(age * 4) * 2.5) * scale), isUp ? rows : ['     ', 'wwwww', 'w w w'], GUEST_COLORS)

    return
  }

  // It comes as far as the snout, from the right edge.
  const right = picture.width / scale + 2
  const stop = along(50, extraOf(picture.width, picture.height)) + 4
  const isFleeing = age > GUEST_TURNS + 0.5
  const x = isFleeing
    ? stop + ((right - stop) * (age - GUEST_TURNS - 0.5)) / (GUEST_SECONDS - GUEST_TURNS - 0.5)
    : right - ((right - stop) * Math.min(age, GUEST_TURNS)) / GUEST_TURNS
  const hop = Math.floor(age * 6) % 2 && (isFleeing || age < GUEST_TURNS) ? 1 : 0
  // The mouse leaves with a coin on its back.
  const drawn = isFleeing ? rows.map(row => [...row].reverse().join('')) : rows
  const top = picture.height - rows.length - hop
  stamp(picture, Math.round(x * scale), top, drawn, GUEST_COLORS)
  if (kind === 'mouse' && isFleeing) stamp(picture, Math.round(x * scale) + 2, top, ['G'], GUEST_COLORS)
}

/** A canvas of samples and the brushes that paint on it in art space. */
function easel(width: number, height: number, scaling: number, { size, x, y }: Place, OUTLINE: number) {
  const wide = width * SAMPLES
  const tall = height * SAMPLES
  const scale = scaling * SAMPLES
  const canvas = new Int32Array(wide * tall).fill(CLEAR)

  const fill = (left: number, top: number, right: number, bottom: number, at: (x: number, y: number) => number) => {
    const x1 = Math.min(wide, Math.ceil((x + right * size) * scale))
    const y1 = Math.min(tall, Math.ceil((y + bottom * size) * scale))

    for (let row = Math.max(0, Math.floor((y + top * size) * scale)); row < y1; row++) {
      for (let column = Math.max(0, Math.floor((x + left * size) * scale)); column < x1; column++) {
        const color = at(((column + 0.5) / scale - x) / size, ((row + 0.5) / scale - y) / size)

        if (color !== CLEAR) canvas[row * wide + column] = color
      }
    }
  }

  /** A tapered limb through `knots`, lit from above, ringed in the outline color. */
  const limb = (knots: readonly Knot[], ramp: Ramp, ring = 0.55) => {
    for (const edge of ring > 0 ? [ring / size, 0] : [0]) {
      for (let i = 0; i + 1 < knots.length; i++) {
        const [ax, ay, ar] = knots[i]!
        const [bx, by, br] = knots[i + 1]!
        const reach = Math.max(ar, br) + edge
        const dx = bx - ax
        const dy = by - ay
        const length = dx * dx + dy * dy || 1

        fill(Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach, (x, y) => {
          const t = clamp(((x - ax) * dx + (y - ay) * dy) / length, 0, 1)
          const r = ar + (br - ar) * t
          const ox = x - ax - dx * t
          const oy = y - ay - dy * t

          if (ox * ox + oy * oy > (r + edge) ** 2) return CLEAR
          if (edge > 0) return OUTLINE

          return pick(ramp, 0.52 - (oy / r) * 0.42 - (ox / r) * 0.1)
        })
      }
    }
  }

  const polygon = (points: readonly Point[], at: (x: number, y: number) => number) => {
    const xs = points.map(p => p[0])
    const ys = points.map(p => p[1])

    fill(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
      let isInside = false

      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i]!
        const [xj, yj] = points[j]!

        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) isInside = !isInside
      }

      return isInside ? at(x, y) : CLEAR
    })
  }

  return { limb, polygon, finish: () => shrink(canvas, wide, width, height) }
}

/** Everything but the hoard, the fire and the smoke. */
function paintBody(width: number, height: number, time: number, fire: number, lean: number, stage: Stage, breed: Breed, face: Face): Picture {
  const { HIDE, WING, FAR, OUTLINE } = BREEDS[breed]
  const scale = scaleOf(height)
  const extra = extraOf(width, height)
  const place = placeOf(stage, extra)
  const isAncient = stage === 'ancient'
  const isElder = isAncient || stage === 'elder'
  const { limb, polygon, finish } = easel(width, height, scale, place, OUTLINE)
  const turn = (time * 2 * Math.PI) / LOOP_SECONDS
  const breath = Math.sin(turn * 2)
  const beat = Math.sin(turn * 2 - 0.6)

  /** Knots spread along a longer dragon, no thicker. */
  const spread = (knots: readonly Knot[]): Knot[] => knots.map(([x, y, r]) => [along(x, extra), y, r])
  /** Knots moved whole to where `x` went, so a leg stays a leg. */
  const move = (x: number, knots: readonly Knot[]): Knot[] => knots.map(([kx, y, r]) => [kx + along(x, extra) - x, y, r])
  const span = 1 + Math.max(0, extra) / 130

  /** A wing from its shoulder: `lift` raises the tips. */
  const wing = (sx: number, sy: number, lift: number, membrane: Ramp, bone: Ramp) => {
    const wrist: Point = [sx - 5 * span, sy - 7.8 - lift * 0.5]
    const tips: readonly Point[] = [
      [sx - 25 * span, sy - 5.6 - lift * 1.9],
      [sx - 22 * span, sy + 0.4 - lift * 1.4],
      [sx - 15.5 * span, sy + 3.4 - lift * 0.8],
    ]
    const edge: Point[] = [[sx, sy], wrist]

    tips.forEach((tip, i) => {
      edge.push(tip)
      const next = tips[i + 1] ?? ([sx - 7 * span, sy + 3.5] as const)
      // The membrane sags toward the wrist between two fingers.
      edge.push([(tip[0] + next[0]) / 2 + 2.6 * span, (tip[1] + next[1]) / 2 - 1.1])
    })
    edge.push([sx - 7 * span, sy + 3.5])
    polygon(edge, (x, y) => pick(membrane, 0.95 - (y - wrist[1]) / 15 - Math.abs(x - wrist[0]) / (70 * span)))
    for (const tip of tips) limb([[wrist[0], wrist[1], 0.55], [tip[0], tip[1], 0.25]], bone, 0)
    limb([[sx, sy, 1.2], [wrist[0], wrist[1], 0.7]], bone, 0)
    limb([[wrist[0], wrist[1], 0.5], [wrist[0] + 1.6, wrist[1] - 1.3, 0.2]], BONE, 0)
  }

  const [headX, headY] = headOf(time, fire, lean, extra)
  const swing = Math.sin(turn)
  const chest = 0.18 * breath

  wing(along(38, extra), 9.4, beat * 0.9 + 0.6, FAR, FAR)

  // Tail, curling up at the left with a spade.
  const tip: Point = [5 + swing * 1.3, 6.4 - swing * 0.4]
  limb(spread([[23, 15.2, 3], [16, 17, 2.3], [9.5, 16.4, 1.7], [5, 13.4, 1.2], [3.8 + swing * 0.5, 9.8, 0.8], [tip[0], tip[1], 0.5]]), HIDE)
  polygon([[tip[0] - 2.3, tip[1] + 0.6], [tip[0] + 1.2, tip[1] - 4], [tip[0] + 2.6, tip[1] + 1.2]], () => HIDE[3]!)

  // Far legs, body, chest.
  limb(move(38, [[39, 14, 1.7], [41, 17.4, 1.2], [42.6, 19.4, 0.9]]), FAR)
  limb(spread([[24, 14.4, 3.9], [31, 13.2, 4.1 + chest], [38, 12.2, 3.9 + chest]]), HIDE)
  limb(spread([[29, 16.6, 1], [35, 16.2, 1.3 + chest], [39.6, 14.4, 1.4 + chest]]), BELLY, 0)

  // Neck, with plates down its front.
  const neck: readonly Knot[] = [...spread([[38.4, 11.4, 3.2], [42.6, 9.8, 2.5], [44.6 + Math.min(0, lean) * 0.6, 7 + Math.max(0, lean) * 0.8, 2.1]]), [headX - 3, headY - 0.2, 2]]
  limb(neck, HIDE)
  limb(spread([[40.8, 13, 1], [44.4, 10.8, 0.8], [46.3, 8.2, 0.7]]), BELLY, 0)

  // Spines from the skull to the haunch.
  const spines: readonly Point[] = [[43.2 + Math.min(0, lean) * 0.6, 4.7 + Math.max(0, lean) * 0.8], [41.4, 7.2], [38.2, 8.4], [22.4, 11], [19, 13.6], [14.6, 14.8], [10, 14.8]]
  // A longer back has more of them, not wider gaps.
  const rows = spines.flatMap(([x, y], i): Point[] => {
    const [nextX, nextY] = spines[i + 1] ?? [x, y]
    const from = along(x, extra)
    const to = along(nextX, extra)
    const many = Math.max(1, Math.round((from - to) / (x - nextX || 1)))

    return Array.from({ length: many }, (_, n): Point => [from + ((to - from) * n) / many, y + ((nextY - y) * n) / many])
  })
  for (const [x, y] of rows) {
    const tall = isElder ? 1.7 : 1
    polygon([[x - 1.6 * tall, y - 1.8 * tall], [x - 1, y + 0.8], [x + 1.1, y + 0.5]], () => (isAncient ? GOLD[4]! : BONE[1]!))
  }

  // Haunch and near legs.
  limb(move(24, [[24.4, 15, 3.6], [25, 15.6, 3.4]]), HIDE, 0.4)
  limb(move(24, [[25, 17.4, 1.6], [28.6, 19.4, 1.1]]), HIDE, 0.4)
  limb(move(36, [[36.4, 14, 2], [37.6, 17.2, 1.3], [39.6, 19.2, 1]]), HIDE, 0.4)
  for (const [leg, x] of [[24, 29.8], [36, 40.8]] as const) limb(move(leg, [[x, 19.4, 0.5], [x + 1.3, 20, 0.3]]), BONE, 0)

  wing(along(34, extra), 10, beat * 1.2, WING, HIDE)

  // Head: far horn, jaw, skull, near horn, eye.
  const gape = gapeOf(fire)
  const horn = isElder ? 1.35 : 1
  limb([[headX - 2.4, headY - 1.6, 0.8 * horn], [headX - 5 * horn, headY - 3.6, 0.5 * horn], [headX - 8 * horn, headY - 4.2, 0.25 * horn]], BONE, 0.4)
  limb([[headX - 1.4, headY + 1.2, 1.2], [headX + 4.6, headY + 1.6 + gape, 0.7]], HIDE, 0.45)
  if (fire > 0.05) polygon([[headX, headY + 0.8], [headX + 6.4, headY + 0.8], [headX + 4.6, headY + 1.3 + gape]], () => FLAME[4]!)
  limb([[headX - 1.6, headY - 0.2, 2], [headX + 1.6, headY - 0.1, 1.5], [headX + 6, headY + 0.4, 0.95]], HIDE, 0.45)
  limb([[headX + 6.3, headY - 0.5, 0.45], [headX + 6.4, headY - 0.6, 0.4]], HIDE, 0)
  for (const x of [2.4, 4.4, 6.2]) polygon([[headX + x - 0.6, headY + 1], [headX + x + 0.6, headY + 1], [headX + x, headY + 2.4]], () => BONE[2]!)

  const picture = finish()

  // The eye goes on last, on whole pixels, so averaging never muddies it: a dark socket, then the glow.
  const [lookX, lookY] = put(place, [headX + 0.4, headY - 0.5])
  const eyeX = Math.floor(lookX * scale)
  const eyeY = Math.floor(lookY * scale)
  const isBlinking = lean < 0 || face === 'asleep' || (face === 'drowsy' ? time % 3.6 < 2.4 : time % 3.6 < 0.19)
  picture.pixels[eyeY * width + eyeX - 1] = OUTLINE
  picture.pixels[eyeY * width + eyeX] = isBlinking ? OUTLINE : face === 'cross' ? 0xff3b30 : 0xfff27a

  // So do the marks of age: a beard under the jaw, then a crown.
  const chin = Math.round((headY + 1.6 + gape * 0.6 + HEADROOM) * scale)
  if (isElder) stamp(picture, eyeX + 2, chin, ['LL', 'L '], { L: BONE[1]! })
  if (isAncient) stamp(picture, eyeX - 3, eyeY - 3, ['G G G', 'GRGRG'], JEWELS)

  return picture
}

const FLIER_WIDTH = 56
const FLIER_HEIGHT = 28
const FLAP_FRAMES = 12
const FLAPS_PER_SECOND = 1.3
/** Rows of pixels the flight path rises and falls through. */
const SWOOP = 4
const fliers = new Map<string, Picture>()

export const flierWidth = (stage: Stage) => ({ egg: 28, whelp: 28, wyrm: 42, elder: 46, ancient: 50 })[stage]
/** Terminal rows of the strip of sky a flier crosses. */
export const skyRows = (stage: Stage) => (flierHeight(flierWidth(stage)) + SWOOP) / 2
const flierHeight = (width: number) => 2 * Math.round((width * FLIER_HEIGHT) / FLIER_WIDTH / 2)

/** The sky `columns` wide with the dragon's tail at column `x`, `time` seconds into the flight. */
export function paintSky(columns: number, stage: Stage, x: number, time: number, breed: Breed = 'red'): Picture {
  const width = flierWidth(stage)
  const frame = Math.floor(time * FLAPS_PER_SECOND * FLAP_FRAMES) % FLAP_FRAMES
  const key = `${width}:${breed}:${frame}`
  const flier = fliers.get(key) ?? paintFlier(width, frame / FLAP_FRAMES, breed)
  fliers.set(key, flier)

  const sky = blank(columns, flier.height + SWOOP)
  const left = Math.round(x)
  const top = Math.round((SWOOP / 2) * (1 + Math.sin(time * 1.7)))

  for (let row = 0; row < flier.height; row++) {
    for (let column = Math.max(0, -left); column < Math.min(width, columns - left); column++) {
      sky.pixels[(row + top) * columns + left + column] = flier.pixels[row * width + column]!
    }
  }

  return sky
}

/** The dragon stretched out in flight, `flap` from 0 to 1 through one wingbeat. */
function paintFlier(width: number, flap: number, breed: Breed): Picture {
  const { HIDE, WING, FAR, OUTLINE } = BREEDS[breed]
  const { limb, polygon, finish } = easel(width, flierHeight(width), width / FLIER_WIDTH, { size: 1, x: 0, y: 0 }, OUTLINE)
  const beat = Math.sin(flap * 2 * Math.PI)
  const trail = Math.sin(flap * 2 * Math.PI - 1.2)
  const y = 14.5 - beat * 0.8

  /** A wing of three fingers fanned back from the wrist; `lift` is 1 overhead, -1 below. */
  const wing = (x: number, lift: number, membrane: Ramp, bone: Ramp) => {
    const root = y - 1.6
    const wrist: Point = [x + 1 - Math.abs(lift) * 2, root - lift * 7]
    const tips: readonly Point[] = [
      [x - 9, root - lift * 11.5],
      [x - 16, root - lift * 8],
      [x - 17, root - lift * 3],
    ]
    polygon(
      [[x + 4, root], wrist, tips[0]!, [x - 11, root - lift * 7.6], tips[1]!, [x - 13.5, root - lift * 4.4], tips[2]!, [x - 9, root + 1.4]],
      (px, py) => pick(membrane, 0.85 - Math.abs(py - wrist[1]) / 20 - (wrist[0] - px) / 60),
    )
    for (const tip of tips) limb([[wrist[0], wrist[1], 0.6], [tip[0], tip[1], 0.3]], bone, 0)
    limb([[x + 3, root, 1.2], [wrist[0], wrist[1], 0.7]], bone, 0)
  }

  wing(35, trail * 0.85 + 0.1, FAR, FAR)
  const tail: Point = [3, y + 1 + trail * 1.6]
  limb([[22, y, 2.6], [15, y + 0.6 + trail * 0.4, 1.7], [8, y + 0.9 + trail, 1], [tail[0], tail[1], 0.5]], HIDE)
  polygon([[tail[0] - 2.8, tail[1]], [tail[0] + 1.4, tail[1] - 2.3], [tail[0] + 1.4, tail[1] + 2.3]], () => HIDE[3]!)
  limb([[21, y + 1.6, 1.3], [15.5, y + 3.4, 0.7]], HIDE, 0.4)
  limb([[22, y, 2.8], [29, y - 0.2, 3.1], [35, y - 0.6, 2.7]], HIDE)
  limb([[24, y + 2, 0.9], [34, y + 1.4, 1]], BELLY, 0)
  limb([[35, y - 0.6, 2.4], [40, y - 1.8, 1.8], [45, y - 2.4, 1.6]], HIDE)
  for (const x of [20, 24.5, 38, 41.5]) polygon([[x - 1.8, y - 4.4], [x - 1, y - 2], [x + 1, y - 2.2]], () => BONE[1]!)
  limb([[44.5, y - 3.8, 0.7], [40.5, y - 6, 0.3]], BONE, 0.4)
  limb([[45, y - 2.6, 1.9], [48, y - 2.4, 1.4], [52.5, y - 1.8, 0.8]], HIDE, 0.45)
  wing(31, beat, WING, HIDE)

  const picture = finish()
  picture.pixels[Math.floor(((y - 3) * width) / FLIER_WIDTH) * width + Math.floor((47 * width) / FLIER_WIDTH)] = 0xfff27a

  return picture
}

/** Averages each block of samples; a pixel less than half covered stays clear. */
function shrink(canvas: Int32Array, wide: number, width: number, height: number): Picture {
  const pixels = new Int32Array(width * height)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0
      let g = 0
      let b = 0
      let count = 0

      for (let s = 0; s < SAMPLES * SAMPLES; s++) {
        const color = canvas[(y * SAMPLES + Math.floor(s / SAMPLES)) * wide + x * SAMPLES + (s % SAMPLES)]!

        if (color === CLEAR) continue
        r += color >> 16
        g += (color >> 8) & 255
        b += color & 255
        count++
      }

      // Rounding to steps of 8 leaves fewer cells to repaint from frame to frame.
      const channel = (sum: number) => Math.min(255, Math.round(sum / count / 8) * 8)
      pixels[y * width + x] = count * 2 < SAMPLES * SAMPLES ? CLEAR : (channel(r) << 16) | (channel(g) << 8) | channel(b)
    }
  }

  return { width, height, pixels }
}

const DEFAULT_COLOR = 0x01000000

/** A picture as a `Raster`'s `cells`, two pixels to a cell. */
export function cellsOf({ width, height, pixels }: Picture): string {
  const words = new Uint32Array((width * height * 3) / 2)
  let at = 0

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x++) {
      const upper = pixels[y * width + x]!
      const lower = pixels[(y + 1) * width + x]!
      const isLowerOnly = upper === CLEAR && lower !== CLEAR
      const [glyph, front, back] = isLowerOnly ? [0x2584, lower, upper] : [upper === CLEAR ? 0x20 : 0x2580, upper, lower]

      words[at++] = glyph
      words[at++] = front === CLEAR ? DEFAULT_COLOR : front
      words[at++] = back === CLEAR ? DEFAULT_COLOR : back
    }
  }

  // Every engine that runs mods has toBase64; the ES2023 types do not know it yet.
  return (new Uint8Array(words.buffer) as Uint8Array & { toBase64: () => string }).toBase64()
}
