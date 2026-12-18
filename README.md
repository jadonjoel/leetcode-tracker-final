# Loop — LeetCode tracker

Requires Node.js 20 or newer. No packages or API keys needed.

Run `npm start`, then open http://localhost:3000. Enter your LeetCode username.

On Windows, double-click `Open Tracker.cmd` to start the app in the background and open it in your browser. The launcher reuses the running app if it is already available. `start-tracker.ps1 -NoBrowser` starts it without opening a browser, for use at Windows sign-in. Startup errors are recorded in `server-error.log`.

Includes live public solved counts by difficulty, global ranking, submission calendar, recent accepted submissions, contest rating/history, a local following list, and a curated practice queue prioritized by least-practiced topics. Browser storage remembers your username, following list, and manually marked solves.

LeetCode's undocumented GraphQL endpoint can change or reject requests. Errors are shown explicitly; no sample data is presented as real. Private account information, automatic follow-list imports, and full solved history are not available through this public-profile integration. Suggestions exclude only recent public solves and manually marked completions. Activity counts submissions rather than unique solved problems. Opening the app and pressing Refresh request fresh public profiles for you and your Following list. Recent public accepted solves are merged into saved spreadsheet history. A connected private session refreshes submission history for solved and previously saved problems. Attempts on other problems may be absent. Reconnect in Accounts after a server restart or session expiry. The Spreadsheet date selector counts unique accepted problems through the selected IST date from saved history; incomplete history produces incomplete totals. The server binds only to this computer.

To import another account with cookies, open Accounts or Following and use **Import another account's solved history**. Enter their username, LEETCODE_SESSION value, and csrftoken value. The server verifies that the signed-in username matches, uses a separate temporary connection, and clears it after import (or after 30 minutes without requests). Your own private connection stays active. Imported history is merged by account and appears in Following comparisons; interrupted imports keep saved progress and can be retried with fresh cookies. LeetCode may reject the request; the app reports that failure and preserves saved history.
