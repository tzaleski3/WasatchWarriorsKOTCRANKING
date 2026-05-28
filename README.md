# Wasatch Warriors — Spikeball Rankings

Team ranking app for 2v2 spikeball. Assign skill ranks (#1 = best), log matches, and ELO updates based on results — with bigger swings when lower ranks upset higher ranks.

## Quick start

Open `index.html` in your browser (double-click the file), or run a local server:

```powershell
cd spikeball-rankings
npx --yes serve .
```

Then visit the URL shown (usually http://localhost:3000).

## How it works

- **Assigned rank** — You set each player’s rank (#1 = best). Gaps are OK (e.g. #1 and #3).
- **Rank-weighted ELO** — Expected match outcome uses assigned rank. Underdog wins (e.g. #3 & #4 beat #1 & #2) earn more ELO.
- **Win/loss records** — Tracked alongside ELO for each player.
- **2v2 matches** — Pick four players, record the winner; ELO updates automatically.
- **Leaderboard** — Sorted by current ELO; assigned rank shown for context.
- **Local storage** — Data stays in your browser; no account or server required.

## Tabs

| Tab | Purpose |
|-----|---------|
| Leaderboard | Current rankings |
| Log Match | Record a 2v2 result |
| Players | Add or remove squad members |
| History | Past match results |

Add your squad on the **Players** tab (you need at least 4 players to log matches).
