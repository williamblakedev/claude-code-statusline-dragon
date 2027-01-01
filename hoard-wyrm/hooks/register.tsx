import type { EngineInterface, Register, Timer } from 'claude-code'
import { type Breed, BREED_NAMES, flierWidth, type Guest, GUEST_SECONDS, GUEST_TURNS, LEAN_STEPS, lingerOf, MAX_WHELPS, paint, paintSky, type Pose, skyRows, type Stage } from './art'
import {
  BARE, bondOf, bought, cared, decorOf, type Den, denFrom, type Feat, findWare, FIREWORKS_AT, MEDALS, nextBondAt, owns, purseOf, questsOn, RINGS_AT, settle, type Settled, WARES, wearing,
  WRITES_AT,
} from './den'
import { COMET_SECONDS, FIREWORK_ROWS, FIREWORK_SECONDS, type Hat, paintFireworks, RING_SECONDS, writable } from './fx'
import {
  add, barsOf, BLANK, captionOf, type Chronicle, chronicleFrom, dayOf, dragonOf, EMPTY, FACES, GUESTS, hasCommitted, hasMerged, hasOpened, hasPushed, HEAVY_AT, DROWSY_AT, hoardOf, isBreed, type Job, jobOf, join, type Lair,
  lairFrom, type Mood, moodOf, nextStageAt, NO_TALLY, noted, outcomeOf, projectOf, runawayFrom, stageOf, streakOf, sum, type Tally, tallyOf, tallyOn, TREASURES, treasuresOf, weatherOf,
} from './lair'
import { fullest, goldOf, isSpoilt, type Spare, SPARE_NAMES, spareFrom, spareName } from './keep'
import { captionCells, cellsOf, svgOf } from './pixels'
import { paintLair } from './scene'

// Turns shorter than this end quietly.
const LONG_TURN_MS = 30_000
const FRAME_MS = 100
const FLIGHT_FRAME_MS = 50
/** Pixels a second across the window. */
const FLIGHT_SPEED = 42
const FLARE_SECONDS = 1.3
const FLINCH_SECONDS = 1.2
const ROAR_SECONDS = 2.2
const LOVE_SECONDS = 2.4
// With no tool running, it still breathes fire this often.
const IDLE_FLARE_SECONDS = 9
const COIN_SECONDS = 1.4
const TEST_GOLD = 10
const COMMIT_GOLD = 5
const PUSH_GOLD = 3
const OPEN_GOLD = 5
const MERGE_GOLD = 15
/** Most jobs are over in a blink; each is acted out for at least this long. */
const LINGER_SECONDS = 1.4
/** A job this long starts to burn hotter, and is white hot this much later. */
const HOT_AFTER_SECONDS = 8
const HOT_OVER_SECONDS = 40
const SAID_SECONDS = 2.6
const RAINBOW_SECONDS = 300
const ROAR_EVERY_SECONDS = 60
const CAPTION_COLOR = 0x9a9284

const NAMES: Record<Stage, string> = { egg: 'An egg', whelp: 'A whelp', wyrm: 'A grown wyrm', elder: 'An elder wyrm', ancient: 'An ancient wyrm' }
const NEXT: Record<Stage, string> = { egg: 'hatch', whelp: 'grow up', wyrm: 'become an elder', elder: 'become ancient', ancient: '' }
const ARRIVALS: Record<Stage, string> = {
  egg: '',
  whelp: 'The egg hatches! A whelp climbs onto the hoard.',
  wyrm: 'The whelp is grown: a wyrm guards the hoard.',
  elder: 'The wyrm is an elder now, bearded and twice horned.',
  ancient: 'The elder is ancient, and wears a crown.',
}

const MOODS: Record<Mood, string> = {
  waiting: 'watching you: Claude is waiting for an answer',
  resting: 'asleep on its gold',
  cross: 'cross about a timer left running',
  sleepy: 'drowsy: the context is filling up',
  sulking: 'sulking after a run of failures',
  content: 'content',
}
const OUTSIDE = {
  rain: 'It rains outside, since something failed.',
  storm: 'A storm is up, after so many failures.',
  fog: 'Fog comes in as the context fills.',
  snow: 'It snows, as it does wherever a frost dragon lives.',
  rainbow: 'There is a rainbow: the tests passed.',
} as const
const WATCH_MS = 60_000
// Of the minutes it is on screen, about one in this many brings a guest.
const GUEST_ODDS = 25
const GUEST_KINDS = ['mouse', 'knight', 'bat'] as const
/** Idle this long, it goes to sleep in its lair. */
const REST_SECONDS = 60
const CHART_DAYS = 14
const SHOWN_ENTRIES = 5
// Rows of the lair under its picture.
const LAIR_TEXT_ROWS = 18

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

const PANE = 'wyrm-lair'
const BAND_KEY = 'wyrm'
const CAPTION_KEY = 'wyrm-says'
const LAIR_KEY = 'wyrm-lair'
const SKY_KEY = 'wyrm-sky'
const SKY_SITE = 'site:underlay'
const STORE_KEY = 'lair'
const CHRONICLE_KEY = 'chronicle'
const BREEDS_KEY = 'breeds'
const DEN_KEY = 'den'
const KEPT_BREEDS = 100
const KEPT_KEYS = [STORE_KEY, CHRONICLE_KEY, DEN_KEY, BREEDS_KEY]
/** A save half written by another session reads as a spoilt one; it is whole again after this. */
const SETTLE_MS = 500
// Blits refused this many frames in a row mean the drawing is gone.
const MAX_REFUSALS = 20
const LIVE = new Set(['pending', 'running', 'waiting'])

// Largest first: rows of dragon, the least columns it fits in and the most its hoard spreads to. `spare` leaves room for other rows.
const SIZES = [
  { rows: 9, least: 52, most: 130, spare: 3 },
  { rows: 8, least: 46, most: 115, spare: 1 },
  { rows: 7, least: 40, most: 100, spare: 1 },
  { rows: 6, least: 40, most: 86, spare: 0 },
] as const
/** The row of words that lifts the spinner clear of the wings. */
const GAP = 1

type Drawing = { requestId: string; key: string; columns: number; rows: number; refusals: number }

// Set only while a dragon is on screen there, so they alone decide whether frames are drawn.
let band: Drawing | undefined
let pane: Drawing | undefined
// The window as the underlay last saw it; absent outside the fullscreen layout, where nothing can fly.
let sky: { columns: number; rows: number } | undefined
type Flight = { kind: 'flight'; stage: Stage; text: string }
let show: ((Flight | { kind: 'fireworks' }) & { columns: number; time: number }) | undefined
/** What to write on the next flight. */
let message = ''
let wings: Timer | undefined
let ticker: Timer | undefined

let time = 0
let fire = 0
let lean = 0
let flareUntil = 0
let flinchUntil = 0
let roarFrom = -Infinity
let loveFrom = -Infinity
let coinsFrom = -Infinity
let coinCount = 0
let coinSeed = 0
let isTakeoffDue = false
let ringsFrom = -Infinity
let cometFrom = -Infinity
let passedFrom = -Infinity
let soundedAt = -Infinity
let shownCaption = ''
let said: { text: string; until: number } | undefined

type Task = Job & { from: number }
/** What is under way, oldest first, and what ended last. */
const jobs = new Set<Task>()
let last: { job: Task; until: number } | undefined
let guest: { kind: Guest; from: number; isDone: boolean } | undefined
let guests = 0

// What it senses of the session.
let isWaiting = false
let context = 0
let fails = 0
/** Test runs that failed since the last that passed, whatever was tried between them. */
let lostRuns = 0
let idleFrom: number | undefined
let runaway: { hours: number; project: string } | undefined
let hasSaidHeavy = false
let hasSaidRunaway = false

// Whose dragon this is.
let project: string | undefined
let chosen: Breed | undefined
let watcher: Timer | undefined
/** The time of day, in milliseconds, when `time` was 0. */
let epoch = 0
/** The treasure picked up in the lair. */
let held: number | undefined
const agents = new Set<string>()
let isWindows = false
/** Whether anyone is there to hear it. */
let isHeard = false
type Page = 'lair' | 'shop' | 'quests' | 'medals'
let page: Page = 'lair'

let den: Den = BARE
// This session's, not in the den yet.
let deeds: Tally = NO_TALLY
const feats = new Set<Feat>()
let changes: ((den: Den) => Den)[] = []

// `saved` is the store's; `earned` is this session's, not written yet.
let saved: Lair = EMPTY
let earned: Lair = EMPTY
const gold = () => saved.gold + earned.gold
let past: Chronicle = BLANK
let news: Chronicle = BLANK
const now = () => epoch + time * 1000
const story = () => join(past, news)
const breed = () => chosen ?? dragonOf(project).breed
const mood = () => moodOf({ isWaiting, isRunaway: runaway !== undefined, context, fails, isResting: idleFrom !== undefined && time - idleFrom > REST_SECONDS })

const since = (from: number, seconds: number) => (time - from < seconds ? time - from : undefined)

const falling = () => {
  const age = since(coinsFrom, COIN_SECONDS)

  return age === undefined ? undefined : { age, count: coinCount, seed: coinSeed }
}

/** Notes a deed for the day and for good, with what to tell of it. */
const log = (part: Partial<Tally>, texts: readonly string[] = []) => {
  news = join(news, noted(now(), part, texts))
  deeds = sum(deeds, part)
}

const say = (text: string) => {
  said = { text, until: time + SAID_SECONDS }
}

/** What it acts out: the newest job, or the last one while it lingers. */
const acting = (): Task | undefined => [...jobs].at(-1) ?? (last && time < last.until ? last.job : undefined)

const caption = (): string => {
  if (isWaiting) return 'waiting for you'
  if (said && time < said.until) return said.text
  const job = acting()

  return job ? captionOf(job.says, jobs.has(job) ? time - job.from : 0, Math.max(0, jobs.size - 1)) : ''
}

const heat = () => {
  const job = [...jobs].find(({ kind }) => kind === 'run')

  return job ? Math.min(1, Math.max(0, (time - job.from - HOT_AFTER_SECONDS) / HOT_OVER_SECONDS)) : 0
}

const pose = (): Pose => {
  const feels = mood()
  const job = isWaiting ? undefined : acting()

  return {
    time,
    fire,
    lean,
    heat: heat(),
    hoard: hoardOf(gold()),
    stage: stageOf(gold()),
    roar: since(roarFrom, 1),
    love: since(loveFrom, LOVE_SECONDS),
    rings: since(ringsFrom, RING_SECONDS),
    comet: since(cometFrom, COMET_SECONDS),
    raven: job?.kind === 'web' ? time - job.from : undefined,
    isForging: job?.kind === 'forge',
    coins: falling(),
    treasures: treasuresOf(gold()),
    whelps: Math.min(agents.size, MAX_WHELPS),
    isAway: show?.kind === 'flight',
    breed: breed(),
    hat: den.hat,
    // Whatever it feels, it wakes to work.
    face: feels !== 'cross' && (job !== undefined || fire > 0) ? 'awake' : FACES[feels],
    isAlert: feels === 'waiting',
    guest: guest && { kind: guest.kind, age: time - guest.from },
  }
}

const weather = () => weatherOf({ fails, context, hasJustPassed: since(passedFrom, RAINBOW_SECONDS) !== undefined, breed: breed() })

const lairPicture = (columns: number, height: number) => {
  const at = new Date(now())

  return paintLair(columns, height, at.getHours() + at.getMinutes() / 60, pose(), { weather: weather(), decor: decorOf(den) })
}

const cells = ({ key, columns, rows }: Pick<Drawing, 'key' | 'columns' | 'rows'>) => cellsOf(key === BAND_KEY ? paint(columns, pose(), rows * 2) : lairPicture(columns, rows * 2))

const showRows = (on: NonNullable<typeof show>) => (on.kind === 'flight' ? skyRows(on.stage) : FIREWORK_ROWS)
const showCells = (on: NonNullable<typeof show>) =>
  cellsOf(
    on.kind === 'fireworks'
      ? paintFireworks(on.columns, on.time)
      : paintSky(on.columns, on.stage, on.time * FLIGHT_SPEED - flierWidth(on.stage), on.time, breed(), { hat: den.hat, hasSparks: owns(den, 'sparks'), text: writable(on.text, on.columns) }),
  )
const showSeconds = (on: NonNullable<typeof show>) => (on.kind === 'fireworks' ? FIREWORK_SECONDS : (on.columns + flierWidth(on.stage)) / FLIGHT_SPEED + lingerOf(on.text))

/** Plays one of the mod's sounds, unless it is muted. A terminal on Windows plays none, so there Windows does. */
const play = ($: EngineInterface, name: 'chime' | 'roar' | 'fanfare') => {
  if (den.isMuted || !isHeard) return
  if (!isWindows) void $.audio.play({ asset: `sounds/${name}.wav` }, { gain: 0.5 }).catch(() => {})
  else if (name === 'chime') void $.process.run(['powershell', '-NoProfile', '-Command', "(New-Object Media.SoundPlayer 'C:\\Windows\\Media\\chimes.wav').PlaySync()"]).catch(() => {})
}

/** Repaints the words over the dragon, if they changed. */
const speak = ($: EngineInterface, { requestId, columns }: Drawing) => {
  const text = caption()
  if (text === shownCaption) return
  shownCaption = text
  void $.ui.blit({ requestId, key: CAPTION_KEY, cells: captionCells(text, columns, CAPTION_COLOR) }).catch(() => {})
}

const blit = async ($: EngineInterface, drawing: Drawing) => {
  const { requestId, key } = drawing
  const answer = await $.ui.blit({ requestId, key, cells: cells(drawing) }).catch(() => ({ deny: 'failed' }))
  drawing.refusals = answer.deny === undefined ? 0 : drawing.refusals + 1
  if (drawing.refusals < MAX_REFUSALS) return
  if (drawing === band) band = undefined
  if (drawing === pane) pane = undefined
}

let hasComplained = false
/** Says once that nothing is being kept, rather than lose a hoard in silence. */
const complain = ($: EngineInterface) => {
  if (hasComplained) return
  hasComplained = true
  $.ui.toast('The wyrm cannot save its hoard. It will keep trying; what it earns now may be lost.')
}

const claudeHome = async ($: EngineInterface): Promise<string | undefined> => {
  const own = await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined)
  if (own) return own
  const home = (await $.env.get('USERPROFILE').catch(() => undefined)) ?? (await $.env.get('HOME').catch(() => undefined))

  return home === undefined ? undefined : `${home}/.claude`
}

const bestSpare = async ($: EngineInterface, home: string): Promise<Spare | undefined> =>
  fullest(await Promise.all(SPARE_NAMES.map(name => $.fs.read(`${home}/backups/${name}`).then(spareFrom).catch(() => undefined))))

let spared = ''
/** Copies what is kept to the day's spare, once it changed. */
const spare = async ($: EngineInterface) => {
  const kept: Record<string, unknown> = {}
  for (const key of KEPT_KEYS) {
    const value = await $.store.get(key)
    if (value !== undefined) kept[key] = value
  }
  const text = JSON.stringify(kept)
  const home = await claudeHome($)
  if (text === spared || goldOf(kept) === 0 || home === undefined) return
  // A save with less than a copy lost something: the copy is what brings it back, so it stays.
  const best = await bestSpare($, home)
  if (best && goldOf(best.kept) > goldOf(kept)) return
  const at = now()
  await $.fs.write(`${home}/backups/${spareName(new Date(at).getDay())}`, JSON.stringify({ at, kept }))
  spared = text
}

/** Moves a save that cannot be read aside, never deleting it, or nothing could be saved again. */
const setAside = async ($: EngineInterface, home: string) => {
  const folder = `${home}/plugins/store`
  const saves = (await $.fs.list(folder).catch(() => [])).filter(({ name, kind }) => kind === 'file' && /^hoard-wyrm_[^/\\]*\.json$/.test(name)).map(({ name }) => `${folder}/${name}`)
  const spoilt = async (paths: string[]) => {
    const texts = await Promise.all(paths.map(path => $.fs.read(path).catch(() => undefined)))

    return paths.filter((_, i) => texts[i] !== undefined && isSpoilt(texts[i]!))
  }
  const suspects = await spoilt(saves)
  if (suspects.length === 0) return
  await $.clock.sleep(SETTLE_MS)
  const at = await $.clock.now()
  for (const path of await spoilt(suspects)) await $.fs.rename(path, `${path}.spoilt-${at}`).catch(() => {})
}

/**
 * Puts back the fullest copy when the save is gone, spoilt or holds less.
 * What the save holds is not added: it may be the same hoard a little earlier, and would count twice.
 */
const recover = async ($: EngineInterface) => {
  const home = await claudeHome($)
  if (home === undefined) return
  if ((await $.store.get(STORE_KEY).catch(() => undefined)) === undefined) await setAside($, home)
  const best = await bestSpare($, home)
  if (!best) return

  for (let tries = 0; tries < 8; tries++) {
    try {
      // The rest is read before the gold, so that a save another session puts back meanwhile shows as a miss.
      const others = KEPT_KEYS.filter(key => key !== STORE_KEY && best.kept[key] !== undefined)
      const versions = new Map<string, number>()
      for (const key of others) versions.set(key, (await $.store.get(key, { isVersioned: true })).version)
      const held = await $.store.get(STORE_KEY, { isVersioned: true })
      if (lairFrom(held.value).gold >= goldOf(best.kept)) return
      // The gold goes last: until it is back, the save still holds less, and the next session tries again.
      let isWhole = true
      for (const key of others) isWhole &&= (await $.store.set(key, best.kept[key], { ifVersion: versions.get(key)! })).isSet
      isWhole &&= (await $.store.set(STORE_KEY, best.kept[STORE_KEY], { ifVersion: held.version })).isSet
      if (!isWhole) continue
      $.ui.toast(`The wyrm's save was lost, so it went back to its copy of ${dayOf(best.at)}: ${goldOf(best.kept)} gold.`)

      return
    } catch {
      await $.clock.sleep(SETTLE_MS / 2)
    }
  }
  complain($)
}

let banking: Promise<void> = Promise.resolve()

/** Banks one share at a time, so the end of a session waits for a write already under way. */
const bank = ($: EngineInterface, change?: (den: Den) => Den): Promise<void> => {
  // The day's history first, for the quests go by it; and again, for what they paid.
  banking = banking
    .then(() => write($))
    .then(() => tend($, change))
    .then(() => bankOnce($))
    .then(() => write($))
    .then(() => spare($).catch(() => {}))

  return banking
}

/** Makes a change to the den, whatever other sessions made of it, and settles its quests and medals. */
const tend = async ($: EngineInterface, change?: (den: Den) => Den) => {
  const share = deeds
  if (change) changes.push(change)
  const wanted = [...changes]
  if (wanted.length === 0 && feats.size === 0 && Object.values(share).every(count => count === 0)) return
  deeds = NO_TALLY
  const known = new Set(feats)
  const changeAll = (den: Den) => wanted.reduce((all, one) => one(all), den)
  // Its own clock lags after the computer slept, and quests go by the day.
  epoch = (await $.clock.now().catch(now)) - time * 1000

  try {
    for (let tries = 0; tries < 8; tries++) {
      const kept = await $.store.get(DEN_KEY, { isVersioned: true })
      const all = story()
      const settled = settle(denFrom(kept.value), share, { now: now(), tallyOf: day => tallyOf(all, day), streak: streakOf(all, now()), feats: known }, changeAll)
      const { isSet } = await $.store.set(DEN_KEY, settled.den, { ifVersion: kept.version })

      if (isSet) {
        den = settled.den
        for (const feat of known) feats.delete(feat)
        changes = changes.filter(one => !wanted.includes(one))
        announce($, settled)

        return
      }
    }
    throw new Error('the den stayed busy')
  } catch {
    // It holds for this session, and is tried again with the next change or turn.
    complain($)
    deeds = sum(share, deeds)
    if (change) den = change(den)
  }
}

const announce = ($: EngineInterface, { quests, medals, gift }: Settled) => {
  for (const { says, gold: paid } of quests) {
    $.ui.toast(`Quest done: ${says}. +${paid} gold.`)
    log({}, [`Quest done: ${says}.`])
    earn($, paid)
  }
  for (const { name, gold: paid } of medals) {
    $.ui.toast(`A medal: ${name}. +${paid} gold.`)
    log({}, [`Won the medal ${name}.`])
    earn($, paid)
  }
  if (gift) {
    $.ui.toast(`${dragonOf(project).name} is ${bondOf(den.bond).name}. ${gift}`)
    log({}, [`It is ${bondOf(den.bond).name}.`])
  }
  if (medals.length === 0) return
  play($, 'fanfare')
  if (den.bond >= FIREWORKS_AT) start($, { kind: 'fireworks' })
}

/** Adds this session's news to the history other sessions share. */
const write = async ($: EngineInterface) => {
  const share = news
  if (Object.keys(share.days).length === 0 && share.entries.length === 0) return
  news = BLANK

  try {
    for (let tries = 0; tries < 8; tries++) {
      const kept = await $.store.get(CHRONICLE_KEY, { isVersioned: true })
      const next = join(chronicleFrom(kept.value), share)
      const { isSet } = await $.store.set(CHRONICLE_KEY, next, { ifVersion: kept.version })

      if (isSet) {
        past = next

        return
      }
    }
    throw new Error('the history stayed busy')
  } catch {
    complain($)
    news = join(share, news)
  }
}

/** Adds what this session earned to the store, whatever other sessions wrote meanwhile. */
const bankOnce = async ($: EngineInterface) => {
  const share = earned
  if (Object.values(share).every(count => count === 0)) return
  // Both change at once, so a frame drawn while the write is in flight counts the gold once.
  saved = add(saved, share)
  earned = EMPTY

  try {
    for (let tries = 0; tries < 8; tries++) {
      const held = await $.store.get(STORE_KEY, { isVersioned: true })
      const next = add(lairFrom(held.value), share)
      const { isSet } = await $.store.set(STORE_KEY, next, { ifVersion: held.version })

      if (isSet) {
        saved = next

        return
      }
    }
    throw new Error('the lair stayed busy')
  } catch {
    complain($)
    saved = { ...saved, gold: saved.gold - share.gold, pets: saved.pets - share.pets, treats: saved.treats - share.treats, flights: saved.flights - share.flights }
    earned = add(earned, share)
  }
}

const land = ($: EngineInterface) => {
  wings?.cancel()
  wings = undefined
  show = undefined
  $.ui.invalidate('ui.render')
}

/** Puts something on the sky; says whether there was room. */
const start = ($: EngineInterface, what: Flight | { kind: 'fireworks' }): boolean => {
  if (show || !sky) return false
  const next = { ...what, columns: Math.min(512, sky.columns), time: 0 }
  if (sky.rows < showRows(next) + 4) return false

  show = next
  wings = $.clock.every(FLIGHT_FRAME_MS, () => {
    if (!show) return

    show.time += FLIGHT_FRAME_MS / 1000
    if (show.time > showSeconds(show)) return land($)
    void $.ui.blit({ requestId: SKY_SITE, key: SKY_KEY, cells: showCells(show) }).catch(() => {})
  })
  $.ui.invalidate('ui.render')

  return true
}

/** Sends it across the window; says whether it could go. */
const takeOff = ($: EngineInterface, text = ''): boolean => {
  const stage = stageOf(gold())
  if (stage === 'egg' || !start($, { kind: 'flight', stage, text })) return false
  earned = add(earned, { ...EMPTY, flights: 1 })

  return true
}

const earn = ($: EngineInterface, amount: number) => {
  const before = gold()
  earned = add(earned, { ...EMPTY, gold: amount })
  coinsFrom = time
  coinCount = amount
  coinSeed++

  log({ gold: amount })

  const finds = treasuresOf(gold())
  if (finds > treasuresOf(before)) {
    $.ui.toast(`Something glints in the hoard: ${TREASURES[finds - 1]!.name}.`)
    log({}, [`Found ${TREASURES[finds - 1]!.name}.`])
  }
  const after = stageOf(gold())
  if (after === stageOf(before)) return

  $.ui.toast(ARRIVALS[after])
  log({}, [ARRIVALS[after]])
  play($, 'fanfare')
  roarFrom = time
  isTakeoffDue = true
}

/** Brings a guest in from the right, unless one is here. */
const welcome = (): boolean => {
  if (guest || stageOf(gold()) === 'egg') return false
  guest = { kind: GUEST_KINDS[guests++ % GUEST_KINDS.length]!, from: time, isDone: false }

  return true
}

const entertain = ($: EngineInterface) => {
  if (!guest) return
  const age = time - guest.from
  if (age >= GUEST_TURNS && !guest.isDone) {
    guest.isDone = true
    const { told, gold: left } = GUESTS[guest.kind]
    log({}, [told])
    if (guest.kind === 'knight') flareUntil = time + FLARE_SECONDS
    if (left > 0) earn($, left)
  }
  if (age >= GUEST_SECONDS) guest = undefined
}

/** Once a minute: the hour, the timer, and whether anyone drops by. */
const watch = async ($: EngineInterface) => {
  epoch = (await $.clock.now()) - time * 1000

  const profile = await $.env.get('USERPROFILE').catch(() => undefined)
  isWindows = profile !== undefined
  const home = profile ?? (await $.env.get('HOME').catch(() => undefined))
  const text = home === undefined ? undefined : await $.fs.read(`${home}/.claude/cache/harvest-timer.json`).catch(() => undefined)
  runaway = typeof text === 'string' ? runawayFrom(text, now()) : undefined
  if (!runaway) hasSaidRunaway = false
  else if (!hasSaidRunaway) {
    hasSaidRunaway = true
    $.ui.toast(`The wyrm grumbles: a timer has run ${runaway.hours.toFixed(1)} hours${runaway.project && ` on ${runaway.project}`}.`)
  }
}

const feelContext = ($: EngineInterface, percent: number | undefined) => {
  // No reading is not an empty context.
  if (percent === undefined) return
  context = percent
  if (context < DROWSY_AT) hasSaidHeavy = false
  if (context < HEAVY_AT || hasSaidHeavy) return
  hasSaidHeavy = true
  $.ui.toast(`The wyrm yawns: the context is ${Math.round(context)}% full. /compact would wake it.`)
}

/** Gives this project's dragon another colour, or its own back. */
const dye = async ($: EngineInterface, word: string): Promise<string> => {
  chosen = isBreed(word) ? word : undefined
  const key = project ?? ''
  try {
    for (let tries = 0; tries < 8; tries++) {
      const kept = await $.store.get(BREEDS_KEY, { isVersioned: true })
      const { [key]: _, ...others } = typeof kept.value === 'object' && kept.value !== null && !Array.isArray(kept.value) ? (kept.value as Record<string, unknown>) : {}
      const next = chosen ? Object.fromEntries([...Object.entries(others), [key, chosen]].slice(-KEPT_BREEDS)) : others
      if ((await $.store.set(BREEDS_KEY, next, { ifVersion: kept.version })).isSet) return `${dragonOf(project).name} is ${breed()} now.`
    }
  } catch {
    // Said below.
  }

  return `${dragonOf(project).name} is ${breed()}, for this session only: the choice could not be saved.`
}

const pet = async ($: EngineInterface) => {
  loveFrom = time
  // A scratch under the chin, and the failures are forgiven.
  fails = 0
  earned = add(earned, { ...EMPTY, pets: 1 })
  log({ pets: 1 })
  await bank($, den => cared(den, dayOf(now()), 'pet'))
  $.ui.invalidate('ui.render')
}

const feed = async ($: EngineInterface) => {
  flareUntil = time + FLARE_SECONDS * 1.5
  earned = add(earned, { ...EMPTY, treats: 1 })
  log({ treats: 1 })
  await bank($, den => cared(den, dayOf(now()), 'feed'))
  $.ui.invalidate('ui.render')
}

const NO_SKY = 'There is no sky here: it needs the fullscreen layout (/tui) and a taller window.'

const fly = async ($: EngineInterface, text = ''): Promise<string> => {
  if (show) return show.kind === 'flight' ? 'It is already in the air.' : 'Not while the sky is on fire.'
  if (stageOf(gold()) === 'egg') return `Eggs do not fly. It hatches at ${nextStageAt(gold())} gold.`
  if (!takeOff($, text)) return NO_SKY
  await bank($)

  return 'Off it goes.'
}

/** What a trick still needs, if anything. */
const lacking = (at: number) => (stageOf(gold()) === 'egg' ? 'Eggs know no tricks.' : den.bond >= at ? undefined : `It does not trust you enough yet: that takes a bond of ${at}, and yours is ${den.bond}. Pet it, feed it, finish its quests.`)

const trick = (): string => {
  const lack = lacking(RINGS_AT)
  if (lack) return lack
  ringsFrom = time

  return 'It blows three smoke rings, one through the other.'
}

const skywrite = async ($: EngineInterface, words: string): Promise<string> => {
  const lack = lacking(WRITES_AT)
  if (lack) return lack
  const text = writable(words, sky?.columns ?? 120)
  if (text === '') return 'Write what? Try /wyrm write ship it!'
  const answer = await fly($, text)

  return answer === 'Off it goes.' ? `It takes off to write ${text}.` : answer
}

const fireworks = ($: EngineInterface): string => lacking(FIREWORKS_AT) ?? (show ? 'Not while something is in the sky.' : start($, { kind: 'fireworks' }) ? 'Look up.' : NO_SKY)

const buy = async ($: EngineInterface, words: string): Promise<string> => {
  const ware = findWare(words)
  if (!ware) return `Nothing here is called that. The shop has ${WARES.map(({ name }) => name).join(', ')}.`
  if (owns(den, ware.id)) return `You have the ${ware.name} already.`
  // Other sessions earn too; between banks, so that no share is in flight.
  banking = banking.then(async () => {
    saved = lairFrom(await $.store.get(STORE_KEY).catch(() => saved))
  })
  await banking
  const short = ware.price - purseOf(den, gold())
  if (short > 0) return `The ${ware.name} costs ${ware.price} gold: ${short} more to go.`

  let isBought = false
  await bank($, den => {
    const next = bought(den, ware.id, gold())
    isBought = next !== den

    return next
  })
  $.ui.invalidate('ui.render')
  if (!isBought) return `The ${ware.name} could not be bought: another session got to the gold or the ware first.`
  loveFrom = time

  return `The ${ware.name} is yours. ${ware.about}`
}

const wear = async ($: EngineInterface, words: string): Promise<string> => {
  const isBare = /^(?:|none|nothing|off)$/.test(words)
  const ware = isBare ? undefined : findWare(words)
  if (!isBare && (ware?.kind !== 'hat' || !owns(den, ware.id))) return ware?.kind === 'hat' ? `You do not have the ${ware.name} yet: /wyrm buy ${ware.id}.` : 'It has no hat like that.'
  await bank($, den => wearing(den, ware?.id as Hat | undefined))
  $.ui.invalidate('ui.render')

  return ware ? `It wears the ${ware.name}.` : 'Its head is bare.'
}

const mute = async ($: EngineInterface, isMuted: boolean): Promise<string> => {
  await bank($, den => ({ ...den, isMuted }))
  $.ui.invalidate('ui.render')

  return isMuted ? 'It will be quiet.' : 'It may be heard again.'
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // Before anything is noted, or it would be filed under 1970.
    epoch = (await $.clock.now().catch(() => 0)) - time * 1000
    isHeard = e.isInteractive
    ticker?.cancel()
    ticker = $.clock.every(FRAME_MS, () => {
      time += FRAME_MS / 1000
      entertain($)

      const isRoaring = time - roarFrom < ROAR_SECONDS
      if (isTakeoffDue && !isRoaring) {
        isTakeoffDue = false
        takeOff($, message)
        message = ''
      }
      if (!band && !pane) return

      const feels = mood()
      const isSpirited = feels === 'content' || feels === 'cross'
      if (isSpirited && time % IDLE_FLARE_SECONDS < FRAME_MS / 1000) flareUntil = Math.max(flareUntil, time + FLARE_SECONDS)
      const job = isWaiting ? undefined : acting()
      const isFlinching = time < flinchUntil
      const isSulking = feels === 'sulking' && time >= flareUntil && !job
      const goal = isRoaring ? 0 : isFlinching ? -LEAN_STEPS : job?.kind === 'sniff' ? LEAN_STEPS : job?.kind === 'forge' || isSulking ? 2 : 0
      lean += Math.sign(goal - lean)
      const isBurning = isRoaring || (!isWaiting && !isFlinching && (job?.kind === 'forge' || job?.kind === 'run' || (goal === 0 && job?.kind !== 'web' && time < flareUntil)))
      fire += ((isBurning ? 1 : 0) - fire) * 0.35
      if (fire < 0.03) fire = 0

      if (band) {
        speak($, band)
        void blit($, band)
      }
      if (pane) void blit($, pane)
    })

    watcher?.cancel()
    watcher = $.clock.every(WATCH_MS, () => {
      void watch($).catch(() => {})
      if (band && Math.random() * GUEST_ODDS < (owns(den, 'bell') ? 2 : 1)) welcome()
    })
    // None of these is worth holding up a session, or failing one, for.
    void watch($).catch(() => {})
    void $.session.usage().then(usage => feelContext($, usage.context.percent)).catch(() => {})
    const root = await $.session.repo().then(repo => repo?.root).catch(() => undefined)
    project = root === undefined ? undefined : projectOf(root)

    await recover($).catch(() => {})
    try {
      saved = lairFrom(await $.store.get(STORE_KEY))
    } catch {
      // It still works for this session, only without its memory.
      complain($)
    }
    try {
      den = denFrom(await $.store.get(DEN_KEY))
    } catch {
      // Bare for this session.
    }
    try {
      past = chronicleFrom(await $.store.get(CHRONICLE_KEY))
      const breeds = await $.store.get(BREEDS_KEY)
      const wanted = typeof breeds === 'object' && breeds !== null ? (breeds as Record<string, unknown>)[project ?? ''] : undefined
      chosen = isBreed(wanted) ? wanted : undefined
    } catch {
      // Without its history or a chosen colour.
    }
    try {
      await $.command.register({ name: 'wyrm', description: 'Visit the dragon: /wyrm opens its lair, or /wyrm shop, quests, medals, pet, feed, fly, trick, write, wear, whistle, mute, or a colour' })
    } catch {
      // Without its command.
    }

    return next(e)
  })

  on('command.run', { command: 'wyrm' }, async ($, e) => {
    const [word = '', ...others] = e.args.trim().toLowerCase().split(/\s+/)
    const rest = others.join(' ')
    const visit = async (to: Page, isFull = false) => {
      page = to
      await $.ui.open(isFull ? { id: PANE, title: "The wyrm's lair", placement: 'full', closeOnEscape: true } : { id: PANE, title: "The wyrm's lair", rows: 30, columns: 60 })
      $.ui.invalidate('ui.render')

      return { text: 'The lair is open.' }
    }
    if (isBreed(word) || word === 'own') return { text: await dye($, word) }

    switch (word) {
      case 'fly':
        return { text: await fly($) }
      case 'pet':
        await pet($)

        return { text: `It leans into your hand. Petted ${saved.pets} times.` }
      case 'feed':
        await feed($)

        return { text: `Gone in one bite. Fed ${saved.treats} times.` }
      case 'whistle':
        return { text: welcome() ? 'Someone is coming.' : 'Nobody comes.' }
      case 'trick':
        return { text: trick() }
      case 'write':
        return { text: await skywrite($, rest) }
      case 'fireworks':
        return { text: fireworks($) }
      case 'buy':
        return { text: await buy($, rest) }
      case 'wear':
        return { text: await wear($, rest) }
      case 'mute':
      case 'unmute':
        return { text: await mute($, word === 'mute') }
      case 'shop':
      case 'quests':
      case 'medals':
        return visit(word)
      case 'full':
        return visit('lair', true)
      case '':
        return visit('lair')
      default:
        return { text: `Try /wyrm, or /wyrm with full, shop, quests, medals, pet, feed, fly, trick, write <words>, fireworks, buy <thing>, wear <hat>, whistle, mute, unmute, own, ${BREED_NAMES.join(', ')}.` }
    }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) {
      agents.add(e.agentId)
      if (agents.size >= MAX_WHELPS && !('brood' in den.medals)) feats.add('swarm')
    } else {
      // One that ended unheard would leave its little one behind.
      const running = await $.agent.list().catch(() => undefined)
      if (running) for (const id of agents) if (!running.some(agent => agent.id === id && LIVE.has(agent.status))) agents.delete(id)
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const task: Task = { ...jobOf(e.tool, e as unknown as Record<string, unknown>), from: time }
    jobs.add(task)
    if (task.kind === 'use' || task.kind === 'call') flareUntil = time + FLARE_SECONDS

    try {
      const ran = await next(e)
      if (ran.deny !== undefined) return ran

      const command = (e.tool === 'Bash' || e.tool === 'PowerShell') && typeof e.command === 'string' ? e.command : undefined
      const isAnswered = ran.isError !== true && !(command !== undefined && 'run_in_background' in e && e.run_in_background)
      const outcome = ran.isError ? 'fail' : command !== undefined && isAnswered ? outcomeOf(command, ran.text ?? '') : 'plain'

      if (outcome === 'fail') {
        flinchUntil = time + FLINCH_SECONDS
        flareUntil = 0
        fails++
        passedFrom = -Infinity
        log({ fails: 1 })
        const isTest = task.says === 'running tests'
        if (isTest) lostRuns++
        say(isTest ? 'the tests failed' : 'that stung')
      } else {
        fails = 0
        const did = (how: (command: string, output: string) => boolean) => command !== undefined && isAnswered && how(command, ran.text ?? '')
        const isSent = did(hasPushed)
        const isOpened = did(hasOpened)
        const isMerged = did(hasMerged)
        // Tests and a commit in one line are both paid.
        const isCommitted = did(hasCommitted)
        const worth = owns(den, 'scales') ? 2 : 1
        const paid = Math.max(1, (outcome === 'pass' ? TEST_GOLD * worth : 0) + (isCommitted ? COMMIT_GOLD * worth : 0)) + (isSent ? PUSH_GOLD : 0) + (isOpened ? OPEN_GOLD : 0) + (isMerged ? MERGE_GOLD : 0)
        const by = { forge: 'edits', sniff: 'searches', run: 'runs', web: 'webs' } as const
        const deed = task.kind === 'use' || task.kind === 'call' ? undefined : by[task.kind]
        log({ ...(deed && { [deed]: 1 }), ...(outcome === 'pass' && { passes: 1 }), ...(isCommitted && { commits: 1 }), ...(isSent && { pushes: 1 }) }, isMerged ? ['Merged a pull request.'] : [])

        if (outcome === 'pass') {
          const isComeback = lostRuns >= 3
          lostRuns = 0
          roarFrom = time
          passedFrom = time
          isTakeoffDue = true
          if (den.bond >= WRITES_AT) message = isComeback ? 'back from the ashes' : 'all green!'
          if (isComeback && !('phoenix' in den.medals)) feats.add('comeback')
          if (time - soundedAt > ROAR_EVERY_SECONDS) {
            soundedAt = time
            play($, 'roar')
          }
          say(`tests pass ✓ +${paid}`)
        }
        if (isCommitted) {
          if (new Date(now()).getHours() < 5 && !('owl' in den.medals)) feats.add('owl')
          if (outcome !== 'pass') say(`committed ✓ +${paid}`)
        }
        if (isSent) {
          cometFrom = time
          say(`pushed ↑ +${paid}`)
        }
        if (isOpened) say(`pull request open ↑ +${paid}`)
        if (isMerged) {
          // The end of the work: a fireball, a roar, and a lap of the window.
          cometFrom = time
          roarFrom = time
          isTakeoffDue = true
          if (den.bond >= WRITES_AT) message = 'merged!'
          if (time - soundedAt > ROAR_EVERY_SECONDS) {
            soundedAt = time
            play($, 'roar')
          }
          say(`merged ✓ +${paid}`)
        }
        earn($, paid)
      }

      return ran
    } finally {
      jobs.delete(task)
      last = { job: task, until: time + LINGER_SECONDS }
    }
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) {
      agents.delete(e.agentId)

      return next(e)
    }

    if (!e.isAborted && e.durationMs >= LONG_TURN_MS) {
      $.ui.toast(`The wyrm settles: done in ${Math.round(e.durationMs / 1000)}s`)
      play($, 'chime')
    }
    await bank($)
    if (pane) $.ui.invalidate('ui.render')

    return next(e)
  })

  on('session.state', async ($, e, next) => {
    isWaiting = e.status === 'waiting'
    idleFrom = e.status === 'idle' ? (idleFrom ?? time) : undefined

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    feelContext($, e.context.percent)

    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    // The next measure says how full it is now; until then, it wakes refreshed.
    if (e.agentId === undefined && e.trigger !== 'precompute') feelContext($, 0)

    return done
  })

  // A closed session keeps what its last turn earned.
  on('session.end', async ($, e, next) => {
    await bank($)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    // Only the terminal has Raster; a phone or browser watching this session keeps its own band.
    if (e.surface !== 'terminal') return next(e)

    const size = SIZES.find(s => e.props.bodyColumns >= s.least && e.props.maxRows >= s.rows + GAP + s.spare)

    if (!e.props.isWorking || e.props.hasSurvey || e.props.isCollapsed || !size) {
      band = undefined

      return next(e)
    }

    const columns = Math.min(size.most, Math.floor(e.props.bodyColumns))
    band = { requestId: e.requestId, key: BAND_KEY, columns, rows: size.rows, refusals: 0 }
    shownCaption = caption()
    const { Box, Raster } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Raster key={CAPTION_KEY} columns={columns} rows={GAP} cells={captionCells(shownCaption, columns, CAPTION_COLOR)} />
        <Raster key={BAND_KEY} columns={columns} rows={size.rows} cells={cells(band)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Underlay' }, ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)

    sky = { columns: e.props.columns, rows: e.props.rows }
    if (!show) return next(e)

    // A window resized mid-flight: the rest of the way is as wide as the window is now.
    show.columns = Math.min(512, sky.columns)
    const { Box, Raster } = $.ui.resolve(e)

    return (
      <Box position="absolute" top={2} left={0}>
        <Raster key={SKY_KEY} columns={show.columns} rows={showRows(show)} cells={showCells(show)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const all = add(saved, earned)
    const stage = stageOf(all.gold)
    const purse = purseOf(den, all.gold)
    const history = story()
    const today = tallyOn(history, now())
    const redraw = () => $.ui.invalidate('ui.render')
    /** Runs an errand and says how it went. */
    const tell = async (errand: Promise<string>) => $.ui.toast(await errand)

    const tabs = (
      <Box gap={1}>
        {([['lair', 'Lair', 'l'], ['shop', 'Shop', 's'], ['quests', 'Quests', 'q'], ['medals', 'Medals', 'm']] as const).map(([to, label, hotkey]) => (
          <Button
            key={`page-${to}`}
            label={label}
            hotkey={hotkey}
            variant={page === to ? 'primary' : 'secondary'}
            onPress={() => {
              page = to
              redraw()
            }}
          />
        ))}
      </Box>
    )

    if (page !== 'lair') pane = undefined
    if (page === 'shop') {
      const shelf = (kind: 'hat' | 'decor' | 'charm', title: string) => (
        <Box key={`shelf-${kind}`} flexDirection="column">
          <Text bold>{title}</Text>
          {WARES.filter(ware => ware.kind === kind).map(ware => {
            const isWorn = den.hat === ware.id
            const label = !owns(den, ware.id) ? `Buy, ${ware.price}` : kind !== 'hat' ? 'Yours' : isWorn ? 'Take off' : 'Wear'

            return (
              <Box key={`row-${ware.id}`} gap={1}>
                <Button
                  key={`ware-${ware.id}`}
                  label={label}
                  dimColor={!owns(den, ware.id) && purse < ware.price}
                  onPress={() => tell(!owns(den, ware.id) ? buy($, ware.id) : kind !== 'hat' ? Promise.resolve(ware.about) : wear($, isWorn ? 'none' : ware.id))}
                />
                <Text>{ware.name}</Text>
                <Text dimColor>{ware.about}</Text>
              </Box>
            )
          })}
        </Box>
      )

      return (
        <Box flexDirection="column" gap={1}>
          {tabs}
          <Text>{`${purse} gold to spend. Spending never makes it smaller.`}</Text>
          {shelf('hat', 'Hats')}
          {shelf('decor', 'For the cave')}
          {shelf('charm', 'Charms')}
        </Box>
      )
    }

    if (page === 'quests') {
      const streak = streakOf(history, now())
      const day = dayOf(now())
      const done = den.day === day ? den.done : []

      return (
        <Box flexDirection="column" gap={1}>
          {tabs}
          <Box flexDirection="column">
            <Text bold>Today</Text>
            {questsOn(day).map(quest => (
              <Text key={quest.id} dimColor={done.includes(quest.id)}>{`${done.includes(quest.id) ? '✓' : '·'} ${quest.says}  ${Math.min(today[quest.deed], quest.goal)}/${quest.goal}  +${quest.gold} gold`}</Text>
            ))}
          </Box>
          <Text dimColor>{`${count(den.quests, 'quest')} done, ${count(streak, 'day')} in a row. New ones at midnight; a finished one is paid when Claude's turn ends.`}</Text>
        </Box>
      )
    }

    if (page === 'medals') {
      return (
        <Box flexDirection="column" gap={1}>
          {tabs}
          <Text>{`${Object.keys(den.medals).length} of ${MEDALS.length} medals`}</Text>
          <Box flexDirection="column">
            {MEDALS.map(({ id, name, how, gold: paid }) => {
              const won = den.medals[id]

              return <Text key={id} dimColor={won === undefined}>{`${won === undefined ? '·' : '✓'} ${name}: ${how}${won === undefined ? `, +${paid} gold` : `, ${dayOf(won)}`}`}</Text>
            })}
          </Box>
        </Box>
      )
    }

    const goal = nextStageAt(all.gold)
    const nextBond = nextBondAt(den.bond)
    const found = TREASURES.slice(0, treasuresOf(all.gold))
    const outside = weather()

    let picture
    if (e.surface === 'terminal') {
      // The picture takes what the words leave, and the pane scrolls when that is too little.
      const columns = Math.min(140, Math.floor(e.props.bodyColumns / 2) * 2)
      const rows = Math.min(30, Math.max(12, e.props.scroll.bodyRows - LAIR_TEXT_ROWS), Math.floor(columns / 3))
      // Another device drawing the lair leaves the terminal's running.
      pane = columns >= 40 ? { requestId: PANE, key: LAIR_KEY, columns, rows, refusals: 0 } : undefined
      const { Raster } = $.ui.resolve(e)
      picture = pane && <Raster key={LAIR_KEY} columns={columns} rows={rows} cells={cells(pane)} />
    } else {
      const { Svg } = $.ui.resolve(e)
      picture = <Svg source={svgOf(lairPicture(96, 42))} alt={`${dragonOf(project).name} in its cave`} />
    }

    return (
      <Box flexDirection="column" gap={1}>
        {picture}
        {tabs}
        <Box flexDirection="column">
          <Text bold>{`${dragonOf(project).name}, ${NAMES[stage].toLowerCase()}`}</Text>
          <Text>{`${all.gold} gold${goal === undefined ? '' : `, ${goal - all.gold} more to ${NEXT[stage]}`}`}</Text>
          <Text dimColor>{`${purse} of it to spend. It is ${bondOf(den.bond).name}: bond ${den.bond}${nextBond === undefined ? '' : ` of ${nextBond}`}.`}</Text>
          <Text dimColor>{`It is ${MOODS[mood()]}.${outside === 'clear' ? '' : ` ${OUTSIDE[outside]}`}`}</Text>
          <Text dimColor>{`Petted ${all.pets}, fed ${all.treats}, flown ${all.flights}`}</Text>
        </Box>
        <Box gap={1} flexWrap="wrap">
          <Button key="pet" label="Pet" hotkey="p" onPress={() => pet($)} />
          <Button key="feed" label="Feed" hotkey="f" onPress={() => feed($)} />
          {stage !== 'egg' && (
            <Button
              key="fly"
              label="Fly"
              hotkey="y"
              onPress={async () => {
                const answer = await fly($)
                if (!show) $.ui.toast(answer)
              }}
            />
          )}
          {stage !== 'egg' && den.bond >= RINGS_AT && <Button key="trick" label="Trick" hotkey="t" onPress={() => void trick()} />}
          <Button key="mute" label={den.isMuted ? 'Unmute' : 'Mute'} hotkey="u" onPress={() => tell(mute($, !den.isMuted))} />
          {found.map((treasure, i) => (
            <Button
              key={`treasure-${i}`}
              label={treasure.label}
              hotkey={String(i + 1)}
              onPress={() => {
                held = held === i ? undefined : i
                redraw()
              }}
            />
          ))}
        </Box>
        {held !== undefined && found[held] && <Text italic>{found[held]!.lore}</Text>}
        <Box flexDirection="column">
          <Text>{`${barsOf(history, now(), CHART_DAYS)}  gold a day, ${CHART_DAYS} days`}</Text>
          <Text dimColor>{`Today: ${today.gold} gold, ${count(today.commits, 'commit')}, ${count(today.passes, 'passing test run')}, ${count(today.fails, 'failure')}`}</Text>
          {history.entries
            .slice(-SHOWN_ENTRIES)
            .reverse()
            .map((entry, i) => (
              <Text key={`entry-${i}`} dimColor>{`${dayOf(entry.at).slice(5)}  ${entry.text}`}</Text>
            ))}
        </Box>
      </Box>
    )
  })
}
