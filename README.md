# Pocket Putt

Party mini golf. The 3D course runs on a TV or laptop, and up to 12 people putt from their phones. No install.

1. Open the site on the big screen.
2. Scan the QR code on each phone, or open the same site and type the 4-letter code.
3. The first player to join picks a course and starts.

**Controls:** pull back anywhere on the pad like a slingshot. The direction aims, the length sets the power, and letting go putts. Tap a held power-up to use it, on anyone's turn.

**Rules:** turn-based, and the most points wins. Each player gets 12 strokes and 30 seconds to aim each stroke. Running out of time costs a stroke and the turn. Going off the course on your own shot costs one stroke; being knocked off by someone else costs nothing.

| Finish | Points | | Trouble | Points |
|---|---|---|---|---|
| Hole in one | 500 | | Your bomb or tornado hits a rival | 50 each |
| Eagle | 400 | | Your attack sends a rival off the course | 100 in total |
| Birdie | 300 | | A rival runs out of time after your COUNTDOWN | 50 |
| Par | 200 | | | |
| Bogey | 150 | | | |
| Double bogey | 100 | | Your ball bumps a rival's ball | 10 |
| Anything else that goes in | 50 | | | |

Values are in `POINTS` in `js/game.js`. Rivals can't see which power-ups you hold. Characters are drawn in `js/animals.js`.

## Connection

Phones keep two routes open: a direct WebRTC link, and an encrypted relay through public MQTT servers (HiveMQ, then EMQX). The game uses the direct link while it answers and switches without dropping anyone. Shots and other button presses are resent until the TV confirms them. The code is in `js/net.js` and `js/mqtt.js`.

To test a network, open the game on one screen and `test/net.html?n=12&secs=60#CODE` on another.

## Courses

| Set | Difficulty | Holes |
|---|---|---|
| Meadow | Easy | First Bounce, Dogleg, Over the Hill, Old Windmill, Duck Pond, Bumper Garden |
| Desert Canyon | Medium | Canyon Leap, Sandbar, Twin Mills, The Mesa, Portal Ruins, Scorpion Tail |
| Volcano | Hard | Lava Walk, Crusher Alley, Double Jump, The Spiral, Obsidian Maze, Caldera |
| Orbital Works | Expert | The Overpass, Drop Shaft, Launch Bay, Grand Junction, Tightrope, Event Horizon |

Holes are ASCII maps in `js/levels.js`, with an optional second map for a stacked floor. Portals are fixed gates on the course edges. They work both ways, open only at the front, and carry speed and angle through. Power-ups are listed in `js/powers.js`, with their effects in `js/game.js`.

## Models and lighting

The key pieces are hard-surface models made in Blender by `models/build.py` (boolean cuts, chamfers, weighted normals, baked ambient occlusion), exported to `models/kit.glb`. Rebuild with `pip install bpy && python3 models/build.py`, for example after adding a crusher or spinner in a new size. The game uses physically based materials, HDR lights and ACES filmic tone mapping.

## Tests

`node test/match.mjs` simulates full tournaments, `node test/bot.mjs` plays every hole, and `node test/portals.mjs` checks the maps and shows what each portal does to the route.

## How it works

Static files only, with no build step. Phones connect straight to the big screen over WebRTC. The free PeerJS service only introduces them. Run it locally with `python3 -m http.server`.

Uses three.js, PeerJS and qrcode-generator (MIT), and the Lilita One and Gochi Hand fonts (OFL).
