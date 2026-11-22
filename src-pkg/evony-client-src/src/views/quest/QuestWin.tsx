// QuestWin.as: Quests. Routine Quests (quest.getQuestType 1) and Hero Quests (4) by type on the left, the type's
// quests below, the quest on the right (description, guide, targets, reward) with Claim Reward / Abandon / Donate;
// Commission Quests (anti-colonization bids: the list, issuing one, mine, the army ranking). The finished-quest
// count on the main screen's Quests button comes from the same requests, made every 3 minutes and whenever the
// server says a quest is done (the Flash client's QuestWin did this from login, hidden or not).
// Also QuestAmryInfo.as (a commission's army ranking and your army), AddArmyWin.as (send an army to one),
// CommissionTypeLabel.as and QuestBtnTooltip.as.
import { useEffect, useRef, useState } from 'react';
import { custom, viewCode, renderNode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, createStore, bus } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { ui } from '../../state/ui';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { windows } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { Coordinate } from '../../shims/factory';
import { funcWindow, playerPopup, registerPlayerFlex } from '../../shims/playerFlex';
import { castleId } from '../../shims/playerUtil';
import C from '../../data/constants.json';
import type { QuestBean, QuestTypeBean } from '../../net/protocol';

const CM = (C as any).CommonConstants, OC = (C as any).ObjConstants, HC = (C as any).HeroConstants;
const FINISH_ICON = { $ref: 'view.module.quest.QuestWin_FinishedIcon' }, UNFINISH_ICON = { $ref: 'view.module.quest.QuestWin_UnfinishedIcon' };

// ---------- the quest types, for the window and the main screen's counter ----------
const quests = createStore({ RoutinQuestArray: [] as QuestTypeBean[], HeroQuestArray: [] as QuestTypeBean[], iFinishCount1: 0, iFinishCount3: 0 });
type TypeListener = (types: QuestTypeBean[]) => void;
const typeListeners = new Set<TypeListener>();
const countDone = (a: QuestTypeBean[]) => a.filter(t => t.isFinish).length;
// onQuestType's bookkeeping: the lists by mainId, the counts on the tabs and the HasQuestEvent for the main screen
function onTypes(types: QuestTypeBean[]){
  if (types.length){
    const mainId = types[0].mainId;
    const s = quests.get();
    const R = mainId === 1 ? types : s.RoutinQuestArray, H = mainId === 4 ? types : s.HeroQuestArray;
    const all = [...R, ...H], n1 = countDone(R), done = countDone(all);
    quests.set({ RoutinQuestArray: R, HeroQuestArray: H, iFinishCount1: n1, iFinishCount3: done - n1 });
    if (all.length) ui.set({ newQuestNumber: done });
  }
  for (const f of [...typeListeners]) f(types);
}
export function getQuestType(type: 1 | 4){
  const id = castleId(); if (!id) return Promise.resolve();
  return cmd('quest.getQuestType', { castleId: id, type }).then(r => { if (r.ok === OK) onTypes((r as any).types ?? []); });
}
const refreshTypes = () => { getQuestType(1); getQuestType(4); };

// ---------- QuestWin ----------
interface St {
  tab: number; questTypeArray: any[] | null; curQuestType: QuestTypeBean | null; curSelectQuestTypeIndex: number; questList: any[] | null; curQuest: any; hasQuest: boolean;
  curQuestTypeName: string; showDecBtn: boolean; showDelTaskBtn: boolean; showArmyList: boolean; showHeroList: boolean; showFavotiteBtn: boolean; NewshowDecBtn: boolean;
  posX: number; posY: number; myCommArray: any[]; commArray: any[]; curDailyTarget: any[]; curPosition: string; isFirstLogin: boolean; filter: number; sort: number;
}
const useQuestWin: UseHook = (api) => {
  const shown = useSelect(windows, s => (s.event === 'QuestWin.open' ? s.seq : 0));
  const counts = useSelect(quests, s => s);
  const eachTargetArray1 = [{ name: msg('日常任务领取描述'), finished: null }], eachTargetArray2 = [{ name: msg('所在联盟有成员拥有名城'), finished: null }];
  const newCommission = [{ name: msg('更多任务'), isFinish: false }, { name: msg('发布委托'), isFinish: false }, { name: msg('我的委托'), isFinish: false }];
  const st = useRef<St>({ tab: 0, questTypeArray: null, curQuestType: null, curSelectQuestTypeIndex: 0, questList: null, curQuest: null, hasQuest: false, curQuestTypeName: '',
    showDecBtn: false, showDelTaskBtn: false, showArmyList: false, showHeroList: false, showFavotiteBtn: false, NewshowDecBtn: true, posX: 0, posY: 0, myCommArray: [], commArray: [],
    curDailyTarget: eachTargetArray1, curPosition: '', isFirstLogin: true, filter: 0, sort: 0 }).current;
  const [, force] = useState(0);
  const set = (p: Partial<St>) => { Object.assign(st, p); force(x => x + 1); };
  const view = (child: string) => api.set('myViewstack', { selectedChild: child });
  const castle = () => castleId();

  // refreshQuestList
  const refreshQuestList = () => {
    if (st.curQuestType) cmd('quest.getQuestList', { castleId: castle(), typeId: st.curQuestType.typeId }).then(r => { if (r.ok === OK) onQuestList((r as any).quests ?? []); });
    else view('questInfoVs');
  };
  // the delete / donate buttons for a hero quest
  const heroButtons = (q: any) => {
    if (!st.showHeroList) return;
    if (st.curQuestType?.typeId !== 1000000){
      if (q.questId === 488 || q.questId === 498 || q.questId === 504) set({ showDelTaskBtn: false, showDecBtn: false });
      else set({ showDecBtn: !q.isFinish });
    } else set({ showDecBtn: false, showDelTaskBtn: true });
  };
  const favorite = (q: any) => {
    // the bookmark quest: its target names the page, and it has its own button
    if (q.name === msg('新手收藏夹任务')) for (const t of q.targets ?? []) t.name = String(t.name).replace('%s', location.origin + '/');
    set({ showFavotiteBtn: !q.isFinish && q.name === msg('新手收藏夹任务') });
  };
  // onQuestList
  const onQuestList = (list: QuestBean[]) => {
    set({ questList: list });
    if (list.length > 0){
      const q: any = list[0];
      set({ hasQuest: true, curQuest: q });
      heroButtons(q);
      if (q.name === 'Daily Amulet') set({ curDailyTarget: eachTargetArray1 });
      api.set('subQuestDg', { selectedIndex: 0 });
      favorite(q);
    } else set({ hasQuest: false });
  };
  // onQuestType (for the window)
  const onQuestType = (types: QuestTypeBean[]) => {
    if (!types.length){ if (!st.isFirstLogin) api.set('questContainer', { visible: false }); return; }
    api.set('questContainer', { visible: true });
    const mainId = types[0].mainId;
    if ((st.tab === 0 && mainId === 1) || (st.tab === 1 && mainId === 4)){
      st.questTypeArray = types;
      if (types.length > 0){
        if (st.curQuestType == null){ st.curQuestType = types[0]; api.set('subQuestDg', { selectedIndex: 0 }); view('questInfoVs'); }
        else if (!types.some(t => t.typeId === st.curQuestType!.typeId)){ st.curQuestType = types[0]; api.set('questDg', { selectedIndex: 0 }); view('questInfoVs'); }
        else api.set('questDg', { selectedIndex: st.curSelectQuestTypeIndex });
        refreshQuestList();
        set({ hasQuest: true, curQuestTypeName: st.curQuestType.name ?? '' });
      } else set({ hasQuest: false, curQuestTypeName: '', questList: null, questTypeArray: null, curQuest: null });
    }
    if (st.tab === 2) st.curQuestTypeName = 'The Hunt-Down';
    set({ showDecBtn: false, showDelTaskBtn: false });
  };
  useEffect(() => { typeListeners.add(onQuestType); return () => { typeListeners.delete(onQuestType); }; }, []);

  // getMyCommResponse: the commissions I've bid on, then the three commission pages
  const getMyCommResponse = (r: any) => {
    api.set('questContainer', { visible: true });
    const mine = r.commissionQuestBean ?? [];
    set({ questTypeArray: mine, questList: newCommission.map(c => ({ name: c.name, isFinish: false })) });
    if (mine.length === 0){ api.set('subQuestDg', { selectedIndex: 0 }); getAllCommission(); view('AllTaskListInfoVs'); }
    else { api.set('questDg', { selectedIndex: 0 }); setAntiColonyDetail(mine[0]); }
    set({ showDelTaskBtn: true, showArmyList: true });
    const pos = Number((ui.get() as any).issueQuestPos ?? 0);
    if (pos){ const co = new Coordinate(pos); set({ posX: co.x, posY: co.y }); ui.set({ issueQuestPos: 0 } as any); view('publicInfoVs'); api.set('questDg', { selectedIndex: -1 }); }
  };
  const getMyAccepted = () => cmd('commission.getMyAcceptedCommissionQuest', {}).then(getMyCommResponse);
  const getAllCommission = () => cmd('commission.getAllCommissionQuest', {}).then((r: any) => set({ commArray: r.commissionQuestBean ?? [] }));
  const getMyCommission = () => cmd('commission.getMyCommissionQuest', {}).then((r: any) => set({ myCommArray: r.commissionQuestBean ?? [] }));
  // setAntiColonyDetail: a commission shown as a quest
  const setAntiColonyDetail = (b: any) => {
    set({ curQuest: { award: msg('反殖民委托奖励', b.reward), description: msg('反殖民委托描述', b.position, b.endtime), manual: msg('反殖民委托指南'), isCard: false, isFinish: false,
      targets: [{ name: msg('反殖民委托目标', b.position), finished: false }], name: b.name, questId: b.id }, curPosition: b.position });
    view('questInfoVs');
  };

  // refresh()
  const refresh = () => {
    refreshTypes();
    if (st.tab === 2 && Number(api.get('questDg').selectedIndex ?? 0) !== -1) getMyAccepted();
    if (Number((ui.get() as any).issueQuestPos ?? 0)){ api.set('questTypeTBB', { selectedIndex: 2 }); st.tab = 2; getMyAccepted(); }
  };
  useEffect(() => { if (shown) refresh(); }, [shown]);

  const award = () => { if (st.curQuest) cmd('quest.award', { castleId: castle(), questId: st.curQuest.questId }).then(onAwardResponse); };
  // onAwardResponse (quest.award and quest.abandon)
  const onAwardResponse = (r: { ok: number; errorMsg?: string }) => {
    if (r.ok === OK){ if (st.curQuest?.questId === 646) alertWin('Turned in successfully!'); else refresh(); }
    else alertWin(r.errorMsg ?? '');
  };
  const declineCommQuestResponse = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK) refresh(); else alertWin(r.errorMsg ?? ''); };
  const deleteTask = () => {
    if (!st.curQuest) return;
    if (st.tab === 3) cmd('commission.declineCommissionQuest', { questId: st.curQuest.questId }).then(declineCommQuestResponse);
    else cmd('quest.abandon', { questid: st.curQuest.questId, castleid: castle() }).then(onAwardResponse);
  };
  const declineTask = () => { if (st.curQuest) cmd('quest.donate', { questid: st.curQuest.questId, castleid: castle() }).then(declineCommQuestResponse); };

  // the commission list's filter and sort
  let comm = st.commArray.filter(c => st.filter === 0 || c.type === st.filter);
  if (st.sort === 0) comm = [...comm].sort((a, b) => Number(String(a.position).split(',')[0]) - Number(String(b.position).split(',')[0]));
  else if (st.sort === 1) comm = [...comm].sort((a, b) => Number(b.reward) - Number(a.reward));
  else comm = [...comm].sort((a, b) => Number(b.timeout) - Number(a.timeout));

  return {
    vars: {
      ...st, commArray: comm, curQuest: st.curQuest ?? {}, curQuestType: st.curQuestType ?? {}, iFinishCount1: counts.iFinishCount1, iFinishCount3: counts.iFinishCount3,
      showDigiBtn: false, btnStackIndex: 0, cityList: [{ label: '--', data: 0 }], taskTypeData: [{ label: msg('协助反殖民'), data: 1 }],
      filterArray: [{ label: 'Normal', data: 0 }, { label: msg('协助反殖民'), data: 1 }, { label: 'Other', data: 2 }],
      sortArray: [{ label: 'Location', data: 0 }, { label: 'Reward', data: 1 }, { label: 'Remaining Time', data: 2 }],
      StringUtil: { trim: (s: any) => String(s ?? '').trim() }, FbData: { getInstance: () => ({ getValue: () => null }) },
      getFinishIcon: () => FINISH_ICON, getUnfinishIcon: () => UNFINISH_ICON, GetQuestGuide: () => false, onCreationComplete: () => {},
      taskTimeOut: () => { /* RemainTimeLabel callBack: the list pages refresh themselves */ },
    },
    on: {
      // onQuestClick: the tabs
      __questTypeTBB_itemClick: e => {
        const i = e.index ?? 0;
        set({ isFirstLogin: false, showDelTaskBtn: false, showDecBtn: false, showArmyList: false, curQuestTypeName: '', questList: null, questTypeArray: null, posX: 0, posY: 0, tab: i, curSelectQuestTypeIndex: 0 });
        view('questInfoVs');
        if (i === 0){ set({ showHeroList: false }); getQuestType(1); }
        else if (i === 1){ set({ showHeroList: true }); getQuestType(4); }
        else if (i === 2){ set({ showHeroList: false }); getMyAccepted(); }
      },
      // onChangeQuestType: a type (or one of my commissions) on the left
      __questDg_itemClick: e => {
        const d = e.item; if (!d) return;
        if (d.typeId !== undefined && d.mainId !== undefined){
          set({ curQuestType: d, curQuestTypeName: d.name ?? '', curSelectQuestTypeIndex: e.index ?? 0 });
          refreshQuestList();
          set({ curDailyTarget: st.curQuestTypeName === 'Daily Gift' ? eachTargetArray1 : eachTargetArray2 });
          if (st.tab === 2) set({ curQuestTypeName: 'The Hunt-Down' });
        } else if (d.type === CM.COMMISSION_QUEST_TYPE_COLONY){ setAntiColonyDetail(d); api.set('subQuestDg', { selectedIndex: -1 }); set({ curQuestTypeName: '   ' }); }
      },
      // onQuestChange: a quest (or a commission page) below
      __subQuestDg_itemClick: e => {
        const d = e.item; if (!d) return;
        if (d.name === msg('更多任务')){ getAllCommission(); view('AllTaskListInfoVs'); api.set('questDg', { selectedIndex: -1 }); api.set('taskCom', { selectedIndex: 0 }); api.set('taskSort', { selectedIndex: 0 }); set({ filter: 0, sort: 0 }); return; }
        if (d.name === msg('发布委托')){ view('publicInfoVs'); api.set('questDg', { selectedIndex: -1 }); return; }
        if (d.name === msg('我的委托')){ getMyCommission(); view('TaskListInfoVs'); api.set('questDg', { selectedIndex: -1 }); return; }
        view('questInfoVs');
        set({ curQuest: d });
        heroButtons(d);
        favorite(d);
      },
      ___QuestWin_Button1_click: () => cmd('common.addToFavorites', {}).then(() => refresh()),   // addfavorite
      ___QuestWin_Button2_click: declineTask, ___QuestWin_Button6_click: declineTask,
      ___QuestWin_Button3_click: award, ___QuestWin_Button8_click: award,
      ___QuestWin_Button4_click: award, ___QuestWin_Button7_click: award,                          // awardAndShare (no Facebook here)
      ___QuestWin_Button5_click: deleteTask, ___QuestWin_Button9_click: deleteTask,
      // ArmyListShow
      ___QuestWin_Button10_click: () => { if (st.curQuest) cmd('commission.getCommissionQuestArmyRanking', { questId: st.curQuest.questId }).then((r: any) => {
        if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
        const [x, y] = String(st.curPosition).split(','); showQuestAmryInfo(r.armyRankBean ?? [], st.curQuest.questId, x, y);
      }); },
      // issue
      ___QuestWin_Button11_click: () => cmd('commission.issueCommissionQuest', { castleId: castle(), type: CM.COMMISSION_QUEST_TYPE_COLONY, targetX: Math.trunc(Number(api.get('xcoord').text ?? st.posX)) || 0,
        targetY: Math.trunc(Number(api.get('ycoord').text ?? st.posY)) || 0, reward: Math.trunc(Number(api.get('money').text ?? '0')) || 0 }).then(r => { if (r.ok === OK){ alertWin('Issue Successfully'); refresh(); } else alertWin(r.errorMsg ?? ''); }),
      __taskCom_change: e => set({ filter: [0, 1, 2][e.index ?? 0] ?? 0 }), __taskSort_change: e => set({ sort: e.index ?? 0 }),
    },
  };
};
// acceptCommission (the commission list's Accept)
const acceptCell: UseHook = (_api, params) => ({ on: { ___QuestWin_inlineComponent6_Button1_click: () => {
  const d = params?.data; if (!d) return; const [x, y] = String(d.position).split(','); showAddArmyWin(d.id, x, y, false);
} } });

// ---------- QuestAmryInfo.show(ranking, questId, x, y) ----------
const TROOPS: Array<[string, string]> = [['peasants', '民夫'], ['militia', '义兵'], ['scouter', '斥候'], ['pikemen', '枪兵'], ['swordsmen', '刀盾兵'], ['archer', '弓箭手'], ['lightCavalry', '轻骑兵'], ['heavyCavalry', '铁骑兵'], ['carriage', '辎重车'], ['ballista', '车弩'], ['batteringRam', '冲车'], ['catapult', '投石车']];
let amryInfo: { checkAmry: () => void } | null = null;
function showQuestAmryInfo(armyRankArray: any[], questId: number, xP: string, yP: string){
  playerPopup('view.module.quest.QuestAmryInfo', (api) => {
    const [st, setSt] = useState({ tasker: msg('查询排名'), DescshowId: 0, armyBean: {} as any, myTroop: [] as any[] });
    const playerId = game.get().info?.id;
    const close = () => api.close?.();
    const addArmy = () => { close(); showAddArmyWin(questId, xP, yP, true); };
    // CheckAmry: my army in it
    const checkAmry = () => cmd('commission.getCommissionQuestArmyInfo', { questId, playerId }).then((r: any) => {
      if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
      const a = r.armyBean ?? {}, t = a.troop ?? {};
      setSt({ tasker: 'Army Details', DescshowId: 1, armyBean: a, myTroop: TROOPS.filter(([k]) => String(t[k] ?? '0') !== '0').map(([k, key]) => ({ army: msg(key), num: t[k] })) });
    });
    amryInfo = { checkAmry };
    useEffect(() => () => { amryInfo = null; }, []);
    return {
      vars: { ...st, armyRankArray, playerId, Description: msg('反殖民战争竞标说明'), CheckAmry: checkAmry },
      on: { ___QuestAmryInfo_Button1_click: addArmy, ___QuestAmryInfo_Button2_click: addArmy, __Aph_click: () => setSt(s => ({ ...s, tasker: msg('查询排名'), DescshowId: 0 })), ___QuestAmryInfo_Button4_click: close },
    };
  });
}
const viewArmyCell: UseHook = () => ({ on: { ___QuestAmryInfo_inlineComponent1_Button1_click: () => amryInfo?.checkAmry() } });

// ---------- AddArmyWin.show(questId, x, y, addArmy) ----------
const TROOP_IDS = ['peasants', 'militia', 'scouter', 'pikemen', 'swordsmen', 'archer', 'carriage', 'lightCavalry', 'heavyCavalry', 'ballista', 'batteringRam', 'catapult'];
export function showAddArmyWin(questId: number, x: string, y: string, addArmy: boolean){
  playerPopup('view.module.quest.AddArmyWin', (api) => {
    const c = curCastle();
    // the TroopInputs' number boxes (view.ui inputs: handle.numInput.currentValue / setValue / refresh)
    const handles = useRef(Object.fromEntries(TROOP_IDS.map(k => [k, {} as any]))).current;
    const heros = [{ name: ' - - ', id: -1 }, ...(c?.heros ?? []).filter(h => h.status === HC.HERO_FREE_STATU)];
    const [hero, setHero] = useState<any>(heros[0]);
    useEffect(() => {
      api.set('input_x', { text: x }); api.set('input_y', { text: y });
      for (const k of TROOP_IDS) api.set('input_' + k, { handle: handles[k] });
    }, []);
    const close = () => api.close?.();
    const val = (k: string) => Math.trunc(Number(handles[k]?.numInput?.currentValue ?? 0)) || 0;
    // sentTroops
    const send = () => {
      const troops = Object.fromEntries(TROOP_IDS.map(k => [k, val(k)]));
      const bean: any = { resource: { wood: 0, food: 0, iron: 0, gold: 0, stone: 0 }, troops, missionType: OC.ARMY_MISSION_ANTI_COLONIAL, restTime: 0, useFlag: false,
        targetPoint: (Math.trunc(Number(api.get('input_y').text ?? y)) || 0) * (game.get().player?.mapSizeY ?? 800) + (Math.trunc(Number(api.get('input_x').text ?? x)) || 0) };
      const done = (r: { ok: number; errorMsg?: string }) => alertWin(r.ok === OK ? msg('派军成功') : r.errorMsg ?? '');
      if (!addArmy){ if (hero) bean.heroId = hero.id; cmd('commission.acceptCommissionQuest', { castleId: castleId(), questId, newArmyBean: bean }).then(done); }
      else { bean.heroId = -1; cmd('commission.addCommissionQuestArmy', { castleId: castleId(), questId, newArmyBean: bean }).then(done); }
    };
    const t = c?.troop ?? {} as any;
    return {
      vars: { missionTypeArray: [{ label: msg('协助反殖民'), data: OC.ARMY_MISSION_ANTI_COLONIAL }], missionTypeSelectedIndex: 0, heros, resource: c?.resource ?? {}, troops: t, disCount: 0 },
      on: {
        __heroSelCom_change: e => setHero(heros[e.index ?? 0]),
        // clickHandler: Max / Clear
        __troopMaxBtn_click: () => { for (const k of TROOP_IDS) handles[k]?.numInput?.setValue?.(Number(t[k] ?? 0)); },
        __troopMinBtn_click: () => { for (const k of TROOP_IDS) handles[k]?.numInput?.setValue?.(0); },
        ___AddArmyWin_Button2_click: send, ___AddArmyWin_Button5_click: close,
      },
    };
  });
}

// ---------- registration ----------
let listening = false;
export function register(){
  registerPlayerFlex();
  funcWindow('view.module.quest.QuestWin', useQuestWin);
  viewCode.set('view.module.quest.QuestWin_inlineComponent6', acceptCell);
  viewCode.set('view.module.quest.QuestAmryInfo_inlineComponent1', viewArmyCell);
  // CommissionTypeLabel: the commission's type as text
  custom.set('view.module.quest.CommissionTypeLabel', ({ node, ctx, style, props }) =>
    <>{renderNode({ ...node, type: 'mx.controls.Label', props: { ...props, text: Number(props.type) === CM.COMMISSION_QUEST_TYPE_COLONY ? 'Anti-Colonization' : props.text } }, 'absolute', ctx as any, style, true)}</>);
  // QuestBtnTooltip: only on a lord's first login (Context.userIsFirstLogin, which this client doesn't have)
  viewCode.set('view.module.quest.QuestBtnTooltip', (api) => { useEffect(() => { api.set('#self', { visible: false }); }, []); });
  if (listening) return;
  listening = true;
  // QuestWin.init: the refresh timer (180 s) and the server's "a quest is done"
  bus.on('login', () => setTimeout(refreshTypes, 1500));
  net.on('server.NewFinishedQuest', () => refreshTypes());
  setInterval(() => { if (game.get().player && net.open) refreshTypes(); }, 180000);
  if (game.get().player) setTimeout(refreshTypes, 1500);
}
