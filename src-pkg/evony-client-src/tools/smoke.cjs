// Dev tool: log in, open every window AllWindows knows and every building window, and print the console errors
// each one causes (a quick check that nothing fails to load or throws).
//   node tools/smoke.cjs <client url> [lord name] [out dir for screenshots]
const { chromium } = require('playwright');
(async () => {
  const [url, name = 'SmokeTest', out = ''] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  let errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text().split('\n')[0].slice(0, 300)); });
  p.on('pageerror', e => errs.push('PAGE ERROR ' + e.message.slice(0, 300)));
  await p.goto(url);
  await p.waitForFunction(() => !document.querySelector('.loading'), null, { timeout: 60000 }).catch(() => {});
  await p.fill('[data-v=user_txt]', name); await p.fill('[data-v=pass_txt]', 'pw'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => window.__evony?.game.get().player, null, { timeout: 30000 });
  await p.waitForTimeout(4000);
  const flush = label => { const e = [...new Set(errs)].filter(x => !/Failed to load resource|404/.test(x)); console.log(`${e.length ? 'ERR ' : 'ok  '} ${label}${e.length ? '\n      ' + e.join('\n      ') : ''}`); errs = []; };
  flush('login');
  const events = await p.evaluate(() => window.__evony.windowEvents());
  for (const ev of events){
    if (ev === 'BuildingInfoWin.open') continue;
    await p.evaluate(e => { window.__evony.closeAll(); window.__evony.switchToFuncWindow(e, e.startsWith('NewInnerBuilding') || e.startsWith('NewOutsideBuilding') ? { positionId: e.startsWith('NewInner') ? 5 : 1010 } : null); }, ev);
    await p.waitForTimeout(3500);
    flush(ev);
    if (out) await p.screenshot({ path: `${out}/${ev.replace(/\W+/g, '_')}.png` });
  }
  const types = await p.evaluate(() => (window.__evony.castle().buildings ?? []).map(b => b.typeId));
  for (const t of [...new Set(types)]){
    await p.evaluate(t => { window.__evony.closeAll(); window.__evony.building(t); }, t);
    await p.waitForTimeout(3500);
    flush('building ' + t);
    if (out) await p.screenshot({ path: `${out}/building_${t}.png` });
  }
  for (const v of ['city', 'map', 'town']){ await p.evaluate(v => { window.__evony.closeAll(); window.__evony.ui.set({ view: v }); }, v); await p.waitForTimeout(4000); flush('view ' + v); }
  await b.close();
})();
