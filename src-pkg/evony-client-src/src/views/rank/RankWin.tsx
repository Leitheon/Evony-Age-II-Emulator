// RankWin.as: the rankings (lords, alliances, heroes, cities), ten a page, sorted by the combo box's choice, with
// searches by rank and by name, "My Ranking", and the Hall of Fame; each lord or alliance can be looked at
// (PlayerInfo, AllianceInfo). DgRendererLabel (a lord's title in the grids) is here too.
import { useRef, useState, useEffect } from 'react';
import { viewCode, custom, type UseHook, type CustomProps } from '../../ui/flex/FlexView';
import { widgets } from '../../ui/flex/widgets';
import { resolve, hex } from '../../ui/flex/skin';
import { alertWin } from '../../ui/windows/alert';
import { closeAll } from '../../ui/windows/allWindows';
import { msg } from '../../data/client';
import { game } from '../../state/game';
import { PlayerInfoTypeManager } from '../../shims/factory';
import { send, useNet, useShown, useOuter, textChange, int, registerCheckOutButton, funcWindowFrame, winClose, OK } from '../../shims/allianceUtil';
import { showPlayerInfo, showRankAllianceInfo, closeRankPopups } from './RankPopups';
import { showPrestigeRank } from './PrestigeRank';
import { showCj } from './cj';
import { loadLayout } from '../../ui/flex/layouts';

// the combo box's choices for each ranking
export const PROPS = () => ({
  player: [['爵位', '1'], ['声望', '2'], ['荣誉', '3'], ['城池数', '4'], ['人口', '5']].map(([l, d]) => ({ label: msg(l), data: d })),
  alliance: [['人数', '1'], ['声望', '2'], ['荣誉', '3']].map(([l, d]) => ({ label: msg(l), data: d })),
  hero: [['等级', '1'], ['内政', '2'], ['勇武', '3'], ['智谋', '4']].map(([l, d]) => ({ label: msg(l), data: d })),
  castle: [['人口', '1'], ['等级', '2']].map(([l, d]) => ({ label: msg(l), data: d })),
});
const PAGE_SIZE = 10;

// What RankWin, VoteWin, VoteCurWin, VotePreWin and VoteHisWin share: the AS fields of one window, kept in a ref (the
// AS sets several and then reads them in readFromServer), and a render when they change.
export function useFields<T extends object>(init: () => T){
  const ref = useRef<T | null>(null); if (!ref.current) ref.current = init();
  const [, set] = useState(0);
  return [ref.current, () => set(n => n + 1)] as const;
}
// myStyleName: is this row the one that was searched for (drawn in focusColor)?
export function myStyleName(api: { get(id: string): any }, f: { isExactMatchTpye: string; mySearchStr: string }, exact: boolean, name: string, rank: number, byNumber = true){
  if (!exact) return false;
  if (byNumber && f.isExactMatchTpye === 'num' && rank === int(api.get('textInPutOrder').text)) return true;
  if (f.isExactMatchTpye === 'name' && name === String(api.get('textInputKey').text ?? '')) return true;
  if (f.isExactMatchTpye === 'mySearch' && name === f.mySearchStr) return true;
  return false;
}

const useRankWin: UseHook = (api) => {
  const props = useState(PROPS)[0];
  const [f, render] = useFields(() => ({
    selectedIndex: 0, pageNo: 1, totalPage: 0, searchStr: '', typeId: 0, isExactMatch: false, isExactMatchTpye: '', mySearchStr: '',
    dataAry: props.player as any[], playerRankArray: [] as any[], allianceRankArray: [] as any[], heroRankArray: [] as any[], castleRankArray: [] as any[],
  }));

  const addObjAry = () => { f.dataAry = [props.player, props.alliance, props.hero, props.castle][f.selectedIndex] ?? f.dataAry; api.set('myComboBox', { dataProvider: f.dataAry, selectedIndex: 0 }); };
  const readFromServer = (key: string | null = null, n = -1) => {
    if (key != null) f.searchStr = key;
    else if (n > 0) f.pageNo = Math.ceil(n / 10);
    else if (n === 0) alertWin(msg('查询名次至少从1开始！'));
    const data = { key, pageNo: f.pageNo, pageSize: PAGE_SIZE, sortType: f.typeId };
    send(['rank.getPlayerRank', 'rank.getAllianceRank', 'rank.getHeroRank', 'rank.getCastleRank'][f.selectedIndex], data);
    render();
  };
  const refresh = () => { f.searchStr = ''; addObjAry(); readFromServer(); f.isExactMatch = false; f.isExactMatchTpye = ''; render(); };
  useShown('RankWin.open', refresh);
  // destroy(): its popups go with it
  useEffect(() => () => closeRankPopups(), []);

  const answer = (field: 'playerRankArray' | 'allianceRankArray' | 'heroRankArray' | 'castleRankArray') => (r: any) => {
    if (r.ok !== OK) return alertWin(r.errorMsg ?? '');
    (f as any)[field] = r.beans ?? []; f.pageNo = r.pageNo ?? 1; f.totalPage = r.totalPage ?? 0; render();
  };
  useNet({
    'rank.getAllianceRank': answer('allianceRankArray'), 'rank.getCastleRank': answer('castleRankArray'),
    'rank.getHeroRank': answer('heroRankArray'), 'rank.getPlayerRank': answer('playerRankArray'),
  });

  const changePageNo = (d: number) => {
    const p = f.pageNo + d;
    if (p > 0 && p <= f.totalPage){ f.pageNo = p; if (f.searchStr === '') readFromServer(); else readFromServer(f.searchStr, p); }
  };
  // onRankBtnClick
  const orderSearch = () => {
    f.isExactMatch = true;
    const t = String(api.get('textInPutOrder').text ?? '');
    if (t === '') alertWin(msg('查询名次至少从1开始！'));
    else { let n = int(t); if (n > f.totalPage * 10) n = f.totalPage * 10; f.isExactMatchTpye = 'num'; f.searchStr = ''; readFromServer(null, n); }
    render();
  };
  const nameSearch = () => {
    f.isExactMatch = true;
    const t = String(api.get('textInputKey').text ?? '');
    if (t === '') alertWin(msg('查询名称不能为空！'));
    else if (t.length > 30) alertWin(msg('该玩家名称无效!'));
    else { f.isExactMatchTpye = 'name'; readFromServer(t, -1); }
    render();
  };
  // searchOwer
  const searchOwer = () => {
    f.isExactMatch = true; f.isExactMatchTpye = 'mySearch'; f.pageNo = 1;
    const me: any = game.get().info ?? {};
    if (f.selectedIndex === 0){ f.mySearchStr = me.userName ?? ''; send('rank.getPlayerRank', { key: me.userName, pageNo: f.pageNo, pageSize: PAGE_SIZE, sortType: f.typeId }); }
    else if (f.selectedIndex === 1){
      if (me.alliance != null){ f.mySearchStr = me.alliance; send('rank.getAllianceRank', { key: me.alliance, pageNo: f.pageNo, pageSize: PAGE_SIZE, sortType: f.typeId }); }
      else alertWin(msg('你还没有加入联盟'));
    }
    render();
  };

  return {
    vars: {
      ...f, focusColor: 17129, normalColor: 0, lookUpStr: msg('查看'),
      myStyleName: (exact: boolean, name: string, rank: number) => myStyleName(api, f, exact, name, rank),
      seePlayerInfo: (bean: any) => showPlayerInfo(bean),
      seeAllianceInfo: (bean: any) => showRankAllianceInfo(bean),
    },
    on: {
      ...winClose,
      // clickHandler
      __buttonBar_itemClick: e => { f.isExactMatch = false; f.selectedIndex = e.index ?? 0; f.pageNo = 1; f.searchStr = ''; addObjAry(); readFromServer(); closeRankPopups(); },
      // closeHandler (the ComboBox's close: this client's ComboBox reports a change)
      'myComboBox.change': e => { f.typeId = int(e.item?.data); f.pageNo = 1; f.searchStr = ''; readFromServer(null, -1); },
      __orderSearch_click: orderSearch,
      __nameSearch_click: nameSearch,
      __textInputKey_change: () => textChange(api, 'textInputKey'),
      __toLeftBtn_click: () => changePageNo(-1),
      __toRightBtn_click: () => changePageNo(1),
      __mySearch_click: searchOwer,
      // showHallofFame
      __hallOfFame_click: () => { closeAll(); showPrestigeRank(); },
    },
  };
};
// (RankWin.showcj, for whoever opens the Achievements from here)
export const rankShowCj = () => { closeAll(); showCj(); };

// The "View" cells: seePlayerInfo / seeAllianceInfo of the window (parentDocument)
const useSeePlayer: UseHook = (api, params) => { const outer = useOuter(); return { on: { ___RankWin_inlineComponent9_CheckOutButton1_click: () => outer.seePlayerInfo?.(params?.data) } }; };
const useSeeAlliance: UseHook = (api, params) => { const outer = useOuter(); return { on: { ___RankWin_inlineComponent17_CheckOutButton1_click: () => outer.seeAllianceInfo?.(params?.data) } }; };

// view.module.rank.DgRendererLabel: a Label whose lText / title (a lord's title id) / lStyle setters set its text and style
function DgRendererLabel({ node, ctx, style, props, decl }: CustomProps){
  const p: Record<string, any> = { ...props };
  if (p.lText !== undefined) p.text = p.lText;
  if (p.title !== undefined && p.title !== null) p.text = PlayerInfoTypeManager.getTitle(Number(p.title));
  let d = decl, s = style;
  if (Number(p.lStyle) === 1){ d = { ...decl, ...resolve([], 'commonWorningColorNotRead', undefined) }; if (d.color !== undefined) s = { ...style, color: hex(d.color) }; }
  const L = widgets.Label;
  // (a name too long for its column shows whole when the mouse is over it)
  return <L n={node} props={p} decl={d} style={s} fire={() => {}} ctx={ctx} title={p.toolTip ? String(p.toolTip) : p.text != null && String(p.text).length > 24 ? String(p.text) : undefined} handlers={{}} />;
}

// Wider than the original (Fox): the Hero tab's columns were 80 / 60 / 100 / 60 / 60 / 60 / 60, so a hero's name was
// cut off while the ranking (at most six or seven digits) and the stats (four) had room to spare. These add up to the
// list's width (778), so they are used as they are; a historic hero's name of up to about 36 letters fits in bold.
const HERO_COLUMNS: Record<string, number> = { rank: 60, name: 340, kind: 125, grade: 48, management: 62, power: 55, stratagem: 88 };
function widenHeroColumns(){
  loadLayout('view.module.rank.RankWin').then(l => {
    const find = (n: any): any => (n?.id === '_RankWin_DataGrid3' ? n : (n?.children ?? []).map(find).find(Boolean));
    for (const c of find(l?.root)?.props?.columns ?? []) if (HERO_COLUMNS[c.dataField] !== undefined) c.width = HERO_COLUMNS[c.dataField];
  });
}

export function register(){
  widenHeroColumns();
  registerCheckOutButton();
  custom.set('view.module.rank.DgRendererLabel', DgRendererLabel);
  viewCode.set('view.module.rank.RankWin', useRankWin);
  funcWindowFrame('view.module.rank.RankWin');
  viewCode.set('view.module.rank.RankWin_inlineComponent9', useSeePlayer);
  viewCode.set('view.module.rank.RankWin_inlineComponent17', useSeeAlliance);
}
