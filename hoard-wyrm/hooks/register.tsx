import type { EngineInterface, Register, Timer } from 'claude-code'
import { cellsOf, flierWidth, LEAN_STEPS, MAX_WHELPS, paint, paintSky, skyRows, type Stage } from './art'
import { add, EMPTY, hoardOf, isSearch, type Lair, lairFrom, nextStageAt, outcomeOf, stageOf, treasuresOf } from './lair'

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
const FINDS = ['a golden chalice', 'a sword, point down in the gold', 'a treasure chest', 'a great blue gem']

const PANE = 'wyrm-lair'
const BAND_KEY = 'wyrm'
const LAIR_KEY = 'wyrm-lair'
const SKY_KEY = 'wyrm-sky'
const SKY_SITE = 'site:underlay'
const STORE_KEY = 'lair'
// Blits refused this many frames in a row mean the drawing is gone.
const MAX_REFUSALS = 20
const LIVE = new Set(['pending', 'running', 'waiting'])

// Largest first. `rows` is what paint() makes of `columns`; `spare` leaves room for other rows.
const SIZES = [
  { columns: 60, rows: 9, spare: 3 },
  { columns: 40, rows: 6, spare: 1 },
] as const

type Drawing = { requestId: string; key: string; columns: number; refusals: number }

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
const agents = new Set<string>()

// `saved` is the store's; `earned` is this session's, not written yet.
let saved: Lair = EMPTY
let earned: Lair = EMPTY
const gold = () => saved.gold + earned.gold

const since = (from: number, seconds: number) => (time - from < seconds ? time - from : undefined)

const falling = () => {
  const age = since(coinsFrom, COIN_SECONDS)

  return age === undefined ? undefined : { age, count: coinCount, seed: coinSeed }
}

const cells = (columns: number) =>
  cellsOf(
    paint(columns, {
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
    }),
  )

const skyCells = ({ columns, stage, time: aloft }: NonNullable<typeof flight>) =>
  cellsOf(paintSky(columns, stage, aloft * FLIGHT_SPEED - flierWidth(stage), aloft))

const blit = async ($: EngineInterface, drawing: Drawing) => {
  const { requestId, key, columns } = drawing
  const answer = await $.ui.blit({ requestId, key, cells: cells(columns) }).catch(() => ({ deny: 'failed' }))
  drawing.refusals = answer.deny === undefined ? 0 : drawing.refusals + 1
  if (drawing.refusals < MAX_REFUSALS) return
  if (drawing === band) band = undefined
  if (drawing === pane) pane = undefined
}

let banking: Promise<void> = Promise.resolve()

/** Banks one share at a time, so the end of a session waits for a write already under way. */
const bank = ($: EngineInterface): Promise<void> => {
  banking = banking.then(() => bankOnce($))

  return banking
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

  const finds = treasuresOf(gold())
  if (finds > treasuresOf(before)) $.ui.toast(`Something glints in the hoard: ${FINDS[finds - 1]}.`)
  const after = stageOf(gold())
  if (after === stageOf(before)) return

  $.ui.toast(ARRIVALS[after])
  roarFrom = time
  isTakeoffDue = true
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
    ticker?.cancel()
    ticker = $.clock.every(FRAME_MS, () => {
      time += FRAME_MS / 1000

      const isRoaring = time - roarFrom < ROAR_SECONDS
      if (isTakeoffDue && !isRoaring) {
        isTakeoffDue = false
        takeOff($)
      }
      if (!band && !pane) return

      if (time % IDLE_FLARE_SECONDS < FRAME_MS / 1000) flareUntil = Math.max(flareUntil, time + FLARE_SECONDS)
      const goal = isRoaring ? 0 : time < flinchUntil ? -LEAN_STEPS : searches > 0 ? LEAN_STEPS : 0
      lean += Math.sign(goal - lean)
      const isBurning = isRoaring || (goal === 0 && time < flareUntil)
      fire += ((isBurning ? 1 : 0) - fire) * 0.35
      if (fire < 0.03) fire = 0

      if (band) void blit($, band)
      if (pane) void blit($, pane)
    })

    try {
      saved = lairFrom(await $.store.get(STORE_KEY))
      await $.command.register({ name: 'wyrm', description: 'Visit the dragon: /wyrm opens its lair, or /wyrm pet, feed, fly' })
    } catch {
      // It still works for this session, only without its memory or its command.
    }

    return next(e)
  })

  on('command.run', { command: 'wyrm' }, async ($, e) => {
    switch (e.args.trim().toLowerCase()) {
      case 'fly':
        return { text: await fly($) }
      case 'pet':
        await pet($)

        return { text: `It leans into your hand. Petted ${saved.pets} times.` }
      case 'feed':
        await feed($)

        return { text: `Gone in one bite. Fed ${saved.treats} times.` }
      case '':
        await $.ui.open({ id: PANE, title: "The wyrm's lair" })

        return { text: 'The lair is open.' }
      default:
        return { text: 'Try /wyrm, /wyrm pet, /wyrm feed or /wyrm fly.' }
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

      const command = e.tool === 'Bash' || e.tool === 'PowerShell' ? e.command : undefined
      const isAnswered = ran.isError !== true && !(command !== undefined && 'run_in_background' in e && e.run_in_background)
      const outcome = ran.isError ? 'fail' : command !== undefined && isAnswered ? outcomeOf(command, ran.text ?? '') : 'plain'

      if (outcome === 'fail') {
        flinchUntil = time + FLINCH_SECONDS
        flareUntil = 0
      } else {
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

  // A closed session keeps what its last turn earned.
  on('session.end', async ($, e, next) => {
    await bank($)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    // Only the terminal has Raster; a phone or browser watching this session keeps its own band.
    if (e.surface !== 'terminal') return next(e)

    const size = SIZES.find(s => e.props.bodyColumns >= s.columns && e.props.maxRows >= s.rows + s.spare)

    if (!e.props.isWorking || e.props.hasSurvey || e.props.isCollapsed || !size) {
      band = undefined

      return next(e)
    }

    band = { requestId: e.requestId, key: BAND_KEY, columns: size.columns, refusals: 0 }
    const { Raster } = $.ui.resolve(e)

    return <Raster key={BAND_KEY} columns={size.columns} rows={size.rows} cells={cells(size.columns)} />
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
    const size = e.surface === 'terminal' ? SIZES.find(s => e.props.bodyColumns >= s.columns) : undefined
    // Another device drawing the lair leaves the terminal's running.
    if (e.surface === 'terminal') pane = size && { requestId: PANE, key: LAIR_KEY, columns: size.columns, refusals: 0 }

    let picture
    if (e.surface === 'terminal' && size) {
      const { Raster } = $.ui.resolve(e)
      picture = <Raster key={LAIR_KEY} columns={size.columns} rows={size.rows} cells={cells(size.columns)} />
    }

    return (
      <Box flexDirection="column" gap={1}>
        {picture}
        <Box flexDirection="column">
          <Text bold>{NAMES[stage]}</Text>
          <Text>{`${all.gold} gold${goal === undefined ? '' : `, ${goal - all.gold} more to ${NEXT[stage]}`}`}</Text>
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
        </Box>
      </Box>
    )
  })
}
