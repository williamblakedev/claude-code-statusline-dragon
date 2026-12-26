// What the dragon owns and whom it trusts: the shop, the bond, the day's quests and the medals. Pure.

import type { Hat } from './fx'
import { dayOf, hash, NO_TALLY, sum, type Tally } from './lair'
import type { Decor } from './scene'

type Charm = 'bell' | 'sparks' | 'scales'
type Ware = { id: Hat | Decor | Charm; kind: 'hat' | 'decor' | 'charm'; name: string; price: number; about: string }

export const WARES: readonly Ware[] = [
  { id: 'party', kind: 'hat', name: 'Party hat', price: 40, about: 'Every build is a birthday.' },
  { id: 'santa', kind: 'hat', name: 'Santa hat', price: 120, about: 'It knows which tests were naughty.' },
  { id: 'wizard', kind: 'hat', name: 'Wizard hat', price: 400, about: 'For sufficiently advanced dragons.' },
  { id: 'viking', kind: 'hat', name: 'Viking helm', price: 900, about: 'Horns over horns.' },
  { id: 'tophat', kind: 'hat', name: 'Top hat', price: 1_500, about: 'Won at cards from a gentleman.' },
  { id: 'halo', kind: 'hat', name: 'Halo', price: 6_000, about: 'Nobody believes it.' },
  { id: 'mushrooms', kind: 'decor', name: 'Mushrooms', price: 80, about: 'They came with the cave, for a fee.' },
  { id: 'banner', kind: 'decor', name: 'Banner', price: 200, about: 'Taken from the last knight but one.' },
  { id: 'crystals', kind: 'decor', name: 'Crystals', price: 600, about: 'They hum when nobody is typing.' },
  { id: 'fireflies', kind: 'decor', name: 'Fireflies', price: 1_000, about: 'Free-range.' },
  { id: 'books', kind: 'decor', name: 'Bookshelf', price: 1_800, about: 'Mostly manuals. One is about knots.' },
  { id: 'aurora', kind: 'decor', name: 'Bottled aurora', price: 4_000, about: 'Uncorked under the ceiling.' },
  { id: 'bell', kind: 'charm', name: "Traveller's bell", price: 500, about: 'Twice as many visitors find the cave.' },
  { id: 'sparks', kind: 'charm', name: 'Comet dust', price: 1_500, about: 'It leaves a trail of sparks when it flies.' },
  { id: 'scales', kind: 'charm', name: "Merchant's scales", price: 3_000, about: 'Commits and passing tests weigh double.' },
]

/** Kept across sessions, under its own key of `$.store`. */
export type Den = {
  /** What each thing cost, so that what is spent can never drift from what is owned. */
  owned: Record<string, number>
  hat?: Hat
  bond: number
  /** The day `care` and `done` are of. */
  day: string
  care: { pet: number; feed: number }
  done: string[]
  quests: number
  /** Everything it has ever seen done. */
  deeds: Tally
  /** When each medal was won. */
  medals: Record<string, number>
  isMuted: boolean
}

export const BARE: Den = { owned: {}, bond: 0, day: '', care: { pet: 0, feed: 0 }, done: [], quests: 0, deeds: NO_TALLY, medals: {}, isMuted: false }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const counted = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)
const wareOf = (id: unknown) => WARES.find(ware => ware.id === id)
const numbersOf = (value: unknown, isKept: (key: string) => boolean) => Object.fromEntries(Object.entries(isRecord(value) ? value : {}).filter(([key, n]) => isKept(key) && typeof n === 'number' && Number.isFinite(n) && n >= 0)) as Record<string, number>

/** What was stored, without whatever in it is malformed. */
export function denFrom(stored: unknown): Den {
  const from = isRecord(stored) ? stored : {}
  const owned = numbersOf(from.owned, key => wareOf(key) !== undefined)
  const care = isRecord(from.care) ? from.care : {}
  const hat = typeof from.hat === 'string' && from.hat in owned && wareOf(from.hat)?.kind === 'hat' ? (from.hat as Hat) : undefined

  return {
    owned,
    ...(hat && { hat }),
    bond: counted(from.bond),
    day: typeof from.day === 'string' ? from.day : '',
    care: { pet: counted(care.pet), feed: counted(care.feed) },
    done: (Array.isArray(from.done) ? from.done : []).filter(id => typeof id === 'string'),
    quests: counted(from.quests),
    deeds: sum(NO_TALLY, numbersOf(from.deeds, key => key in NO_TALLY)),
    medals: numbersOf(from.medals, key => MEDALS.some(medal => medal.id === key)),
    isMuted: from.isMuted === true,
  }
}

// ---------- the shop ----------

/** Gold left to spend. Growing goes by all it ever earned, so buying never shrinks a dragon. */
export const purseOf = (den: Den, gold: number) => Math.max(0, gold - Object.values(den.owned).reduce((all, price) => all + price, 0))
export const owns = (den: Den, id: Ware['id']) => id in den.owned
export const decorOf = (den: Den): ReadonlySet<Decor> => new Set(WARES.filter(ware => ware.kind === 'decor' && owns(den, ware.id)).map(ware => ware.id as Decor))

/** The ware a person means by a word or two: `wizard`, `Wizard hat`, `books`. */
export const findWare = (words: string) => {
  const said = words.trim().toLowerCase()

  return said === '' ? undefined : (WARES.find(ware => ware.id === said || ware.name.toLowerCase() === said) ?? WARES.find(ware => ware.name.toLowerCase().includes(said)))
}

/** The den after buying, or the same den when it cannot be. A new hat goes straight on. */
export function bought(den: Den, id: Ware['id'], gold: number): Den {
  const ware = wareOf(id)
  if (!ware || owns(den, id) || purseOf(den, gold) < ware.price) return den

  return { ...den, owned: { ...den.owned, [id]: ware.price }, ...(ware.kind === 'hat' && { hat: ware.id as Hat }) }
}

export function wearing(den: Den, hat: Hat | undefined): Den {
  if (hat && !owns(den, hat as Ware['id'])) return den
  const { hat: _, ...bare } = den

  return hat ? { ...bare, hat } : bare
}

// ---------- the bond ----------

export const BONDS = [
  { at: 0, name: 'wary of you', gift: '' },
  { at: 10, name: 'curious about you', gift: 'It has learned to blow smoke rings: /wyrm trick.' },
  { at: 30, name: 'fond of you', gift: 'It will write on the sky for you: /wyrm write hello.' },
  { at: 75, name: 'loyal to you', gift: 'It has been saving fireworks: /wyrm fireworks.' },
  { at: 150, name: 'bound to you for life', gift: 'It would burn down a kingdom if you asked.' },
] as const
export const RINGS_AT = BONDS[1].at
export const WRITES_AT = BONDS[2].at
export const FIREWORKS_AT = BONDS[3].at
export const bondOf = (bond: number) => BONDS.findLast(({ at }) => bond >= at) ?? BONDS[0]
export const nextBondAt = (bond: number) => BONDS.find(({ at }) => at > bond)?.at

/** The den on a day; one it is past already leaves it be, for a session's clock can lag behind another's. */
const onDay = (den: Den, day: string): Den => (den.day >= day ? den : { ...den, day, care: { pet: 0, feed: 0 }, done: [] })

/** The first pet and the first meal of a day mean most, and after three it only enjoys them. */
export function cared(den: Den, day: string, how: 'pet' | 'feed'): Den {
  const now = onDay(den, day)
  const times = now.care[how]

  return { ...now, bond: now.bond + (times === 0 ? 3 : times < 3 ? 1 : 0), care: { ...now.care, [how]: times + 1 } }
}

// ---------- quests ----------

export type Quest = { id: string; says: string; deed: keyof Tally; goal: number; gold: number }
const QUESTS: readonly Quest[] = [
  { id: 'ship', says: 'Make 2 commits', deed: 'commits', goal: 2, gold: 30 },
  { id: 'proof', says: 'Pass tests 3 times', deed: 'passes', goal: 3, gold: 40 },
  { id: 'forge', says: 'Forge 12 edits', deed: 'edits', goal: 12, gold: 25 },
  { id: 'scent', says: 'Sniff out 20 things', deed: 'searches', goal: 20, gold: 20 },
  { id: 'blaze', says: 'Run 25 commands', deed: 'runs', goal: 25, gold: 25 },
  { id: 'raven', says: 'Send 3 ravens to the web', deed: 'webs', goal: 3, gold: 20 },
  { id: 'comet', says: 'Push to a remote', deed: 'pushes', goal: 1, gold: 25 },
  { id: 'haul', says: 'Haul in 80 gold', deed: 'gold', goal: 80, gold: 30 },
  { id: 'scratch', says: 'Scratch its chin: pet it', deed: 'pets', goal: 1, gold: 10 },
  { id: 'feast', says: 'Feed it twice', deed: 'treats', goal: 2, gold: 10 },
]
const A_DAY = 3
const QUEST_BOND = 5

/** The three quests of a day, the same in every session. */
export const questsOn = (day: string): readonly Quest[] => [...QUESTS].sort((a, b) => hash(day + a.id) - hash(day + b.id)).slice(0, A_DAY)

// ---------- medals ----------

/** Things that show in no count. */
export type Feat = 'comeback' | 'owl' | 'swarm'
type Seen = { deeds: Tally; quests: number; bond: number; owned: number; streak: number; feats: ReadonlySet<Feat> }
export const MEDALS: readonly { id: string; name: string; how: string; gold: number; isWon: (seen: Seen) => boolean }[] = [
  { id: 'smith', name: 'Smith', how: '100 edits', gold: 50, isWon: seen => seen.deeds.edits >= 100 },
  { id: 'bookworm', name: 'Bookwyrm', how: '500 things sniffed out', gold: 100, isWon: seen => seen.deeds.searches >= 500 },
  { id: 'proven', name: 'Proven', how: '10 passing test runs', gold: 50, isWon: seen => seen.deeds.passes >= 10 },
  { id: 'flawless', name: 'Fireproof', how: '100 passing test runs', gold: 300, isWon: seen => seen.deeds.passes >= 100 },
  { id: 'century', name: 'Centurion', how: '100 commits', gold: 300, isWon: seen => seen.deeds.commits >= 100 },
  { id: 'phoenix', name: 'Phoenix', how: 'passing tests after 3 failed runs', gold: 75, isWon: seen => seen.feats.has('comeback') },
  { id: 'owl', name: 'Night owl', how: 'a commit between midnight and five', gold: 25, isWon: seen => seen.feats.has('owl') },
  { id: 'brood', name: 'Brood', how: 'three little ones at once', gold: 50, isWon: seen => seen.feats.has('swarm') },
  { id: 'week', name: 'Seven suns', how: 'gold on 7 days in a row', gold: 100, isWon: seen => seen.streak >= 7 },
  { id: 'month', name: 'Thirty moons', how: 'gold on 30 days in a row', gold: 500, isWon: seen => seen.streak >= 30 },
  { id: 'errant', name: 'Knight errant', how: '25 quests', gold: 250, isWon: seen => seen.quests >= 25 },
  { id: 'collector', name: 'Collector', how: '8 things from the shop', gold: 400, isWon: seen => seen.owned >= 8 },
  { id: 'kin', name: 'Kin', how: 'a bond for life', gold: 500, isWon: seen => seen.bond >= BONDS[4].at },
]

export type Settled = { den: Den; quests: Quest[]; medals: { name: string; gold: number }[]; gift: string }

const same = (den: Den) => den
const dayBefore = (now: number) => {
  const date = new Date(now)

  return dayOf(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 12).getTime())
}

/** Makes a `change` and adds what a session did to the den, and says what that finished. Settling twice pays once. */
export function settle(before: Den, share: Tally, { now, tallyOf, streak, feats }: { now: number; tallyOf: (day: string) => Tally; streak: number; feats: ReadonlySet<Feat> }, change: (den: Den) => Den = same): Settled {
  const today = dayOf(now)
  const quests: Quest[] = []
  let den = before
  // A turn can end after midnight: the day it began is settled before the new one.
  for (const day of before.day === '' ? [today] : [...new Set([before.day, dayBefore(now), today])].filter(day => day >= before.day).sort()) {
    den = onDay(den, day)
    const { done } = den
    const finished = questsOn(day).filter(quest => !done.includes(quest.id) && tallyOf(day)[quest.deed] >= quest.goal)
    quests.push(...finished)
    den = { ...den, done: [...done, ...finished.map(quest => quest.id)] }
  }
  den = change(den)
  den = { ...den, deeds: sum(den.deeds, share), quests: den.quests + quests.length, bond: den.bond + quests.length * QUEST_BOND }

  const seen: Seen = { deeds: den.deeds, quests: den.quests, bond: den.bond, owned: Object.keys(den.owned).length, streak, feats }
  const medals = MEDALS.filter(medal => !(medal.id in den.medals) && medal.isWon(seen))
  den = { ...den, medals: { ...den.medals, ...Object.fromEntries(medals.map(medal => [medal.id, now])) } }

  return { den, quests, medals: medals.map(({ name, gold }) => ({ name, gold })), gift: bondOf(den.bond) === bondOf(before.bond) ? '' : bondOf(den.bond).gift }
}
