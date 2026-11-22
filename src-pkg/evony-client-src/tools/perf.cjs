// Dev tool: how much work the new client does for a busy lord (tools/perf10.cjs). Logs in, then for each phase
// reads Chrome's own counters (CDP Performance.getMetrics) over the same stretch of time and prints the cost per
// second: script, layout and style time, the main thread's total busy time, and how often and how long the city /
// map canvas was drawn.
//   node tools/perf.cjs <client url> [lord] [seconds per phase]
const { chromium } = require('playwright');
(async () => {
  const [url, name = 'Busy', secs = '30'] = process.argv.slice(2);
  const T = Number(secs) * 1000;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
  const cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable', { timeDomain: 'timeTicks' });
  let msgs = 0; p.on('websocket', ws => ws.on('framereceived', () => msgs++));
  await p.goto(url);
  await p.waitForFunction(() => !document.querySelector('.loading'), null, { timeout: 90000 }).catch(() => {});
  await p.fill('[data-v=user_txt]', name); await p.fill('[data-v=pass_txt]', 'pw'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => window.__evony?.game.get().player, null, { timeout: 60000 });
  console.log('cities:', await p.evaluate(() => window.__evony.game.get().castles.length));
  await p.waitForTimeout(25000);   // art and scenes loading
  // count and time the canvas draws
  await p.evaluate(async () => {
    const f = await window.__evony.world(); const w = window; w.__draws = 0; w.__drawMs = 0;
    const r = f.app.renderer, o = r.render.bind(r);
    r.render = (...a) => { const t = performance.now(); o(...a); w.__drawMs += performance.now() - t; w.__draws++; };
  });
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const phase = async (label, setup, during) => {
    await p.evaluate(setup ?? (() => {})); await p.waitForTimeout(5000);
    const a = await metrics(), d0 = await p.evaluate(() => [window.__draws, window.__drawMs]), m0 = msgs;
    const stop = Date.now() + T; while (Date.now() < stop){ if (during) await p.evaluate(during); await p.waitForTimeout(during ? 2000 : 1000); }
    const z = await metrics(), d1 = await p.evaluate(() => [window.__draws, window.__drawMs]);
    const s = (z.Timestamp - a.Timestamp), per = k => ((z[k] - a[k]) / s * 1000).toFixed(1).padStart(6);
    console.log(`${label.padEnd(34)} script ${per('ScriptDuration')} ms/s  layout ${per('LayoutDuration')}  style ${per('RecalcStyleDuration')}  busy ${per('TaskDuration')}  | draws ${((d1[0] - d0[0]) / s).toFixed(1).padStart(5)}/s at ${((d1[1] - d0[1]) / Math.max(1, d1[0] - d0[0])).toFixed(1)} ms  | msgs ${((msgs - m0) / s).toFixed(1)}/s  heap ${(z.JSHeapUsedSize / 1e6).toFixed(0)} MB  nodes ${z.Nodes}`);
  };
  await phase('town, no windows', () => { window.__evony.closeAll(); window.__evony.ui.set({ view: 'town' }); });
  await phase('city (fields), no windows', () => { window.__evony.ui.set({ view: 'city' }); });
  await phase('world map, no windows', () => { window.__evony.ui.set({ view: 'map' }); });
  await phase('town + barracks window', () => { window.__evony.ui.set({ view: 'town' }); window.__evony.building(2); });
  await phase('town + rally spot (armies)', () => { window.__evony.closeAll(); window.__evony.building(29); });
  await phase('switching city every 2 s', () => window.__evony.closeAll(), () => { const g = window.__evony.game.get(), i = g.castles.findIndex(c => c.id === g.curCastleId); window.__evony.setCurCastle(g.castles[(i + 1) % g.castles.length].id); });
  console.log(errs.length ? 'page errors:\n  ' + [...new Set(errs)].join('\n  ') : 'no page errors');
  await b.close();
})();
