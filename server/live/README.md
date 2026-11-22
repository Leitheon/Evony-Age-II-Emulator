# Evony live client

The new JavaScript client (the one at `/play` in the local server) playing on an official Evony server. Nothing
is played on your PC: this is the local server's web side in live mode. It serves the client, reads the game's
data, text and art from your copy of `EvonyClient1921.swf` and the art cache, and passes the client's game
connection to the official server. What the official server receives is what the Flash client would have sent:
the same commands with the same fields, starting with client version `091103_11`, in the same AMF3 format.

## Running it

1. Install Node.js (the LTS version) if you haven't.
2. Copy `EvonyClient1921.swf` into the `client` folder.
3. Optional: copy the `cache` folder from your local server, so the art you already have shows straight away.
4. Run `start.bat`, then open http://127.0.0.1:8081/play in any browser and log in with your official account.

It uses port 8081, so it can run at the same time as the local server (8080).

## Playing on CC2, CA7 (or another official server)

`start-cc2.bat` and `start-ca7.bat` run more copies, on CC2 and CA7, each with its own settings (`config-cc2.json`,
`config-ca7.json`), so NA62, CC2 and CA7 run at the same time from this one folder:

| | NA62 (`start.bat`) | CC2 (`start-cc2.bat`) | CA7 (`start-ca7.bat`) |
|---|---|---|---|
| The new client | http://127.0.0.1:8081/play | http://127.0.0.1:8082/play | http://127.0.0.1:8083/play |
| RoboEvony's Server | `127.0.0.1:8081` | `127.0.0.1:8082` | `127.0.0.1:8083` |
| Bot port | 9444 | 9445 | 9446 |
| Recordings and battles | `data` (files `na62_<date>_<hour>.jsonl.gz`) | `data-cc2` (`cc2_...`) | `data-ca7` (`ca7_...`) |
| Recordings page | http://127.0.0.1:8081/recordings | http://127.0.0.1:8082/recordings | http://127.0.0.1:8083/recordings |

Each server's address is looked up from its config.xml (http://cc2.evony.com/config.xml) when it starts. If that
can't be had, NA62's and CC2's copies use `live.host` (216.66.17.168, where a bot meaning NA62 once found itself on
CC2); CA7's has no `live.host` and `live.lookupRequired` on, so it connects nothing until it has CA7's address (it
tries again when something connects, every 30 seconds at most), rather than putting 50 bots on another server.
Check the window's first lines name the right server.
Battle reports are expected at `battle<server>.evony.com` (`live.reportHost`, by the pattern of NA62's).
For another server, copy `config-ca7.json` and `start-ca7.bat`, and change `live.server`, the two ports, `dataDir` and
the file name in the `.bat`. Each server has its own 15 direct connections; proxies go in that server's own
settings file.

Report links open in their own server's copy: battlecc2.evony.com in http://127.0.0.1:8082, battleca7.evony.com in
http://127.0.0.1:8083 (the browser extension 1.2, the Redirector rules and the userscript), every other server's in
8081. So have that copy running when you click one; the report is kept with that server's battles.

The bot port says in the window how each bot's login went: "Bot logged in on CA7: lord Name, 1 city (12 bots in
now)", "A bot's account has no lord on CA7 yet", or why it was refused, with lord names only (never the account).

In the RoboEvony auto-login kit, a 5th column in `accounts.txt` sets one account's server, e.g.
`Acct28,someone,password,,127.0.0.1:8082` (the 4th, the Security Code, left empty). The CA7 kit
(roboevony-autologin-ca7.zip) sets up 50 accounts on CA7 and fills in their Journal tabs: see its README.

## Settings (config.json)

| Setting | Default | What it does |
|---|---|---|
| `live.server` | `na62` | Which official server. Its address is looked up when this program starts, from `http://na62.evony.com/config.xml`, the way RoboEvony finds it; nothing connects to the official server until that answer is in. The servers are told apart only by their address, so the wrong one puts you on another server (CC2) with the same login. |
| `live.host`, `live.port` | `216.66.17.168`, `443` | The official server's game socket, used only when `live.server` is empty or its address can't be looked up (the window says so). |
| `live.lookupRequired` | `false` (`true` for CA7) | `true`: if the address can't be looked up, connect nothing (and look again when something connects) instead of using `live.host`. |
| `live.name` | `Official server` | The server name the client shows. |
| `live.passwordAsTyped` | `true` | Send the password as you type it, as the Flash client did when the official site started it (`pt=1`; that is what your live captures showed). Set `false` to send it as SHA-1, as the Flash client's own login box did, if the official server turns the login down. |
| `live.logMessages` | `false` | `true` writes every message both ways to `data/server.log` (cut short), for working out problems. Your account name and password are never written. |
| `live.reportHost` | `battle<server>.evony.com` | Where battle reports are fetched from when a link doesn't say (`battlena62.evony.com` for NA62). |
| `live.botPort` | `9444` | The port RoboEvony is handed on through (see Battle capture). |
| (bot cities) | | Each bot account's town ids, kept as its bots log in, in `data/bot-cities.json` and at http://127.0.0.1:8081/bot-cities.json, for the auto-login kit's fill-bot-scripts. An account is known only by a hash of its name. |
| `live.captureBattles` | `true` | Keep the battle reports that come through in `data/battles.jsonl`. |
| `live.record.enabled` | `true` | Record every message to and from the official server (see Recording). |
| `live.record.maxMBPerDay` | `4096` (`20480` for CA7) | Stop recording for the rest of the day (UTC) after this much (before gzip). About a dozen bots on CC2 came to about 4 GB a day (about 250 MB gzipped), so CA7's 50 have more room. |
| `live.record.skip` | chat and mail | Messages never recorded. The default leaves out world, alliance, channel and private chat and reading and sending mail; `[]` records them too. |
| `live.upstream.direct` | `15` | Connections to the official server straight from this PC before the proxies are used (it takes 15 from one address). |
| `live.upstream.proxies` | none | SOCKS5 proxies for the connections after that: `{ "host", "port", "user", "pass", "max" }` each (see More than 15 accounts). |
| `httpPort` | `8081` | The web port. |

## Battle report links

The official report links (`battlena62.evony.com/default.html?logfile/...`) open a Flash page. Change only the host
to `127.0.0.1:8081` and the report shows here in any browser:
`http://127.0.0.1:8081/default.html?logfile/...`. In the game, clicking the link under a report does that for you.
The report page also has **Copy official link**, a box to paste another link, and an **Evony report ⇢ here** link
to drag to your bookmarks bar: click it on an official report page and the report opens here. Reports are fetched
from the official report host once (`live.reportHost`, or the link's own host) and kept in `cache/logfile`.
Reports are drawn the way the official viewer, WarReport.swf, drew them: it is fetched once from download1.evony.com
(or put your copy in the `client` folder). Without it they show in the game's own report view.

### Clicking report links in RoboEvony

RoboEvony opens report links in your default browser, at the official address, which needs Flash. The
`browser-extension` folder is a tiny extension for Edge or Chrome that sends those addresses here instead, so a
click in the bot shows the report in your browser. Install it once (edge://extensions, turn on Developer mode,
Load unpacked, choose the folder); see `browser-extension/README.txt`. Keep this client running while you use it.
For Firefox, which won't keep unsigned extensions, see `firefox/README.txt`: a userscript for Violentmonkey (open
http://127.0.0.1:8081/evony-reports.user.js to install it) or a rule file for the Redirector add-on.

## Battle capture (for fitting the battle calculator)

Every battle report that comes through this program is kept in `data/battles.jsonl`, with what the official server
had told that connection about its own side. Open **http://127.0.0.1:8081/battles** to see them, view each report,
and download the file. Three ways in:

- **RoboEvony** (the most battles): run the bots through this program. Use the patched `roboevony.exe` from
  `roboevony-local.zip` (copy it over the original in the bot's own folder, after backing that up, so the bot keeps
  its settings; it still logs in to `na62` as before when you type that). In each bot's login screen set
  **Server** to `127.0.0.1:8081` instead of `na62`. The bot reads its config from here, which sends it to the bot
  port (`live.botPort`, 9444), and this program passes it to the official server byte for byte. Nothing the bot
  sends is changed; the recorder reads it as it goes by (its login is never written). Turn the bot's own proxy
  **off** when its Server is this program: the bot would ask the proxy for 127.0.0.1, which can't work. Past 15
  bots, this program uses the proxy for them (More than 15 accounts).
- **The new client**: battle and scouting reports you open (or that the Reports window lists) are kept.
- **Report links**: a report opened from a link (and the ones already in `cache/logfile`) is kept, but with the
  report only: nobody's hero or research is known from a link.

What is kept with each report: for your attack, the hero as he marched (attack, intelligence, leadership,
equipment, buffs), your research levels and stars, your and the city's buffs, the troops sent and the target's
type and level on the map; for a defence, the city's heroes, research, buffs and Walls. The report itself has both
sides' troops, losses and the rounds. No account name, password or e-mail address is kept.

Send `data/battles.jsonl` to fit the battle engine against the live game. To start a fresh file, stop this
program and rename or delete it. `live.captureBattles: false` turns the capture off; `live.botPort` changes the
port (the bot finds it through config.xml, so you never type it).

## Recording (for fitting the engine)

Everything RoboEvony, the new client and Ruffle exchange with the official server through this program is recorded,
both ways, in `data/recordings`: what you or the bot asked and what the official server answered, decoded, one JSON
line a message, one file an hour (UTC; finished hours are gzipped), named after the server (`na62_2026-11-17_15.jsonl.gz`). Build and training times, costs, research,
policies, colonies, quests, items, rewards, map and battles: whatever the live game did, the engine can be fitted to
it. Open **http://127.0.0.1:8081/recordings** for the connections (each with its lord), the most frequent messages,
and the files to download. Send the files over (the `.gz` ones as they are).

Never written: your login and anything to do with registering, the Security Code, passwords or e-mail (written
without their data), and any field named like a password, account name, user name, e-mail or session key, at any
depth; anything that looks like an e-mail address is blanked. Chat and mail aren't recorded (`live.record.skip`).
Each lord's name is written once a connection logs in, so the files can be told apart.

My guess for a day of 27 bots is a few hundred megabytes gzipped (the page shows the real figure);
`live.record.maxMBPerDay` caps it, and
`live.record.enabled: false` turns it off. Delete old files whenever you like.

## More than 15 accounts (proxies)

The official server takes 15 connections from one address. RoboEvony accounts going through this program all come
from this PC, so the 16th onwards go through a SOCKS5 proxy instead (Private Internet Access's works): the first
`live.upstream.direct` straight from this PC, then each proxy in turn up to its `max`. In `config.json`:

```json
"upstream": {
  "direct": 15,
  "proxies": [
    { "host": "proxy-nl.privateinternetaccess.com", "port": 1080, "user": "your SOCKS user name", "pass": "your SOCKS password", "max": 15 }
  ]
}
```

(inside `"live": { ... }`). PIA's SOCKS user name and password are the ones from its control panel, not your PIA
login; they sit in `config.json` in plain text, so keep that file to yourself. They go to the proxy and nowhere
else and are never written to the log. The new client and Ruffle count towards the 15 too, and so does any bot not
going through this program. **http://127.0.0.1:8081/recordings** shows how many connections are direct and how
many go through each proxy.

Each server counts on its own, and per address: a proxy whose connections all come out of one address takes 15
on that server, however many entries name it. CA7's 50 bots (`config-ca7.json`) need 35 past the direct 15, so at
least three proxy addresses there; with one, 30 bots is the most.

## What's different from the local server

- The official server's rules apply: troops arrive at the end of a batch, battles are the live game's, and so on.
  The local server's changes to the game don't carry over.
- Everything that is only in the client works: Cancel All and Next Barracks in the Barracks (Cancel All sends
  the original cancel for each batch), the wider Statistics columns, the bigger windows.
- Coins are bought on the official site. Registering an account works only with `passwordAsTyped` on (as the
  Flash client); otherwise make the account on the official site.
- The client has only been tested against the local server playing the official server's part (the same game
  socket and messages). If a window misbehaves on the official server, turn on `logMessages`, do it again and
  send the end of `data/server.log`.

Your password goes to the official server and nowhere else. Like the Flash client, the game connection isn't
encrypted, so use it on your own PC.
