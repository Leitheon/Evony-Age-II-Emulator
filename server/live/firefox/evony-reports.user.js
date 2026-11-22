// ==UserScript==
// @name         Evony battle reports without Flash
// @description  Sends Evony battle report links (battle*.evony.com/default.html?logfile/...) to the Evony live client on this PC.
// @version      1.2
// @match        *://*.evony.com/default.html*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(function(){
  // the live client's report page (change 8081 if you changed its httpPort; 8082 and 8083 below for CC2 and CA7)
  var here = 'http://127.0.0.1:8081';
  // each server's reports in its own copy of the live client (start-cc2.bat runs CC2's on 8082, start-ca7.bat CA7's on 8083)
  var copies = { 'battlecc2.evony.com': 'http://127.0.0.1:8082', 'battleca7.evony.com': 'http://127.0.0.1:8083' };
  var host = location.hostname.toLowerCase();
  var m = /(logfile\/[0-9a-f\/]+\.xml)/i.exec(location.search);
  if (m && /^battle[a-z0-9]*\.evony\.com$/.test(host)) location.replace((copies[host] || here) + '/default.html?' + m[1] + '&host=' + host);
})();
