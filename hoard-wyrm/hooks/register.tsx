import type { Register, Timer } from 'claude-code'
import { cellsOf, paint } from './art'

// Turns shorter than this end quietly.
const LONG_TURN_MS = 30_000
const FRAME_MS = 100
const FLARE_SECONDS = 1.3
// With no tool running, it still breathes fire this often.
const IDLE_FLARE_SECONDS = 9
// Seconds for the hoard to reach about two thirds of its full height.
const HOARD_SECONDS = 150

// Largest first. `rows` is what paint() makes of `columns`; `spare` leaves room for other rows.
const SIZES = [
  { columns: 72, rows: 11, spare: 3 },
  { columns: 48, rows: 7, spare: 1 },
] as const

export const register: Register = on => {
  // Set only while the dragon is on screen, so it alone decides whether frames are drawn.
  let mounted: { requestId: string; columns: number } | undefined
  let ticker: Timer | undefined
  let time = 0
  let flareUntil = 0
  let fire = 0

  const cells = (columns: number) =>
    cellsOf(paint(columns, { time, fire, hoard: 1 - Math.exp(-time / HOARD_SECONDS) }))

  on('session.start', ($, e, next) => {
    ticker?.cancel()
    ticker = $.clock.every(FRAME_MS, () => {
      if (!mounted) return

      time += FRAME_MS / 1000
      if (time % IDLE_FLARE_SECONDS < FRAME_MS / 1000) flareUntil = Math.max(flareUntil, time + FLARE_SECONDS)
      fire += ((time < flareUntil ? 1 : 0) - fire) * 0.35
      if (fire < 0.03) fire = 0

      void $.ui.blit({ requestId: mounted.requestId, key: 'wyrm', cells: cells(mounted.columns) }).catch(() => {})
    })

    return next(e)
  })

  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) {
      time = 0
      fire = 0
      flareUntil = 0
    }

    return next(e)
  })

  on('tool.call', ($, e, next) => {
    flareUntil = time + FLARE_SECONDS

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      if (!e.isAborted && e.durationMs >= LONG_TURN_MS) {
        $.ui.toast(`The wyrm settles: done in ${Math.round(e.durationMs / 1000)}s`)
        // $.audio plays nothing on a Windows terminal, so Windows plays it.
        void $.process
          .run(['powershell', '-NoProfile', '-Command', "(New-Object Media.SoundPlayer 'C:\\Windows\\Media\\chimes.wav').PlaySync()"])
          .catch(() => {})
      }
    }

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    // Only the terminal has Raster; a phone or browser watching this session keeps its own band.
    if (e.surface !== 'terminal') return next(e)

    const size = SIZES.find(s => e.props.bodyColumns >= s.columns && e.props.maxRows >= s.rows + s.spare)

    if (!e.props.isWorking || e.props.hasSurvey || e.props.isCollapsed || !size) {
      mounted = undefined

      return next(e)
    }

    mounted = { requestId: e.requestId, columns: size.columns }
    const { Raster } = $.ui.resolve(e)

    return <Raster key="wyrm" columns={size.columns} rows={size.rows} cells={cells(size.columns)} />
  })
}
