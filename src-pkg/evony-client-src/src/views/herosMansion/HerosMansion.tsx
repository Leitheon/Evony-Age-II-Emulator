// HerosMansion.as: the Feasting Hall's page of the building window: the city's heroes (the lord's own king or queen
// in yellow), Recall for a hero out marching or stationed, View (HeroProperties), Recruit (to the Inn), Appoint
// Mayor (CastleChief) and Recall Old Subordinates. Also HeroLabel, CastleChief and HeroDescribeWin.
import { useEffect } from 'react';
import { viewCode, custom, type UseHook, type CustomProps } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { switchToBuildingWindow } from '../../ui/windows/allWindows';
import { msg } from '../../data/client';
import { ItemEumDefine } from '../../shims/eum';
import { HC, BC, openPopup, closePopup, heroStatusText, ensureCheckOutButton } from '../../shims/military';
import { labelOf, useParentVars } from '../ui/kit';
import { buildingWin } from '../castle/BuildingInfoWin';
import { showHeroProperties, HERO_PROPERTIES } from './HeroProperties';
import type { HeroBean } from '../../net/protocol';

export const EVENT_SHOW = 'HerosMansion.show';

const useHerosMansion: UseHook = () => {
  const b = useSelect(buildingWin, s => s.bean);
  const heros = useSelect(game, s => curCastle(s)?.heros ?? []);
  // destroy(): HeroProperties goes with the page
  useEffect(() => () => closePopup(HERO_PROPERTIES), [b?.positionId]);
  return {
    vars: {
      dataP: heros, isKingOrQueen: 2, backStr: msg('召回'), lookupStr: msg('查看'),
      seeAbout: (h: HeroBean) => showHeroProperties(h),
      // heroCallBack: back from a march or a station
      heroCallBack: (h: HeroBean) => cmd('hero.callBackHero', { castleId: curCastle()!.id, heroId: h.id }).then(r => alertWin(r.ok === OK ? msg('英雄返回') : r.errorMsg ?? '')),
    },
    on: {
      // onTavern: the city's Inn
      ___HerosMansion_Button1_click: () => { const t = (curCastle()?.buildings ?? []).find(x => x.typeId === BC.TYPE_TAVERN); if (t) switchToBuildingWindow('Tavern.show', t); },
      // onCastleChief: the mayor now, and the free heroes
      ___HerosMansion_Button2_click: () => {
        const free = heros.filter(h => h.status === HC.HERO_FREE_STATU), chief = heros.find(h => h.status === HC.HERO_CHIEF_STATU) ?? null;
        showCastleChief(chief, free);
      },
      // onBtnCallOld: UICallEscape
      ___HerosMansion_Button3_click: () => { import('../ui/dialogs').then(m => m.showCallEscape()).catch(e => console.error(e)); },
    },
  };
};
// Recall and View, in the list
const useRecallCell: UseHook = (_api, p) => { const parent = useParentVars(); return { on: { ___HerosMansion_inlineComponent8_CheckOutButton1_click: () => parent.heroCallBack?.(p?.data) } }; };
const useViewCell: UseHook = (_api, p) => { const parent = useParentVars(); return { on: { ___HerosMansion_inlineComponent9_CheckOutButton1_click: () => parent.seeAbout?.(p?.data) } }; };

// HeroLabel: a Label whose office (a hero's status) or goodName (an item) setter writes its text
function HeroLabel(cp: CustomProps){
  const p = cp.props;
  const text = p.goodName !== undefined && p.goodName !== null ? ItemEumDefine.getItemEum(String(p.goodName))?.name ?? '' : p.office !== undefined && p.office !== null ? heroStatusText(Number(p.office)) : p.text;
  return <>{labelOf({ ...cp, props: { styleName: 'tableContent2', ...p } }, text)}</>;
}

// ---------- CastleChief: dismiss the mayor, or appoint one of the free heroes ----------
export function showCastleChief(chief: HeroBean | null, free: HeroBean[]){
  const heroFreeList = free.map((h, i) => ({ label: h.name, data: i }));
  openPopup('view.module.herosMansion.CastleChief', (api) => {
    const close = () => api.close?.();
    const answer = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK) close(); else alertWin(r.errorMsg ?? ''); };
    return {
      vars: { heroMes: chief ?? {}, heroFreeList },
      on: {
        ___CastleChief_Button1_click: () => cmd('hero.dischargeChief', { castleId: curCastle()!.id }).then(answer),
        // onHireChief: the hero picked by name
        ___CastleChief_Button2_click: () => {
          const i = Number(api.get('heroFreeCB').selectedIndex ?? 0), name = heroFreeList[i]?.label;
          const h = free.find(x => x.name === name) ?? free[free.length - 1];
          if (h) cmd('hero.promoteToChief', { castleId: curCastle()!.id, heroId: h.id }).then(answer);
        },
        ___CastleChief_Button3_click: close,
      },
    };
  }, { offset: true, key: 'CastleChief' });
}

// ---------- HeroDescribeWin: a historic hero's story ----------
export function showHeroDescribe(text: string){
  openPopup('view.module.herosMansion.HeroDescribeWin', (api) => {
    useEffect(() => { api.set('desc', { text }); }, []);
    return { on: { ___HeroDescribeWin_Button1_click: () => api.close?.() } };
  }, { offset: true, key: 'HeroDescribeWin' });
}

export function register(){
  ensureCheckOutButton();
  viewCode.set('view.module.herosMansion.HerosMansion', useHerosMansion);
  viewCode.set('view.module.herosMansion.HerosMansion_inlineComponent8', useRecallCell);
  viewCode.set('view.module.herosMansion.HerosMansion_inlineComponent9', useViewCell);
  custom.set('view.module.herosMansion.HeroLabel', cp => <HeroLabel {...cp} />);
}
