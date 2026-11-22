RoboEvony for your local Evony server
=====================================

This roboevony.exe is the original with these small changes:

1. Server Num field: takes up to 64 characters (was 6), and keeps an address with
   a port such as 127.0.0.1:8080 or localhost:8080 (it used to cut everything
   after the first dot). Names like na53 or na53.evony.com work as before.
2. Server lookup: an address reads config.xml from there instead of from
   <server>.evony.com. A normal server name (NA53, CC2...) still goes to Evony.
3. Port: the bot connects to the port the server's config.xml gives (host:port)
   instead of always 443.

Logging in to your local server
-------------------------------
1. Start your Evony server (start.bat) as usual.
2. In RoboEvony:
     Username: your account name on the local server (the same as in Basilisk)
     Password: its password
     Server:   127.0.0.1:8080
   (8080 is the server's web port, "httpPort" in config.json. If you changed it,
   use yours. "localhost:8080" works too.)
3. Log in. The bot looks up 127.0.0.1:8080/config.xml, which tells it the game
   port (9443), then logs in like the Flash client.

Only one session per lord, as on live: if Basilisk is logged in to the same lord,
logging in with the bot logs the browser out, and the other way round.

AutoEvony2.swf / AutoEvony2.html (the browser version) are unchanged.

Playing on the official server through the live client (battle capture)
-----------------------------------------------------------------------
The live client (evony-live-client, start.bat) can pass the bot on to the official
server and keep every battle report the bot reads, for fitting the battle
calculator (see its README, "Battle capture").
1. Start the live client (start.bat in evony-live-client).
2. In RoboEvony:
     Username / Password: your official account, as always
     Server:   127.0.0.1:8081
   (8081 is the live client's web port. The bot reads config.xml there, which
   sends it to the live client's bot port, 9444, and from there to the official
   server, unchanged.)
3. The captured battles are at http://127.0.0.1:8081/battles.
Keep the live client running while the bots use it: if it stops, the bots can't
reach the game until it's back (or until you set Server back to na62).
Copy this roboevony.exe over the original in the bot's own folder (keep a backup
of the original): Flash files the bot's saved settings under the .exe's location,
so a copy run from another folder would start without them.
