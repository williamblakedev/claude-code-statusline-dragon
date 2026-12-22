// The wyrm, painted as pixels: two to a terminal row, packed as half blocks.
// Pure: a pose in, a picture out. Shapes are placed in a 72 x 22 space and scaled to fit.

export type Pose = {
  /** Seconds since the dragon woke; every idle movement follows it. */
  time: number
  /** 0 shut mouth, 1 full flame. */
  fire: number
  /** 0 a few coins, 1 a heap. */
  hoard: number
}

export type Picture = { width: number; height: number; pixels: Int32Array }

const ART_WIDTH = 72
const ART_HEIGHT = 22
const CLEAR = -1
/** Samples per pixel along each axis. */
const SAMPLES = 2

type Point = readonly [x: number, y: number]
type Knot = readonly [x: number, y: number, radius: number]
type Ramp = readonly number[]

// Dark to light.
const HIDE: Ramp = [0x4a120f, 0x7a1f17, 0xa83222, 0xd04a2e, 0xee6f42, 0xffa062]
const BELLY: Ramp = [0x8a5a24, 0xb98236, 0xe0ab52, 0xf7cf7c]
const WING: Ramp = [0x4c1712, 0x6e2418, 0x96361f, 0xbd5229]
const FAR: Ramp = [0x2c0d0c, 0x401410, 0x571c15, 0x6b2519]
const BONE: Ramp = [0x9c8455, 0xd6bf87, 0xfff0c4]
const GOLD: Ramp = [0x6e4510, 0xa66f18, 0xd89a28, 0xf2b93b, 0xffdc74, 0xfff6cf]
const GEMS: Ramp = [0x3fc6a0, 0x5aa5ee, 0xd863b4]
const FLAME: Ramp = [0x8f1d12, 0xd9401a, 0xff7a1f, 0xffb52e, 0xffe27a, 0xfffbe0]
const OUTLINE = 0x250807

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const pick = (ramp: Ramp, light: number) => ramp[clamp(Math.floor(light * ramp.length), 0, ramp.length - 1)] ?? 0

/** A steady pseudo-random number from 0 to 1 for a pair of integers. */
const noise = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453

  return n - Math.floor(n)
}

// The body repeats every LOOP_FRAMES frames, so each is drawn once and kept; drawing one is the costly part.
const LOOP_FRAMES = 36
const LOOP_SECONDS = 7.2
const FIRE_STEPS = 3
const bodies = new Map<string, Picture>()

const headOf = (time: number, fire: number): Point => [
  50 + fire * 1.4,
  5.6 + Math.sin((time * 2 * Math.PI) / LOOP_SECONDS) * 0.35 - fire * 0.5,
]
const gapeOf = (fire: number) => 0.3 + fire * 3

export function paint(width: number, { time, fire, hoard }: Pose): Picture {
  const frame = Math.floor((time / LOOP_SECONDS) * LOOP_FRAMES) % LOOP_FRAMES
  const step = Math.ceil(fire * FIRE_STEPS)
  const key = `${width}:${frame}:${step}`
  const body = bodies.get(key) ?? paintBody(width, (frame / LOOP_FRAMES) * LOOP_SECONDS, step / FIRE_STEPS)
  bodies.set(key, body)

  const picture = { ...body, pixels: body.pixels.slice() }
  const scale = width / ART_WIDTH
  paintHoard(picture, scale, time, hoard)
  if (fire > 0.05) paintFire(picture, scale, time, fire, headOf(time, step / FIRE_STEPS), gapeOf(step / FIRE_STEPS))
  else paintSmoke(picture, scale, time, headOf(time, 0))

  return picture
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

/** Coins with a slow glitter, a few gems, a ragged top. */
function paintHoard(picture: Picture, scale: number, time: number, hoard: number) {
  const heap = 1.4 + hoard * 3.4

  cover(picture, scale, [0, 14, 48, ART_HEIGHT], (x, y) => {
    const column = Math.floor(x)
    const rise = heap * Math.max(0, 1 - ((x - 23) / 25) ** 2) ** 0.8 + noise(column, 7) * 0.8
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
function paintFire(picture: Picture, scale: number, time: number, fire: number, [headX, headY]: Point, gape: number) {
  const mouthX = headX + 5.6
  const mouthY = headY + 1.4 + gape * 0.35
  const reach = (ART_WIDTH - mouthX) * Math.min(1, fire * 1.15)

  cover(picture, scale, [mouthX, 0, ART_WIDTH, ART_HEIGHT], (x, y) => {
    const along = (x - mouthX) / reach

    if (along > 1) return CLEAR

    const roll = Math.sin(x * 0.9 - time * 13) * 0.8 + Math.sin(x * 0.45 - time * 8 + 2) * 0.9
    const spread = 1.1 + along * 6
    const off = Math.abs(y - mouthY - along * 2.6 - roll * along * 1.2) / spread
    const torn = noise(Math.floor(x * 1.1 - time * 15), Math.floor(y * 1.1)) * along * 0.7
    const heat = 1 - off - torn - along * 0.25

    return heat <= 0.02 ? CLEAR : pick(FLAME, heat * 1.15)
  })
}

/** Between breaths, a curl from the nostril. */
function paintSmoke(picture: Picture, scale: number, time: number, [headX, headY]: Point) {
  for (let i = 0; i < 3; i++) {
    const age = (time * 0.45 + i / 3) % 1
    const x = headX + 7.6 + age * 7 + Math.sin(age * 7 + i) * 0.7
    const y = headY - 0.6 - age * 4
    const size = age < 0.35 ? 0.4 : 0.9

    if (age < 0.85) cover(picture, scale, [x, y, x + size, y + 0.4], () => (age < 0.45 ? 0x8c8378 : 0x5c564c))
  }
}


/** Everything but the hoard, the fire and the smoke. */
function paintBody(width: number, time: number, fire: number): Picture {
  const height = 2 * Math.round((width * ART_HEIGHT) / ART_WIDTH / 2)
  const wide = width * SAMPLES
  const tall = height * SAMPLES
  const scale = wide / ART_WIDTH
  const canvas = new Int32Array(wide * tall).fill(CLEAR)

  const fill = (left: number, top: number, right: number, bottom: number, at: (x: number, y: number) => number) => {
    const x1 = Math.min(wide, Math.ceil(right * scale))
    const y1 = Math.min(tall, Math.ceil(bottom * scale))

    for (let y = Math.max(0, Math.floor(top * scale)); y < y1; y++) {
      for (let x = Math.max(0, Math.floor(left * scale)); x < x1; x++) {
        const color = at((x + 0.5) / scale, (y + 0.5) / scale)

        if (color !== CLEAR) canvas[y * wide + x] = color
      }
    }
  }

  /** A tapered limb through `knots`, lit from above, ringed in the outline color. */
  const limb = (knots: readonly Knot[], ramp: Ramp, ring = 0.55) => {
    for (const edge of ring > 0 ? [ring, 0] : [0]) {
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

  const turn = (time * 2 * Math.PI) / LOOP_SECONDS
  const breath = Math.sin(turn * 2)
  const beat = Math.sin(turn * 2 - 0.6)

  /** A wing from its shoulder: `lift` raises the tips. */
  const wing = (sx: number, sy: number, lift: number, membrane: Ramp, bone: Ramp) => {
    const wrist: Point = [sx - 5, sy - 7.8 - lift * 0.5]
    const tips: readonly Point[] = [
      [sx - 25, sy - 5.6 - lift * 1.9],
      [sx - 22, sy + 0.4 - lift * 1.4],
      [sx - 15.5, sy + 3.4 - lift * 0.8],
    ]
    const edge: Point[] = [[sx, sy], wrist]

    tips.forEach((tip, i) => {
      edge.push(tip)
      const next = tips[i + 1] ?? ([sx - 7, sy + 3.5] as const)
      // The membrane sags toward the wrist between two fingers.
      edge.push([(tip[0] + next[0]) / 2 + 2.6, (tip[1] + next[1]) / 2 - 1.1])
    })
    edge.push([sx - 7, sy + 3.5])
    polygon(edge, (x, y) => pick(membrane, 0.95 - (y - wrist[1]) / 15 - Math.abs(x - wrist[0]) / 70))
    for (const tip of tips) limb([[wrist[0], wrist[1], 0.55], [tip[0], tip[1], 0.25]], bone, 0)
    limb([[sx, sy, 1.2], [wrist[0], wrist[1], 0.7]], bone, 0)
    limb([[wrist[0], wrist[1], 0.5], [wrist[0] + 1.6, wrist[1] - 1.3, 0.2]], BONE, 0)
  }

  const [headX, headY] = headOf(time, fire)
  const swing = Math.sin(turn)
  const chest = 0.18 * breath

  wing(38, 9.4, beat * 0.9 + 0.6, FAR, FAR)

  // Tail, curling up at the left with a spade.
  const tip: Point = [5 + swing * 1.3, 6.4 - swing * 0.4]
  limb([[23, 15.2, 3], [16, 17, 2.3], [9.5, 16.4, 1.7], [5, 13.4, 1.2], [3.8 + swing * 0.5, 9.8, 0.8], [tip[0], tip[1], 0.5]], HIDE)
  polygon([[tip[0] - 2.3, tip[1] + 0.6], [tip[0] + 1.2, tip[1] - 4], [tip[0] + 2.6, tip[1] + 1.2]], () => HIDE[3]!)

  // Far legs, body, chest.
  limb([[39, 14, 1.7], [41, 17.4, 1.2], [42.6, 19.4, 0.9]], FAR)
  limb([[24, 14.4, 3.9], [31, 13.2, 4.1 + chest], [38, 12.2, 3.9 + chest]], HIDE)
  limb([[29, 16.6, 1], [35, 16.2, 1.3 + chest], [39.6, 14.4, 1.4 + chest]], BELLY, 0)

  // Neck, with plates down its front.
  const neck: readonly Knot[] = [[38.4, 11.4, 3.2], [42.6, 9.8, 2.5], [44.6, 7, 2.1], [headX - 3, headY - 0.2, 2]]
  limb(neck, HIDE)
  limb([[40.8, 13, 1], [44.4, 10.8, 0.8], [46.3, 8.2, 0.7]], BELLY, 0)

  // Spines from the skull to the haunch.
  const spines: readonly Point[] = [[43.2, 4.7], [41.4, 7.2], [38.2, 8.4], [22.4, 11], [19, 13.6], [14.6, 14.8], [10, 14.8]]
  for (const [x, y] of spines) polygon([[x - 1.6, y - 1.8], [x - 1, y + 0.8], [x + 1.1, y + 0.5]], () => BONE[1]!)

  // Haunch and near legs.
  limb([[24.4, 15, 3.6], [25, 15.6, 3.4]], HIDE, 0.4)
  limb([[25, 17.4, 1.6], [28.6, 19.4, 1.1]], HIDE, 0.4)
  limb([[36.4, 14, 2], [37.6, 17.2, 1.3], [39.6, 19.2, 1]], HIDE, 0.4)
  for (const x of [29.8, 40.8]) limb([[x, 19.4, 0.5], [x + 1.3, 20, 0.3]], BONE, 0)

  wing(34, 10, beat * 1.2, WING, HIDE)

  // Head: far horn, jaw, skull, near horn, eye.
  const gape = gapeOf(fire)
  limb([[headX - 2.4, headY - 1.6, 0.8], [headX - 5, headY - 3.6, 0.5], [headX - 8, headY - 4.2, 0.25]], BONE, 0.4)
  limb([[headX - 1.4, headY + 1.2, 1.2], [headX + 4.6, headY + 1.6 + gape, 0.7]], HIDE, 0.45)
  if (fire > 0.05) polygon([[headX, headY + 0.8], [headX + 6.4, headY + 0.8], [headX + 4.6, headY + 1.3 + gape]], () => FLAME[4]!)
  limb([[headX - 1.6, headY - 0.2, 2], [headX + 1.6, headY - 0.1, 1.5], [headX + 6, headY + 0.4, 0.95]], HIDE, 0.45)
  limb([[headX + 6.3, headY - 0.5, 0.45], [headX + 6.4, headY - 0.6, 0.4]], HIDE, 0)
  for (const x of [2.4, 4.4, 6.2]) polygon([[headX + x - 0.6, headY + 1], [headX + x + 0.6, headY + 1], [headX + x, headY + 2.4]], () => BONE[2]!)

  const picture = shrink(canvas, wide, width, height)

  // The eye goes on last, on whole pixels, so averaging never muddies it: a dark socket, then the glow.
  const eyeX = Math.floor(((headX + 0.4) * width) / ART_WIDTH)
  const eyeY = Math.floor(((headY - 0.5) * width) / ART_WIDTH)
  const isBlinking = time % 3.6 < 0.19
  picture.pixels[eyeY * width + eyeX - 1] = OUTLINE
  picture.pixels[eyeY * width + eyeX] = isBlinking ? OUTLINE : 0xfff27a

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

  return new Uint8Array(words.buffer).toBase64()
}
