// The colony views of the city list (view/castleList):
//   ColonyList            beside a city with colonies (or a suzerain), opened by hovering it: its colonies, six at a
//                         time, or the suzerain alone; it closes a second after the mouse leaves the city, at once
//                         when it leaves the list
//   ColonyLogo            one colony / the suzerain: hover for SuzerainInfoTooltip, click for ColonyInfoWin /
//                         SuzerainInfoWin
//   ColonyInfoWin         a colony: its lord, the resources / troops / heroes it has (ColonyResourceProduce,
//                         ColonyAllArmy, ColonieAllHeros), redeploy population / draft / disarm / sow discord, abandon,
//                         and the suppression army setting (ArmyInColonie)
//   SuzerainInfoWin       the suzerain: uprise, or a commission quest against it
import { useEffect, useRef } from 'react';
import { FlexView, viewCode, type UseHook } from '../../ui/flex/FlexView';
import { addPopup } from '../../ui/windows/popups';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { curCastle } from '../../state/game';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { showTooltip, hideTooltip } from '../ui/tooltip';
import { openPopup } from '../ui/kit';
import { COL } from './util';
import type { CastleBean, ColonyBean, TroopBean } from '../../net/protocol';

// ---------- ColonyList ----------
interface Row { cbean: ColonyBean | null; castle: CastleBean | null; pageN?: number }
const KEY = 'view.castleList.ColonyList';
let closeList: (() => void) | null = null;
let closeTimer = 0;
export function cancelCloseColonyList(){ clearTimeout(closeTimer); closeTimer = 0; }
// CastleLogo.logoOutHandle: closeListTimer (one second)
export function scheduleCloseColonyList(){ cancelCloseColonyList(); closeTimer = window.setTimeout(() => { closeList?.(); }, 1000); }

// CastleLogo.setColonyList + ColonyList.setCastleBean
export function showColonyList(castle: CastleBean, colonies: ColonyBean[], at: { x: number; y: number }){
  const colonyArr = colonies.filter(c => c.status !== COL.COLONY_STATUS_ATTACKING);
  const suzerain = colonyArr.find(c => c.relation === COL.COLONY_RELATION_BEING_COLONIED) ?? null;
  // loadOk: the colonies, then empty places up to six
  const rows: Row[] = colonyArr.map((c, i) => ({ cbean: c, castle, pageN: i + 1 }));
  while (rows.length < 6) rows.push({ cbean: null, castle: null });
  const params = { castle, rows, colonyNum: colonyArr.length, suzerain, btnEna: colonyArr.length > 6 };
  const remove = addPopup(() => (
    <div onMouseEnter={cancelCloseColonyList} onMouseLeave={() => closeList?.()}>
      <FlexView type={KEY} use={useColonyList} params={params} style={{ position: 'relative', width: 85, height: 365 }} />
    </div>
  ), { key: KEY, x: at.x, y: at.y });
  closeList = () => { remove(); closeList = null; hideTooltip('suzerainTip'); };
}

const useColonyList: UseHook = (api, p) => {
  const rows: Row[] = p?.rows ?? [];
  const scroll = api.vars.scroll ?? 0;
  const isShowSuzerain = !!p?.suzerain;
  // clonieListPosition: a row up / down
  const move = (d: number) => { const s = scroll + d; if (d < 0 ? scroll > 0 : scroll < rows.filter(r => r.cbean).length - 6) api.setVars({ scroll: s }); };
  const logo = (c: ColonyBean, castle: CastleBean, key: string | number, top: number, pageN?: number) => (
    <div key={key} style={{ position: 'absolute', left: 0, top, width: 70, height: 40 }}>
      <ColonyLogo colony={c} castle={castle} pageN={pageN ?? 0} colonyNum={p?.colonyNum ?? 0} rows={rows} />
    </div>
  );
  return {
    vars: { isShowSuzerain, btnEna: !!p?.btnEna, itemArray: rows },
    slots: {
      colonielist: (
        <div data-v="colonielist" style={{ position: 'absolute', top: 52, left: 9, width: 70, height: 263, overflow: 'hidden' }}>
          {rows.slice(scroll, scroll + 6).map((r, i) => (
            <div key={scroll + i} style={{ position: 'absolute', left: 0, top: i * 44, width: 70, height: 44 }}>
              <FlexView type="view.castleList.ColonyList_inlineComponent1" vars={{ data: r }} params={{ data: r }} use={useColonyRow} style={{ position: 'relative', width: 70, height: 40 }} />
            </div>
          ))}
        </div>
      ),
      // showColonyList: the suzerain alone
      colonyList: p?.suzerain ? <div data-v="colonyList" style={{ position: 'absolute', left: 6, top: 7, width: 62, height: 34, overflow: 'hidden' }}>{logo(p.suzerain, p.castle, 's', 0)}</div> : null,
    },
    on: { ___ColonyList_Button1_click: () => move(-1), ___ColonyList_Button2_click: () => move(1) },
  };
};
// ColonyList_inlineComponent1: a row's logo (hidden for an empty place)
const useColonyRow: UseHook = (_api, params) => {
  const r: Row = params?.data ?? { cbean: null, castle: null };
  return { slots: { _ColonyList_inlineComponent1_ColonyLogo1: r.cbean && r.castle ? <div style={{ position: 'absolute', left: 5, top: 4, width: 60, height: 33 }}><ColonyLogo colony={r.cbean} castle={r.castle} pageN={r.pageN ?? 0} colonyNum={0} rows={[]} /></div> : null } };
};

// ---------- ColonyLogo ----------
function ColonyLogo({ colony, castle, pageN, rows }: { colony: ColonyBean; castle: CastleBean; pageN: number; colonyNum: number; rows: Row[] }){
  const known = colony.relation === COL.COLONY_RELATION_BEING_COLONIED || colony.relation === COL.COLONY_RELATION_COLONYING;
  // click: a colony's window, or the suzerain's
  const click = () => {
    if (colony.relation === COL.COLONY_RELATION_COLONYING){
      closeList?.();
      const list = rows.length ? rows.filter(r => r.cbean) : [{ cbean: colony, castle, pageN: 1 }];
      showColonyInfoWin(colony, castle, list.length, pageN || 1, list);
    } else if (colony.relation === COL.COLONY_RELATION_BEING_COLONIED){
      closeList?.();
      showSuzerainInfoWin(colony, castle);
    }
  };
  return (
    <div style={{ position: 'relative', width: 60, height: 33, cursor: 'pointer' }} onClick={e => { e.stopPropagation(); click(); }}
      onMouseEnter={() => { if (known) showTooltip({ type: 'view.castleList.SuzerainInfoTooltip', use: useSuzerainInfoTooltip, params: { colonyBean: colony, isColony: colony.relation !== COL.COLONY_RELATION_BEING_COLONIED } }, { key: 'suzerainTip' }); }}
      onMouseLeave={() => { if (known) hideTooltip('suzerainTip'); }}>
      <FlexView type="view.castleList.ColonyLogo" use={useColonyLogo} params={{ colonyBean: colony }} style={{ position: 'relative', width: 60, height: 33, pointerEvents: 'none' }} />
    </div>
  );
}
const useColonyLogo: UseHook = (_api, p) => ({ vars: { colonyBean: p?.colonyBean ?? {} } });
const useSuzerainInfoTooltip: UseHook = (_api, p) => ({ vars: { colonyBean: p?.colonyBean ?? {}, isColony: !!p?.isColony } });

// ---------- SuzerainInfoWin ----------
let suzerainEnable = true;
export function showSuzerainInfoWin(colony: ColonyBean, castle: CastleBean){
  // setCastleBean: Uprise only while the city is occupied
  if (colony.status !== COL.COLONY_STATUS_OCCUPIED) suzerainEnable = false;
  openPopup('view.castleList.SuzerainInfoWin', (api) => {
    const enableBtn = api.vars.enableBtn ?? suzerainEnable;
    const uprise = () => {
      suzerainEnable = false; api.setVars({ enableBtn: false });
      cmd('colony.uprise', { castleId: curCastle()!.id }).then(r => {
        if (r.ok === OK) alertWin("Uprise started!  Your city's army fight your suzerain’s suppression army in 30 minutes. Prepare yourself!");
        else alertWin(r.errorMsg ?? '');
      });
    };
    return {
      vars: { colonyBean: colony, castleBean: castle, enableBtn },
      on: {
        ___SuzerainInfoWin_Button2_click: () => api.close?.(),
        // onQuestBtnClick: a commission quest against the suzerain (MainWin.issueQuestPos)
        ___SuzerainInfoWin_Button1_click: () => switchToFuncWindow('QuestWin.open', { issueQuestPos: castle.fieldId }),
        ___SuzerainInfoWin_ColonizeActionBtn1_click: uprise,
      },
    };
  }, { key: 'SuzerainInfoWin' });
}

// ---------- ColonyInfoWin ----------
let closeInfo: (() => void) | null = null;
export function showColonyInfoWin(colony: ColonyBean, castle: CastleBean, totalPage: number, curPage: number, colonyArr: Row[]){
  closeInfo?.();
  const close = openPopup('view.castleList.ColonyInfoWin', (api) => useColonyInfoWin(api, { colony, castle, totalPage, curPage, colonyArr }), { key: 'ColonyInfoWin' });
  closeInfo = () => { close(); closeInfo = null; };
}
const VIEWS = ['allResourceView', 'allTroopView', 'allHerosView'];
function useColonyInfoWin(api: any, p: { colony: ColonyBean; castle: CastleBean; totalPage: number; curPage: number; colonyArr: Row[] }){
  const v = api.vars;
  const curPage: number = v._curPage ?? p.curPage;
  const colonyBean: ColonyBean = v.colonyBean ?? p.colony;
  const castleBean = p.castle;
  const busy = useRef({ selectType: '', levyType: '', endStr: '' }).current;
  // getColonyInfo: the colony as the server sees it now
  const getColonyInfo = (c: ColonyBean = colonyBean) => cmd('colony.overviewColonialCastle', { castleId: castleBean.id, targetCastleId: c.castleId }).then(r => {
    if (r.ok === OK) api.setVars({ currCastleBean: (r as any).castleBean ?? null }); else alertWin(r.errorMsg ?? '');
  });
  // setColony + init (on the first render): the resources page
  const setColony = (c: ColonyBean, page: number) => {
    api.setVars({ colonyBean: c, _curPage: page, abandBtn: c.status !== COL.COLONY_STATUS_ABANDON, currCastleBean: null });
    if (c.isCanOverview) getColonyInfo(c);
    showResourcePage();
    api.set('buttonBar', { selectedIndex: 0 });
  };
  const showResourcePage = () => {
    api.set('levyBtn', { visible: true }); api.set('viewDg', { visible: true }); api.set('colonyViewstack', { visible: true, selectedChild: 'allResourceView' });
    api.set('ArmyInColonieView', { visible: false });
  };
  const showArmyPage = () => {
    api.set('levyBtn', { visible: false }); api.set('viewDg', { visible: false }); api.set('colonyViewstack', { visible: false });
    api.set('ArmyInColonieView', { visible: true, refreshSeq: (api.get('ArmyInColonieView').refreshSeq ?? 0) + 1 });
  };
  useEffect(() => {
    setColony(p.colony, p.curPage);
    // the grid's rows are plain words (its renderer is a Label showing them)
    api.set('_ColonyInfoWin_DataGrid1', { columns: [{ headerText: 'Select View', textAlign: 'left' }], dataProvider: ['resource', 'troops', 'hero'] });
  }, []);
  const showPage = (d: number) => {
    const page = curPage + d;
    if (page >= 1 && page <= p.totalPage){ const c = p.colonyArr[page - 1]?.cbean; if (c) setColony(c, page); }
  };
  // levyResponse
  const levyResponse = (r: any) => {
    if (r.ok === OK){
      api.setVars({ colonyBean: { ...colonyBean, isCanLevy: false } });
      if (busy.selectType === 'resource') alertWin(String(r.amount) + ' amount of ' + busy.levyType);
      else if (busy.selectType === 'army') alertWin(busy.levyType + String(r.amount) + ' ' + r.armyType + busy.endStr);
      getColonyInfo();
    } else alertWin(r.errorMsg ?? '');
  };
  const levy = (c: 'colony.levyPopulation' | 'colony.levyArmy' | 'colony.reduceArmaments', type: string, levyType: string, endStr = '') => {
    Object.assign(busy, { selectType: type, levyType, endStr });
    cmd(c, { castleId: castleBean.id, targetCastleId: colonyBean.castleId }).then(levyResponse);
  };
  const sowDiscord = () => {
    busy.selectType = 'hero';
    cmd('colony.sowDiscord', { castleId: castleBean.id, targetCastleId: colonyBean.castleId }).then(r => {
      if (r.ok === OK){ api.setVars({ colonyBean: { ...colonyBean, isCanLevy: false } }); alertWin("You have cast Sow Discord on the city and successfully decreased all heroes' loyalty by some amount in it."); getColonyInfo(); }
      else alertWin(r.errorMsg ?? '');
    });
  };
  const abandon = () => cmd('colony.abandonColony', { castleId: castleBean.id, targetCastleId: colonyBean.castleId }).then(r => {
    if (r.ok === OK){ api.setVars({ abandBtn: false }); alertWin('Abandon successfully!'); }
    else if (r.ok === -200) import('../../shims/buildingsFund').then(m => m.securityCodeWin(1, r.errorMsg));
    else alertWin(r.errorMsg ?? '');
  });
  const cur: CastleBean | null = v.currCastleBean ?? null;
  return {
    vars: { colonyBean, castleBean, currCastleBean: cur ?? {}, _curPage: curPage, _totalPage: p.totalPage, abandBtn: v.abandBtn ?? false, dataArr: ['resource', 'troops', 'hero'] },
    uses: { allResourceView: useColonyResourceProduce, allTroopView: useColonyAllArmy, allHerosView: useColonieAllHeros, ArmyInColonieView: useArmyInColonie },
    on: {
      ___ColonyInfoWin_Button8_click: () => closeInfo?.(),
      ___ColonyInfoWin_Button1_click: () => showPage(-1), ___ColonyInfoWin_Button2_click: () => showPage(1),
      ___ColonyInfoWin_Button3_click: abandon,
      ___ColonyInfoWin_Button4_click: () => levy('colony.levyPopulation', 'resource', 'Population redeployed!'),
      ___ColonyInfoWin_Button5_click: () => levy('colony.levyArmy', 'army', 'You have drafted ', ' from the city.'),
      ___ColonyInfoWin_Button6_click: () => levy('colony.reduceArmaments', 'army', 'You have disarmed ', ' in the city.'),
      ___ColonyInfoWin_Button7_click: sowDiscord,
      __buttonBar_itemClick: (e: any) => { if (e.index === 0) showResourcePage(); else if (e.index === 1) showArmyPage(); },
      // clickHandler: the grid picks the page
      ___ColonyInfoWin_DataGrid1_itemClick: (e: any) => { const id = VIEWS[e.index ?? -1]; if (id) api.set('colonyViewstack', { selectedChild: id }); },
    },
  };
}
// The pages show what ColonyInfoWin hands them.
const useColonyResourceProduce: UseHook = (_api, p) => ({ vars: { _resource: p?.setResourceBean ?? {}, castleBean: p?.setCastleBean ?? {}, colonyBean: p?.setColony ?? {} } });
const useColonyAllArmy: UseHook = (_api, p) => ({ vars: { _troop: p?.setTroopStrBean ?? {}, castleBean: p?.setCastleBean ?? {}, colonyBean: p?.setColony ?? {} } });
const useColonieAllHeros: UseHook = (_api, p) => ({ vars: { _herosArray: p?.setHeroArray ?? [], castleBean: p?.setCastleBean ?? {}, colonyBean: p?.setColony ?? {} } });

// ---------- ArmyInColonie: the suppression army (a percentage of each troop type) ----------
const TROOPS = ['peasants', 'militia', 'scouter', 'pikemen', 'swordsmen', 'archer', 'lightCavalry', 'heavyCavalry', 'carriage', 'ballista', 'batteringRam', 'catapult'] as const;
const useArmyInColonie: UseHook = (api, p) => {
  const castle: CastleBean | null = p?.setCastleBean ?? null;
  const target: number | undefined = p?.showArmyInColony?.castleId;
  const values = useRef<Record<string, number>>({}).current;
  const v = api.vars;
  // refresh: the current setting and the cool-down
  const refresh = () => {
    if (!castle || target === undefined) return;
    api.setVars({ showItem: false, reduceEnable: false });
    cmd('colony.getDeployTroopsInfo', { castleId: castle.id, targetCastleId: target }).then(r => {
      if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
      api.setVars({ troop: (r as any).troopBean ?? {}, endAt: Date.now() + Number((r as any).reduceCoolDown ?? 0) });
    });
  };
  useEffect(() => { if (p?.visible) refresh(); }, [p?.refreshSeq]);
  useEffect(() => { for (const t of TROOPS) api.set(t, { onValueChange: (n: number) => { values[t] = n; } }); }, []);
  // onTimeCount: Save Changes waits out the cool-down
  useEffect(() => {
    if (!v.endAt) return;
    const tick = () => {
      const left = v.endAt - Date.now();
      if (left <= 0){ api.setVars({ reduceEnable: true, tooltips: '' }); return true; }
      api.setVars({ tooltips: 'You can modify your deploying troops again in ' + barTime(left / 1000) + ' .' });
      return false;
    };
    if (tick()) return;
    const t = setInterval(() => { if (tick()) clearInterval(t); }, 1000);
    return () => clearInterval(t);
  }, [v.endAt]);
  // send
  const send = () => {
    if (!castle || target === undefined) return;
    const tb: TroopBean = {};
    for (const t of TROOPS) (tb as any)[t] = Math.abs(Math.trunc(values[t] ?? Number(v.troop?.[t] ?? 0)));
    cmd('colony.setDeployTroops', { castleId: castle.id, targetCastleId: target, troopBean: tb }).then(r => { if (r.ok === OK){ refresh(); alertWin(msg('保存成功')); } else alertWin(r.errorMsg ?? ''); });
  };
  return {
    vars: { troop: v.troop ?? {}, showItem: v.showItem ?? false, addHandle: v.addHandle ?? false, reduceEnable: v.reduceEnable ?? false, tooltips: v.tooltips ?? '' },
    on: { ___ArmyInColonie_Button1_click: refresh, ___ArmyInColonie_Button2_click: send },
  };
};
import { barSecondToString as barTime } from '../ui/kit';

export function register(){
  viewCode.set('view.castleList.ColonyResourceProduce', useColonyResourceProduce);
  viewCode.set('view.castleList.ColonyAllArmy', useColonyAllArmy);
  viewCode.set('view.castleList.ColonieAllHeros', useColonieAllHeros);
  viewCode.set('view.castleList.ArmyInColonie', useArmyInColonie);
  viewCode.set('view.castleList.SuzerainInfoTooltip', useSuzerainInfoTooltip);
  viewCode.set('view.castleList.ColonyLogo', useColonyLogo);
}
