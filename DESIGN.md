# Icewire game desk

Icewire is a live NHL game and player-market dashboard for someone following a game on a second screen. The first view pairs the scoreboard with the sequence of shots that produced it. Below it, player prices sit alongside individual production, team comparison bars and the scoring log.

## Visual and interaction design

Cream paper, warm charcoal, clay and muted teal form the palette. Locally hosted Newsreader is used for headlines, team names and scores. DM Sans handles controls and data, with tabular figures in numeric columns. Arena photography and team crests come from the selected game's ESPN metadata. Missing images use a team abbreviation or a dark neutral background.

The score rail switches games. The Shots and Goals controls change the chart measure. A pointer or the chart's arrow keys inspect a specific elapsed minute. The phone layout stacks the scoreboard and chart and has direct links to props and box scores. Player search, the skater and goalie tables, market filters, price format and device-local watchlist share the player desk.

The chart uses D3 Shape's step-after curve. A shot or goal increments the line at the recorded play time. The two series have named legends and different stroke patterns. Head-to-head bars use a common denominator within each row, with both raw values printed.

Matchup changes settle into place over 220 ms, a chart-measure switch fades over 180 ms, and a saved line receives a short press response. Motion's mini animator runs from a locally bundled script. Emil Kowalski's guidance informed frequency, direct manipulation and interruption handling. Reduced motion and keyboard input skip these cues. Feed refreshes leave the layout still.

## Data behavior

- ESPN scoreboard and selected game summary are checked every 15 seconds while the page is visible with automatic refresh enabled. Box scores show goals, assists, points, shots and ice time for skaters, and saves, shots faced, goals allowed, save percentage and ice time for goalies.
- The chart derives its cumulative counts from recorded shots on goal and goals. Blocked shots, misses and shootout attempts are excluded. Incomplete play-by-play can temporarily differ from the separate box score. The last-play clock is the timestamp of the latest reported event.
- Bovada prices are checked every 30 seconds. A successful fetch records receipt time. The provider's event modification time determines the in-play delay label. Individual quotes may be older. A failed odds check hides all prices. A numbered goalscorer market is removed when the scoreboard confirms that goal has happened.
- The page can open on the player box score when a game has statistics and the sportsbook has no usable prices. A manual table selection takes precedence. Extra scheduled matchups can request the relevant day's ESPN schedule. Score, player and chart data are matched by event identity. Switching games clears the previous game's stats.
- Rendering external text uses DOM text nodes. The content security policy restricts scripts and fonts to the Pages origin, images to the Pages origin and ESPN's image CDN, and data requests to the two feed hosts. No account token is required.

## Verification

Browser regression checks replay captured Kings–Sharks provider responses. At the captured point, play-by-play counted 16 Los Angeles shots and 18 San Jose shots, with two goals each. The tests check chart counts, keyboard inspection, goalie and skater data, search, watchlist changes, delayed and closed markets, sportsbook failure with continuing game data, and game switching. Viewport widths were 320, 390, 768 and 1440 CSS pixels. Physical iPhone frame timing remains unmeasured.

## References

- [Emil Kowalski's design engineering skill](https://github.com/emilkowalski/skills)
- [Motion](https://github.com/motiondivision/motion) and [mini animate](https://motion.dev/docs/animate)
- [D3 Shape](https://github.com/d3/d3-shape) and [step curves](https://d3js.org/d3-shape/curve)
- [Observable Plot](https://github.com/observablehq/plot) for examples of marks, scales and labeled series
- [Radix Primitives](https://github.com/radix-ui/primitives) for accessible control design references

Bundled visualization licenses and font licenses are in the assets directory. The site uses local vendor code and fonts and requests live provider data and images at runtime.
