# Claude Code status line, dragon and Amber colours

Independent add-ons for [Claude Code](https://claude.com/claude-code). Use any or all of them.

![The dragon as an egg, a whelp and a grown wyrm, and with three little ones beside it](docs/dragon.png)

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

`hoard-wyrm` is a Claude Code mod. A pixel-art dragon sits above the prompt while Claude works, and it reacts to what happens:

| When | The dragon |
| --- | --- |
| Claude edits files | heats an anvil, and sparks fly |
| Claude runs commands | breathes fire, hotter and whiter the longer one takes |
| Claude reads or searches, with its own tools or an MCP server's | puts its nose to the ground and sniffs |
| Claude looks something up on the web | sends a raven, which comes back with a letter |
| `git push` goes through | hurls a fireball off the edge of the window |
| a pull request is merged with `gh` | hurls a fireball, roars and flies across the window |
| a tool call fails | flinches |
| a tool call works | drops a coin on the hoard; a commit, a passing test run or a pull request drops a shower |
| a test run passes | roars, then flies across the window behind your text |
| subagents are running | is joined by a little one for each, up to three |
| Claude is waiting for your answer | stops and shows a `!` |
| the context passes 70% | gets drowsy, and says so once at 85% |
| three tool calls in a row fail | sulks until one works |
| a timer has run over 10 hours | turns cross ([below](#the-timer)) |
| now and then, while Claude works | has a visitor: a mouse, a knight or a bat |
| a turn over 30 seconds ends | sends a toast and a chime |

![The dragon at an anvil, breathing white-hot fire, waiting for a raven, hurling a push and blowing smoke rings](docs/work.png)

A line of words over it says what is under way and for how long: `running tests · 42s`, `forging art.ts`, `tests pass ✓ +10`. It names a program it knows or a file, never a command's arguments.

It chimes, roars and plays a fanfare on macOS, and chimes on Windows. `/wyrm mute` silences it.

### It grows

Each tool call that works adds 1 gold to the hoard, a push adds 3, a commit or a new pull request 5, a passing test run 10 and a merged pull request 15. The hoard is kept between sessions.

A crash or a power cut can leave the save unreadable, so each day it is used the dragon also keeps a copy, for a week, in `~/.claude/backups`. When the save is gone, damaged or holds less than a copy, it goes back to that copy and says so. To start over, delete the copies (`hoard-wyrm-*.json`) as well.

![An elder, bearded and long-horned, and an ancient with its crown and every treasure](docs/ages.png)

| Gold | |
| --- | --- |
| 20 | the egg hatches |
| 300 | the whelp is grown |
| 1,000 | a golden chalice turns up |
| 2,500 | a sword |
| 5,000 | the wyrm becomes an elder, with longer horns and a beard |
| 10,000 | a treasure chest |
| 25,000 | a great blue gem |
| 50,000 | the elder becomes ancient, with a crown and golden spines |

### What gold buys

`/wyrm shop` sells six hats, six things for the cave and three charms, from 40 gold to 6,000. It grows by all the gold it ever earned, so spending never makes it smaller.

### Bond, quests and medals

- **Bond:** the first pet and the first meal of a day count most, and each quest adds 5. At 10 it blows smoke rings (`/wyrm trick`), at 30 it writes on the sky (`/wyrm write ship it!`, and `ALL GREEN!` by itself when tests pass), and at 75 it sets off fireworks.
- **Quests:** three a day, the same in every session, paid when Claude's turn ends.
- **Medals:** thirteen, for things like 100 commits, 7 days in a row, or passing tests after three failed runs.

![The dragon writing ALL GREEN on the sky, and fireworks](docs/sky.png)

### Its lair

![The lair at night, at noon and at dusk, with dragons of four colours](docs/lair.png)

`/wyrm` opens a pane with the dragon in its cave, under the sky of the hour. Below it are its mood, buttons to pet, feed or fly it and to pick up each treasure, the gold of the last 14 days, and what happened lately. Left idle for a minute, it sleeps. The desktop app, VS Code and mobile show a still picture of it.

The weather outside is how the session goes: rain after a failure, a storm after three, fog as the context fills, and a rainbow when tests pass.

| Command | |
| --- | --- |
| `/wyrm full` | opens the lair in the whole window |
| `/wyrm shop`, `quests`, `medals` | opens the lair at that page |
| `/wyrm buy <thing>`, `wear <hat>`, `wear none` | the same as the shop's buttons |
| `/wyrm trick`, `write <words>`, `fireworks` | its tricks, once it trusts you |
| `/wyrm mute`, `unmute` | its sounds |
| `/wyrm pet`, `feed`, `fly` | the same as the buttons |
| `/wyrm whistle` | calls a visitor |
| `/wyrm red`, `emerald`, `sapphire`, `amethyst`, `obsidian`, `frost` | recolours this project's dragon |
| `/wyrm own` | gives it back its own colour |

### Each project has its own

The dragon's name and colour come from the git repository you are in. Outside one it is Cinder, who is red. The hoard is shared by them all.

Each colour has its own horns, spines and breath: fire for red, venom for emerald, lightning for sapphire, arcane strands for amethyst, blue fire for obsidian and ice for frost.

![Six dragons, each with its own breath, and most with a hat](docs/breeds.png)

### The timer

If `~/.claude/cache/harvest-timer.json` exists, the dragon reads it once a minute. Something else has to keep it up to date, such as a status line script; without the file, nothing happens. It holds `{"running": true, "hours": 11.2, "project": "Name", "checked": 1797971627}`, where `checked` is when it was written, in Unix seconds. A file over an hour old is ignored.

### Install

At the prompt of a terminal session:

```
/plugin install hoard-wyrm --marketplace williamblakedev/claude-code-statusline-dragon
```

It was built on Claude Code 2.1.355 and tested on 2.1.358. The dragon above the prompt shows only in the terminal, which must be at least 45 columns wide; its hoard and fire spread with the window, up to 135. Flying needs the fullscreen layout (`/tui`).

After an update from 0.6, restart any session still open: an old one drops the new day counts, so quests can lose progress.

### Files

- `hooks/pixels.ts` holds the brushes, and packs a picture for the terminal or as an SVG.
- `hooks/art.ts` paints the dragon.
- `hooks/fx.ts` paints its breath, its hats and what crosses the sky.
- `hooks/scene.ts` builds the cave around it.
- `hooks/lair.ts` holds the growth rules, moods, weather and history, and reads what Claude is doing.
- `hooks/den.ts` holds the shop, the bond, the quests and the medals.
- `hooks/register.tsx` animates the dragon and reacts to Claude Code events. Timings are constants at the top.
- `hooks/register.test.tsx` holds the tests. Run them with `claude plugin test hoard-wyrm`.

## Amber colours

A warm amber theme for Claude Code and a matching Windows Terminal colour scheme. The status line uses the same palette.

### Claude Code

Copy `themes/amber.json` to `~/.claude/themes/` (create the folder if needed), then add this to `~/.claude/settings.json`:

```json
"theme": "custom:amber"
```

### Windows Terminal

1. Open Settings, then **Open JSON file**.
2. Paste the contents of `terminal/claude-amber.json` as a new entry in the `schemes` list.
3. Set `"colorScheme": "Claude Amber"` on the profile you use, or under `profiles.defaults` for all of them.

## Licence

[MIT](LICENSE)

## Author

Made by [William Blake](https://williamblake.dev) ([@williamblakedev](https://github.com/williamblakedev)), a software engineer in Auckland, New Zealand.
