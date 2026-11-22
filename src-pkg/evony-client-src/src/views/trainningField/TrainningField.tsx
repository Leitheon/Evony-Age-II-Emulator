// TrainningField.as: the Rally Spot's page of the building window: the city's heroes, March / Maneuver / Wounded
// buttons, "open the gates" (troops go out to fight), and how many of each troop type the city has (TroopTypeUI).
// Also TroopTypeUI, the heroes column's renderer (view.castleInfo.Heros) and HospitalWin (the wounded).
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow, switchToBuildingWindow, closeAll } from '../../ui/windows/allWindows';
import { msg } from '../../data/client';
import { buildingWin } from '../castle/BuildingInfoWin';
import { ImageManager } from '../../shims/factory';
import { HC, openPopup, closePopup, useLabelColumns, labelRows } from '../../shims/military';
import { nested } from '../ui/kit';
import { showArmyInfoTooltip, hideArmyInfoTooltip } from '../barrack/ArmyInfoTooltip';
import type { BuildingBean, HeroBean } from '../../net/protocol';

export const EVENT_SHOW = 'TrainningField.show';
// TrainningField.instance.getBuildingBean(): the Rally Spot whose page was shown last (the march and maneuver
// windows' Back button returns to it)
let lastBean: BuildingBean | null = null;
export function backToTrainningField(){
  const b = lastBean ?? (curCastle()?.buildings ?? []).find(x => x.typeId === 29) ?? null;
  if (b) switchToBuildingWindow(EVENT_SHOW, b); else closeAll();
}
const setCastle = (patch: Record<string, any>) => game.set(s => ({ castles: s.castles.map(c => (c.id === s.curCastleId ? { ...c, ...patch } : c)) }));

const useTrainningField: UseHook = (api) => {
  const b = useSelect(buildingWin, s => s.bean);
  const castle = useSelect(game, s => curCastle(s));
  // refresh(): the gates, and whether a buff keeps them as they are
  useEffect(() => {
    if (!b) return;
    lastBean = b;
    const forced = (castle?.buffs ?? []).some(x => String(x.typeId ?? '').indexOf('ForceopenclosegateBuff') !== -1);
    api.set('tacticsBtn', { enabled: !forced, selected: !!castle?.goOutForBattle });
    // (Flex's Tile gives each TroopTypeUI its measured width, 255: two columns)
    for (let i = 1; i <= 12; i++) api.set(`_TrainningField_TroopTypeUI${i}`, { width: 255, percentWidth: undefined });
    return () => { closePopup(HOSPITAL); };   // destroy(): the wounded window goes with the page
  }, [b?.positionId]);
  return {
    vars: { heroDataAry: castle?.heros ?? [], currentTroop: castle?.troop ?? {}, isGoOut: !!castle?.goOutForBattle },
    on: {
      __campaignBtn_click: () => switchToFuncWindow('NewArmy.open'),
      __maneuverBtn_click: () => switchToFuncWindow('Maneuver.open'),
      __wreckBarrackBtn_click: () => showHospitalWin(),
      __tacticsBtn_click: () => {
        const go = !!api.get('tacticsBtn').selected;
        setCastle({ goOutForBattle: go });
        cmd('army.setArmyGoOut', { castleId: curCastle()!.id, isArmyGoOut: go });
      },
    },
  };
};

// TroopTypeUI: a troop type's picture (its ArmyInfoTooltip on the mouse), name and amount
const useTroopTypeUI: UseHook = (_api, p) => {
  const typeId = Number(p?.imgSrc ?? 0);
  return {
    vars: { typeId, _imgSrc: ImageManager.getTroopSmallLogo(typeId), _amount: p?.amount },
    on: { ___TroopTypeUI_Image1_mouseOver: () => showArmyInfoTooltip(typeId), ___TroopTypeUI_Image1_mouseOut: () => hideArmyInfoTooltip() },
  };
};

// view.castleInfo.Heros (the hero column): face, name, level in the column's colour, and the status icon with its
// name as the tooltip (8: farming)
export function herosVars(h: HeroBean | null | undefined){
  if (!h) return { heroObject: {}, imgPath: null, myStatus: '' };
  let s = h.status ?? 0, myStatus = '';
  if (s === 8) return { heroObject: h, imgPath: ImageManager.getHeroStatusImgMap(HC.HERO_SEND_STATU), myStatus: 'Farming' };
  switch (s){
    case HC.HERO_FREE_STATU: myStatus = msg('空闲'); break;
    case HC.HERO_CHIEF_STATU: myStatus = msg('城守'); break;
    case HC.HERO_GUARD_STATU: myStatus = msg('驻守'); break;
    case HC.HERO_SEND_STATU: myStatus = msg('出征'); break;
    case HC.HERO_SEIZED_STATU: myStatus = msg('俘虏'); break;
    case HC.HERO_BACK_STATU: myStatus = msg('返回'); break;
  }
  return { heroObject: h, imgPath: ImageManager.getHeroStatusImgMap(s), myStatus };
}
export const herosRenderer = (levColor: string): UseHook => (api, p) => {
  useEffect(() => { if (levColor) api.set('levetTxt', { color: levColor }); }, []);
  return { vars: herosVars(p?.data) };
};

// ---------- HospitalWin: the wounded waiting to be healed ----------
const HOSPITAL = 'HospitalWin';
const TYPES = ['archer', 'carriage', 'swordsmen', 'catapult', 'scouter', 'militia', 'pikemen', 'ballista', 'heavyCavalry', 'lightCavalry', 'batteringRam', 'peasants'];
const TYPE_NAME: Record<string, string> = { archer: '弓箭手', ballista: '车弩', batteringRam: '冲车', carriage: '辎重车', catapult: '投石车', heavyCavalry: '铁骑兵', lightCavalry: '轻骑兵', militia: '义兵', peasants: '民夫', pikemen: '枪兵', scouter: '斥候', swordsmen: '刀盾兵' };
const LABELS = { _HospitalWin_DataGridColumn1: (r: any) => (TYPE_NAME[r.type] ? msg(TYPE_NAME[r.type]) : '') };   // checkTypeId
export function showHospitalWin(){
  openPopup('view.module.trainningField.HospitalWin', (api) => {
    const castleId = useSelect(game, s => s.curCastleId);
    const v = api.vars;
    useLabelColumns(api, 'view.module.trainningField.HospitalWin', '_HospitalWin_DataGrid1', LABELS);
    useEffect(() => {
      api.set('checkBox', { selected: !!game.get().player?.autoHeal });
      // updateTroop (SERVER_INJURED_TROOP_UPDATE): the wounded by type, and the gold to heal them
      const off = net.on('server.InjuredTroopUpdate', (d: any) => {
        if (d.castleId !== curCastle()?.id) return;
        const rows = TYPES.map(type => ({ type, amount: d.troop?.[type] ?? 0 })).filter(r => Math.trunc(r.amount) > 0);
        api.setVars({ goldNeed: d.goldNeed ?? 0, dataAry: rows, ...(rows.length > 0 ? { btnEnabled: true } : {}) });
      });
      const offD = net.on('army.disbandInjuredTroop', (r: any) => { if (r.ok !== OK) api.setVars({ btnEnabled: true }); });
      const offC = net.on('army.cureInjuredTroop', (r: any) => { if (r.ok !== OK) api.setVars({ btnEnabled: true }); });
      return () => { off(); offD(); offC(); };
    }, []);
    // refresh(): ask for this city's wounded (the answer comes as an InjuredTroopUpdate)
    useEffect(() => { cmd('army.getInjuredTroop', { castleId: curCastle()!.id }); }, [castleId]);
    const goldNeed: number = v.goldNeed ?? 0;
    return {
      vars: { dataAry: labelRows(v.dataAry ?? [], LABELS), btnEnabled: v.btnEnabled ?? false },
      on: {
        __demobBtn_click: () => { cmd('army.disbandInjuredTroop', { castleId: curCastle()!.id }); api.setVars({ btnEnabled: false }); },
        __cureBtn_click: () => alertWin(msg('治疗这些伤兵需要') + ' ' + goldNeed + ' ' + msg('黄金') + ', ' + msg('你确定要治疗吗'), yes => {
          // cureStart
          if (goldNeed <= (curCastle()?.resource?.gold ?? 0)){
            if (yes){ cmd('army.cureInjuredTroop', { castleId: curCastle()!.id }); api.setVars({ btnEnabled: false }); }
          } else alertWin(msg('当前黄金不够治疗伤兵'));
        }),
        __checkBox_click: () => {
          const on = !!api.get('checkBox').selected;
          game.set(s => ({ player: s.player ? { ...s.player, autoHeal: on } : s.player }));
          cmd('common.setAutoHeal', { autoHeal: on }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); });
        },
        ___HospitalWin_Button3_click: () => api.close?.(),
      },
    };
  }, { offset: true, key: HOSPITAL });
}

export function register(){
  viewCode.set('view.module.trainningField.TrainningField', useTrainningField);
  nested('view.module.trainningField.TroopTypeUI', useTroopTypeUI);
  viewCode.set('view.module.trainningField.TrainningField_inlineComponent2', herosRenderer('#36a400'));
}
