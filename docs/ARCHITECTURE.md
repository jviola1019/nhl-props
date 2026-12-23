# Architecture

Static files, no server, no accounts, no secrets.

```mermaid
flowchart LR
  subgraph Nightly["Forecast build (by hand, or nightly once approved)"]
    MP[MoneyPuck CSV] --> CHK[moneypuck.py<br/>bounds and integrity]
    BASE[(base.npz<br/>past seasons)] --> PUB
    CHK --> PUB[publish.py<br/>replay season, forecast]
    PUB --> F[(data/forecast<br/>model, logs, ledger, validation)]
  end
  subgraph Browser
    F --> FC[data/forecasts.js]
    ESPN[ESPN] --> SCH[data/schedule.js]
    PM[Polymarket US] --> MKT[data/market.js]
    FC & SCH & MKT --> H[data/http.js<br/>timeout, retry, backoff, health]
    H --> ST[store.js<br/>state and scheduler]
    ST --> BD[board.js<br/>joins players, games, prices]
    EN[engine/<br/>model, odds, decision] --> BD
    BD --> UI[views/ and ui/]
    ST <--> LS[(localStorage<br/>saved props, forward test, settings)]
  end
```

| Layer | Files | Rule |
|---|---|---|
| Engine | `assets/js/engine` | Pure functions. No network, page or clock |
| Data | `assets/js/data` | One file per provider. Validates shape, returns plain records, never guesses |
| State | `store.js`, `board.js` | One scheduler; stops in hidden tabs; joins by player identity |
| Interface | `ui`, `views` | Builds nodes, never HTML strings. Updates in place |
| Pipeline | `pipeline/icewire` | Python. `parity.json` keeps it equal to the browser engine |

## Records

```mermaid
erDiagram
  CLUB ||--o{ PLAYER : "plays for"
  CLUB ||--o{ GAME : "home or away"
  GAME ||--o{ CONTRACT : "has markets"
  PLAYER ||--o{ CONTRACT : "named in"
  CONTRACT ||--o{ QUOTE : "Yes and No"
  PLAYER ||--o| INJURY : "listed with"
  GAME ||--o| SUMMARY : "box score and plays"
  PLAYER ||--o{ FORECAST : "for a game"
  FORECAST ||--o| VERDICT : "with a quote"
  QUOTE ||--o| VERDICT : "with a forecast"
  VERDICT ||--o| LOGENTRY : "saved or cleared"
  PLAYER { int id string name string team string pos float ice date last float dress int band }
  GAME { string id time start date day string state bool neutral int period }
  CONTRACT { string slug string stat int line bool closed }
  QUOTE { float ask int size string status time readAt bool confirmed float rate }
  FORECAST { float p float low float high float mean }
  VERDICT { string status float cost float ev float lowEv float target }
  LOGENTRY { string id time at float ask float p string result }
```

These are in-memory and file records. There is no database.

## Security

- Page policy: `default-src 'none'`; scripts, styles and fonts from this site only; connections to two hosts. No inline code.
- Provider text is only ever set as text. Links and pictures are built from fixed prefixes.
- No keys anywhere in the browser. No cookies. Requests send no referrer.
- Actions are pinned by commit; Python packages by hash; the two test packages by lockfile. The site itself has no packages.
- The nightly job refuses implausible names, clubs, numbers or scoring before writing a file.
- A page policy in HTML cannot stop other sites framing this one. There is nothing to log in to, and deletions ask first.

## If it grows

A small server would add shared price history, a licensed schedule feed with its key kept private, and push updates in place of polling. It would cost hosting, monitoring and a data licence. Nothing in the current product needs it, so none was added.
