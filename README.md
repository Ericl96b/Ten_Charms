# Ten Charms

A cozy, Rose Garden themed rummy card game for iPhone and Android: a static web app installed to the Home Screen.
## Commands

Needs Node 24 or newer. On the build machine, Node is a portable copy; in PowerShell, run `$env:PATH = "$PWD\.tools\node;$env:PATH"` first.

```bash
npm ci
```

```bash
npm run preview
```

`npm run preview` builds for production and serves it at http://localhost:4173/.

| Command | What it does |
|---|---|
| `npm run build` | Production build into `dist/` |
| `npm run build:dev` | Build with developer test hooks into `dist-dev/` |
| `npm run typecheck` | TypeScript check |
| `npm run test:unit` | Rules, bots, fairness, saves, assets |
| `npm run sim` | Headless simulation on all cores; rewrites `SIMULATION.md` (about a minute, or instant if nothing that affects it changed) |
| `node scripts/simulate-map2.ts` | The Moonlit Glade's simulation: phase difficulty, match length, a stress test and every stop's win rate and star thresholds. Rewrites `SIMULATION_MAP2.md` (about 25 minutes, cached like `npm run sim`) |
| `node scripts/refine/simulate-refine.ts` | The Moonlit Phases refinement: measures 39 phases, checks the bots against an independent judge, searches every 10-phase list and confirms the finalists on fresh seeds. Rewrites `SIMULATION_MOONLIT_REFINEMENT.md` (several hours; each measured piece is cached in `test-results/sim-cache/refine/`, so a rerun only redoes what changed). `--smoke` writes a small, never-final run to `test-results/` |
| `node scripts/simulate-tower.ts` | The Tower's simulation: floor win rates per tier, tuning within the allowed levers, whole climbs, floor lengths, bot strength and a stress test. Rewrites `SIMULATION_TOWER.md` and caches each measured piece in `test-results/sim-cache/tower/`. `--smoke` writes a small, never-final run to `test-results/` |
| `node scripts/simulate-ascent.ts [floors] [climbs]` | The new Tower's simulation: every mix of rule, Guardian, table size, new card and medallion played out with no illegal move, stall or lost card, then how far whole climbs get. Prints its results (`0 1000` measures 1,000 climbs in about a minute; the full `20000 2000` takes far longer) |
| `npm run gate` | **Everything, required before committing** (about 20 minutes). `TESTING.md` has the targeted commands for iterating |
| `npm run test:e2e` | Browser suite one test at a time, about 40 minutes (WebKit at 375×667, 390×844, 440×956; Chromium with an Android user agent at 412×892). Run both builds first |
| `node scripts/simulate-cove.ts [matches] [rounds]` | Mermaid Cove's simulation: phase difficulty, every stop's win rate and star thresholds, and a check that no match breaks a rule. Prints its results (about a minute for `700 40`) |
| `node scripts/playlog.mjs pull` | Downloads players' play notes to `private/playlog/`, using the owner's own Cloudflare sign-in. `report` sums them up, and `name <CODE> main\|owner\|other` says whose a player code is. Needs `npm ci --prefix receiver` once |
| `node scripts/compare-shots.mjs [tags]` | Compares the screenshots from the last browser run with a saved baseline in `qa-screenshots/cr01/baseline/`. Tags name what may differ: `settings-icon`, `map-current`, `table` |

## Layout

| Path | Contents |
|---|---|
| `src/engine/` | Rules engine: deterministic, no presentation. `observation.ts` is all a bot may see |
| `src/bots/` | The bot profiles (the Rose Garden's five, the Moonlit Glade's seven, Lunaria's two wisps and Mermaid Cove's seven) and hand evaluation. A test proves this code cannot reach hidden state, or any card count under the fog |
| `src/sim/` | Headless match driver |
| `src/meta/` | Saves, backup codes, progression, Charms, stats. `tower.ts` is the classic Tower, up the Secret Stair: tiers, Guardians, each floor's draw, and the climb. `ascent.ts` is the new one, and `ascent-data.ts` lists its rules, Guardians, medallions, cards and prices, so taking one out of rotation is a one-line change |
| `src/content.ts` | Title, roster, dialogue, stops, unlocks, Charms |
| `src/ui/` | Table, set pieces, screens, audio, styles. `screens/glade.ts` is the Moonlit Glade's map and `fx/fog.ts` its drifting clouds; `screens/cove.ts` is Mermaid Cove's map, `cove/water.ts` its moving water and `table/tide.ts` the Tide at the table |
| `src/ui/ascent/` | The new Tower's shared parts, decorations and Guardian entrances. Its screens are `screens/ascent.ts`, `screens/ascent-end.ts` and `screens/stall.ts`, and `table/twists.ts` is everything it adds at the table |
| `public/ascent/art/` | The new Tower's pictures (WebP), loaded as they're needed |
| `src/dev/` | Test hooks, compiled out of production builds |
| `receiver/` | The play notes' receiver: a Cloudflare Worker and its database table. `src/meta/playnote.ts` holds the one checker that the game's tests, the receiver and the download all use |
| `src/ui/tower/` | The Tower's art (`art.ts` lays out the floors, `paint.ts` decodes and draws the pictures), skies, ambient life, hearts and the lift between floors. `screens/crossroads.ts`, `screens/tower.ts` and `screens/tower-end.ts` are its screens |
| `public/art/` | The card backs, tablecloths, win screen and Mermaid Cove's map, and the Tower's hand-drawn pictures (WebP) with `kit.json`, which gives each one's size and place in the tower's units; the game only chooses and places them. Loaded from the first visit to the Crossroads on. `scripts/export-tower-art.mjs <folder>` writes the Tower's part from the masters, by hand, but **empties the whole folder first**, so restore the rest (and the open gate in `scenes/crossroads-front.webp`) from git afterwards; the build never needs the masters |
| `assets/portraits/`, `assets/audio/` | Drop-in art and sound |

## Play notes

The game can send notes about how matches go, to help tune its difficulty. It asks once, after a first match, and **sends nothing unless the player says yes**.

- **What's in them:** each finished or forfeited match (when, opponents, rules, result, scores, stars, minutes played, the settings for hints and speed, and each round's phases, turns and points), each Tower climb's end (and in the new Tower, its rule, Guardian, cards, medallions and petals), and once, the progress so far. Each carries a random ID made on that phone and a short player code such as `ROSE-4821`.
- **What's never in them:** a name, an email, a location, or anything typed. The receiver doesn't store the sender's internet address.
- **Turning it off:** Settings → **Share play notes** → **Off**. It stops at once, and unsent notes are thrown away. **See what's shared** shows the player code and the latest note exactly as sent, and has **Delete what I've shared**.
- **How long they're kept:** one year.
- The game never waits for the receiver. With no connection, notes wait on the phone and go later. Backup codes hold nothing about sharing.

The receiver stores notes and deletes them, and never gives any out. To change it, edit `receiver/`, then run `npx wrangler deploy` there. Setting `OPEN` to `"no"` in `receiver/wrangler.jsonc` and deploying stops it taking new notes, without a game update. Development builds send to `scripts/playlog-standin.ts` on the same PC instead, and a production build sends only from the live site.

## Major choices

- **Plain TypeScript and the DOM, no framework.** There are no runtime dependencies, so the app's code stays around 0.4 MB, and every animation is under direct control.
- **esbuild** for bundling, since it is fast and has one job. `__DEV__` is a compile-time constant, so the test hooks vanish from production builds, and a test checks that.
- **Web Animations API and CSS transforms** for motion. Only `transform` and `opacity` animate, except the Phase Panel's short collapse, which animates height so the table can grow with it.
- **ChaCha20 seeded from `crypto.getRandomValues`** for shuffles: cryptographically strong and still replayable from a recorded seed.
- **`localStorage` with a rolling backup** for saves. A save is small and synchronous, so a force-quit at any moment loses nothing.
- **Web Audio** for sound: recorded CC0 card sounds where they exist, synthesis for everything else, and any file dropped in `assets/audio/` takes over from its synthesized version.
- **Playwright with WebKit and Chromium** for browser tests. WebKit is the closest automated match to iOS, where Safari and Chrome both use it, and Chromium covers Chrome on Android.
