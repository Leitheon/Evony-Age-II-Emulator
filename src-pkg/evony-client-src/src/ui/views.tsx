// Code for the client's views, by type: every module under src/views registers its view code (viewCode) and
// hand-drawn components (custom) when the game screen starts.
import { custom } from './flex/FlexView';
import { registerBaseWindows } from './windows/baseWindows';

// Loaded one by one, so a view that fails to load (or is half written while someone works on it) is reported in the
// console and the rest of the game still starts. (The build puts them all in one chunk: vite.config.ts.)
const loaders = import.meta.glob('../views/**/*.tsx') as Record<string, () => Promise<{ register?: () => void }>>;
let modules: Array<{ register?: () => void }> = [];
export async function loadViews(){
  const r = await Promise.allSettled(Object.entries(loaders).map(([path, load]) => load().catch(e => { console.error(`view ${path} didn't load:`, e); throw e; })));
  modules = r.flatMap(x => (x.status === 'fulfilled' ? [x.value] : []));
}
let done = false;
export function registerAll(){
  if (done) return; done = true;
  registerBaseWindows();
  // (controls.MyWindow, the window frame, is drawn from its own layout: the skin's MyWindow border with
  // controls/window/cd.png on top; until the skin loads, the fallback MyWindow style draws a plain frame.)
  // MyHRule.updateDisplayList: a 1-pixel line in 0x0B4B7A fading in from the left and out to the right (alphas 0, 1,
  // 0), (height - min(10, height)) / 2 from the top of an HRule (2 high unless set)
  custom.set('view.ui.MyHRule', ({ style }) => (
    <div style={{ position: 'relative', height: 2, ...style, minHeight: 1 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 'max(0px, calc((100% - 10px) / 2))', height: 1, background: 'linear-gradient(90deg, rgba(11,75,122,0), rgb(11,75,122), rgba(11,75,122,0))' }} />
    </div>
  ));
  for (const m of modules){ try { m.register?.(); } catch (e){ console.error('register failed', e); } }
}
