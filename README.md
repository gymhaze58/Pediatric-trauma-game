# Pediatric trauma game

Browser game for teaching residents the pediatric primary and secondary survey (ATLS 11th edition, xABCDE). Five cases from a school bus crash.

- `index.html`: sends visitors to `game/`, so GitHub Pages can serve this repository as it is.
- `game/`: the game. Plain HTML, CSS and JavaScript with no build step. Serve the folder (`python3 -m http.server 8765` inside `game/`) and open `index.html`.
- `test/`: automated play-throughs, run against that local server.
- `spec/`: approved case blueprints, and the code, art and difficulty level specs.
- `leaderboard/`: the script behind the shared high scores, and how to set it up. The game looks for it at the address in `game/js/scores-config.js`; with no address there, usernames and high scores are off.
- `tools/`: scripts that install new art.

Each saved version is one commit, with its date in the message. The Blender source files are not here because several are over GitHub's 100 MB file limit.
