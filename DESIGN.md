# Icewire NHL markets

Icewire is a read-only NHL player-market monitor deployed on GitHub Pages. Select a game, compare player goal, assist and point contracts, and inspect the player box score or game flow. The watchlist is saved on the device.

## Prices and freshness

The browser requests Polymarket US event metadata to identify player contracts. It then requests the public order book for each selected contract, with three requests in flight at most per game. The current board monitors up to six goal, three assist and three point contracts. Lower milestones and tighter indicative spreads receive priority. Market metadata never supplies a displayed price.

Each quote must come from an open, identity-matched order book, have a positive available quantity of at least one contract, and carry an exchange transaction timestamp less than 60 seconds old. The best offer prices Yes. One minus the best bid prices No. American and decimal formats are gross equivalents. Closed games, crossed books, expired quotes and confirmed achieved milestones are excluded. A failed book request omits that market. Unavailable coverage appears explicitly.

The selected game's books are checked every 10 seconds while visible and automatic refresh is enabled. Expiry runs separately and revalidates when the page resumes. ESPN scoreboards and game summaries are checked every 15 seconds. The last play time and local receipt time have different labels. Bovada enriches the schedule. It lacks individual quote timestamps in the public response used here.

## Featured pick

The ranked universe consists of monitored Yes player goal contracts in live regulation. A player must match the current team and box score, have played in the game, and have at least 15 usable regular-season games before puck drop. Up to 20 are used. The feed must report a play in the preceding 60 seconds. The model scales historical goals per game by remaining regulation minutes and calculates the Poisson probability of reaching the milestone from the current goal count. Qualifying quotes must still have a five-percentage-point cushion after reducing the scoring rate by 20% and adding a conservative fee allowance of 0.11 × price × (1 − price), rounded up to a cent. Picks rank by that cushion. The model has no verified betting performance and does not model line changes, injury or power-play context. No qualifying candidate produces a no-bet state.

## Interface

Fahkwang sets the headlines, Chivo the controls and Martian Mono the prices and timestamps. The game rail, central player board and featured pick reflow into a single column on a phone. D3 Shape draws step lines with a keyboard inspector and text readout. Motion's mini animator handles interruptible game and market transitions. Motion runs on deliberate pointer interactions and respects reduced motion. Provider refreshes never replay transitions. External text is inserted as text, and the page's content policy limits network hosts, executable code and fonts.

## References

- [Polymarket US developer documentation](https://docs.polymarket.us/)
- [ESPN NHL scoreboard](https://www.espn.com/nhl/scoreboard)
- [Emil Kowalski's design engineering guidance](https://github.com/emilkowalski/skills)
- [Motion](https://github.com/motiondivision/motion) and [D3 Shape](https://github.com/d3/d3-shape)
- [Google Fonts sources and licenses](https://github.com/google/fonts)

Assets are self-hosted except live data and game imagery. Font and bundled-code licenses are under assets.
