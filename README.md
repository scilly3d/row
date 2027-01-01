# row

**Scilly Gigs:** race six-oared pilot gigs round the Isles of Scilly on a rowing machine. Play it at <https://scilly3d.github.io/row/>.

It works with a Concept2 rower (PM5) and other Bluetooth machines, in Chrome on an Android phone or a computer, and without a machine from the keyboard or the screen.
There are five races, on real courses with real tides, in any year from 1963, against the gigs of that year; and training sessions by time, distance, intervals or stroke rate.
The races can be rowed as a season, with points for every place. Training goes round St Mary's Road, or on one of six journeys round the islands, each row starting where the last one stopped.
It opens by asking who is rowing: each person has a profile with their own targets, rows, bests and progress.
Every row is kept for its rider, with their weeks, bests, training zones, plans, and a file of it for Strava. Your own best row and a gig at a set pace can row beside you.

## Playing

You give the power and the cox steers. **ROW** or Space is one stroke, **Auto-row** or A rows by itself, and V changes the view. The left and right arrows override the cox, for testing.
F flies the camera and C makes a comment with a picture ([debug-tools.md](https://github.com/scilly3d/world/blob/main/docs/debug-tools.md)).

Switches go in the address after `?` or `#`, joined by `&`:

| Switch | What |
|---|---|
| `go` | skips the menu, with a test rider |
| `race=nut-rock`, `st-agnes`, `turks-head`, `old-wreck`, `morley-cup` | the course |
| `session=ID` | training instead of a race |
| `journey=st-marys`, `st-agnes`, `tresco-bryher`, `st-martins`, `bishop`, `scilly`; `from=3000` | with `go`: where to train, and how many metres along it to start |
| `gig=ID`, `year=1970`, `others=7`, `level=fun`, `fair`, `hard`, `seed=1` | the gigs and the crews |
| `sea=live`, `calm`, `light`, `fresh`, `rough`; `tide=now`, `low`, `mid`, `high`, `day`; `date=`, `time=HH:MM` | the weather, tide and sun |
| `cam=0..3`, `fly=x,y,z,yaw,pitch` | the view |
| `auto`, `watts=`, `spm=` | rows by itself |
| `sim` | a pretend rowing machine |
| `detail=0.5..2.8`, `dpr=1`, `fps`, `bench` | how finely it is drawn, and how fast it runs |

## Working on it

```bash
git clone https://github.com/scilly3d/row && cd row
npm install      # also fetches world, machines and the part of data that the tests read, and puts them beside this folder
npm run dev      # http://localhost:5173, and on your network for a phone
npm test
npm run build    # the page, in dist/
```

After `npm install SOMETHING`, run `npm run setup`, as npm takes the links to the other repositories away.

| Part | What |
|---|---|
| `index.html`, `src/main.js` | the page and its start screen, which loads first |
| `src/row.js` | the race or training on the water, and its result: loaded with the islands while the start screen is up |
| `src/race/` | rowing, crews, opponents, gigs that row beside you, the cox, the views and the race menu. Where each course comes from: [docs/races.md](docs/races.md) |
| `src/game/` | strokes from a machine, the keyboard or the screen; keeping each row, and taking up one that was cut short; how far along its journeys and its season each rider is; the sound of the water on the hull |
| [world](https://github.com/scilly3d/world) | the islands, sea, sky and boats |
| [machines](https://github.com/scilly3d/machines) | exercise machines, sessions and riders |
| [data](https://github.com/scilly3d/data) | the models and the map, fetched by the page as it runs |
| `parts.json` | the versions of world and machines it is built from |

Every pull request is tested. A merge to main is published. World starts a run when it has a new version: the newest world and machines are tested, noted in `parts.json` and published; one that fails opens an issue here instead.

Profiles, their rows, own sessions and settings are kept in the browser and sent nowhere.

## Licence

The code is under the [MIT licence](LICENSE). Everything that somebody else made is listed in world's [assets.md](https://github.com/scilly3d/world/blob/main/docs/assets.md). Not for navigation.
