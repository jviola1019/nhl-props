# Design system: Ice sheet

## Three concepts

Pictures are in `docs/design`.

| | Broadcast | Trading desk | **Ice sheet (chosen)** |
|---|---|---|---|
| Idea | Team colours, big numbers, a game at a time | Dense dark terminal, order book always open | A white rink: blue line for the model, red line for the price |
| Good | Instantly about hockey | Many rows, fast scanning | The one comparison that matters is visible in every row |
| Bad | Six facts a screen; a large 77.6% invites overconfidence; club colours fail contrast | Looks like every trading tool; hard to read on a phone; hostile to casual fans | Needs a legend once |
| Uncertainty | Hidden | Two extra columns | Drawn as the width of the blue band |

Ice sheet won because it makes the range as visible as the chance, works on a phone, and gives each colour one meaning.

## Principles

1. Blue is the model. Red is the price you would pay. Neither is used for anything else.
2. Green only means every check passed. Colour never carries meaning alone; a word or shape goes with it.
3. The yellow kickplate line is the only decoration.
4. Plain sentences over labels. If nothing qualifies, say so first.
5. Square, flat, no shadows, no gradients.

## Tokens

Defined once at the top of `assets/app.css`.

| Role | Light | Dark |
|---|---|---|
| `--ice` page | `#e7eff4` | `#12212f` |
| `--sheet` panel | `#ffffff` | `#1b2e41` |
| `--sunk` hover | `#f2f7fa` | `#16273a` |
| `--ink` text | `#10202e` | `#edf3f7` |
| `--soft` secondary text | `#465765` | `#afc0cd` |
| `--rule` / `--control` lines, control borders | `#cfdae1` / `#6a7c8a` | `#34495b` / `#8298a9` |
| `--model` / `--band` / `--wash` | `#0a55a8` / `#a9cbec` / `#d9e8f6` | `#86bcf5` / `#35628f` / `#27455f` |
| `--market` | `#b5122b` | `#ff94a2` |
| `--good`, `--warn` | `#11643a`, `#7d4700` | `#7fd6a4`, `#f2bd6b` |
| `--kick` | `#f2c200` | same |

**Contrast** is calculated from these tokens by `npm run check`, 54 pairs, failing below 4.5 for text and 3 for control borders. Lowest text pair: 4.76 (dark price on wash). Lowest control border: 3.71. `node tests/check.js --table` prints them all.

**Type.** Chivo, one variable file (OFL). 14, 16, 18 and 22 px, headings to 40 px. Tables use equal-width numerals. **Space.** 4, 8, 12, 16, 24, 36. **Targets.** 44 px, 24 px for links inside rows.

## Components and states

| Component | States |
|---|---|
| Price strip | Range and mid mark, with or without a price; text reading for screen readers |
| Quote tag | Live, Fresh, Delayed, Stale, Unavailable, Unverified, Suspended, Settled; each has a shape and a word |
| Verdict | Waiting, found, none (with the reason), failed |
| Prop table | Default, sorted, filtered, empty, open row, held. Cards of the same rows on phones |
| Save button | Off, on (pressed state), limit reached |
| Buttons and fields | Default, hover, focus (3 px outline), pressed, disabled |
| Charts | Axis with units, sample size, source, tooltip, and the same data as a table |
| Page | Loading, partial failure, offline, no games |

Layout: two columns from 1100 px, one below; navigation moves to a bottom bar at 860 px; tables become cards at 700 px; 1440 px maximum. Tables scroll inside their own box; the page never scrolls sideways.

## Motion

Motion answers an action. Nothing moves on load.

| What | Trigger | Time | Easing | If interrupted | Reduced motion |
|---|---|---|---|---|---|
| Button press, 2% smaller | Press | 120 ms | `cubic-bezier(.2,.8,.2,1)` | Reverses from where it is | No change in size |
| Button colour | Hover | 120 ms | Default ease | Reverses | Instant |
| Disclosure arrow | Open or close | 120 ms | Same curve | Reverses | Instant |
| Price strip band and marker | New price or matchup | 220 ms | Same curve | Continues from current position | Instant |
| Rows | Sort | None | | | |

Rows never reorder under a pointer or keyboard focus. New values update in place, and a "Sort again" button appears when the order is out of date.
