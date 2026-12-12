# Icewire design brief

Icewire serves NHL fans who check a player market before puck drop or between shifts, often on a phone with the game on another screen. The primary task is to find one named player, read the exact market and line, check the age of the sportsbook data, and star that selection for the next visit.

**Success criterion.** With an in-play matchup available, a first-time visitor should be able to identify a player's price and whether it is delayed, then add the line to the watchlist without instructions. A moderated task with first-time visitors would measure completion time and errors. The current checks cover the interface and data behavior.

**Evidence on screen.** The board uses prices from Bovada and scores from ESPN. A rink broadcast can advance while the sportsbook snapshot ages. The feed panel places each source's timestamp under its own label. A delayed in-play event adds a text label beside every affected price, including watchlist prices. The watchlist is local to the device.

## Visual system

| Decision | Implementation |
| --- | --- |
| Art direction | Hockey broadcast scorebug for the game, printed box score for the market table. The score sits on center ice. Book prices align at the right edge so the eye can scan down a column. |
| Signature device and imagery | An overhead diagram of the rink, drawn in CSS. The boards frame the matchup, the center line separates opponents, and the faceoff circle encloses the score. The rink stays visible if a feed fails. |
| Composition | A wide matchup and a narrow source panel share the top row on desktop. On phones, feed times sit underneath the score, player search stays exposed, and Filters opens the two less frequent choices. Market names move under player names in each compact table row. |
| Type | Embedded Barlow Condensed Bold for the masthead, score, teams and headings. The primary heading scales from 2.85 to 4.75 rem. Controls and player names use the device's system sans. Prices use monospace tabular figures. |
| Color | Deep navy masthead and rink, pale ice background and white reading surfaces. Teal identifies the in-play context. Amber and the word “Delayed” identify an aging price. Red and “Odds unavailable” identify a failed odds check. |
| First use | Select a live game with player markets when available. Type a name to narrow the board. The star beside each selection saves that exact player, market and line. Watchlist spans matchups. |
| States | Loading shows a fetch message. Success shows source times. Empty searches, closed markets and empty watchlists have distinct messages. A failed odds check hides prices and offers Refresh. Pressed buttons and keyboard focus have visible treatments. |

## Motion

| Moment | Choreography and purpose |
| --- | --- |
| Matchup switch | A new selection swaps the score and both team names immediately. The center circle expands from 68% to full size over 280 ms. Teams settle 10 px inward from their respective sides over 200 ms. The rink stays in place as the teams change. A second selection cancels the previous cue. |
| Star a line | The star fills immediately, grows from 88% to 107%, then settles at full size over 180 ms. The watchlist count confirms the action after the motion ends. |
| Routine controls | Buttons compress to 97% on press with a 120 ms ease-out. Search and background refresh update without an entrance animation. |
| Reduced motion | The system preference skips the matchup and star animations and removes the press transform. A preference change cancels any cue in progress. All labels, selected states and prices remain readable. |

## Validation

Chromium regression checks replayed captured sportsbook and scoreboard responses at 320, 390, 768 and 1440 CSS pixels. Checks covered horizontal overflow, font loading, keyboard skip and selection controls, player search, decimal odds, watch and unwatch, an empty search, a failed feed, an empty slate and recovery. The reduced-motion run observed zero matchup animations. The regular-motion run observed three on an explicit switch and zero new cues on refresh.

Ten primary text/surface pairs were checked against WCAG's 4.5:1 threshold for ordinary text. The lowest of those measured pairs was 5.77:1. These checks used browser emulation. Physical iPhone performance and first-time visitor task timing remain unmeasured.

[W3C guidance on text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [W3C guidance on interaction-triggered motion](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) · [Emil Kowalski’s design engineering skill](https://github.com/emilkowalski/skills/tree/main/skills/emil-design-eng)
