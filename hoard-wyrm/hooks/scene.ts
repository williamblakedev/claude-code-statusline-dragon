// The lair: a cave around the dragon, its mouth open on the sky of the hour. Pure, like art.ts.

import { heightOf, paint, type Pose } from './art'
import { blank, clamp, dot, FLAME, noise, pick, type Picture, type Ramp, stamp } from './pixels'

export type Sky = 'night' | 'dawn' | 'day' | 'dusk'
export const skyOf = (hour: number): Sky => (hour < 5 || hour >= 21 ? 'night' : hour < 8 ? 'dawn' : hour < 18 ? 'day' : 'dusk')

// Top to horizon.
const SKIES: Record<Sky, Ramp> = {
  night: [0x070b1e, 0x0b1230, 0x121c44, 0x1b2a5a],
  dawn: [0x2c3566, 0x6b5488, 0xc97b84, 0xf6bd84],
  day: [0x3f7fc4, 0x5f9bd8, 0x86b8e6, 0xb9d9f0],
  dusk: [0x2a2352, 0x5e3568, 0xb14f58, 0xef9150],
}
const HILLS: Record<Sky, number> = { night: 0x0a1024, dawn: 0x3c3350, day: 0x3c6a4c, dusk: 0x2c1d38 }
/** The weather outside is how the session goes. */
export type Weather = 'clear' | 'rain' | 'storm' | 'fog' | 'snow' | 'rainbow'
export type Decor = 'mushrooms' | 'banner' | 'crystals' | 'fireflies' | 'books' | 'aurora'
// Dark to light; the torch lifts whatever is near it.
const ROCK: Ramp = [0x14100e, 0x1c1613, 0x261d18, 0x33271f, 0x453427, 0x5e4531]
const ORB = [' oo ', 'oooo', 'oooo', ' oo ']
const MAX_DRAGON = 84

type Mouth = { x: number; y: number; wide: number; tall: number }
const mouthOf = (width: number, height: number): Mouth => ({ x: width * 0.77, y: height * 0.36, wide: width * 0.2, tall: height * 0.32 })
const isOpen = ({ x, y, wide, tall }: Mouth, px: number, py: number) => ((px - x) / wide) ** 2 + ((py - y) / tall) ** 2 < 0.86 + noise(px >> 1, py >> 1) * 0.24
const torchOf = (width: number, height: number) => ({ x: Math.round(width * 0.09), y: Math.round(height * 0.34) })

let wall: { key: string; picture: Picture } | undefined

/** Everything that holds still, painted once for a size and a sky. */
function wallOf(width: number, height: number, sky: Sky): Picture {
  const key = `${width}:${height}:${sky}`
  if (wall?.key === key) return wall.picture

  const picture = blank(width, height)
  const mouth = mouthOf(width, height)
  const torch = torchOf(width, height)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * width + x

      if (isOpen(mouth, x, y)) {
        const down = (y - mouth.y + mouth.tall) / (2 * mouth.tall)
        const hill = 0.72 + Math.sin(x * 0.32) * 0.05 + Math.sin(x * 0.13 + 2) * 0.07
        picture.pixels[at] = down > hill ? HILLS[sky] : pick(SKIES[sky], down * 1.2)
        continue
      }

      // Stalactites hang where the noise says; the floor is lighter than the walls.
      const drip = noise(x >> 2, 3) > 0.55 ? (1 - Math.abs((x & 3) - 1.5) / 2) * noise(x >> 2, 9) * height * 0.3 : 0
      const glow = Math.max(0, 1 - Math.hypot((x - torch.x) * 0.7, y - torch.y) / (height * 0.75))
      const light = 0.12 + noise(x >> 1, y) * 0.16 + glow * 0.5 + (y < drip ? 0.16 : 0) + (y > height - 5 ? 0.12 : 0)
      picture.pixels[at] = pick(ROCK, clamp(light, 0, 0.99))
    }
  }
  wall = { key, picture }

  return picture
}

const RAINBOW: Ramp = [0xe0555a, 0xf09a4a, 0xf5dc6a, 0x6cc986, 0x5aa5ee, 0x9a78d8]
const AURORA: Ramp = [0x1d5a4a, 0x2b8a6a, 0x46c295, 0x8a7ae0]
const BOOKS = ['tttttttttt', 'tRRBGGYPBt', 'tRRBGGYPBt', 'tttttttttt', 'tGYBBRPPYt', 'tGYBBRPPYt', 'tttttttttt']
const PENNANT = ['ggggggg', 'RRRRRRR', 'RRRgRRR', 'RRgggRR', 'RRRgRRR', 'RRRRRRR', 'RR   RR', 'R     R']
const DECOR_COLORS = { t: 0x6b4a2c, R: 0xa8323e, B: 0x3a5f9c, G: 0x3f7d55, Y: 0xc99a3a, P: 0x7a4f96, g: 0xe8cf7a, c: 0x7fe3f0, C: 0x3a9fc0, d: 0x1f5f80, r: 0xd0484f, w: 0xf3e9d6, s: 0xcdbfa6 }

/** What was bought for the cave and stands behind the dragon. */
function paintDecor(picture: Picture, decor: ReadonlySet<Decor>, time: number) {
  const { width, height } = picture
  if (decor.has('aurora')) {
    for (let x = 0; x < width; x++) {
      const hang = 2.5 + Math.sin(x * 0.11 + time * 0.5) * 1.5 + Math.sin(x * 0.043 - time * 0.3) * 1.5
      const tall = 3 + noise(x >> 1, 21) * height * 0.09
      for (let y = Math.max(0, Math.floor(hang)); y < hang + tall; y++) if ((x + y) % 2 === 0) dot(picture, x, y, pick(AURORA, (y - hang) / tall))
    }
  }
  if (decor.has('banner')) stamp(picture, Math.round(width * 0.36), Math.round(height * 0.1), PENNANT, DECOR_COLORS)
  if (decor.has('books')) stamp(picture, Math.round(width * 0.15), Math.round(height * 0.24), BOOKS, DECOR_COLORS)
  if (decor.has('crystals')) {
    for (const [x, tall] of [[0.93, 9], [0.965, 6], [0.9, 5]] as const) {
      const left = Math.round(width * x)
      for (let y = 0; y < tall; y++) {
        const glint = Math.sin(time * 1.4 + y * 0.7 + x * 90) > 0.86
        dot(picture, left, height - 1 - y, glint ? 0xf0ffff : DECOR_COLORS.c)
        if (y < tall - 1) dot(picture, left + 1, height - 1 - y, DECOR_COLORS.C)
        if (y < tall - 2) dot(picture, left - 1, height - 1 - y, DECOR_COLORS.d)
      }
    }
  }
  if (decor.has('mushrooms')) for (const x of [0.02, 0.055, 0.09]) stamp(picture, Math.round(width * x), height - (x === 0.055 ? 5 : 4), x === 0.055 ? [' rr ', 'rwrr', 'rrrw', ' ss ', ' ss '] : [' r ', 'rwr', ' s ', ' s '], DECOR_COLORS)
}

/** Falls through the mouth of the cave; `show` keeps it there. */
function paintWeather(show: (x: number, y: number, color: number) => void, mouth: Mouth, weather: Weather, time: number) {
  const left = Math.floor(mouth.x - mouth.wide)
  const top = Math.floor(mouth.y - mouth.tall)
  const wide = Math.ceil(mouth.wide * 2)
  const tall = Math.ceil(mouth.tall * 2)

  if (weather === 'rainbow') {
    RAINBOW.forEach((color, i) => {
      const reach = mouth.wide * 0.85 - i
      for (let step = 0; step <= 90; step++) {
        const angle = (step / 90) * Math.PI
        show(Math.round(mouth.x - Math.cos(angle) * reach), Math.round(mouth.y + mouth.tall * 0.45 - Math.sin(angle) * (mouth.tall * 1.05 - i)), color)
      }
    })
  }
  if (weather === 'rain' || weather === 'storm') {
    for (let i = 0; i < wide * (weather === 'storm' ? 0.9 : 0.5); i++) {
      const fall = (time * (24 + noise(i, 2) * 10) + noise(i, 7) * tall) % tall
      const x = Math.round(left + noise(i, 4) * wide - fall * 0.25)
      show(x, Math.round(top + fall), 0x8fb0d0)
      show(x, Math.round(top + fall) - 1, 0x5f7f9f)
    }
  }
  // Two quick strokes every seven seconds or so.
  if (weather === 'storm' && time % 7 < 0.45 && time % 0.22 < 0.14) {
    const which = Math.floor(time / 7)
    let x = mouth.x + (noise(which, 1) - 0.5) * mouth.wide
    for (let y = top; y < mouth.y + mouth.tall * 0.4; y++) {
      x += (noise(y, which) - 0.5) * 3
      show(Math.round(x), y, 0xffffff)
      show(Math.round(x) + 1, y, 0xc8d8ff)
    }
  }
  if (weather === 'snow') {
    for (let i = 0; i < wide * 0.6; i++) {
      const fall = (time * (3 + noise(i, 2) * 3) + noise(i, 7) * tall) % tall
      show(Math.round(left + noise(i, 4) * wide + Math.sin(time + i) * 1.5), Math.round(top + fall), 0xf4faff)
    }
  }
  if (weather === 'fog') {
    for (let y = 0; y < tall; y++) {
      for (let x = 0; x < wide; x++) if (Math.sin(x * 0.17 + time * 0.4 + y * 0.9) + Math.sin(x * 0.07 - time * 0.25 + y * 0.5) > ((x + y) % 2 ? -0.1 : 0.7)) show(left + x, top + y, 0x8d93a3)
    }
  }
}

export type View = { weather?: Weather; decor?: ReadonlySet<Decor> }

/** The cave `width` pixels wide and `height` tall at `hour` (0 to 24), with the dragon as `pose` has it. */
export function paintLair(width: number, height: number, hour: number, pose: Pose, { weather = 'clear', decor = new Set() }: View = {}): Picture {
  const sky = skyOf(hour)
  const still = wallOf(width, height, sky)
  const picture = { ...still, pixels: still.pixels.slice() }
  const mouth = mouthOf(width, height)
  const show = (x: number, y: number, color: number) => {
    if (x >= 0 && y >= 0 && x < width && y < height && isOpen(mouth, x, y) && picture.pixels[y * width + x] !== HILLS[sky]) picture.pixels[y * width + x] = color
  }

  if (sky === 'night') {
    for (let i = 0; i < 16; i++) {
      const isBright = Math.sin(pose.time * 1.5 + i * 2.4) > -0.3
      show(Math.round(mouth.x + (noise(i, 1) * 2 - 1) * mouth.wide), Math.round(mouth.y + (noise(i, 2) * 2 - 1) * mouth.tall), isBright ? 0xe8ecff : 0x6f7aa8)
    }
  }

  // The sun crosses the mouth from 5 to 21, the moon from 21 to 5.
  const isNight = sky === 'night'
  const along = isNight ? ((hour + 3) % 24) / 8 : (hour - 5) / 16
  const orbX = Math.round(mouth.x + (along * 2 - 1) * mouth.wide * 0.8) - 2
  const orbY = Math.round(mouth.y + mouth.tall * (0.25 - Math.sin(along * Math.PI) * 0.85)) - 2
  if (weather !== 'storm') ORB.forEach((row, y) => [...row].forEach((cell, x) => cell === 'o' && show(orbX + x, orbY + y, isNight ? (x === 1 && y === 2 ? 0xb9bccb : 0xe6e8f2) : 0xffe08a)))

  paintWeather(show, mouth, weather, pose.time)
  paintDecor(picture, decor, pose.time)

  const torch = torchOf(width, height)
  const lick = Math.floor(pose.time * 6) % 3
  stamp(picture, torch.x - 1, torch.y - 3, [[' a ', ' b ', 'bcb'], ['a  ', 'ab ', 'bcb'], ['  a', ' ba', 'bcb']][lick]!, { a: FLAME[2]!, b: FLAME[3]!, c: FLAME[5]! })
  stamp(picture, torch.x - 1, torch.y, ['ttt', ' t ', ' t '], { t: 0x6b4a2c })

  const dragon = paint(dragonWidth(width, height), pose)
  const left = Math.floor((width - dragon.width) / 2)
  const top = height - dragon.height - 1

  dragon.pixels.forEach((color, i) => {
    if (color >= 0) picture.pixels[(top + Math.floor(i / dragon.width)) * width + left + (i % dragon.width)] = color
  })
  if (decor.has('fireflies')) {
    for (let i = 0; i < 9; i++) {
      if (Math.sin(pose.time * 1.3 + i * 2.2) < -0.1) continue
      const x = width * (0.08 + noise(i, 31) * 0.84) + Math.sin(pose.time * 0.5 + i) * 6
      const y = height * (0.2 + noise(i, 33) * 0.6) + Math.sin(pose.time * 0.8 + i * 1.7) * 4
      dot(picture, x, y, Math.sin(pose.time * 1.3 + i * 2.2) > 0.5 ? 0xf6ff9a : 0xa5b84a)
    }
  }

  return picture
}

/** As wide as the cave and the art allow, leaving air above its horns. */
function dragonWidth(width: number, height: number): number {
  let wide = Math.min(MAX_DRAGON, width)
  while (wide > 24 && heightOf(wide) > height - 2) wide -= 2

  return wide
}
