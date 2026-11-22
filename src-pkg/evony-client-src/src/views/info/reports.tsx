// The report pages (view.module.info.reports.*) and their parts (reports.ReportUi.*). Each page's
// setXmlObj(obj, startPos, targetPos) / set xmlObj arrives from PublicReportDetail as the xmlArgs / xmlObj
// property; each part's setters (attackObj, troopsObj, resourceObj...) arrive as the properties its page's
// bindings set. Parts that the AS added in code (UICache + container.addChild) are drawn with dynSlot.
import { useEffect, useMemo, useRef } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { msg } from '../../data/client';
import { ImageManager } from '../../shims/factory';
import { TroopEumDefine, FortificationEumDefine, BuildingEumDefine, TechEumDefine, ItemEumDefine } from '../../shims/eum';
import C from '../../data/constants.json';
import { each, isAC } from './xml';
import { autoSized, dynSlot, clickSlot, type DynItem } from './flexKit';
import { showArmyDetails } from './ArmyWins';

const OC = (C as any).ObjConstants;
const R = 'view.module.info.reports.', U = 'view.module.info.reports.ReportUi.';
const TROOP_TYPE_UI = 'view.module.trainningField.TroopTypeUI';
const isObj = (x: any) => x !== null && x !== undefined && typeof x === 'object';
const orNull = (x: any) => (x === undefined ? null : x);
// an AS int: anything else becomes 0
const toInt = (x: any) => Math.trunc(Number(x)) || 0;

// LevyTypeTransform.levyTypeTransf: a mission's name in a troop movement report (an unknown mission keeps the
// last name, as the AS's static did)
let lastLevy: string | undefined;
export const LevyTypeTransform = {
  levyTypeTransf(t: number){
    const k = ({ [OC.ARMY_MISSION_CONSTRUCT]: '任务筑城', [OC.ARMY_MISSION_OCCUPY]: '任务攻击', [OC.ARMY_MISSION_SCOUT]: '任务侦察', [OC.ARMY_MISSION_SEND]: '任务派遣',
      [OC.ARMY_MISSION_TRANS]: '任务运输', [OC.ARMY_MISSION_COLONIZE]: '任务殖民', [OC.ARMY_MISSION_ANTI_COLONIAL]: '任务反殖民', [OC.ARMY_MISSION_SUPPRESS]: '任务殖民' } as Record<number, string>)[Number(t)];
    if (k) lastLevy = msg(k);
    return lastLevy;
  },
};
// GetItem.getItems: item names from "id1,id2,..."
export const GetItem = {
  getItems(s: string){
    const a = String(s ?? '').split(',');
    if (a.length > 1){ let out = ''; for (const id of a) out += (ItemEumDefine.getItemEum(id)?.name ?? 'null') + ','; return out; }
    return ItemEumDefine.getItemEum(String(s))?.name ?? '';
  },
};

// troop or fortification (fortifications are type 14 and up)
const troopName = (t: number) => (t >= 14 ? FortificationEumDefine.getFortificationEumByType(t)?.name : TroopEumDefine.getTroopEumByType(t)?.name) ?? '';
const troopLogo = (t: number) => (t >= 14 ? ImageManager.getFortSmallLogo(t) : ImageManager.getTroopSmallLogo(t));

// TroopTypeUI (the Training Field's troop row: icon, name, amount), set as the AS did: imgSrc = type, amount.
// Its own code is another task's; this is used when none is registered.
const useTroopTypeUI: UseHook = (_api, p) => ({ vars: { _imgSrc: ImageManager.getTroopSmallLogo(Number(p?.imgSrc)), typeId: Number(p?.imgSrc), _amount: p?.amount, bakTypeId: Number(p?.imgSrc) } });
const troopTypeUI = (typeId: any, amount: any): DynItem => ({ type: TROOP_TYPE_UI, params: { imgSrc: Number(typeId), amount }, use: useTroopTypeUI });

// ---------- the pages ----------
const args = (p: any): any[] => (Array.isArray(p?.xmlArgs) ? p.xmlArgs : []);

const useTradeReportDetail: UseHook = (_a, p) => ({ vars: { obj: p?.xmlObj ?? {} } });
const usePolicyReportDetail: UseHook = (_a, p) => ({ vars: { obj: p?.xmlObj ?? {} } });
const useUprisingReportDetail: UseHook = (_a, p) => { const [obj, castlePos] = args(p); return { vars: { obj: obj ?? {}, castlePos } }; };

const useHeroEscapeReportDetail: UseHook = (_a, p) => {
  const [obj, castlePos] = args(p);
  const heroNames = isAC(obj?.heroName) ? Array.from(obj.heroName).join(',') : obj?.heroName;
  return { vars: { heroNames: heroNames ?? '', castlePos } };
};

const useTroopDieReportDetail: UseHook = (_a, p) => {
  const [obj, castlePos] = args(p);
  const items = useMemo(() => each(obj?.troopUnit).map(u => troopTypeUI(u.typeId, -u.count)), [obj]);
  return { vars: { castlePos }, slots: { troopTypeContainer: dynSlot('troopTypeContainer', items) } };
};

// BattleReportDetail.setXmlObj
const useBattleReportDetail: UseHook = (_a, p) => {
  const [obj, startPos, targetPos] = args(p);
  const v = useMemo(() => {
    const o: any = obj ?? {};
    let timeText: string | null = null, colonizationText: string | null = null, coloniSuppressText: string | undefined, upriseSuppressText: string | undefined;
    if (o.isColonial && o.isAttackSuccess){
      timeText = msg('臣服期时间', o.colonialStartTime, o.colonialEndTime);
      colonizationText = msg(o.isAttack ? '宗主臣服描述' : '附属臣服描述');
    }
    const has = Object.prototype.hasOwnProperty.call(o, 'isAttackSuccess');
    if (o.isSuppress){
      if (o.isAttack) coloniSuppressText = msg(has ? (o.isAttackSuccess ? '臣服期镇压描述宗主城成功' : '臣服期镇压描述宗主城失败') : '臣服期镇压描述宗主城成功');
      else coloniSuppressText = msg(has ? (o.isAttackSuccess ? '臣服期镇压描述附属城失败' : '臣服期镇压描述附属城成功') : '臣服期镇压描述附属城失败');
    }
    if (o.isUprising){
      if (o.isAttack) upriseSuppressText = msg(has ? (o.isAttackSuccess ? '起义镇压描述宗主城成功' : '起义镇压描述宗主城失败') : '起义镇压描述宗主城成功');
      else upriseSuppressText = msg(has ? (o.isAttackSuccess ? '起义镇压描述附属城失败' : '起义镇压描述附属城成功') : '起义镇压描述附属城失败');
    }
    const bakTroopObj = orNull(o.backTroop);
    // isShowReturn() would add "Troops are returning to <city>." under a won attack that didn't take the city; the
    // live game doesn't show it (Fox's Basilisk report, Oct 29 2026: loyalty 87, "Conquered Unsuccessfully", and
    // straight on to the hero and what the army carries back), so neither does this client.
    const showReturn = false;
    return { obj: o, startPos, targetPos, timeText, colonizationText, coloniSuppressText, upriseSuppressText, atkTroopObj: orNull(o.attackTroop), defTroopObj: orNull(o.defendTroop),
      loseHeroObj: orNull(o.LoseHeroList), lotResObj: orNull(o.lootResource), bakTroopObj, autoHealObj: orNull(o.autoHeal), showReturn };
  }, [obj, startPos, targetPos]);
  return { vars: v };
};

// TroopMovementDetail.setXmlObj
const useTroopMovementDetail: UseHook = (_a, p) => {
  const [obj, startPos, targetPos] = args(p);
  const items = useMemo(() => each(obj?.troops).map(t => troopTypeUI(t.typeId, t.count)), [obj]);
  return { vars: { startPos, targetPos, troopMovementObj: obj ?? {}, resourceObj: orNull(obj?.resource), LevyTypeTransform }, slots: { troopContainer: dynSlot('troopContainer', items) } };
};

// ScoutReportDetail.setXmlObj; its battle (battleWin) is a ScoutBattleReportDetail
const useScoutReportDetail: UseHook = (api, p) => {
  const [obj, startPos, targetPos] = args(p);
  const battleObj = orNull(obj?.battleInfo);
  useEffect(() => { if (isObj(battleObj)) api.set('battleWin', { xmlArgs: [battleObj, startPos, targetPos] }); }, [battleObj, startPos, targetPos]);
  return { vars: { startPos, targetPos, ScoutObj: obj ?? {}, battleObj, autoHealObj: battleObj != null ? orNull(battleObj.autoHeal) : null, scoutInfoObj: orNull(obj?.scoutInfo) } };
};
const useScoutBattleReportDetail: UseHook = (_a, p) => {
  const [obj, startPos, targetPos] = args(p);
  if (obj == null) return { vars: { obj: null, startPos, targetPos, GetItem } };
  return { vars: { obj, startPos, targetPos, atkTroopObj: orNull(obj.attackTroop), defTroopObj: orNull(obj.defendTroop), lotResObj: orNull(obj.lootResource), bakTroopObj: orNull(obj.backTroop), GetItem } };
};

// RobReportDetail.setXmlObj
const useRobReportDetail: UseHook = (_a, p) => {
  const [obj, startPos, targetPos] = args(p);
  const troop = orNull(obj?.loseTroops);
  const items = useMemo(() => each(troop).map(t => troopTypeUI(t.typeId, t.count)), [troop]);
  return { vars: { startPos, targetPos, troop, robResource: orNull(obj?.loseResource) }, slots: { lostTroopContainer: dynSlot('lostTroopContainer', items) } };
};

// DeclareWarReportDetail: start, target, then xmlObj
const useDeclareWarReportDetail: UseHook = (_a, p) => {
  const o: any = p?.xmlObj ?? {};
  const startName = p?.start, targetName = p?.target;
  return { vars: { obj: o, startName, targetName, startTime: 'War will begin at ' + o.startTime, endTime: 'War will end at ' + o.endTime,
    warDir: o.myself ? 'You have declared war against ' + targetName : startName + ' has declared war against you.' } };
};

// TroopMoveList (the "Clue" item's report): the armies seen moving, each with a "View"
const useTroopMoveList: UseHook = (_a, p) => {
  const [obj, targetPos] = args(p);
  // (each row keeps its place in the list: the renderer gets the row wrapped by the binding evaluator, so the
  // AS's identity test (row == troopMoves[i]) is made on that)
  const troopMoves = useMemo(() => (obj != null ? each(obj.TroopMove).map((x, i) => (x && typeof x === 'object' ? { ...x, $row: i } : x)) : null), [obj]);
  // setId(data): the row's number
  const idNum = useRef(0);
  const setId = (d: any) => { const i = d && typeof d.$row === 'number' ? d.$row : -1; if (i >= 0) idNum.current = i; return idNum.current + 1; };
  return { vars: { troopMoves, targetPos, setId } };
};

const useUprisingWarReport: UseHook = (_a, p) => {
  const [obj, start, target] = args(p);
  if (!obj) return { vars: { detail: '' } };
  const uprisingTime = msg('起义战争时间', obj.startTime, obj.endTime);
  return { vars: { uprisingTime, detail: obj.isColony ? msg('附属起义报告描述', start, target, uprisingTime) : msg('宗主起义报告描述', start, uprisingTime) } };
};
const useImpositionReport: UseHook = (_a, p) => {
  const [o] = args(p);
  if (!o) return { vars: { detail: '' } };
  return { vars: { detail: o.isColony ? msg('征收资源报告附属城', o.suzerain, o.colony, o.food, o.lumber, o.stone, o.iron, o.gold) : msg('征收资源报告宗主城', o.colony, o.food, o.lumber, o.stone, o.iron, o.gold) } };
};
const useAbandonmentReport: UseHook = (_a, p) => {
  const [o] = args(p);
  if (!o) return { vars: { detail: '' } };
  return { vars: { detail: o.isColony ? msg('附属城放弃报告附属', o.suzerain, o.colony) : msg('附属城放弃报告宗主', o.colony) } };
};
const useSowDiscordReportDetail: UseHook = (_a, p) => {
  const [o] = args(p);
  if (!o) return { vars: { desc: '', heroVisible: false } };
  const h = o.capturedHero;
  return { vars: { desc: msg('挑拨战报描述', o.suzerainLord, o.suzerainCastle), imgSource: h?.heroURL, heroDesc: h != null ? msg('挑拨战报英雄', h.heroName, h.heroLevel) : undefined, heroVisible: h != null } };
};

// ---------- the parts ----------
// BattleTroopUi.set attackObj: a side of a battle: hero, castle, and each troop's count and losses (LostTroopUI)
// The portrait shows at its own size, as in the Flash client; live (Fox's Basilisk reports, Oct 29 2026) an ordinary
// hero's (one of the generic faceA / faceB pictures, 100 x 100) is a small 34 x 34 one, while a Historic City's King or
// Queen is shown full size.
const GENERIC_FACE = /images\/icon\/player\/face[AB]\d+\.(jpg|png)$/;
const useBattleTroopUi: UseHook = (api, p) => {
  const o = p?.attackObj ?? null;
  const items = useMemo(() => each(o?.troopUnit).map(u => ({ type: U + 'LostTroopUI', params: { imgSrc: Number(u.typeId), count: u.count, lose: u.lose } })), [o]);
  const small = GENERIC_FACE.test(String(o?.heroUrl ?? ''));
  useEffect(() => { api.set('_BattleTroopUi_Image1', small ? { width: 34, height: 34 } : { width: undefined, height: undefined }); }, [small]);
  return { vars: { battleTroopObj: o }, slots: { troopContainer: dynSlot('troopContainer', items) } };
};
const useLostTroopUI: UseHook = (_a, p) => {
  const t = Number(p?.imgSrc);
  return { vars: { typeId: t, _imgSrc: troopLogo(t), _count: Math.trunc(Number(p?.count)) || 0, _lose: Math.trunc(Number(p?.lose)) || 0, getTypeName: troopName } };
};
// TroopInfoUi.set troopsObj: an army coming back: hero, what it carries, its troops (TroopUi); the column
// headings show when the last troop row has that number
const useTroopInfoUi: UseHook = (_a, p) => {
  const o = p?.troopsObj ?? null;
  const v = useMemo(() => {
    const list = each(o?.troopInfo), last = list[list.length - 1];
    return { bakTroopsObj: o, lootObj: orNull(o?.resource), preCount: toInt(last?.preCount), remain: toInt(last?.remain), injured: toInt(last?.injured),
      items: list.map(t => ({ type: U + 'TroopUi', params: { troopInfoObj: t } })) };
  }, [o]);
  return { vars: v, slots: { troopContainer: dynSlot('troopContainer', v.items) } };
};
const useTroopUi: UseHook = (_a, p) => {
  const o = p?.troopInfoObj ?? {};
  const t = Number(o.typeId);
  return { vars: { troopObj: o, typeId: t, getImgSrc: (x: number) => troopLogo(Number(x)), getTypeName: troopName } };
};
const useLootResourceUi: UseHook = (_a, p) => ({ vars: { resource: p?.resourceObj ?? null } });
// DifferentTypeUi: a name (building, fortification, research, troop, resource) and a number; with resourceSrc an
// icon instead of the name column
const RES: Record<string, string> = { wood: '木材', food: '粮食', stone: '石料', iron: '铁矿', gold: '黄金' };
const useDifferentTypeUi: UseHook = (_a, p) => {
  const v: any = { isName: true, isImg: true, _num: p?.num, _typeName: undefined, _imgStr: undefined };
  if (p?.buildType != null){ v._typeName = BuildingEumDefine.getBuildingEumByType(Number(p.buildType))?.name; v.isImg = false; }
  if (p?.fortType != null){ v._typeName = FortificationEumDefine.getFortificationEumByType(Number(p.fortType))?.name; v.isImg = false; }
  if (p?.teachType != null){ v._typeName = TechEumDefine.getTechEumByType(Number(p.teachType))?.name; v.isImg = false; }
  if (p?.troopType != null){ v._typeName = TroopEumDefine.getTroopEumByType(Number(p.troopType))?.name; v.isImg = false; }
  if (p?.resourceType != null){ if (RES[p.resourceType]) v._typeName = msg(RES[p.resourceType]); v.isImg = false; }
  if (p?.resourceSrc != null){ if (RES[p.resourceSrc]) v._typeName = msg(RES[p.resourceSrc]); v._imgStr = ImageManager.getResourceLogo(p.resourceSrc); v.isName = false; }
  return { vars: v };
};
const useScResource: UseHook = (_a, p) => ({ vars: { resource: p?.resourceObj ?? null, scoutInfo: p?.scoutInfoObj ?? null } });
const useScBuilding: UseHook = (_a, p) => ({ vars: { _typeName: p?.buildType != null ? BuildingEumDefine.getBuildingEumByType(Number(p.buildType))?.name : undefined, myNum: p?.num } });
const listPart = (prop: string, container: string, child: (x: any) => DynItem): UseHook => (_a, p) => {
  const o = p?.[prop] ?? null;
  const items = useMemo(() => (o == null ? [] : child(o) as any), [o]);
  return { vars: { [prop + 'Obj']: o }, slots: { [container]: dynSlot(container, items) } };
};
const useScBuildingUi = listPart('building', 'buildContainer', o => each(o.buildingType).map(b => ({ type: U + 'ScBuilding', params: { buildType: Number(b.type), num: b.levels } })) as any);
const useScTroopUi = listPart('troop', 'troopContainer', o => each(o.troopStrType).map(t => ({ type: U + 'DifferentTypeUi', params: { troopType: Math.trunc(Number(t.typeId)), num: t.count } })) as any);
const useScFortificationUi = listPart('fortification', 'fortContainer', o => each(o.fortificationsType).map(t => ({ type: U + 'DifferentTypeUi', params: { fortType: Number(t.typeId), num: Math.trunc(Number(t.count)) || 0 } })) as any);
const useScTeachUi = listPart('teach', 'teachContainer', o => each(o.techType).map(t => ({ type: U + 'DifferentTypeUi', params: { teachType: Number(t.type), num: t.level } })) as any);
const useScColonialTroopUi = listPart('troop', 'troopContainer', o => each(o.colonyType).map(c => ({ type: U + 'ScColonialTroopItem', params: { troop: c, locatioin: c?.location } })) as any);
const useScColonialTroopItem: UseHook = (_a, p) => {
  const o = p?.troop ?? null;
  const items = useMemo(() => each(o?.troopStrType).map(t => ({ type: U + 'DifferentTypeUi', params: { troopType: Math.trunc(Number(t.typeId)), num: t.count } })), [o]);
  return { vars: { troopObj: o, local: p?.locatioin }, slots: { troopContainer: dynSlot('troopContainer', items) } };
};
// ScoutInfoUi.set scoutInfo
const useScoutInfoUi: UseHook = (_a, p) => {
  const o = p?.scoutInfo ?? null;
  return { vars: { scoutInfoObj: o, resoureObj: orNull(o?.resource), scFortObj: orNull(o?.fortifications), scTroopObj: orNull(o?.troops), scColonialTroopObj: orNull(o?.colonies),
    scBuildObj: orNull(o?.buildings), scTeachObj: orNull(o?.techs) } };
};
// ScoutResults.set myScoutObj: what happened to the scouts
const useScoutResults: UseHook = (_a, p) => {
  const s = p?.myScoutObj ?? {};
  let r = '';
  if (s.isAttack == true && s.isFound == false && s.isSuccess == false) r = msg('侦察部队被正规军发现，被全歼，无侦察报告');
  else if (s.isAttack == true && s.isFound == false && s.isSuccess == true) r = msg('侦察部队被正规军发现，但因对方正规军数量少不中与我方侦察部队抗衡，我方胜。');
  else if (s.isAttack == true && s.isFound == true && s.isSuccess == false) r = msg('侦察部队成功潜入，但与第三方侦察兵发生战斗被全歼，无侦察报告带回。');
  else if (s.isAttack == true && s.isFound == true && s.isSuccess == true) r = msg('侦察部队成功潜入敌城，但与敌方侦察兵发生战斗，部队中部分人员生还带回报告。');
  else if (s.isAttack == false && s.isSuccess == false) r = msg('对方侦察部队被我方全歼。');
  else if (s.isAttack == false && s.isSuccess == true) r = msg('对方侦察部队战胜我方，对方侦察成功。');
  return { vars: { scoutObj: s, myResult: r } };
};
// GetTreasure.set myItem: "itemId=n,itemId=n" as item icons with their numbers
const useGetTreasure: UseHook = (_a, p) => {
  const s = p?.myItem;
  const items = useMemo(() => (s == null ? [] : String(s).split(',').map(x => {
    const sub = x.split('=');
    return { type: U + 'BattleTreasureConteiner', params: { myItemEum: ItemEumDefine.getItemEum(sub[0]) ?? null, myItemNum: sub.length > 1 ? Math.trunc(Number(sub[1])) || 0 : undefined } };
  })), [s]);
  return { slots: { myContainer: dynSlot('myContainer', items) } };
};
// BattleTreasureConteiner: an item's icon (its name and description on hover) and how many
const useBattleTreasureConteiner: UseHook = (api, p) => {
  const e = p?.myItemEum;
  const itemImg = e ? (e.id === 'player.item.candy' ? 'images/icon/shop/candydrop.png' : e.iconUrl) : undefined;
  useEffect(() => { if (e) api.set('iconFile', { toolTip: `${e.name}\n${e.itemDesc ?? ''}` }); }, [e]);
  return { vars: { itemName: e?.name, itemImg, itemNum: p?.myItemNum ?? 0 } };
};
// LoseHeroUi.set loseHeroObj: heroes lost in the battle (LoseHeroUnitUi)
const useLoseHeroUi: UseHook = (_a, p) => {
  const o = p?.loseHeroObj ?? null;
  const items = useMemo(() => each(o?.herounit).map(h => ({ type: U + 'LoseHeroUnitUi', params: { imgSrc: h.heroUrl, loseHeroInfo: h.LoseHeroInfo } })), [o]);
  return { vars: { loseHeroListObj: o }, slots: { loseHeroContainer: dynSlot('loseHeroContainer', items) } };
};
const useLoseHeroUnitUi: UseHook = (_a, p) => ({ vars: { _imgSrc: p?.imgSrc, _loseHeroInfo: p?.loseHeroInfo } });
// BattleBackTroop.set backTroops: the armies coming back (TroopInfoUi)
const useBattleBackTroop: UseHook = (_a, p) => {
  const o = p?.backTroops ?? null;
  const items = useMemo(() => each(o?.troops).map(t => ({ type: U + 'TroopInfoUi', params: { troopsObj: t } })), [o]);
  return { vars: { _backTroops: o }, slots: { bakTroopContainer: dynSlot('bakTroopContainer', items) } };
};
// AutoHealReportDetail.set xmlObj: wounded troops healed, and the gold it cost
const useAutoHealReportDetail: UseHook = (_a, p) => {
  const o = p?.xmlObj ?? null;
  const v = useMemo(() => {
    if (!isObj(o)) return { goldInclude: false, goldNum: 0, des: undefined, items: [] as DynItem[] };
    const gold = Object.prototype.hasOwnProperty.call(o, 'gold');
    return { goldInclude: gold, goldNum: gold ? -o.gold : 0, des: o.des, items: each(o.troopUnit).map(t => troopTypeUI(t.typeId, t.count)) };
  }, [o]);
  return { vars: v, slots: { troopTypeContainer: dynSlot('troopTypeContainer', v.items) } };
};

export function register(){
  const pages: Record<string, UseHook> = {
    TradeReportDetail: useTradeReportDetail, PolicyReportDetail: usePolicyReportDetail, UprisingReportDetail: useUprisingReportDetail, HeroEscapeReportDetail: useHeroEscapeReportDetail,
    TroopDieReportDetail: useTroopDieReportDetail, BattleReportDetail: useBattleReportDetail, TroopMovementDetail: useTroopMovementDetail, ScoutReportDetail: useScoutReportDetail,
    ScoutBattleReportDetail: useScoutBattleReportDetail, RobReportDetail: useRobReportDetail, DeclareWarReportDetail: useDeclareWarReportDetail, TroopMoveList: useTroopMoveList,
    UprisingWarReport: useUprisingWarReport, ImpositionReport: useImpositionReport, AbandonmentReport: useAbandonmentReport, SowDiscordReportDetail: useSowDiscordReportDetail,
  };
  for (const [k, f] of Object.entries(pages)) viewCode.set(R + k, f);
  const parts: Record<string, UseHook> = {
    BattleTroopUi: useBattleTroopUi, LostTroopUI: useLostTroopUI, TroopInfoUi: useTroopInfoUi, TroopUi: useTroopUi, LootResourceUi: useLootResourceUi, DifferentTypeUi: useDifferentTypeUi,
    ScResource: useScResource, ScBuilding: useScBuilding, ScBuildingUi: useScBuildingUi, ScTroopUi: useScTroopUi, ScFortificationUi: useScFortificationUi, ScTeachUi: useScTeachUi,
    ScColonialTroopUi: useScColonialTroopUi, ScColonialTroopItem: useScColonialTroopItem, ScoutInfoUi: useScoutInfoUi, ScoutResults: useScoutResults, GetTreasure: useGetTreasure,
    BattleTreasureConteiner: useBattleTreasureConteiner, LoseHeroUi: useLoseHeroUi, LoseHeroUnitUi: useLoseHeroUnitUi, BattleBackTroop: useBattleBackTroop, AutoHealReportDetail: useAutoHealReportDetail,
  };
  for (const [k, f] of Object.entries(parts)) viewCode.set(U + k, f);
  // the parts placed in the pages' layouts size themselves to their content
  autoSized(...['BattleTroopUi', 'LootResourceUi', 'DifferentTypeUi', 'ScResource', 'ScBuildingUi', 'ScTroopUi', 'ScFortificationUi', 'ScTeachUi', 'ScColonialTroopUi', 'ScoutInfoUi', 'ScoutResults',
    'GetTreasure', 'LoseHeroUi', 'BattleBackTroop', 'AutoHealReportDetail'].map(k => U + k), R + 'ScoutBattleReportDetail');
  // TroopMoveList's "View": the army's details
  viewCode.set(R + 'TroopMoveList_inlineComponent3', (_a, p) => ({
    slots: { _TroopMoveList_inlineComponent3_CheckOutButton1: clickSlot('_TroopMoveList_inlineComponent3_CheckOutButton1', () => showArmyDetails(p?.data)) },
  }));
}
