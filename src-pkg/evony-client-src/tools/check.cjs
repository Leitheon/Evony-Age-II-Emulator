// Dev tool: drive the new client in a headless browser.
//   node tools/check.cjs <client url> <out.png> '<steps json>'
// The client url is a running Vite dev server (http://127.0.0.1:<VITE_PORT>/play/) or a built server (/play/).
// Steps (in order): {"login":"Name"} logs in (password "pw"), {"js":"code"} evaluates in the page and prints the
// result, {"click":"[data-v=btnUpgrade]"} clicks, {"fill":"selector","value":"x"}, {"press":"Enter"},
// {"wait":ms}, {"texts":"regex"} prints id=text for every component whose data-v id matches.
// Console errors from the page are printed at the end (art 404s are left out: there's no art cache here).
const { chromium } = require('playwright');   // (the workspace's Playwright, found through NODE_PATH)

(async () => {

const [url, out = 'check.png', stepsJson = '[]'] = process.argv.slice(2);
const steps = JSON.parse(stepsJson);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const logs = [];
p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
p.on('pageerror', e => logs.push('PAGE ERROR ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
await p.goto(url);
await p.waitForFunction(() => !document.querySelector('.loading'), null, { timeout: 30000 }).catch(() => {});
for (const s of steps){
  try {
    if (s.login){
      await p.fill('[data-v=user_txt]', s.login); await p.fill('[data-v=pass_txt]', s.password ?? 'pw'); await p.keyboard.press('Enter');
      await p.waitForFunction(() => window.__evony?.game.get().player, null, { timeout: 15000 });
      await p.waitForTimeout(800);
    }
    if (s.js !== undefined){ const r = await p.evaluate(s.js); console.log('js:', typeof r === 'string' ? r : JSON.stringify(r)?.slice(0, 4000)); }
    if (s.click) await p.click(s.click, { timeout: 5000 });
    if (s.fill) await p.fill(s.fill, s.value ?? '');
    if (s.press) await p.keyboard.press(s.press);
    if (s.wait) await p.waitForTimeout(s.wait);
    if (s.texts){
      const r = await p.evaluate(re => [...document.querySelectorAll('[data-v]')].filter(e => new RegExp(re).test(e.dataset.v) && e.offsetParent !== null)
        .map(e => `${e.dataset.v}=${(e.value ?? e.textContent).trim().slice(0, 80)}`), s.texts);
      console.log('texts:\n  ' + r.join('\n  '));
    }
  } catch (e){ console.log(`step ${JSON.stringify(s)} failed: ${e.message.split('\n')[0]}`); }
}
await p.screenshot({ path: out });
const shown = logs.filter(l => !/404|Failed to load resource|art fla\/|art images\//.test(l));
if (shown.length) console.log('console:\n' + shown.slice(0, 40).join('\n'));
await b.close();
})();
