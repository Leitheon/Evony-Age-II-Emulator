// CastleInfoFrame.as: the city panel on the right: the city's name and place, support / complaint, tax rate,
// gold, population, and four tabs: resources (amounts that grow every second, hourly rates, items that raise
// them, Get More Resources), heroes, troops and fortifications. Hovering a row shows its tooltip
// (view.module.playerInfo.FoodTooltip, ResourceTooltip, GoldTooltip, PopulationTooltip, SupportTooltip: used only
// here, so ported here too). Also the panel's pieces: CastleInfoFrame_inlineComponent1 / Heros (a hero row),
// HeroIconFile (a troop count: click to dismiss), CityDefence (a fortification count).
import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { Img } from '../../ui/flex/Img';
import { BarButton } from '../../ui/flex/widgets';
import { resolve, hex } from '../../ui/flex/skin';
import { useSelect } from '../../state/store';
import { game, curCastle, castleById } from '../../state/game';
import { onTick, formatInt } from '../../state/clock';
import { liveResource } from '../../shims/resources';
import { ImageManager } from '../../shims/factory';
import { TroopEumDefine, FortificationEumDefine } from '../../shims/eum';
import { msg } from '../../data/client';
import { showTooltip, hideTooltip, type TipView } from '../ui/tooltip';
import { showSpeedupItemSelector, ItemManager } from '../ui/speedup';
import { sizedView, openOther, TF, HC, COL } from './util';
import { barBuffs } from './buffsData';
import { startFrames } from './framesStore';
import { showGoldBuyResourceWin } from './GoldBuyResourceWin';
import type { CastleBean, CastleResourceBean, HeroBean } from '../../net/protocol';

type ResKey = 'food' | 'wood' | 'stone' | 'iron';

// ---------- resources now (Context.timerHandler adds rate/3600 each second) ----------
// The stock the server last sent is as of when it arrived; a city's stock from the login is as of the login.
const seen = new WeakMap<object, number>();
export function liveOf(c: CastleBean | null | undefined, now = Date.now()){
  if (!c?.resource) return null;
  let at = (c as any).resourceAt as number | undefined;
  if (at === undefined){ at = seen.get(c.resource); if (at === undefined){ at = now; seen.set(c.resource, at); } }
  return liveResource({ ...c, resourceAt: at } as any, now);
}

// CastleColorLabel with a growing amount: set once a second without drawing the panel again.
const labelCss = (styleName: string, own: Record<string, any> | undefined): CSSProperties => {
  const d = resolve(['mx.controls.Label'], styleName, own);
  return { color: hex(d.color), fontSize: d.fontSize !== undefined ? Number(d.fontSize) : undefined, fontWeight: d.fontWeight, fontFamily: d.fontFamily ? `${d.fontFamily}, Tahoma, Arial, sans-serif` : undefined, textAlign: d.textAlign };
};
function LiveAmount({ castleId, res, place }: { castleId: number; res: ResKey; place: CSSProperties }){
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const upd = () => {
      const el = ref.current; if (!el) return;
      const v = Math.floor(liveOf(castleById(castleId))?.[res] ?? NaN);
      el.textContent = Number.isFinite(v) ? formatInt(v) : '';
      // myStyle: tabContent1 above 0, tabContent3 at 0
      const css = labelCss(v > 0 ? 'tabContent1' : 'tabContent3', { textAlign: 'left' });
      if (css.color) el.style.color = css.color;
    };
    upd();
    return onTick(upd);
  }, [castleId, res]);
  return <div ref={ref} data-v={`live_${res}`} style={{ position: 'absolute', whiteSpace: 'nowrap', ...labelCss('tabContent1', { textAlign: 'left' }), ...place }} />;
}

// The tab bar's buttons are icons with tooltips (the ToggleButtonBar's dataProvider: {icon, toolTip}).
const TAB_ICONS = ['resource_png_169565306', 'hero_png_940671558', 'troops_png_541442296', 'fort_png_820877980'].map(s => `embed:view.CastleInfoFrame__embed_mxml_images_Controls_tab_icon_${s}`);
function IconTabs({ selected, onClick }: { selected: number; onClick: (i: number) => void }){
  const tips = [msg('资源'), msg('英雄'), msg('军队'), msg('城防')];
  // (the layout's ToggleButtonBar, castleInfoToggleButtonBar: the skin's castletoggleButtonBar... buttons)
  const d = resolve(['mx.controls.ToggleButtonBar', 'mx.controls.ButtonBar', 'mx.core.UIComponent'], 'castleInfoToggleButtonBar', {});
  return (
    <div data-v="infoTypeTbb" style={{ position: 'absolute', top: 174, left: 17, right: 0, display: 'flex', gap: Number(d.horizontalGap ?? 0), pointerEvents: 'auto' }}>
      {TAB_ICONS.map((icon, i) => <BarButton key={i} bar={d} index={i} count={TAB_ICONS.length} selected={i === selected} icon={icon} title={tips[i]} onClick={() => onClick(i)} />)}
    </div>
  );
}

// ---------- the panel ----------
const PANELS = ['resoursePanel', 'heroPanel', 'armyPanel', 'defencePanel'];
const HAUNTED = ['HauntedCastleBuf', 'HauntedCastleAdvBuf'];

const useCastleInfoFrame: UseHook = (api) => {
  const castle = useSelect(game, s => curCastle(s));
  const haunted = useSelect(game, () => barBuffs().some(b => HAUNTED.includes(b.typeId ?? '')));
  const tab = api.vars.tab ?? 0;
  // init: the resources tab
  useEffect(() => { startFrames(); api.set('myViewstack', { selectedChild: 'resoursePanel' }); }, []);
  // refresh(): the city's name with its place
  useEffect(() => { if (castle) api.set('_CastleInfoFrame_FieldPositionLabel1', { fieldId: castle.fieldId }); }, [castle?.fieldId]);
  const r: CastleResourceBean = castle?.resource ?? {};
  // onDelayCal: the Haunted Castle buff shows the hourly rates 10% higher
  const scaled = (k: ResKey) => (haunted ? { ...r[k], increaseRate: Number(r[k]?.increaseRate ?? 0) * 1.1 } : r[k]);
  const _resource = { ...r, food: scaled('food'), wood: scaled('wood'), stone: scaled('stone'), iron: scaled('iron') };
  const id = castle?.id ?? 0;
  // the resource rows' tooltips, following the mouse
  const tip = (t: TipView) => ({ over: () => showTooltip(t, { key: 'castleInfo' }), out: () => hideTooltip('castleInfo') });
  const food = tip({ type: 'view.module.playerInfo.FoodTooltip', use: useFoodTooltip });
  const wood = tip({ type: 'view.module.playerInfo.ResourceTooltip', use: useResourceTooltip, params: { _typeName: 1 } });
  const stone = tip({ type: 'view.module.playerInfo.ResourceTooltip', use: useResourceTooltip, params: { _typeName: 2 } });
  const iron = tip({ type: 'view.module.playerInfo.ResourceTooltip', use: useResourceTooltip, params: { _typeName: 3 } });
  const gold = tip({ type: 'view.module.playerInfo.GoldTooltip', use: useGoldTooltip });
  const support = tip({ type: 'view.module.playerInfo.SupportTooltip', use: useSupportTooltip });
  const population = tip({ type: 'view.module.playerInfo.PopulationTooltip', use: usePopulationTooltip });
  useEffect(() => () => hideTooltip('castleInfo'), []);
  // btnHandel: the tab bar
  const btnHandel = (i: number) => { api.setVars({ tab: i }); api.set('myViewstack', { selectedChild: PANELS[i] }); };
  return {
    vars: {
      curCastle: castle ?? {}, _resource, _troops: castle?.troop ?? {}, _fortifications: castle?.fortification ?? {}, _herosArray: castle?.heros ?? [],
    },
    slots: {
      infoTypeTbb: <IconTabs selected={tab} onClick={btnHandel} />,
      _CastleInfoFrame_CastleColorLabel1: <LiveAmount castleId={id} res="food" place={{ top: 0, left: 40 }} />,
      _CastleInfoFrame_CastleColorLabel3: <LiveAmount castleId={id} res="wood" place={{ top: 0, left: 40 }} />,
      _CastleInfoFrame_CastleColorLabel5: <LiveAmount castleId={id} res="stone" place={{ top: 0, left: 40 }} />,
      _CastleInfoFrame_CastleColorLabel7: <LiveAmount castleId={id} res="iron" place={{ top: 0, left: 40 }} />,
    },
    on: {
      // the items that raise a resource (SpeedupItemSelector.show(ItemManager....))
      ___CastleInfoFrame_Button1_click: () => showSpeedupItemSelector(ItemManager.incFoodItemArray),
      ___CastleInfoFrame_Button2_click: () => showSpeedupItemSelector(ItemManager.incWoodItemArray),
      ___CastleInfoFrame_Button3_click: () => showSpeedupItemSelector(ItemManager.incStoneItemArray),
      ___CastleInfoFrame_Button4_click: () => showSpeedupItemSelector(ItemManager.incIronItemArray),
      ___CastleInfoFrame_Button6_click: () => showSpeedupItemSelector(ItemManager.supportItemArray),
      ___CastleInfoFrame_Button7_click: () => showSpeedupItemSelector(ItemManager.populationItemArray),
      ___CastleInfoFrame_Button8_click: () => showSpeedupItemSelector(ItemManager.goldItemArray),
      __buyBtn_click: () => showGoldBuyResourceWin(),
      // showHeroInfo: the hero's properties
      '_CastleInfoFrame_DataGrid1.itemClick': e => showHeroInfo(e.item),
      ___CastleInfoFrame_Canvas4_mouseOver: food.over, ___CastleInfoFrame_Canvas4_mouseOut: food.out,
      ___CastleInfoFrame_Canvas5_mouseOver: wood.over, ___CastleInfoFrame_Canvas5_mouseOut: wood.out,
      ___CastleInfoFrame_Canvas6_mouseOver: stone.over, ___CastleInfoFrame_Canvas6_mouseOut: stone.out,
      ___CastleInfoFrame_Canvas7_mouseOver: iron.over, ___CastleInfoFrame_Canvas7_mouseOut: iron.out,
      ___CastleInfoFrame_Canvas12_mouseOver: gold.over, ___CastleInfoFrame_Canvas12_mouseOut: gold.out,
      ___CastleInfoFrame_HBox4_mouseOver: support.over, ___CastleInfoFrame_HBox4_mouseOut: support.out,
      ___CastleInfoFrame_HBox5_mouseOver: population.over, ___CastleInfoFrame_HBox5_mouseOut: population.out,
    },
  };
};
function showHeroInfo(h: HeroBean){
  if (!h) return;
  openOther(['showHeroProperties'], 'view.module.herosMansion.HeroProperties', [h], { _heroList: curCastle()?.heros ?? [], _heroMes: h });
}

// ---------- a hero row (Heros.as) ----------
export function heroStatus(status: number){
  if (status === 8) return { imgPath: ImageManager.getHeroStatusImgMap(HC.HERO_SEND_STATU), myStatus: 'Farming' };
  const imgPath = ImageManager.getHeroStatusImgMap(status);
  const myStatus = ({ [HC.HERO_FREE_STATU]: msg('空闲'), [HC.HERO_CHIEF_STATU]: msg('城守'), [HC.HERO_GUARD_STATU]: msg('驻守'), [HC.HERO_SEND_STATU]: msg('出征'),
    [HC.HERO_SEIZED_STATU]: msg('俘虏'), [HC.HERO_BACK_STATU]: msg('返回') } as Record<number, string>)[status] ?? '';
  return { imgPath, myStatus };
}
const useHeroRow: UseHook = (_api, params) => {
  const hero: HeroBean = params?.data ?? params?.hero ?? {};
  return { vars: { heroObject: hero, ...heroStatus(Number(hero.status ?? 0)) } };
};

// ---------- a troop count (HeroIconFile.as): click to dismiss troops of that type ----------
const useHeroIconFile: UseHook = (_api, params) => {
  const soldierId = Number(params?.soldierId ?? 0);
  return {
    vars: { _count: params?.count ?? 0, _imgPath: ImageManager.getTroopSmallLogo(soldierId), _soldierTpye: TroopEumDefine.getTroopEumByType(soldierId)?.name ?? '' },
    on: { __iconFilePanel_click: () => import('../barrack/SWDisband').then(m => m.showSWDisband({ typeId: soldierId } as any)) },
  };
};
// ---------- a fortification count (CityDefence.as) ----------
const useCityDefence: UseHook = (_api, params) => {
  const id = Number(params?.defenceId ?? 0);
  return { vars: { _count: params?.count ?? 0, _imgPath: ImageManager.getFortSmallLogo(id), _defenceTpye: FortificationEumDefine.getFortificationEumByType(id)?.name ?? '' } };
};

// ---------- the resource rows' tooltips ----------
// (they read the current city as it is now, so they're drawn again each second while shown)
import { useSecond } from '../../state/clock';
const useCur = () => { useSecond(); const c = useSelect(game, s => curCastle(s)); return { c, live: liveOf(c) }; };
// FoodTooltip.refresh / onReouceChange
const useFoodTooltip: UseHook = () => {
  const { c, live } = useCur();
  const res = c?.resource ?? {}, bean = { ...res.food, amount: live?.food ?? res.food?.amount };
  const consumption = -Number(res.troopCostFood ?? 0);
  const actualOutput = Math.floor(Number(bean.increaseRate ?? 0) + consumption + Number(res.colonyFood ?? 0) + Number(res.supplyFood ?? 0));
  const maxColorStyle = actualOutput > 0 ? 'tooltipsValue1' : 'tooltipsValue3';
  const armyColorStyle = Number(res.troopCostFood ?? 0) > 0 ? 'tooltipsValue3' : 'tooltipsValue1';
  const yieldColorStyle = actualOutput > 0 ? 'tooltipsValue1' : 'tooltipsValue3';
  return { vars: { bean, castleResourceBean: res, consumption, actualOutput, maxColorStyle, armyColorStyle, yieldColorStyle } };
};
// ResourceTooltip (wood 1, stone 2, iron 3)
const useResourceTooltip: UseHook = (_api, params) => {
  const { c, live } = useCur();
  const t = Number(params?._typeName ?? 0);
  const key = (['', 'wood', 'stone', 'iron'] as const)[t] || 'wood';
  const res = c?.resource ?? {};
  const bean = { ...res[key as ResKey], amount: live?.[key as ResKey] ?? res[key as ResKey]?.amount };
  const colonyValue = Number(t === 1 ? res.colonyWood : t === 2 ? res.colonyStone : res.colonyIron) || 0;
  return { vars: { typeName: t === 1 ? msg('木材') : t === 2 ? msg('石料') : msg('铁矿'), bean, colonyValue, maxColorStyle: Math.trunc(Number(bean.amount ?? 0)) > 0 ? 'tooltipsValue1' : 'tooltipsValue3' } };
};
// GoldTooltip.onGoldChange
const useGoldTooltip: UseHook = () => {
  const { c } = useCur();
  const bean = c?.resource ?? {};
  const salary = Number(bean.herosSalary ?? 0);
  return { vars: { bean, formatter: { format: (s: unknown) => String(s) }, incomeStyle: Number(bean.taxIncome ?? 0) > salary ? 'tooltipsValue1' : 'tooltipsValue3',
    heroSalary: salary > 0 ? Math.trunc(-salary) : 0, heroSalaryStyle: salary > 0 ? 'tooltipsValue3' : 'tooltipsValue1' } };
};
// PopulationTooltip.onStatusChange
const usePopulationTooltip: UseHook = () => {
  const { c } = useCur();
  const bean = c?.resource ?? {};
  const dir = Number(bean.populationDirection ?? 0);
  const status = dir === 1 ? msg('上升') : dir === -1 ? msg('下降') : dir === 0 ? msg('稳定') : '';
  const statusStyle = dir === 1 ? 'tooltipsValue2' : dir === -1 ? 'tooltipsValue3' : 'tooltipsValue1';
  const cur = Number(bean.curPopulation ?? 0), free = Math.trunc(cur - Number(bean.buildPeople ?? 0) - Number(bean.workPeople ?? 0));
  const availabilityStyle = cur < 1 ? 'tooltipsValue3' : free > 0 ? 'tooltipsValue1' : 'tooltipsValue3';
  return { vars: { bean, status, statusStyle, availabilityStyle } };
};
// SupportTooltip.refresh
const useSupportTooltip: UseHook = () => {
  const { c } = useCur();
  const bean = c?.resource ?? {};
  const v = 100 - Number(bean.texRate ?? 0) - Number(bean.complaint ?? 0) - Number(bean.support ?? 0);
  return { vars: { bean, status: v < 0 ? msg('民心下降') : v > 0 ? msg('民心上升') : msg('民心稳定'), statusStyle: v < 0 ? 'tooltipsValue3' : v > 0 ? 'tooltipsValue2' : 'tooltipsValue1' } };
};

export function register(){
  // (MainWin places the panel without a size: it's 225 x 500)
  sizedView('view.CastleInfoFrame', 225, 500);
  viewCode.set('view.CastleInfoFrame', useCastleInfoFrame);
  viewCode.set('view.CastleInfoFrame_inlineComponent1', useHeroRow);
  viewCode.set('view.castleInfo.Heros', useHeroRow);
  sizedView('view.castleInfo.HeroIconFile', 105, 28, useHeroIconFile);
  sizedView('view.castleInfo.CityDefence', 220, 37, useCityDefence);
}
export { TF, COL };
