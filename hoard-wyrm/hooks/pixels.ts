// Pixels, and the brushes that put them down: two to a terminal row, packed as half blocks. Pure.

export type Picture = { width: number; height: number; pixels: Int32Array }
/** Colors, dark to light. */
export type Ramp = readonly number[]
export type Point = readonly [x: number, y: number]

export const CLEAR = -1
/** Shapes are placed in a space this tall, and scaled to the picture. */
export const ART_HEIGHT = 25

export const GOLD: Ramp = [0x6e4510, 0xa66f18, 0xd89a28, 0xf2b93b, 0xffdc74, 0xfff6cf]
export const FLAME: Ramp = [0x8f1d12, 0xd9401a, 0xff7a1f, 0xffb52e, 0xffe27a, 0xfffbe0]

export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
export const pick = (ramp: Ramp, light: number) => ramp[clamp(Math.floor(light * ramp.length), 0, ramp.length - 1)] ?? 0

/** A steady pseudo-random number from 0 to 1 for a pair of integers. */
export const noise = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453

  return n - Math.floor(n)
}

export const blank = (width: number, height: number): Picture => ({ width, height, pixels: new Int32Array(width * height).fill(CLEAR) })

export function dot({ width, height, pixels }: Picture, x: number, y: number, color: number) {
  const px = Math.round(x)
  const py = Math.round(y)
  if (px >= 0 && py >= 0 && px < width && py < height) pixels[py * width + px] = color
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

/** Colors whole pixels of `picture` inside a box given in art space. */
export function cover(picture: Picture, scale: number, box: readonly [number, number, number, number], at: (x: number, y: number) => number) {
  const [left, top, right, bottom] = box
  const { width, height, pixels } = picture

  for (let y = Math.max(0, Math.floor(top * scale)); y < Math.min(height, Math.ceil(bottom * scale)); y++) {
    for (let x = Math.max(0, Math.floor(left * scale)); x < Math.min(width, Math.ceil(right * scale)); x++) {
      const color = at((x + 0.5) / scale, (y + 0.5) / scale)

      if (color !== CLEAR) pixels[y * width + x] = color
    }
  }
}

const DEFAULT_COLOR = 0x01000000

// Every engine that runs mods has toBase64; the ES2023 types do not know it yet.
const packed = (words: Uint32Array) => (new Uint8Array(words.buffer) as Uint8Array & { toBase64: () => string }).toBase64()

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

  return packed(words)
}

/** One row of text against the right edge, as a `Raster`'s `cells`. Anything not surely one column wide becomes a `?`. */
export function captionCells(text: string, columns: number, color: number): string {
  const letters = [...text].map(letter => (/^[\x20-\x7e·…✓↑]$/.test(letter) ? letter : '?'))
  const shown = letters.length > columns ? [...letters.slice(0, Math.max(0, columns - 1)), '…'] : letters
  const words = new Uint32Array(columns * 3)

  for (let x = 0; x < columns; x++) {
    words[x * 3] = shown[x - columns + shown.length]?.codePointAt(0) ?? 0x20
    words[x * 3 + 1] = color
    words[x * 3 + 2] = DEFAULT_COLOR
  }

  return packed(words)
}

/** The same picture as vectors, for the surfaces without a `Raster`: one path to a color. */
export function svgOf({ width, height, pixels }: Picture): string {
  const paths = new Map<number, string>()

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; ) {
      const color = pixels[y * width + x]!
      const from = x
      while (x < width && pixels[y * width + x] === color) x++
      if (color !== CLEAR) paths.set(color, `${paths.get(color) ?? ''}M${from} ${y}h${x - from}v1h${from - x}z`)
    }
  }
  const shapes = [...paths].map(([color, path]) => `<path fill="#${color.toString(16).padStart(6, '0')}" d="${path}"/>`)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width * 6}" height="${height * 6}" shape-rendering="crispEdges">${shapes.join('')}</svg>`
}
