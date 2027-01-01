// The spare copies of what the dragon remembers, for a save that a crash or a power cut left unreadable. Pure.

import { lairFrom } from './lair'

/** Everything in `$.store`, and when it was copied. */
export type Spare = { at: number; kept: Record<string, unknown> }

/** One a day, so that a crash in the middle of a write spoils only that day's. */
export const spareName = (day: number) => `hoard-wyrm-${['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][day]}.json`
export const SPARE_NAMES = Array.from({ length: 7 }, (_, day) => spareName(day))

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** What a file held, unless it is damaged or has no dragon in it. */
export function spareFrom(text: unknown): Spare | undefined {
  if (typeof text !== 'string') return undefined
  try {
    const held: unknown = JSON.parse(text)
    if (!isRecord(held) || typeof held.at !== 'number' || !isRecord(held.kept) || lairFrom(held.kept.lair).gold === 0) return undefined

    return { at: held.at, kept: held.kept }
  } catch {
    return undefined
  }
}

export const goldOf = (kept: Record<string, unknown>) => lairFrom(kept.lair).gold
/** The copy that holds the most: all it ever earned only grows, so that is the latest sound one. */
export const fullest = (spares: readonly (Spare | undefined)[]) => spares.reduce((best, spare) => (spare && (!best || goldOf(spare.kept) > goldOf(best.kept)) ? spare : best), undefined)

/** Whether a save is past reading, as one full of nothing is; an empty one too. */
export function isSpoilt(text: string): boolean {
  try {
    JSON.parse(text)

    return false
  } catch {
    return true
  }
}
