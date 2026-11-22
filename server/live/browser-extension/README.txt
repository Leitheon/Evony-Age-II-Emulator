Evony battle reports without Flash: a browser extension
=======================================================

RoboEvony (and the game) give battle report links like
  http://battlena62.evony.com/default.html?logfile/20261104/65/46/....xml
which open a Flash page. With this extension, Edge or Chrome sends any such link to the Evony live client on
this PC instead (http://127.0.0.1:8081/default.html?logfile/...), which draws the report the way the official
viewer did. Click a report link in the bot and it opens in your browser. CC2's links
(battlecc2.evony.com) go to the CC2 copy instead (start-cc2.bat, http://127.0.0.1:8082), and CA7's
(battleca7.evony.com) to the CA7 copy (start-ca7.bat, http://127.0.0.1:8083), which keep them with that
server's battles; have that copy running too when you click them.

It is one redirect rule (rules.json) and nothing else: no scripts, it reads no pages. It only acts on
battle*.evony.com/default.html?logfile/... addresses.

Installing it (once)
--------------------
Edge:   1. Open edge://extensions
        2. Turn on "Developer mode" (bottom of the left-hand panel).
        3. Click "Load unpacked" and choose this browser-extension folder.
Chrome: the same at chrome://extensions ("Developer mode" is at the top right).

Leave the folder where it is: the browser keeps using it from there. Edge may sometimes ask whether to keep
developer-mode extensions turned on; keep it on.

Using it
--------
Have the live client running (start.bat), then click report links as usual. If the browser says it can't reach
127.0.0.1, the live client isn't running.

If you changed the live client's httpPort in config.json (or config-cc2.json, config-ca7.json), change 8081
(or 8082, 8083) in rules.json to match and click the extension's reload button on the extensions page.

Updating it: copy the new browser-extension folder over the old one and click the extension's reload button on
the extensions page (version 1.1 sends CC2's links to 8082; 1.2 CA7's to 8083 as well).

Firefox can't load this without Mozilla signing it. There, use the "Evony report -> here" bookmark from the
report page instead: click a link, then click the bookmark.
