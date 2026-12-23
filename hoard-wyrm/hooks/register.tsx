import type { EngineInterface, Register, Timer } from 'claude-code'
import { type Breed, BREED_NAMES, cellsOf, flierWidth, type Guest, GUEST_SECONDS, GUEST_TURNS, LEAN_STEPS, MAX_WHELPS, paint, paintSky, type Pose, skyRows, type Stage } from './art'
import {
  add, barsOf, BLANK, type Chronicle, chronicleFrom, dayOf, dragonOf, EMPTY, FACES, GUESTS, HEAVY_AT, DROWSY_AT, hoardOf, isBreed, isSearch, join, type Lair, lairFrom, type Mood,
  moodOf, nextStageAt, noted, outcomeOf, projectOf, runawayFrom, stageOf, tallyOn, TREASURES, treasuresOf,
} from './lair'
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
const WATCH_MS = 60_000
// Of the minutes it is on screen, about one in this many brings a guest.
const GUEST_ODDS = 25
const GUEST_KINDS = ['mouse', 'knight', 'bat'] as const
/** Idle this long, it goes to sleep in its lair. */
const REST_SECONDS = 60
const CHART_DAYS = 14
const SHOWN_ENTRIES = 5
// Rows of the lair under its picture.
const LAIR_TEXT_ROWS = 15

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

const PANE = 'wyrm-lair'
const BAND_KEY = 'wyrm'
const LAIR_KEY = 'wyrm-lair'
const SKY_KEY = 'wyrm-sky'
const SKY_SITE = 'site:underlay'
const STORE_KEY = 'lair'
const CHRONICLE_KEY = 'chronicle'
const BREEDS_KEY = 'breeds'
const KEPT_BREEDS = 100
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
/** Blank rows that lift the spinner clear of the wings. */
const GAP = 1

type Drawing = { requestId: string; key: string; columns: number; rows: number; refusals: number }

// Set only while a dragon is on screen there, so they alone decide whether frames are drawn.
let band: Drawing | undefined
let pane: Drawing | undefined
// The window as the underlay last saw it; absent outside the fullscreen layout, where nothing can fly.
let sky: { columns: number; rows: number } | undefined
let flight: { stage: Stage; columns: number; time: number } | undefined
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
let searches = 0
let guest: { kind: Guest; from: number; isDone: boolean } | undefined
let guests = 0

// What it senses of the session.
let isWaiting = false
let context = 0
let fails = 0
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

// `saved` is the store's; `earned` is this session's, not written yet.
let saved: Lair = EMPTY
let earned: Lair = EMPTY
const gold = () => saved.gold + earned.gold
let past: Chronicle = BLANK
let news: Chronicle = BLANK
const now = () => epoch + time * 1000
const breed = () => chosen ?? dragonOf(project).breed
const mood = () => moodOf({ isWaiting, isRunaway: runaway !== undefined, context, fails, isResting: idleFrom !== undefined && time - idleFrom > REST_SECONDS })

const since = (from: number, seconds: number) => (time - from < seconds ? time - from : undefined)

const falling = () => {
  const age = since(coinsFrom, COIN_SECONDS)

  return age === undefined ? undefined : { age, count: coinCount, seed: coinSeed }
}

const pose = (): Pose => {
  const feels = mood()

  return {
    time,
    fire,
    lean,
    hoard: hoardOf(gold()),
    stage: stageOf(gold()),
    roar: since(roarFrom, 1),
    love: since(loveFrom, LOVE_SECONDS),
    coins: falling(),
    treasures: treasuresOf(gold()),
    whelps: Math.min(agents.size, MAX_WHELPS),
    isAway: flight !== undefined,
    breed: breed(),
    // Whatever it feels, it wakes to work.
    face: feels !== 'cross' && (searches > 0 || fire > 0) ? 'awake' : FACES[feels],
    isAlert: feels === 'waiting',
    guest: guest && { kind: guest.kind, age: time - guest.from },
  }
}

const cells = ({ key, columns, rows }: Pick<Drawing, 'key' | 'columns' | 'rows'>) => {
  if (key === BAND_KEY) return cellsOf(paint(columns, pose(), rows * 2))
  const at = new Date(now())

  return cellsOf(paintLair(columns, rows * 2, at.getHours() + at.getMinutes() / 60, pose()))
}

const skyCells = ({ columns, stage, time: aloft }: NonNullable<typeof flight>) =>
  cellsOf(paintSky(columns, stage, aloft * FLIGHT_SPEED - flierWidth(stage), aloft, breed()))

const blit = async ($: EngineInterface, drawing: Drawing) => {
  const { requestId, key } = drawing
  const answer = await $.ui.blit({ requestId, key, cells: cells(drawing) }).catch(() => ({ deny: 'failed' }))
  drawing.refusals = answer.deny === undefined ? 0 : drawing.refusals + 1
  if (drawing.refusals < MAX_REFUSALS) return
  if (drawing === band) band = undefined
  if (drawing === pane) pane = undefined
}

let banking: Promise<void> = Promise.resolve()

/** Banks one share at a time, so the end of a session waits for a write already under way. */
const bank = ($: EngineInterface): Promise<void> => {
  banking = banking.then(() => bankOnce($)).then(() => write($))

  return banking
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
    saved = { ...saved, gold: saved.gold - share.gold, pets: saved.pets - share.pets, treats: saved.treats - share.treats, flights: saved.flights - share.flights }
    earned = add(earned, share)
  }
}

const land = ($: EngineInterface) => {
  wings?.cancel()
  wings = undefined
  flight = undefined
  $.ui.invalidate('ui.render')
}

/** Sends it across the window; says whether it could go. */
const takeOff = ($: EngineInterface): boolean => {
  const stage = stageOf(gold())
  if (flight || !sky || stage === 'egg' || sky.rows < skyRows(stage) + 4) return false

  flight = { stage, columns: Math.min(512, sky.columns), time: 0 }
  earned = add(earned, { ...EMPTY, flights: 1 })
  wings = $.clock.every(FLIGHT_FRAME_MS, () => {
    if (!flight) return

    flight.time += FLIGHT_FRAME_MS / 1000
    if (flight.time * FLIGHT_SPEED > flight.columns + flierWidth(flight.stage)) return land($)
    void $.ui.blit({ requestId: SKY_SITE, key: SKY_KEY, cells: skyCells(flight) }).catch(() => {})
  })
  $.ui.invalidate('ui.render')

  return true
}

const earn = ($: EngineInterface, amount: number) => {
  const before = gold()
  earned = add(earned, { ...EMPTY, gold: amount })
  coinsFrom = time
  coinCount = amount
  coinSeed++

  const day = now()
  news = join(news, noted(day, { gold: amount }))

  const finds = treasuresOf(gold())
  if (finds > treasuresOf(before)) {
    $.ui.toast(`Something glints in the hoard: ${TREASURES[finds - 1]!.name}.`)
    news = join(news, noted(day, {}, [`Found ${TREASURES[finds - 1]!.name}.`]))
  }
  const after = stageOf(gold())
  if (after === stageOf(before)) return

  $.ui.toast(ARRIVALS[after])
  news = join(news, noted(day, {}, [ARRIVALS[after]]))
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
    news = join(news, noted(now(), {}, [told]))
    if (guest.kind === 'knight') flareUntil = time + FLARE_SECONDS
    if (left > 0) earn($, left)
  }
  if (age >= GUEST_SECONDS) guest = undefined
}

/** Once a minute: the hour, the timer, and whether anyone drops by. */
const watch = async ($: EngineInterface) => {
  epoch = (await $.clock.now()) - time * 1000

  const home = (await $.env.get('USERPROFILE').catch(() => undefined)) ?? (await $.env.get('HOME').catch(() => undefined))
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
  earned = add(earned, { ...EMPTY, pets: 1 })
  await bank($)
  $.ui.invalidate('ui.render')
}

const feed = async ($: EngineInterface) => {
  flareUntil = time + FLARE_SECONDS * 1.5
  earned = add(earned, { ...EMPTY, treats: 1 })
  await bank($)
  $.ui.invalidate('ui.render')
}

const fly = async ($: EngineInterface): Promise<string> => {
  if (flight) return 'It is already in the air.'
  if (stageOf(gold()) === 'egg') return `Eggs do not fly. It hatches at ${nextStageAt(gold())} gold.`
  if (!takeOff($)) return 'There is no sky here: flying needs the fullscreen layout (/tui) and a taller window.'
  await bank($)

  return 'Off it goes.'
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // Before anything is noted, or it would be filed under 1970.
    epoch = (await $.clock.now().catch(() => 0)) - time * 1000
    ticker?.cancel()
    ticker = $.clock.every(FRAME_MS, () => {
      time += FRAME_MS / 1000
      entertain($)

      const isRoaring = time - roarFrom < ROAR_SECONDS
      if (isTakeoffDue && !isRoaring) {
        isTakeoffDue = false
        takeOff($)
      }
      if (!band && !pane) return

      const feels = mood()
      const isSpirited = feels === 'content' || feels === 'cross'
      if (isSpirited && time % IDLE_FLARE_SECONDS < FRAME_MS / 1000) flareUntil = Math.max(flareUntil, time + FLARE_SECONDS)
      const goal = isRoaring ? 0 : time < flinchUntil ? -LEAN_STEPS : searches > 0 && !isWaiting ? LEAN_STEPS : feels === 'sulking' && time >= flareUntil ? 2 : 0
      lean += Math.sign(goal - lean)
      const isBurning = isRoaring || (goal === 0 && !isWaiting && time < flareUntil)
      fire += ((isBurning ? 1 : 0) - fire) * 0.35
      if (fire < 0.03) fire = 0

      if (band) void blit($, band)
      if (pane) void blit($, pane)
    })

    watcher?.cancel()
    watcher = $.clock.every(WATCH_MS, () => {
      void watch($).catch(() => {})
      if (band && Math.random() * GUEST_ODDS < 1) welcome()
    })
    // None of these is worth holding up a session, or failing one, for.
    void watch($).catch(() => {})
    void $.session.usage().then(usage => feelContext($, usage.context.percent)).catch(() => {})
    const root = await $.session.repo().then(repo => repo?.root).catch(() => undefined)
    project = root === undefined ? undefined : projectOf(root)

    try {
      saved = lairFrom(await $.store.get(STORE_KEY))
    } catch {
      // It still works for this session, only without its memory.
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
      await $.command.register({ name: 'wyrm', description: 'Visit the dragon: /wyrm opens its lair, or /wyrm pet, feed, fly, whistle, or a colour' })
    } catch {
      // Without its command.
    }

    return next(e)
  })

  on('command.run', { command: 'wyrm' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()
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
      case 'full':
        await $.ui.open({ id: PANE, title: "The wyrm's lair", placement: 'full', closeOnEscape: true })

        return { text: 'The lair is open.' }
      case '':
        await $.ui.open({ id: PANE, title: "The wyrm's lair", rows: 26, columns: 54 })

        return { text: 'The lair is open.' }
      default:
        return { text: `Try /wyrm, or /wyrm with full, pet, feed, fly, whistle, own, ${BREED_NAMES.join(', ')}.` }
    }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) agents.add(e.agentId)
    else {
      // One that ended unheard would leave its little one behind.
      const running = await $.agent.list().catch(() => undefined)
      if (running) for (const id of agents) if (!running.some(agent => agent.id === id && LIVE.has(agent.status))) agents.delete(id)
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const isSniffing = isSearch(e.tool)
    if (isSniffing) searches++
    else flareUntil = time + FLARE_SECONDS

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
        news = join(news, noted(now(), { fails: 1 }))
      } else {
        fails = 0
        if (outcome !== 'plain') news = join(news, noted(now(), outcome === 'pass' ? { passes: 1 } : { commits: 1 }))
        if (outcome === 'pass') {
          roarFrom = time
          isTakeoffDue = true
        }
        earn($, { pass: TEST_GOLD, commit: COMMIT_GOLD, plain: 1 }[outcome])
      }

      return ran
    } finally {
      if (isSniffing) searches--
    }
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) {
      agents.delete(e.agentId)

      return next(e)
    }

    if (!e.isAborted && e.durationMs >= LONG_TURN_MS) {
      $.ui.toast(`The wyrm settles: done in ${Math.round(e.durationMs / 1000)}s`)
      // $.audio plays nothing on a Windows terminal, so Windows plays it.
      void $.process
        .run(['powershell', '-NoProfile', '-Command', "(New-Object Media.SoundPlayer 'C:\\Windows\\Media\\chimes.wav').PlaySync()"])
        .catch(() => {})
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
    const { Box, Raster } = $.ui.resolve(e)

    return (
      <Box flexDirection="column" marginTop={GAP}>
        <Raster key={BAND_KEY} columns={columns} rows={size.rows} cells={cells(band)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Underlay' }, ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)

    sky = { columns: e.props.columns, rows: e.props.rows }
    if (!flight) return next(e)

    // A window resized mid-flight: the rest of the way is as wide as the window is now.
    flight.columns = Math.min(512, sky.columns)
    const { Box, Raster } = $.ui.resolve(e)

    return (
      <Box position="absolute" top={2} left={0}>
        <Raster key={SKY_KEY} columns={flight.columns} rows={skyRows(flight.stage)} cells={skyCells(flight)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const all = add(saved, earned)
    const stage = stageOf(all.gold)
    const goal = nextStageAt(all.gold)
    const found = TREASURES.slice(0, treasuresOf(all.gold))
    const story = join(past, news)
    const today = tallyOn(story, now())
    const isTerminal = e.surface === 'terminal'

    let picture
    if (isTerminal) {
      // The picture takes what the words leave, and the pane scrolls when that is too little.
      const columns = Math.min(140, Math.floor(e.props.bodyColumns / 2) * 2)
      const rows = Math.min(30, Math.max(12, e.props.scroll.bodyRows - LAIR_TEXT_ROWS), Math.floor(columns / 3))
      // Another device drawing the lair leaves the terminal's running.
      pane = columns >= 40 ? { requestId: PANE, key: LAIR_KEY, columns, rows, refusals: 0 } : undefined
      const { Raster } = $.ui.resolve(e)
      picture = pane && <Raster key={LAIR_KEY} columns={columns} rows={rows} cells={cells(pane)} />
    }

    return (
      <Box flexDirection="column" gap={1}>
        {picture}
        <Box flexDirection="column">
          <Text bold>{`${dragonOf(project).name}, ${NAMES[stage].toLowerCase()}`}</Text>
          <Text>{`${all.gold} gold${goal === undefined ? '' : `, ${goal - all.gold} more to ${NEXT[stage]}`}`}</Text>
          <Text dimColor>{`It is ${MOODS[mood()]}.`}</Text>
          <Text dimColor>{`Petted ${all.pets}, fed ${all.treats}, flown ${all.flights}`}</Text>
        </Box>
        <Box gap={1}>
          <Button key="pet" label="Pet" hotkey="p" onPress={() => pet($)} />
          <Button key="feed" label="Feed" hotkey="f" onPress={() => feed($)} />
          {stage !== 'egg' && (
            <Button
              key="fly"
              label="Fly"
              hotkey="y"
              onPress={async () => {
                const said = await fly($)
                if (!flight) $.ui.toast(said)
              }}
            />
          )}
          {found.map((treasure, i) => (
            <Button
              key={`treasure-${i}`}
              label={treasure.label}
              hotkey={String(i + 1)}
              onPress={() => {
                held = held === i ? undefined : i
                $.ui.invalidate('ui.render')
              }}
            />
          ))}
        </Box>
        {held !== undefined && found[held] && <Text italic>{found[held]!.lore}</Text>}
        <Box flexDirection="column">
          <Text>{`${barsOf(story, now(), CHART_DAYS)}  gold a day, ${CHART_DAYS} days`}</Text>
          <Text dimColor>{`Today: ${today.gold} gold, ${count(today.commits, 'commit')}, ${count(today.passes, 'passing test run')}, ${count(today.fails, 'failure')}`}</Text>
          {story.entries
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
