# Claude Code status line and dragon

Two independent add-ons for [Claude Code](https://claude.com/claude-code). Use either or both.

![The dragon breathing fire over its hoard](docs/dragon.png)

## Status line

`statusline.js` is one Node script with no dependencies. It prints two lines:

```
Opus high ╱ D:/dev/myapp ╱ ⎇ main ~2 ↑1 ╱ $1.84 +212 -38 ⏲ 47m ╱ 🌕 09:55 pm
ctx ━━━━━━━━━━  42% 84k/200k ╱ 5h ━━━━━━━━  61% ↻ resets in 1h59m ⚠ empty ~11:50 pm ╱ 7d ━━━━━━━━  35% ↻ resets in 3d11h ╱ cache warm 48m
```

- **Line 1:** model and effort, folder, git state, pull request, cost, lines changed, session time, moon phase and clock.
- **Line 2:** context use, 5-hour and 7-day limits, and prompt-cache state. If your average pace would use up a limit before it resets, it shows when.
- Narrow windows get a compact version, then lose the least important parts first.

### Install

Needs Node, git and a terminal with 24-bit colour. Copy `statusline.js` to `~/.claude/`, then add this to `~/.claude/settings.json`:

```json
"statusLine": {
  "type": "command",
  "command": "node \"$HOME/.claude/statusline.js\"",
  "padding": 0,
  "refreshInterval": 30
}
```

### Change it

- Colours are in `P` near the top of the script.
- The moon is drawn as seen from the southern hemisphere. For the north, return from `north` instead of `south` in `moon()`.
- Set `CLAUDE_STATUSLINE_DUMP=<path>` to save the JSON that Claude Code sends to the script.

## Dragon

`hoard-wyrm` is a Claude Code mod. While Claude works, a pixel-art dragon sits above the prompt. It breathes fire on tool calls, and its gold grows with the length of the turn. Turns over 30 seconds end with a toast and, on Windows, a chime.

### Install

Copy the `hoard-wyrm` folder to `~/.claude/skills/` and restart Claude Code. Built and used on Claude Code 2.1.355.

It shows only in the terminal, which must be at least 48 columns wide. Wider, taller windows get a larger dragon.

### Files

- `hooks/art.ts` paints the picture.
- `hooks/register.tsx` animates it and reacts to Claude Code events. The turn length, frame rate and fire timing are constants at the top.
- `hooks/register.test.tsx` holds the tests.
