# High scores and comments

Scores and comments are kept in a Google Sheet. `Code.gs` is the script that belongs to that Sheet: the game sends it each finished case and asks it for the high scores.

## Set up (once, about 5 minutes)

1. Open https://sheets.new and name the Sheet.
2. Choose Extensions > Apps Script. Delete what is there, paste all of `Code.gs`, and save.
3. Choose Deploy > New deployment. Click the gear beside "Select type" and pick Web app.
4. Set "Execute as" to Me and "Who has access" to Anyone. Click Deploy.
5. Click Authorize access and pick the account. If Google says it has not verified the app, choose Advanced, then "Go to ... (unsafe)": the app is the script just pasted. It asks for this one Sheet only.
6. Copy the Web app URL, which ends in `/exec`, into `game/js/scores-config.js`.

To change the script later: Deploy > Manage deployments > edit (pencil) > Version: New version. The address stays the same.

## Good to know

- Each finished case is one row. Delete a row to remove a score or a username from the game.
- The Sheet stays private. The script gives out usernames, best scores and times, nothing else.
- Comments from the start screen go to the Comments tab, with no name attached. The game never shows them.
- A username has no password, so two people who type the same one share an entry.
- The address is public and the score comes from the player's browser, so someone determined could send a made-up score.
- An arrest caps the grade at D, so that result counts for at most 69 points here.
- Automated tests use `test/scores.js`, which runs this script against a pretend Sheet and never touches the real one. The other tests turn high scores off.
