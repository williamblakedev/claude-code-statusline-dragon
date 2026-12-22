// The lair: a cave around the dragon, its mouth open on the sky of the hour. Pure, like art.ts.

import { blank, clamp, FLAME, heightOf, noise, paint, pick, type Picture, type Pose, type Ramp, stamp } from './art'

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

/** The cave `width` pixels wide and `height` tall at `hour` (0 to 24), with the dragon as `pose` has it. */
export function paintLair(width: number, height: number, hour: number, pose: Pose): Picture {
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
  ORB.forEach((row, y) => [...row].forEach((cell, x) => cell === 'o' && show(orbX + x, orbY + y, isNight ? (x === 1 && y === 2 ? 0xb9bccb : 0xe6e8f2) : 0xffe08a)))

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

  return picture
}

/** As wide as the cave and the art allow, leaving air above its horns. */
function dragonWidth(width: number, height: number): number {
  let wide = Math.min(MAX_DRAGON, width)
  while (wide > 24 && heightOf(wide) > height - 2) wide -= 2

  return wide
}
