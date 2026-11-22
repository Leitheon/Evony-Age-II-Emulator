// Tavern.as: the Inn's page of the building window: the heroes for hire (with their fee), Hire (HireHero), Hero
// Hunting (a new list, with the item) and Hearsay (TavernNewsWin, from level 5).
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { createStore, useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { msg } from '../../data/client';
import { liveResource } from '../../shims/resources';
import { openPopup, useLabelColumns, labelRows, ensureCheckOutButton } from '../../shims/military';
import { gotoPurchasePage } from '../ui/dialogs';
import { useParentVars } from '../ui/kit';
import { buildingWin } from '../castle/BuildingInfoWin';
import type { HeroBean } from '../../net/protocol';

export const EVENT_SHOW = 'Tavern.show';
const LAYOUT = 'view.module.tavern.Tavern';
const FEE = { _Tavern_DataGridColumn7: (r: any) => String((r.level ?? 0) * 1000) };   // itemChangeValue

// the Tavern instance's list (its listeners hear the replies whoever asked)
const tavern = createStore<{ dataP: HeroBean[]; curRemianCount: number }>({ dataP: [], curRemianCount: 0 });
let curHeroStr = '';
let listening = false;
function listen(){
  if (listening) return; listening = true;
  net.on('hero.getHerosListFromTavern', (r: any) => { if (r.ok === OK) tavern.set({ dataP: r.heros ?? [], curRemianCount: r.posCount ?? 0 }); });
  // onHireHeroResponse: the hired hero leaves the list
  net.on('hero.hireHero', (r: any) => {
    if (r.ok === OK) tavern.set(s => ({ dataP: s.dataP.filter(h => h.name !== curHeroStr) }));
    else alertWin(r.errorMsg ?? '');
  });
  // onRefreshHeroList
  net.on('hero.refreshHerosListFromTavern', (r: any) => {
    if (r.ok === OK) tavern.set({ dataP: r.heros ?? [] });
    else if (r.errorMsg === 'Insufficient game coins.') alertWin(r.errorMsg, yes => { if (yes) gotoPurchasePage(); }, msg('元宝充值'), msg('取消'));
    else alertWin(r.errorMsg ?? '');
  });
}
const refreshList = () => cmd('hero.refreshHerosListFromTavern', { castleId: curCastle()!.id });

const useTavern: UseHook = (api) => {
  const b = useSelect(buildingWin, s => s.bean);
  const { dataP, curRemianCount } = useSelect(tavern, s => s);
  useLabelColumns(api, LAYOUT, '_Tavern_DataGrid1', FEE);
  // refresh(): when shown, and when the Inn's level changes (onBuildingStatusChange)
  useEffect(() => { if (b) cmd('hero.getHerosListFromTavern', { castleId: curCastle()!.id }); }, [b?.positionId, b?.level]);
  const isShowFlag = (b?.level ?? 0) >= 5;
  return {
    vars: {
      dataP: labelRows(dataP, FEE), hireStr: msg('招募'),
      // onHireHero(data), from the Hire buttons
      onHireHero: (h: HeroBean) => { curHeroStr = h.name ?? ''; showHireHero(h, curRemianCount); },
    },
    on: {
      // Hero Hunting: with the item, or buying it
      ___Tavern_Button1_click: () => alertWin(msg('是否使用招贤榜'), yes => {
        if (!yes) return;
        if (game.get().items.some(i => i.id === 'consume.refreshtavern.1' && (i.count ?? 0) > 0)) refreshList();
        else alertWin(msg('物品不足确定购买'), buy => { if (buy) refreshList(); }, msg('确定'), msg('取消'));
      }),
      ___Tavern_Button2_click: () => { if (isShowFlag) switchToFuncWindow('TavernNewsWin.open'); else alertWin(msg('客栈等级不够')); },
    },
  };
};
// The Hire button cell
const useHireCell: UseHook = (_api, p) => {
  const parent = useParentVars();
  return { on: { ___Tavern_inlineComponent2_CheckOutButton1_click: () => parent.onHireHero?.(p?.data) } };
};

// HireHero.as: a hero's face and figures, and what hiring takes: a free place in the Feasting Hall, gold (level
// x 1000), and the jewel some heroes ask for.
export function showHireHero(h: HeroBean, posCount: number){
  const count = game.get().items.find(i => i.id === h.itemId)?.count ?? 0;
  const dataP = [
    { needCondition: msg('招贤馆空闲'), needAmount: 1, curAmount: posCount },
    { needCondition: msg('消耗黄金'), needAmount: (h.level ?? 0) * 1000, curAmount: Math.floor(liveResource(curCastle())?.gold ?? 0) },
    { needCondition: msg('珠宝需求'), needAmount: h.itemAmount ?? 0, curAmount: count },
  ];
  openPopup('view.module.tavern.HireHero', (api) => ({
    vars: { heroMes: h, dataP },
    on: {
      ___HireHero_Button1_click: () => { cmd('hero.hireHero', { castleId: curCastle()!.id, heroName: h.name }); api.close?.(); },
      ___HireHero_Button2_click: () => api.close?.(),
    },
  }), { modal: false, key: 'HireHero' });
}

export function register(){
  listen();
  ensureCheckOutButton();
  viewCode.set(LAYOUT, useTavern);
  viewCode.set('view.module.tavern.Tavern_inlineComponent2', useHireCell);
}
