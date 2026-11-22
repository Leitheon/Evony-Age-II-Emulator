// Helpers the main screen's frames share: the server's wall clock (Context.serverHours...), UIUtil.checkOffice /
// judgeTime, the launch config (config2.xml: the server's name, the A/B-test flag), and views drawn at their own
// size (Flex measured a nested view from its own width/height when the parent's layout gave none).
import { custom, FlexView, type UseHook, type CustomProps } from '../../ui/flex/FlexView';
import { createStore, useSelect } from '../../state/store';
import { game, serverNow } from '../../state/game';
import { fireOf } from '../ui/kit';
import C from '../../data/constants.json';

const K = C as any;
export const BC = K.BuildingConstants, CM = K.CommonConstants, TF = K.TFConstants, HC = K.HeroConstants, PB = K.PLayerBuffConstants;
export const COL = K.ColonyConstants, ARMY = K.ArmyConstants, OBJ = K.ObjConstants, EC = K.ErrorCode;

// ---------- the server's clock ----------
// Context.timerHandler: the server's local date and time = player.currentDateTime ("2026.10.28 04.25.07", the
// server's wall clock at login) plus the time since. As a Date whose local fields are the server's.
export function serverWall(now = serverNow()){
  const p = game.get().player;
  const m = /^(\d+)\.(\d+)\.(\d+) (\d+)\.(\d+)\.(\d+)/.exec(p?.currentDateTime ?? '');
  const at = p?.currentTime ?? now;
  const base = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).valueOf() : at;
  return new Date(now + (base - at));
}
// UIUtil.judgeTime: whole days since the lord was created.
export function judgeTime(){
  const created = Number(game.get().info?.createrTime ?? 0);
  return Math.trunc((Date.now() - created + game.get().timeDiff) / 1000 / 3600 / 24);
}
// UIUtil.judgeTimeBeginner: the same from the server's clock to the minute.
export function judgeTimeBeginner(){
  const d = serverWall(); d.setSeconds(0, 0);
  const created = Number(game.get().info?.createrTime ?? 0);
  return Math.trunc((d.valueOf() - created + game.get().timeDiff) / 1000 / 3600 / 24);
}
// UIUtil.checkOffice: past the beginner's week, or a Town Hall above level 4 in any city.
export function checkOffice(){
  if (judgeTimeBeginner() - (CM.FRESH_PLAYER_DAY_MAX ?? 7) >= 0) return true;
  return game.get().castles.some(c => (c.buildings ?? []).some(b => b.typeId === BC.TYPE_TOWN_HALL && (b.level ?? 0) > 4));
}

// ---------- config2.xml (the launch page's settings: GameConfig) ----------
export interface LaunchConfig { serverAlias: string; serverID: string; abTestFlag: string; multiLanguage: boolean }
const launch = createStore<LaunchConfig>({ serverAlias: '', serverID: '', abTestFlag: 'true', multiLanguage: false });
let asked = false;
export function loadLaunchConfig(){
  if (asked) return; asked = true;
  fetch(new URL('/config2.xml', location.href)).then(r => (r.ok ? r.text() : '')).then(t => {
    const doc = new DOMParser().parseFromString(t, 'text/xml');
    const v = (k: string) => doc.getElementsByTagName(k)[0]?.textContent ?? '';
    launch.set({ serverAlias: v('serverAlias'), serverID: v('serverID'), abTestFlag: v('AbTestFlag') || 'true', multiLanguage: v('MultiLanguage') === 'true' });
  }).catch(() => {});
}
export function useLaunchConfig(){ loadLaunchConfig(); return useSelect(launch, s => s); }
export const launchConfig = () => launch.get();

// ---------- views at their own size ----------
// A view placed in another's layout without a size (MainWin's castleInfoFrame, a HeroIconFile in a VBox): Flex
// sized it from its own width/height; here the view's code gets drawn in a box that size.
export function sizedView(type: string, w: number | undefined, h: number | undefined, use?: UseHook){
  custom.set(type, (cp: CustomProps) => {
    const s = cp.style;
    const fire = fireOf(cp.node, cp.ctx);
    return <FlexView type={type} use={use} node={cp.node} params={{ ...cp.props, $fire: fire }} style={{ ...s, width: s.width ?? w, height: s.height ?? h }} />;
  });
}

// ---------- windows other tasks port ----------
// Another task's window by the function it exports for opening it (showStageChangeWin...), when it's there; else
// the window's layout as a popup with the AS properties as params.
const allViews = import.meta.glob('../**/*.tsx');
export async function openOther(names: string[], type: string, args: unknown[] = [], params?: Record<string, unknown>){
  for (const [path, load] of Object.entries(allViews)){
    if (path.startsWith('./') || path.includes('/frames/')) continue;
    let m: any; try { m = await load(); } catch { continue; }
    for (const n of names) if (typeof m[n] === 'function') return m[n](...args);
  }
  const { openPopup } = await import('../ui/kit');
  openPopup(type, undefined, { params });
}
