# Icewire NHL markets

Icewire is a read-only NHL player-market monitor deployed on GitHub Pages. Select a game, compare player goal, assist and point contracts, and inspect the player box score or game flow. The watchlist is saved on the device.

## Pregame editions

The home page opens the next Central calendar day. A shared URL with `?slate=YYYY-MM-DD` pins the edition across midnight. The live workspace is at `game.html`. Each fixture links to its specific ESPN event and schedule day.

The December 12 and 13 editions ship compact research snapshots built from the ESPN dated scoreboard, NHL player game logs and Polymarket US contract metadata. These contain historical counts and market identities. Current prices are fetched separately. Other editions build in the browser, and research refreshes during use. Games leave the ranking at scheduled puck drop or when the schedule reports a cancellation, postponement or start. The injury feed screens named athletes by team. An unavailable schedule or injury check suspends priced picks.

Each scheduled team's listed points, goals and assists leaders supply one candidate per corresponding stat. For Yes, the estimate is (prior hits + 2) / (observations + 4). No uses the count of misses. A fresh executable ask qualifies at the highest whole cent leaving five percentage points after a conservative fee allowance. Results are sorted by the estimated margin. Price targets appear separately when coverage is missing. The method is a research heuristic and has no demonstrated profitability.

The pregame scanner rotates through up to 12 contract books per pass, prioritizing up to three currently qualifying prices. It allows four concurrent book reads and checks the schedule every minute. The 60-second eligibility limit uses the exchange transaction timestamp. A rotation can take longer than a minute when providers are slow. Partial coverage and pauses can therefore produce empty priced results. The fee allowance, cutoff, both sides, date rollover, fixture states and seed integrity are covered by the Node suite.

## Production plan

| Priority | Problem observed in the previous release | Design decision | Release check |
| --- | --- | --- | --- |
| 1. First price on mobile | A qualifying pick and its method pushed the odds below the first phone screen. | Put the scoreboard and paired prices first. Provide a direct Best bet jump above the schedule. | At 320 and 390 CSS pixels wide, the first price starts within 690 CSS pixels of the top on the test slate. |
| 2. Research a market | Comparing a player's recent games required leaving the board. | Open an ESPN form sheet from a uniquely matched player name. Keep the board and watch selection in place. | Test keyboard entry, dismissal and focus restoration, chart and log agreement, missing stats and incomplete histories. |
| 3. Price availability | A slow contract held up the entire initial batch. | Publish each completed book independently and coalesce paints within an animation frame. | Delay one book, render other completed markets, then remove expired prices even while polling is paused. |
| 4. Release integrity | Multiple data sources and independent refresh clocks can drift. | Keep provider timestamps on prices, keep the gate on featured picks, and ship versioned local assets. | Run the Node suite, browser interactions and accessibility checks, compare hosted assets, and smoke-test the public page. |

The audience is a hockey viewer comparing a specific player milestone during a game. The primary task is to find the price, inspect its supporting history, and optionally watch one side. The product outcome is a completed comparison in one view. Layout and task completion are testable acceptance criteria. User conversion and betting performance have not been measured.

## Player research

Open a skater from the box score to review a one-point milestone when player markets are closed. The form sheet shows the ten most recent completed regular-season appearances returned by ESPN before the selected game. A missing statistic is shown with a dash and excluded from the denominator. A recorded zero counts as an observation. The chart is chronological, the exact-value log starts with the latest game, and a dashed rule shows the selected milestone. The descriptive sample and the featured-pick model have separate denominators. Shared requests are cached per athlete and matchup. An unavailable game log has its own empty state.

## Prices and freshness

The browser requests Polymarket US event metadata to identify player contracts. It then requests the public order book for each selected contract, with three requests in flight at most per game. The current board monitors up to six goal, three assist and three point contracts. Lower milestones and tighter indicative spreads receive priority. Market metadata never supplies a displayed price.

Each quote must come from an open, identity-matched order book, have a positive available quantity of at least one contract, and carry an exchange transaction timestamp less than 60 seconds old. The best offer prices Yes. One minus the best bid prices No. American and decimal formats are gross equivalents. Closed games, crossed books, expired quotes and confirmed achieved milestones are excluded. A failed book request omits that market. Unavailable coverage appears explicitly.

The selected game's books are checked every 10 seconds while visible and automatic refresh is enabled. Expiry runs separately and revalidates when the page resumes. ESPN scoreboards and game summaries are checked every 15 seconds. The last play time and local receipt time have different labels. Bovada enriches the schedule. It lacks individual quote timestamps in the public response used here.

## Featured pick

The ranked universe consists of monitored Yes player goal contracts in live regulation. A player must match the current team and box score, have played in the game, and have at least 15 usable regular-season games before puck drop. Up to 20 are used. The feed must report a play in the preceding 60 seconds. The model scales historical goals per game by remaining regulation minutes and calculates the Poisson probability of reaching the milestone from the current goal count. Qualifying quotes must still have a five-percentage-point cushion after reducing the scoring rate by 20% and adding a conservative fee allowance of 0.11 × price × (1 − price), rounded up to a cent. Picks rank by that cushion. The model has no verified betting performance and does not model line changes, injury or power-play context. No qualifying candidate produces a no-bet state.

## Interface

Fahkwang sets the headlines, Chivo the controls and Martian Mono the prices and timestamps. An evergreen arena scoreboard anchors a pale market table. A horizontal game selector leaves room for a companion column with the featured pick and game flow. On phones, prices appear immediately after the scoreboard. D3 Shape draws step lines with a keyboard inspector and text readout. Motion's mini animator handles interruptible game and market transitions. Motion runs on deliberate pointer interactions and respects reduced motion. Provider refreshes never replay transitions. External text is inserted as text, and the page's content policy limits network hosts, executable code and fonts.

## Operations

The Board quality workflow checks script syntax and runs data regressions on pushes and pull requests. Run `node --test tests/*.test.cjs` from the repository root. The suite tests freshness boundaries, executable prices, locked or invalid markets, prior-game selection, missing observations and request sharing. Serve the root with `python -m http.server 8000` to check the browser UI. Verify the deployed index and versioned scripts from the Pages URL after each release. If a release breaks the board, revert its commit on main and verify the Pages deployment again.

## References

- [Polymarket US developer documentation](https://docs.polymarket.us/)
- [ESPN NHL scoreboard](https://www.espn.com/nhl/scoreboard)
- [Emil Kowalski's design engineering guidance](https://github.com/emilkowalski/skills)
- [Motion](https://github.com/motiondivision/motion) and [D3 Shape](https://github.com/d3/d3-shape)
- [Google Fonts sources and licenses](https://github.com/google/fonts)

Assets are self-hosted except live data and game imagery. Font and bundled-code licenses are under assets.

## Rolling coverage and per-game verification

`?window=24h` shows upcoming starts in the next 86,400,000 milliseconds. It uses Central and Eastern calendar dates to query overlapping daily scoreboards, deduplicates event IDs and applies the exact start-time and game-state filter. The window advances while open. `?slate=2026-12-13` pins a calendar edition.

Each matchup has three distinct figures: researched leader props, posted Polymarket US player milestone contracts, and supported open Bovada player selections. A single milestone listed at both providers counts once in each provider's column. The listings browser shows the player, market, thresholds and source. Polymarket listings include active goal, assist and point milestones above 1+. Bovada coverage includes supported goalscorer and skater or goalie milestone selections returned by its NHL feed. Research eligibility, current availability, and a qualifying exchange ask are evaluated independently.

The two saved editions include point-in-time catalogs with per-provider check times. Visible boards refresh both catalogs approximately every five minutes. Failed provider checks preserve dated evidence and display the failure alongside it. A successful empty result supersedes earlier listings. The quotes and best-bet rules still enforce the separate 60-second freshness limit.
