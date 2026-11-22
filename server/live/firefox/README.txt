Evony battle reports without Flash, in Firefox
==============================================

Firefox won't keep an extension that Mozilla hasn't signed, so the browser-extension folder (for Edge and
Chrome) won't stay installed in it. Two ways that do, both with add-ons from addons.mozilla.org. Either way,
clicking a battle report link in RoboEvony (http://battlena62.evony.com/default.html?logfile/...) then opens the
report in the live client's report page (http://127.0.0.1:8081/default.html?...), a CC2 link
(battlecc2.evony.com) in the CC2 copy's (http://127.0.0.1:8082, start-cc2.bat) and a CA7 link
(battleca7.evony.com) in the CA7 copy's (http://127.0.0.1:8083, start-ca7.bat). Keep the live client running.

A. Violentmonkey and a userscript (Violentmonkey is kept up to date)
   1. Install Violentmonkey: https://addons.mozilla.org/firefox/addon/violentmonkey/
   2. Start the live client (start.bat), then open http://127.0.0.1:8081/evony-reports.user.js in Firefox.
      Violentmonkey shows the script; click Install. (That copy has the live client's own address in it.
      evony-reports.user.js in this folder is the same, for 8081; Tampermonkey takes it as well.)
   The official page starts loading, then the script sends you on: a blink, then the report.

B. Redirector and a rule file (no script at all: the address is changed before Firefox asks for the page)
   1. Install Redirector: https://addons.mozilla.org/firefox/addon/redirector/
      (It hasn't been updated since 2020, but is still signed and listed.)
   2. Click its toolbar button, Edit Redirects, Import, and choose redirector-rule.json from this folder.
      (It has three rules: CC2's, CA7's, then every other server's. If you imported an older file, delete
      its rules before importing this.)
   If you changed the live client's httpPort, change 8081 in the rule (Edit on the rule) to match.

If neither suits you, the report page's "Evony report -> here" bookmark works anywhere: click a report link,
then the bookmark.
