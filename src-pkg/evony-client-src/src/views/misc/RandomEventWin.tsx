// RandomEventWin (the random events: a picture, a story and Accept / Share buttons, from FbData's 200xx entries),
// EventNotice (the star that opens one) and ZoneInfoTooltip (a state's lords, cities and crowding, on the
// create-a-lord map).
//
// Only events 1 and 42 reach a lord who isn't playing through Facebook (showContent skips the others), so the
// sharing, visiting and gift branches (Facebook) are left out.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { cmd, OK } from '../../net/cmd';
import { game } from '../../state/game';
import { createStore, useSelect } from '../../state/store';
import { fbValue } from '../../shims/commonState';
import { openPopup, soGet, soSet, callExport, nested } from '../ui/kit';
import { showTooltip, hideTooltip } from '../ui/tooltip';
import { offSaleOpen } from './AddEmail';
import C from '../../data/constants.json';

const K = C as any;
const TYPES: Record<number, number[]> = {
  1: [1], 2: [1, 2, 3, 4, 5, 6, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 32, 33, 38, 39, 40], 4: [5, 7, 9, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 32, 33, 37, 39],
  5: [6, 8], 6: [8], 7: [41],
};
let close: (() => void) | null = null;
const ev = createStore<{ id: number; img: string; title: string; notice: string; yes: string; no: string; twoButtons: boolean }>({ id: 0, img: '', title: 'EVENT', notice: '', yes: 'Share', no: 'Skip', twoButtons: false });
let shownEvents: Array<{ id?: number }> | null = null;
const events = () => (shownEvents ??= ((game.get().player as any)?.randomEvents ?? []).slice());
const has = (id: number) => events().some(e => e.id === id);

// RandomEventWin.show(type): a second later, an event of that type the lord has
export function showRandomEvent(type: number){
  if (close) return;
  window.setTimeout(() => showTimeOut(type), 1000);
}
function showTimeOut(type: number){
  if (events().length === 0) return;
  if (type === 7) return;   // (Facebook lords only)
  if (type === 8) return showContent(42);
  if (type === 9) return showContent(43);
  if (type === 10) return showContent(44);
  if (type === 11) return;  // (sharing a speed-up: Facebook)
  const list = TYPES[type]; if (!list) return;
  let id = list[Math.floor(Math.random() * 40) % list.length];
  if (!has(id)) id = list.find(has) ?? 0;   // GetValidEventId
  if (!id){ closeRandomEvent(); return; }
  showContent(id);
}
function showContent(id: number){
  if (id === 0 || id === 8) return;
  if (id > 1 && id !== 42) return;   // (the others are Facebook events)
  if (!close){
    if (offSaleOpen) return;
    close = openPopup('view.RandomEventWin', useRandomEventWin);
  }
  const f = fbValue(20000 + id);
  if (!f){ closeRandomEvent(); return; }
  let yes = f.strYesBtnText, no = f.strNoBtnText;
  const two = no.length !== 0;
  if (two && id === 41) no = 'Be selfish';
  ev.set({ id, img: f.img, title: f.title, notice: f.desc, yes, no, twoButtons: two });
  const l = events(), i = l.findIndex(e => e.id === id);
  if (i >= 0) l.splice(i, 1);
}
export function closeRandomEvent(){ close?.(); close = null; }

const useRandomEventWin: UseHook = (api) => {
  const s = useSelect(ev, x => x);
  useEffect(() => { api.set('evtImg', { source: s.img }); api.set('stack', { selectedChild: s.twoButtons ? 'type2' : 'type1' }); }, [s]);
  useEffect(() => () => { close = null; }, []);
  // btnHandle
  const accept = () => {
    const id = s.id;
    if (id === 42){ switchToFuncWindow('VoteWin.open'); closeRandomEvent(); return; }
    cmd('common.setEventDone', { id }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); });
    closeRandomEvent();
    if (id === 1 && (checkOffice() || judgeTime() >= 7)){
      if (soGet('SecurityCodeNotice') == null){ callExport('showSecurityCodeNotice'); soSet('SecurityCodeNotice', 'SecurityCodeNotice'); }
    }
  };
  return {
    vars: { strTitle: s.title, strNoticeText: s.notice, strYesBtnText: s.yes, strNoBtnText: s.no },
    on: { ___RandomEventWin_Button1_click: accept, __YesSubmitBtn_click: accept, __NoSubmitBtn_click: closeRandomEvent, ___RandomEventWin_Button4_click: closeRandomEvent },
  };
};
// UIUtil.judgeTime: days since the lord was created; checkOffice: past the beginner's days, or a Town Hall above 4
const days = () => Math.trunc((Date.now() - Number((game.get().info as any)?.createrTime ?? Date.now()) - game.get().timeDiff) / 86400000);
const judgeTime = days;
function checkOffice(){
  if (days() - (K.CommonConstants?.FRESH_PLAYER_DAY_MAX ?? 7) >= 0) return true;
  return game.get().castles.some(c => (c.buildings ?? []).some(b => b.typeId === K.BuildingConstants.TYPE_TOWN_HALL && (b.level ?? 0) > 4));
}

// ---------- EventNotice ----------
const useEventNotice: UseHook = (api) => {
  const clickStar = () => { api.set('#self', { visible: false }); showRandomEvent(4); };
  return { vars: { ResourceLoader: { getNormalUrl: (u: string) => u } }, on: { __img_click: clickStar, __star_click: clickStar } };
};

// ---------- ZoneInfoTooltip ----------
// ZoneInfoTooltip.getInstance().zoneInfo = bean, then shown near the mouse
export const zoneInfoTooltip = {
  show(zoneInfo: any){ showTooltip({ type: 'view.ZoneInfoTooltip', vars: { zoneInfoBean: zoneInfo ?? {} } }, { key: 'ZoneInfoTooltip' }); },
  hide(){ hideTooltip('ZoneInfoTooltip'); },
};

export function register(){
  nested('view.EventNotice', useEventNotice);
  viewCode.set('view.EventNotice', useEventNotice);
}
