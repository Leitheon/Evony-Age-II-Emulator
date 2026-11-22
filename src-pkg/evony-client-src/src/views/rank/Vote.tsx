// The Governor election: VoteWin.as (the Polling Booth: the lords, ten a page, with a Vote button each),
// VoteCurWin.as (this week's poll: votes so far, total votes, when the polls close), VotePreWin.as (last week's
// poll) and VoteHisWin.as (the past winners).
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { msg } from '../../data/client';
import { createStore, useSelect } from '../../state/store';
import { Context as BaseContext } from '../../ui/flex/expr';
import { send, useNet, useShown, useOuter, textChange, int, funcWindowFrame, winClose, OK } from '../../shims/allianceUtil';
import { useFields, myStyleName, PROPS } from './RankWin';
import { showRankAllianceInfo, closeRankPopups } from './RankPopups';

// Context.voteToName: the lord this player just voted for (VoteWin sets it, VoteCurWin says so)
export const voteState = createStore<{ voteToName: string | null }>({ voteToName: null });
const PAGE_SIZE = 10;
const fields = () => ({
  selectedIndex: 0, pageNo: 1, totalPage: 0, searchStr: '', typeId: 0, isExactMatch: false, isExactMatchTpye: '', mySearchStr: '',
  dataAry: [] as any[], playerRankArray: [] as any[], allianceRankArray: [] as any[], heroRankArray: [] as any[], castleRankArray: [] as any[],
  votestoal: 0, voteendtime: undefined as string | undefined, votePeriod: undefined as string | undefined,
});
type F = ReturnType<typeof fields>;

// What the four windows share: paging, the searches by rank and by name, the highlighted row.
function useVoteWindow(api: any, event: string, readFromServer: (f: F, key: string | null) => void, opts: { addObjAry?: 'combo' | 'plain' } = {}){
  const props = useState(PROPS)[0];
  const [f, render] = useFields(fields);
  if (!f.dataAry.length) f.dataAry = props.player;
  const read = (key: string | null = null, n = -1) => {
    if (key != null) f.searchStr = key;
    else if (n > 0) f.pageNo = Math.ceil(n / 10);
    else if (n === 0) alertWin(msg('查询名次至少从1开始！'));
    readFromServer(f, key); render();
  };
  const addObjAry = () => { f.dataAry = [props.player, props.alliance, props.hero, props.castle][f.selectedIndex] ?? f.dataAry; if (opts.addObjAry === 'combo') api.set('myComboBox', { dataProvider: f.dataAry, selectedIndex: 0 }); };
  useShown(event, () => { f.searchStr = ''; if (opts.addObjAry) addObjAry(); read(); f.isExactMatch = false; f.isExactMatchTpye = ''; render(); });
  useEffect(() => () => closeRankPopups(), []);   // destroy()
  const changePageNo = (d: number) => { const p = f.pageNo + d; if (p > 0 && p <= f.totalPage){ f.pageNo = p; if (f.searchStr === '') read(); else read(f.searchStr, p); } };
  const on: Record<string, (e: any) => void> = {
    ...winClose,
    __orderSearch_click: () => {
      f.isExactMatch = true;
      const t = String(api.get('textInPutOrder').text ?? '');
      if (t === '') alertWin(msg('查询名次至少从1开始！'));
      else { let n = int(t); if (n > f.totalPage * 10) n = f.totalPage * 10; f.isExactMatchTpye = 'num'; f.searchStr = ''; read(null, n); }
      render();
    },
    __nameSearch_click: () => {
      f.isExactMatch = true;
      const t = String(api.get('textInputKey').text ?? '');
      if (t === '') alertWin(msg('查询名称不能为空！'));
      else if (t.length > 30) alertWin(msg('该玩家名称无效!'));
      else { f.isExactMatchTpye = 'name'; read(t, -1); }
      render();
    },
    __textInputKey_change: () => textChange(api, 'textInputKey'),
    __toLeftBtn_click: () => changePageNo(-1),
    __toRightBtn_click: () => changePageNo(1),
    // closeHandler (the ComboBox's close: this client's ComboBox reports a change)
    'myComboBox.change': e => { f.typeId = int(e.item?.data); f.pageNo = 1; f.searchStr = ''; read(null, -1); },
  };
  const vars = { ...f, focusColor: 17129, normalColor: 0, lookUpStr: msg('查看'), seeAllianceInfo: (b: any) => showRankAllianceInfo(b) };
  return { f, render, on, vars };
}
const ranked = (f: F, render: () => void, onFail?: (r: any) => void) => (r: any) => {
  if (r.ok !== OK){ onFail ? onFail(r) : alertWin(r.errorMsg ?? ''); return; }
  f.playerRankArray = r.beans ?? []; f.pageNo = r.pageNo ?? f.pageNo; f.totalPage = r.totalPage ?? 0; render();
  return true;
};

// ---------- VoteWin ----------
const useVoteWin: UseHook = (api) => {
  const w = useVoteWindow(api, 'VoteWin.open', (f, key) => send('rank.getPlayerRank', { key, pageNo: f.pageNo, pageSize: PAGE_SIZE, sortType: f.typeId }), { addObjAry: 'combo' });
  useNet({ 'rank.getPlayerRank': ranked(w.f, w.render) });
  // vote
  const vote = (row: any) => {
    voteState.set({ voteToName: row?.userName ?? null });
    send('vote.voteToPlayerByName', { name: row?.userName }).then(r => {   // onVoteResponse
      if (r.ok === OK) switchToFuncWindow('VoteCurWin.open');
      else { alertWin(r.errorMsg ?? ''); voteState.set({ voteToName: null }); }
    });
  };
  return {
    vars: { ...w.vars, vote, myStyleName: (e: boolean, n: string, r: number) => myStyleName(api, w.f, e, n, r) },
    on: { ...w.on, __PrePolls_click: () => switchToFuncWindow('VotePreWin.open'), __CurPolls_click: () => switchToFuncWindow('VoteCurWin.open') },
  };
};
const useVoteRow: UseHook = (api, params) => { const outer = useOuter(); return { on: { ___VoteWin_inlineComponent9_CheckOutButton1_click: () => outer.vote?.(params?.data) } }; };

// ---------- VoteCurWin ----------
const useVoteCurWin: UseHook = (api) => {
  const w = useVoteWindow(api, 'VoteCurWin.open', f => send('rank.getVoteRank', { key: f.searchStr, pageNo: f.pageNo, pageSize: PAGE_SIZE, sortType: 1 }));
  const voteToName = useSelect(voteState, s => s.voteToName);
  useNet({ 'rank.getVoteRank': r => {
    if (r.ok !== OK){ switchToFuncWindow('VoteWin.open'); alertWin(r.errorMsg ?? ''); return; }
    ranked(w.f, w.render)(r);
    // voteendtime: seconds -> "1d 2h 3m"
    const t = Number(r.voteendtime) || 0, d = Math.trunc(t / 86400), h = Math.trunc((t - d * 86400) / 3600), m = Math.trunc((t - d * 86400 - h * 3600) / 60);
    w.f.votestoal = r.votestoal ?? 0; w.f.voteendtime = `${d}d ${h}h ${m}m`; w.render();
  } });
  return {
    vars: { ...w.vars, myStyleName: (e: boolean, n: string, r: number) => myStyleName(api, w.f, e, n, r), Context: contextWith(voteToName) },
    on: w.on,
  };
};
// The bindings read Context.getInstance().voteToName (the shared Context shim has no such field)
const contextWith = (voteToName: string | null) => ({ getInstance: () => ({ ...BaseContext.getInstance(), voteToName }) });

// ---------- VotePreWin ----------
const useVotePreWin: UseHook = (api) => {
  const w = useVoteWindow(api, 'VotePreWin.open', f => send('rank.getVoteRank', { key: f.searchStr, pageNo: f.pageNo, pageSize: PAGE_SIZE, sortType: 0 }), { addObjAry: 'plain' });
  useNet({ 'rank.getVoteRank': r => { if (ranked(w.f, w.render)(r)){ w.f.votePeriod = r.preweekterm; w.render(); } } });
  return {
    vars: { ...w.vars, myStyleName: (e: boolean, n: string, r: number) => myStyleName(api, w.f, e, n, r) },
    on: { ...w.on, __buttonBar_itemClick: e => switchToFuncWindow(e.index === 1 ? 'VoteHisWin.open' : 'VotePreWin.open') },
  };
};
const useVotePreAlliance: UseHook = (api, params) => { const outer = useOuter(); return { on: { ___VotePreWin_inlineComponent17_CheckOutButton1_click: () => outer.seeAllianceInfo?.(params?.data) } }; };

// ---------- VoteHisWin ----------
const useVoteHisWin: UseHook = (api) => {
  const w = useVoteWindow(api, 'VoteHisWin.open', () => send('rank.getTopVotesPlayer'), { addObjAry: 'plain' });
  useNet({ 'rank.getTopVotesPlayer': r => { if (r.ok !== OK) return alertWin(r.errorMsg ?? ''); w.f.playerRankArray = r.beans ?? []; w.render(); } });
  return {
    vars: { ...w.vars, myStyleName: (e: boolean, n: string, r: number) => myStyleName(api, w.f, e, n, r, false) },
    on: { ...w.on, __buttonBar_itemClick: e => switchToFuncWindow(e.index === 1 ? 'VoteHisWin.open' : 'VotePreWin.open') },
  };
};

export function register(){
  viewCode.set('view.module.rank.VoteWin', useVoteWin);
  funcWindowFrame('view.module.rank.VoteWin');
  viewCode.set('view.module.rank.VoteWin_inlineComponent9', useVoteRow);
  viewCode.set('view.module.rank.VoteCurWin', useVoteCurWin);
  funcWindowFrame('view.module.rank.VoteCurWin');
  viewCode.set('view.module.rank.VotePreWin', useVotePreWin);
  funcWindowFrame('view.module.rank.VotePreWin');
  viewCode.set('view.module.rank.VotePreWin_inlineComponent17', useVotePreAlliance);
  viewCode.set('view.module.rank.VoteHisWin', useVoteHisWin);
  funcWindowFrame('view.module.rank.VoteHisWin');
}
