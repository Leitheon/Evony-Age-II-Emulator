// infoWin/ArmyInfoWin.as: an army's details from the army lists: lord, hero, alliance, its troops and what it
// carries; Recall (your own armies) and Stratagem (a trick item used on the army). infoWin/ArmyDetailsWin.as: an
// army from a Troop Movement report (the "Clue" item's list).
import { useMemo } from 'react';
import { popupSized } from './flexKit';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { game, curCastle } from '../../state/game';
import C from '../../data/constants.json';
import type { ArmyBean } from '../../net/protocol';
import type { UseHook } from '../../ui/flex/FlexView';

const AC = (C as any).ArmyConstants ?? {}, TF = (C as any).TFConstants;
// ItemManager.trickItemArray / trickOtherItemArray
const TRICKS = ['player.trick.jctq', 'player.trick.qlbx', 'player.trick.xzxs', 'player.trick.yqxg'];
const TRICKS_OTHER = ['player.trick.bmjs', 'player.trick.gmdg', 'player.trick.ydsr'];

const TROOP_ROWS: Array<[string, string]> = [['peasants', '民夫'], ['militia', '义兵'], ['scouter', '斥候'], ['pikemen', '枪兵'], ['swordsmen', '刀盾兵'], ['archer', '弓箭手'],
  ['lightCavalry', '轻骑兵'], ['heavyCavalry', '铁骑兵'], ['carriage', '辎重车'], ['ballista', '车弩'], ['batteringRam', '冲车'], ['catapult', '投石车']];

// set myArmyBean: the troop rows (types whose count isn't "0") and the resource rows (amounts that aren't 0)
function armyRows(b: ArmyBean){
  const t: any = b.troop ?? {}, troops: any[] = [];
  for (const [k, key] of TROOP_ROWS) if (t[k] !== undefined && String(t[k]) !== '0') troops.push({ army: msg(key), num: t[k] });
  const r: any = b.resource, res: any[] = [];
  if (r != null) for (const [k, key] of [['food', '粮食'], ['wood', '木材'], ['iron', '铁矿'], ['stone', '石料'], ['gold', '黄金']] as const) if (r[k]) res.push({ resource: msg(key), num: r[k] });
  return { troops, res };
}

export function showArmyInfoWin(bean: ArmyBean){
  const use: UseHook = (api) => {
    const rows = useMemo(() => armyRows(bean), [bean]);
    const close = () => api.close?.();
    // callBack(): recall the army
    const callBack = () => cmd('army.callBackArmy', { castleId: curCastle()?.id, armyId: bean.armyId }).then(r => {
      if (r.ok === OK){ alertWin(msg('军队成功召回')); close(); } else alertWin(r.errorMsg ?? '');
    });
    // onJmApply: the trick item chosen in the item selector
    const onJmApply = (item: { id: string } | null | undefined) => {
      if (!item) return;
      cmd('shop.useTrickItem', { castleId: bean.startFieldId, armyid: bean.armyId, itemId: item.id }).then(r => {
        if (r.ok === OK){ alertWin(msg('计谋使用成功')); close(); } else alertWin(r.errorMsg ?? '');
      });
    };
    // jmApply(): your own army gets the four tricks (not Recall Troops when it's stationed), another's the others
    const jmApply = () => {
      const mine = bean.king === game.get().info?.userName;
      const items = mine ? (bean.direction === AC.ARMY_STAY ? TRICKS.filter(x => x !== 'player.trick.qlbx') : TRICKS) : TRICKS_OTHER;
      showItemSelector(items, onJmApply, bean);
    };
    return {
      vars: { armyBean: bean, myTroop: rows.troops, myResource: rows.res },
      on: { ___ArmyInfoWin_Button4_click: close, __callBackBtn_click: callBack, __callBackFriendArmyBtn_click: callBack, __jmBtn_click: jmApply },
    };
  };
  popupSized('view.module.info.infoWin.ArmyInfoWin', use, { modal: true });
}

// SpeedupItemSelector.show(items, callback) with speedType ON_JM_APPLY. The selector is another window's port
// (src/views/ui/speedup); it is used when it offers show(), else the player is told.
function showItemSelector(items: string[], cb: (item: { id: string } | null) => void, armyBean: ArmyBean){
  import('../ui/speedup').then((m: any) => {
    const show = m.SpeedupItemSelector?.show ?? m.showSpeedupItemSelector ?? m.showItemSelector;
    if (typeof show === 'function') show(items, cb, { armyBean, speedType: 'ON_JM_APPLY' });
    else alertWin(msg('计谋'));
  }).catch(() => alertWin(msg('计谋')));
}

// ArmyDetailsWin.checkArmyType
function armyTypeName(t: number){
  const m: Record<number, string> = { [TF.T_PEASANTS]: '民夫', [TF.T_MILITIA]: '义兵', [TF.T_SCOUTER]: '斥候', [TF.T_PIKEMAN]: '枪兵', [TF.T_SWORDSMEN]: '刀盾兵', [TF.T_ARCHER]: '弓箭手',
    [TF.T_LIGHTCAVALRY]: '轻骑兵', [TF.T_HEAVYCAVALRY]: '铁骑兵', [TF.T_CARRIAGE]: '辎重车', [TF.T_BALLISTA]: '车弩', [TF.T_BATTERINGRAM]: '冲车', [TF.T_CATAPULT]: '投石车' };
  return m[t] !== undefined ? msg(m[t]) : null;
}
// TroopMoveList.showDetail(troopMove) -> ArmyDetailsWin.myArmyBean
export function showArmyDetails(ob: any){
  const use: UseHook = (api) => {
    const rows = useMemo(() => {
      const troops: any[] = [], res: any[] = [];
      if (ob && Object.prototype.hasOwnProperty.call(ob, 'troops')){
        if (Array.isArray(ob.troops)) for (const t of ob.troops) troops.push({ army: armyTypeName(Number(t.typeId)), num: Math.trunc(Number(t.count)) || 0 });
        else troops.push({ army: armyTypeName(Number(ob.troops?.typeId)), num: ob.troops?.count });
      }
      if (ob && Object.prototype.hasOwnProperty.call(ob, 'resource')){
        const r = ob.resource ?? {};
        res.push({ resource: msg('粮食'), num: r.food }, { resource: msg('木材'), num: r.wood }, { resource: msg('铁矿'), num: r.iron }, { resource: msg('石料'), num: r.stone }, { resource: msg('黄金'), num: r.gold });
      }
      return { troops, res };
    }, [ob]);
    const close = () => api.close?.();
    return { vars: { armyOb: ob ?? {}, troops: rows.troops, myResource: rows.res }, on: { ___ArmyDetailsWin_Button2_click: close, __closeBtn_click: close } };
  };
  popupSized('view.module.info.infoWin.ArmyDetailsWin', use, { modal: true });
}
