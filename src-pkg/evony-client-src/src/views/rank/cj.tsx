// cj.as: the Achievements window (a MinePopupManager popup with its own title bar): the categories on the left;
// a category's achievements on the right (cj_inlineComponent1), or, for the Summary, the achievement buffs
// (view.ui.AccomplishBuffItem, built from the client's cj_xmlClass) whose level pictures jump to the achievement
// that gives that level (BuffLinkToCj).
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlexView, viewCode, type UseHook } from '../../ui/flex/FlexView';
import { addPopup, removeByKey } from '../../ui/windows/popups';
import { data } from '../../data/client';
import { game, curCastle } from '../../state/game';
import { useSelect, bus } from '../../state/store';
import { send, useNet, useOuter, int, MINE } from '../../shims/allianceUtil';
import { winTitle } from './PrestigeRank';

const CJ = 'view.module.rank.cj', W = 819, H = 505, ROW_H = 100;

// cj.show(): a MinePopupManager popup, modal, centred; refresh() each time
export function showCj(){
  addPopup(close => (
    <div style={{ position: 'relative', width: W, height: H }}>
      <FlexView type={CJ} use={useCj} onClose={close} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H }} />
      <FlexView type="view.ui.WinTitle" use={winTitle('成就', () => removeByKey(MINE))} style={{ position: 'absolute', left: 0, top: 0, width: W, height: 169 }} />
    </div>
  ), { modal: true, key: MINE });
}
// cj.instance.refresh() (MainWin, when an achievement is completed)
export function refreshCj(){ bus.emit('cj.refresh'); }

// the achievement buffs: cj_xmlClass (the same XML as cj_inlineComponent1_BuffxmlClass)
interface BuffDef { id: string; maxLev: string; desc: string; per: string; tooltip: string; img: string; name: string; point: string }
let defs: BuffDef[] | null = null;
export function buffDefs(): BuffDef[] {
  if (defs) return defs;
  const root = data().buff;
  defs = root ? Array.from(root.children).map(e => ({ id: e.getAttribute('id') ?? '', maxLev: e.getAttribute('maxLev') ?? '', desc: e.getAttribute('desc') ?? '', per: e.getAttribute('per') ?? '',
    tooltip: e.getAttribute('tooltip') ?? '', img: e.getAttribute('img') ?? '', name: e.getAttribute('name') ?? '', point: e.getAttribute('point') ?? '' })) : [];
  return defs;
}

const useCj: UseHook = (api) => {
  const [questTypeArray, setTypes] = useState<any[]>([]);
  const [questList, setQuestList] = useState<any[] | null>(null);
  const [effortTypeId, setEffortTypeId] = useState(0);
  const [buffs, setBuffs] = useState<Array<BuffDef & { curLev: string }> | null>(null);
  const st = useRef({ allEffortType: [] as any[], isBuffLink: false, detailsBuffName: '', sendMax: 0, callTimes: 1, curSelectQuestTypeIndex: 0, isFirstLogin: true, scrollIndex: 0, isScroll: false, effortTypeId: 0 }).current;
  const playerBuffs = useSelect(game, s => s.buffs);

  const refresh = () => send('quest.getEffortList', { castleId: curCastle()?.id });
  // setItemCurValue: each buff's level from the lord's buffs
  const curValues = () => buffDefs().map(d => ({ ...d, curLev: String((game.get().buffs as any[]).find(b => b.typeId === d.id)?.descName ?? '0') }));
  // createBuff (rightDg2 is filled; its creationComplete -> loadDg sets the levels the first time)
  const createBuff = () => { setBuffs(curValues()); st.isFirstLogin = false; };
  // init()
  useEffect(() => { refresh(); api.set('rightStack', { selectedChild: 'rightDg2' }); createBuff(); }, []);
  useEffect(() => bus.on('cj.refresh', refresh), []);
  useEffect(() => { if (buffs) setBuffs(curValues()); }, [playerBuffs]);

  const ask = (typeid: number) => { st.effortTypeId = typeid; setEffortTypeId(typeid); send('quest.getEffortListByTargeTypeid', { castleId: curCastle()?.id, TargeTypeid: typeid }); };
  const sendMessage = () => { if (st.callTimes < st.sendMax){ const o = st.allEffortType[st.callTimes]; ask(o?.effortTypeid); } };
  useNet({
    // onRank: the categories, with "Summary" first (allEffortType is the same list)
    'quest.getEffortList': r => {
      const list = [{ effortListInfo: 'Summary' }, ...(r.effortlistbean ?? [])];
      setTypes(list); st.allEffortType = list;
      api.set('left_label', { text: String(r.effortcomplete) }); api.set('right_label', { text: String(r.effortpoint) });
    },
    // onList
    'quest.getEffortListByTargeTypeid': r => {
      const quests: any[] = r.quests ?? [];
      if (!st.isBuffLink){ setQuestList(quests); api.set('cjitem', { selectedIndex: st.curSelectQuestTypeIndex }); return; }
      const i = quests.findIndex(q => String(q.description ?? '').search(st.detailsBuffName) !== -1);
      if (i >= 0){ st.isScroll = true; setQuestList(quests); st.isBuffLink = false; st.scrollIndex = i; }
      else { ++st.callTimes; sendMessage(); }
    },
  });
  // questDg has variableRowHeight; this client's DataGrid has one row height: an achievement's (its pictures and texts)
  useEffect(() => { api.set('questDg', { rowHeight: ROW_H }); }, []);
  // scrollIndexFun (questDg's updateComplete): questDg.scrollToIndex(scrollIndex)
  useEffect(() => {
    if (!st.isScroll) return;
    st.isScroll = false;
    setTimeout(() => { const body = document.querySelector('[data-v=questDg]')?.lastElementChild as HTMLElement | null; if (body) body.scrollTop = st.scrollIndex * ROW_H; st.scrollIndex = 0; }, 50);
  }, [questList]);

  // BuffLinkToCj
  const BuffLinkToCj = (name: string) => {
    setQuestList(null); api.set('rightStack', { selectedChild: 'rightDg1' });
    st.isBuffLink = true; st.detailsBuffName = name; st.sendMax = st.allEffortType.length; sendMessage();
  };
  const setCallTimes = (n: number) => { st.callTimes = n; };

  const items = useMemo(() => (buffs ?? []).map(b => ({ ...b, parent: { BuffLinkToCj, setCallTimes } })), [buffs]);
  return {
    vars: { questTypeArray, questList, effortTypeId },
    slots: {
      // rightDg2: the AccomplishBuffItems createBuff adds to it
      rightDg2: <div data-v="rightDg2" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', overflowX: 'hidden' }}>
        {items.map(it => <FlexView key={it.id} type="view.ui.AccomplishBuffItem" use={useAccomplishBuffItem} params={it} style={{ position: 'relative', flex: 'none' }} />)}
      </div>,
    },
    on: {
      // onChange
      __cjitem_itemClick: e => {
        if (e.index !== 0){
          api.set('rightStack', { selectedChild: 'rightDg1' });
          ask(e.item?.effortTypeid);
          st.curSelectQuestTypeIndex = e.index ?? 0;
        } else { api.set('rightStack', { selectedChild: 'rightDg2' }); createBuff(); }
      },
      __questDg_itemClick: () => {},   // selectEffortItem (does nothing)
    },
  };
};

// view.ui.AccomplishBuffItem as cj sets it up (maxLev, dec, per, tooltips, path, buffType, buffname, point; curLev)
const useAccomplishBuffItem: UseHook = (api, p) => {
  const cur = int(p?.curLev);
  // setImgPath: the level pictures (reached levels lit); levPoint: the points per level, the points reached, the effect
  const img = useMemo(() => [0, 1, 2, 3, 4].map(i => ({ path: (p?.img ?? '') + (i < cur ? String(i + 1) : '0') + '.png' })), [p?.img, cur]);
  const pointArr: string[] = String(p?.point ?? '').split(':');
  let finish = 0; for (let i = 0; i < cur; i++) finish += int(pointArr[i]);
  const click = (i: number) => () => { p?.parent?.setCallTimes(1); p?.parent?.BuffLinkToCj(':' + p?.id + '/' + (i + 1)); };
  return {
    vars: { buffname: p?.name, curDes: (p?.desc ?? '') + String(int(p?.per) * cur) + '%', finishPointValue: String(finish), tooltips: p?.tooltip, img, pointArr },
    on: Object.fromEntries([0, 1, 2, 3, 4].map(i => [`___AccomplishBuffItem_Image${i + 1}_click`, click(i)])),
  };
};

// cj_inlineComponent1: one achievement (parseDescription sets the buff picture, the progress bar and the pictures)
const EFFORT_IMG = 'images/dynamicImages/effort/effort';
const useCjQuest: UseHook = (api, params) => {
  const outer = useOuter();
  const d = params?.data ?? {};
  const r = useMemo(() => {
    const desc = String(d.description ?? ''), name = String(d.name ?? '');
    let text = desc, showBuffPic = false, smallPicPath = '', toolTipStr = '';
    const c = desc.search(':');
    if (c !== -1){
      const s = desc.search('/');
      text = desc.slice(0, c); showBuffPic = true;
      const typeId = desc.slice(c + 1, s), curLev = desc.slice(s + 1);
      // setBuffImg
      const def = buffDefs().find(x => x.id === typeId);
      if (def){ toolTipStr = def.desc + String(int(def.per) * int(curLev)) + '%'; smallPicPath = def.img + curLev + '.png'; }
      else smallPicPath = curLev + '.png';
    }
    const t = outer.effortTypeId;
    let percent = int(name.slice(0, name.search('/'))) / int(name.slice(name.search('/') + 1));
    if (percent >= 1) percent = 1;
    return { text, showBuffPic, smallPicPath, toolTipStr, leftPicPath: EFFORT_IMG + t + '_' + text + '.png', noleftPicPath: EFFORT_IMG + t + '_' + text + '_1.png', percentBarW: Math.round(278 * percent) || 0 };
  }, [d, outer.effortTypeId]);
  // (hideCanvas has no size in the layout: Flex measured it from its children, about the card's width; this
  // client would give it none, and its labels, placed by left and right, would have no room)
  useEffect(() => { api.set('hideCanvas', { percentWidth: 100, percentHeight: 100 }); }, []);
  return { vars: { ...r, parseDescription: () => r.text } };
};

export function register(){
  viewCode.set('view.module.rank.cj_inlineComponent1', useCjQuest);
}
