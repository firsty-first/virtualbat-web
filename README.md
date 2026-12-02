# VirtualBat web

Demo site for VirtualBat: a 3D hero you can swing with your cursor, a shot book, and a simulated
"Arena" dashboard. No build step; it is plain HTML, CSS and ES modules.

## Run it

ES modules and the bat model need a web server (opening `index.html` from disk won't work):

    python -m http.server 8765

Then open http://localhost:8765.

## Layout

| Path | What it is |
|---|---|
| `index.html` | Page structure and copy |
| `css/styles.css` | Theme tokens, layout, chart styling |
| `js/hero.js` | three.js hero: a simulated 3D match (bowler, batter, fielders, ball) with a different shot each ball and drag-to-orbit |
| `js/world.js` | Low-poly ground, stumps, floodlights and the blocky people used by the hero |
| `js/shots.js` | Shot naming by direction and carry, plus the interactive swing dial |
| `js/dashboard.js` | Arena dashboard; every number is generated in the browser from a seeded sim |
| `assets/cricket_bat.glb` | Copied from the Godot game |
| `vendor/three/` | three.js r170 (MIT), vendored so the page works offline |

## Notes

- Dashboard data is simulated and labelled as such on the page. Wire `makeBall()` in
  `js/dashboard.js` to real session data when there is some.
- The "Request access" button is a placeholder; there is no backend yet.
- Copy deliberately describes the experience only, with nothing about how it works underneath.
