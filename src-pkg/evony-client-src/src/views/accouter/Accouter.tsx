// Hero gear slots (view.module.accouter), used by the hero windows (HeroProperties, OtherPlayerHero):
//   AccoutContainer  one slot: the gear's picture (or the slot's name), its tooltip (AccouterTooltip: the bonus and
//                    the stars), and a click that opens ControlUI. params: posId, itemBean (an EquipmentBean, or
//                    null for setNull), heroId (setHeroId), showPanle.
//   ControlUI        the slot's menu: wear the Politics / Attack / Intelligence gear (or the mount), take it off.
//                    showControlUI(heroId, posId, attriEnable, takeOffEnable); closeControlUI()
//   OneSetUI         wear a whole set: showOneSetUI(heroId); closeOneSetUI()
// After a change the bus hears ControlUI.EQUIPMENTUPDATE_EVENT ("ControlUI.EquipmentUpdate"), as the hero window did.
import { useEffect, useRef } from 'react';
import { FlexView, type UseHook } from '../../ui/flex/FlexView';
import { bus } from '../../state/store';
import { alertWin } from '../../ui/windows/alert';
import { addPopup } from '../../ui/windows/popups';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { EquipTechEumDefine } from '../../shims/eum';
import { Dyn, mousePos, fitRoot } from '../../shims/buildingsUi';
import { showTooltip, hideTooltip } from '../ui/tooltip';
import { ItemManager } from '../../shims/buildingsData';
import { nested } from '../ui/kit';
import C from '../../data/constants.json';
import type { EquipmentBean } from '../../net/protocol';

const ET = (C as any).EquipmentTech;
export const EQUIPMENTUPDATE_EVENT = (C as any).ControlUI?.EQUIPMENTUPDATE_EVENT ?? 'ControlUI.EquipmentUpdate';
const slotName = (pos: number) => msg(ItemManager.heroPosArray[pos - 1] ?? '');
const POINT = [0.4, 0.75, 1, 1.32, 1.74, 2.3, 3.04, 4.01, 5.29, 6.98, 9.22, 12.17, 16.06, 21.2, 27.98];
// AccouterTooltip.fixNumber
function fixNumber(n: number){ const s = n.toFixed(2); if (s.indexOf('.00') !== -1) return n.toFixed(0); if (s.lastIndexOf('0') === s.length - 1) return n.toFixed(1); return s; }

// ---------- AccoutContainer ----------
const useAccoutContainer: UseHook = (api, params) => {
  const posId = Number(params?.posId ?? 0), b: EquipmentBean | null = params?.itemBean ?? null, heroId = Number(params?.heroId ?? 0);
  const showPanle = params?.showPanle !== false;
  // set itemBean / setNull
  let itemImg: string | null = null, itemClass: string | null = slotName(posId), takeOffEnable = false, attriEnable = false;
  if (b && (b.lv ?? 0) !== 0){
    if ((b.addAttributeType ?? 0) === 0) attriEnable = true;
    else { itemImg = EquipTechEumDefine.getEquipTechEum(`${b.equipmenttech}_${b.lv}`)?.iconURL ?? null; itemClass = null; takeOffEnable = true; attriEnable = true; }
  }
  // openAccoutPanel (the slot's own click)
  if (params?.$self) params.$self.onClick = () => { if (showPanle) showControlUI(heroId, posId, attriEnable, takeOffEnable); };
  useEffect(() => () => hideTooltip('AccouterTooltip'), []);
  return {
    vars: { itemImg, itemClass, showPanle },
    on: {
      // onMouseOverHandle: AccouterTooltip
      __iconFile_mouseOver: () => { if (b) showAccouterTooltip(b); },
      __iconFile_mouseOut: () => hideTooltip('AccouterTooltip'),
    },
  };
};

// AccouterTooltip.itemEums
function showAccouterTooltip(b: EquipmentBean){
  const star = b.euipmenttechStarLv ?? 0;
  const add = star ? POINT[star - 1] : 0;
  let what = b.addAttributeType === ET.POLITICS ? msg('内政') : b.addAttributeType === ET.ATTACK ? msg('勇武') : b.addAttributeType === ET.INTELLIGENCE ? msg('智谋') : '';
  if (b.heroPos === ET.EQUIPMENT_SLOT_MOUNT_L) what = msg('速度');
  const pos = `${slotName(b.heroPos ?? 0)}  (Lv.${b.lv})`;
  const use: UseHook = () => ({ slots: { ui: <Dyn id="ui" children={star ? [{ type: 'mx.controls.Image', props: { source: `fla/dynamic/starLevs.swf@LV${star}` } }] : []} /> } });
  showTooltip({ type: 'view.module.accouter.AccouterTooltip', vars: { pos, effectDesc: '+' + fixNumber((b.addAttribute ?? 0) + add) + ' ' + what, stoneLev: star }, use }, { key: 'AccouterTooltip' });
}

// ---------- a menu at the mouse (ControlUI / OneSetUI: PopUpManager.addPopUp, non-modal) ----------
function Menu({ type, use, close }: { type: string; use: UseHook; close: () => void }){
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { for (const ms of [0, 50, 300]) setTimeout(() => fitRoot(ref.current), ms); }, []);
  return <div ref={ref}><FlexView type={type} use={use} onClose={close} style={{ position: 'relative' }} /></div>;
}
let closeMenu: Record<string, (() => void) | null> = {};
function openMenu(type: string, use: UseHook, dx: number, dy: number){
  closeMenu[type]?.();
  const m = mousePos();
  closeMenu[type] = addPopup(close => <Menu type={type} use={use} close={close} />, { modal: false, key: type, x: m.x + dx, y: m.y + dy });
}
const closeOf = (type: string) => () => { closeMenu[type]?.(); closeMenu[type] = null; };
export const closeControlUI = closeOf('view.module.accouter.ControlUI');
export const closeOneSetUI = closeOf('view.module.accouter.OneSetUI');
const hover = (id: string) => ({ [`${id}.mouseOver`]: (_e: any, api: any) => { if (api.get(id).enabled !== false) api.set(id, { alpha: 1 }); }, [`${id}.mouseOut`]: (_e: any, api: any) => api.set(id, { alpha: 0 }) });
const done = (ok: string | null) => (r: { ok: number; errorMsg?: string }) => {
  if (r.ok === OK){ if (ok) alertWin(msg(ok)); bus.emit(EQUIPMENTUPDATE_EVENT); }
  else alertWin(r.errorMsg ?? '');
};

// ControlUI.show(heroId, posId, attriEnable, takeOffEnable)
export function showControlUI(heroId: number, posId: number, attriEnable: boolean, takeOffEnable: boolean){
  const use: UseHook = () => {
    // clickHandle: wear this slot's gear of a kind (the mount: kind 1)
    const wear = (kind: number) => { cmd('equipment.WearEquipmenttech', { heroid: heroId, Equipmenttechid: '0', AddAttributeType: kind, pos: posId }).then(done(null)); closeControlUI(); };
    return {
      vars: { posId, attriEnable, takeOffEnable },
      on: {
        __politiciansBtn_click: () => wear(ET.POLITICS), __AttackersBtn_click: () => wear(ET.ATTACK), __WisemenBtn_click: () => wear(ET.INTELLIGENCE), __takeOnBtn_click: () => wear(1),
        // accoutDown
        __accoutSellBtn_click: () => { cmd('equipment.TakeOffEquipmenttech', { heroid: heroId, Equipmenttechid: '0', pos: posId }).then(done('卸下成功')); closeControlUI(); },
        ...hover('politiciansBtn'), ...hover('AttackersBtn'), ...hover('WisemenBtn'), ...hover('takeOnBtn'), ...hover('accoutSellBtn'),
      },
    };
  };
  openMenu('view.module.accouter.ControlUI', use, 10, 15);
}

// OneSetUI.show(heroId)
export function showOneSetUI(heroId: number){
  const use: UseHook = () => {
    const wearAll = (kind: number) => { cmd('equipment.WearAllEquipmenttech', { heroid: heroId, AddAttributeType: kind }).then(done(null)); closeOneSetUI(); };
    return {
      on: {
        __politiciansBtn_click: () => wearAll(ET.POLITICS), __AttackersBtn_click: () => wearAll(ET.ATTACK), __WisemenBtn_click: () => wearAll(ET.INTELLIGENCE),
        ...hover('politiciansBtn'), ...hover('AttackersBtn'), ...hover('WisemenBtn'),
      },
    };
  };
  openMenu('view.module.accouter.OneSetUI', use, 5, -75);
}

export function register(){
  nested('view.module.accouter.AccoutContainer', useAccoutContainer);
}
