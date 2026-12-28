# Pocket Putt

Party mini golf. The 3D course runs on a TV or laptop, and up to 8 people putt from their phones. No install.

1. Open the site on the big screen.
2. Scan the QR code on each phone, or open the same site and type the 4-letter code.
3. The first player to join picks a course and starts.

**Controls:** swipe to aim, pull down and let go to putt. Tap a held power-up to use it, on anyone's turn.

**Rules:** turn-based. Lowest total wins. 12 strokes and 2 minutes of aiming time per player per hole. Going off the course costs one stroke.

## Courses

| Set | Difficulty | Holes |
|---|---|---|
| Meadow | Easy | First Bounce, Dogleg, Over the Hill, Old Windmill, Duck Pond, Bumper Garden |
| Desert Canyon | Medium | Canyon Leap, Sandbar, Twin Mills, The Mesa, Portal Ruins, Scorpion Tail |
| Volcano | Hard | Lava Walk, Crusher Alley, Double Jump, The Spiral, Obsidian Maze, Caldera |

Holes are ASCII maps in `js/levels.js`. Power-ups are listed in `js/powers.js`, with their effects in `js/game.js`.

## How it works

Static files only, with no build step. Phones connect straight to the big screen over WebRTC. The free PeerJS service only introduces them. Run it locally with `python3 -m http.server`.

Uses three.js, PeerJS and qrcode-generator (MIT), and the Lilita One and Rubik fonts (OFL).
