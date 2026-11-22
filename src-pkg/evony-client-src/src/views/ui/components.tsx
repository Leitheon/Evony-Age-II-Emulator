// The small reusable views in view.ui that other windows place: FlagSelectWin (chat language flags),
// CoordinatesUI (a saved map position), BuildingType (a building to build, in the new-building windows), ItemUI and
// MedalUI (rows of the speed-up selector), AccomplishBuffItem (an achievement buff in the achievements window),
// CreatPlayerMap (a state on the create-a-lord map).
//
// Their events reach the parent's listeners (params.$fire) and, for code that draws them itself, callbacks:
//   FlagSelectWin   onFlagChange(lang)                  (FlagChangeEvent; also bus 'FlagChangeEvent')
//   CoordinatesUI   onChangeClick / onDeleteClick       (layout events)
//   BuildingType    onNewBuildingCommand({ buildingType, isCanBuildHelp })   (NewBuildingCommandEvent; also bus)
//   ItemUI          onItemSelect(itemEum) or onSelect(itemEum)   (ItemSelectEvent)
//   MedalUI         onMedal()                            (WindowChangeEvent "medal")
//   AccomplishBuffItem  onBuffLink(":buffType/level")     (cj.BuffLinkToCj)
//   CreatPlayerMap  bus 'CreatPlayerPanel.areaChange' / areaOver / areaMove / areaOut ({ mapName, areaId })
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { custom, viewCode, type UseHook, type CustomProps } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg, clientSwf } from '../../data/client';
import { game, curCastle } from '../../state/game';
import { bus, useSelect } from '../../state/store';
import { useSecond } from '../../state/clock';
import { BuildingEumDefine } from '../../shims/eum';
import { isConditionMatch, isResourceConditionMatch } from '../../shims/conditions';
import { Library } from '../../art/vector';
import { nested } from './kit';
import { DescribeTooltip, conditionTooltipApi } from './tooltips';
import { SPEED } from './speedupAdapter';
import C from '../../data/constants.json';

const K = C as any, BC = K.BuildingConstants;

// ---------- FlagSelectWin ----------
const useFlagSelectWin: UseHook = (_api, p) => {
  const select = (lan: string) => { p?.onFlagChange?.(lan); p?.$fire?.('FlagChangeEvent', { value: lan }); bus.emit('FlagChangeEvent', lan); };
  return {
    vars: { eglShow: !!p?.eglShow, espShow: !!p?.espShow, frcShow: !!p?.frcShow, ptyShow: !!p?.ptyShow, dtsShow: !!p?.dtsShow, otherShow: !!p?.otherShow },
    on: {
      ___FlagSelectWin_Button1_click: () => select('en'), ___FlagSelectWin_Button2_click: () => select('es'), ___FlagSelectWin_Button3_click: () => select('fr'),
      ___FlagSelectWin_Button4_click: () => select('pt'), ___FlagSelectWin_Button5_click: () => select('de'), ___FlagSelectWin_Button6_click: () => select('other'),
    },
  };
};

// ---------- CoordinatesUI ----------
const useCoordinatesUI: UseHook = (api, p) => {
  if (p?.$self){
    // rollOver / rollOut: the row lights up
    p.$self.onMouseEnter = () => api.set('#self', { backgroundColor: 0x974706 });
    p.$self.onMouseLeave = () => api.set('#self', { backgroundColor: undefined });
  }
  return {
    vars: { cityname: p?.cityname ?? '', cityXY: p?.cityXY ?? '' },
    on: { ___CoordinatesUI_Label1_click: () => p?.$fire?.('onChangeClick'), ___CoordinatesUI_EvonyImage1_click: () => p?.$fire?.('onDeleteClick') },
  };
};

// ---------- BuildingType ----------
// gotoMc: the building's picture for its type
const LOGO: Record<number, number> = {
  [BC.TYPE_FARM_LAND]: 73, [BC.TYPE_ACADEMY]: 21, [BC.TYPE_BARRACK]: 45, [BC.TYPE_BLACKSMITH]: 13, [BC.TYPE_EMBASSY]: 57, [BC.TYPE_HEROS_MANSION]: 33, [BC.TYPE_HOUSE]: 17,
  [BC.TYPE_IRON_MINE]: 77, [BC.TYPE_LUMBER_MILL]: 65, [BC.TYPE_MARKET]: 25, [BC.TYPE_SENTRY_BUILDING]: 41, [BC.TYPE_STABLE]: 49, [BC.TYPE_STONE_MINE]: 69, [BC.TYPE_TAVERN]: 29,
  [BC.TYPE_TOWN_HALL]: 61, [BC.TYPE_TRAINNING_FEILD]: 37, [BC.TYPE_TRANSPORT_STATION]: 1, [BC.TYPE_WALL]: 81, [BC.TYPE_WAREHOUSE]: 9, [BC.TYPE_WORKSHOP]: 5,
};
// BuildingLogoMovieClip.GetImg: the logo for a building's type and level
export function buildingLogo(b: { typeId?: number; level?: number } | null){
  const base = b ? LOGO[b.typeId ?? -1] : undefined; if (base === undefined) return '';
  const l = b!.level ?? 0, dep = l <= 3 ? 0 : l <= 6 ? 1 : l <= 9 ? 2 : 3;
  return `images/buildinglogo/${base + 3 - dep}.jpg`;
}
// the same, then the building's other pictures, nearest level first (for an art cache that hasn't got them all)
export function buildingLogos(b: { typeId?: number; level?: number } | null): string[] {
  const base = b ? LOGO[b.typeId ?? -1] : undefined; if (base === undefined) return [];
  const l = b!.level ?? 0, dep = l <= 3 ? 0 : l <= 6 ? 1 : l <= 9 ? 2 : 3;
  return [0, -1, 1, -2, 2, -3, 3].map(d => dep + d).filter(x => x >= 0 && x <= 3).map(x => `images/buildinglogo/${base + 3 - x}.jpg`);
}
const useBuildingType: UseHook = (api, p) => {
  const bean = p?.bean, type = bean?.typeId;
  const [btnEnable, setEnable] = useState(false);
  useEffect(() => { if (LOGO[type] !== undefined) api.set('img_buildingLogo', { source: buildingLogos({ typeId: type, level: 1 }) }); }, [type]);
  // onConditionTime: Build lights up once the conditions and resources are there (checked every second)
  useEffect(() => {
    setEnable(false);
    if (!bean) return;
    const check = () => { const ok = isConditionMatch(bean.conditionBean), res = isResourceConditionMatch(bean.conditionBean); if (ok && res) setEnable(true); return res; };
    if (check()) return;
    const t = setInterval(() => { if (check()) clearInterval(t); }, 1000);
    return () => clearInterval(t);
  }, [bean]);
  useEffect(() => () => conditionTooltipApi.destroy(), []);
  const onClick = () => {
    const e = { buildingType: type, isCanBuildHelp: false };
    p?.onNewBuildingCommand?.(e); p?.$fire?.('NewBuildingCommandEvent', { value: e, item: e }); bus.emit('NewBuildingCommandEvent', e);
    conditionTooltipApi.destroy();
  };
  // onMouseOver: what building it needs (ConditionTooltip)
  const condOver = () => { conditionTooltipApi.setBuildingType(msg('建造'), type, -1); conditionTooltipApi.setBean(bean?.conditionBean); conditionTooltipApi.show(); };
  // onPicMouseOver: the building's description
  const picOver = () => { const e: any = BuildingEumDefine.getBuildingEumByType(type); DescribeTooltip.show(e?.name ?? '', e?.wikiDesc ?? ''); };
  return {
    vars: { buildingType: type, buildingName: type !== undefined ? BuildingEumDefine.getName(type) : '', buildingDesc: type !== undefined ? BuildingEumDefine.getDesc(type) : '', btnEnable, isBuildHelp: false },
    on: {
      __btn_click: onClick, __btn2_click: onClick, __img_buildingLogo_click: onClick, ___BuildingType_Button2_click: onClick,
      __btn_mouseOver: condOver, __btn2_mouseOver: condOver, __btn_mouseOut: () => conditionTooltipApi.destroy(), __btn2_mouseOut: () => conditionTooltipApi.destroy(),
      __img_buildingLogo_mouseOver: picOver, ___BuildingType_HBox1_mouseOver: picOver,
      __img_buildingLogo_mouseOut: () => DescribeTooltip.hide(), ___BuildingType_HBox1_mouseOut: () => DescribeTooltip.hide(),
    },
  };
};

// ---------- ItemUI ----------
const useItemUI: UseHook = (_api, p) => {
  const eum = p?.itemEum, bean = p?.bean;
  // set itemEum: a long description is cut, with "(... more)" and the whole text in a tooltip
  const desc: string = eum?.desc ?? '';
  const showAll = desc.length > 148 && !/^[Α-￥]+$/.test(desc.trim());
  const treasureDec = showAll ? desc.substr(0, 116) + "(...<font color='#ff0000'> more</u></font>)" : desc;
  const onClick = () => {
    if (!eum) return;
    alertWin(msg(bean != null && (bean.count ?? 0) > 0 ? '使用{0}' : '买并使用{0}', eum.name), yes => {
      // onItemSelectedOk: ItemSelectEvent
      if (yes){ p?.onItemSelect?.(eum); p?.onSelect?.(eum); p?.$fire?.('ItemSelectEvent', { item: eum }); }
    }, 'Ok', 'Cancel');
  };
  if (p?.$self) p.$self.onClick = onClick;
  return {
    vars: { _itemEum: eum ?? {}, bean: bean ?? null, treasureDec },
    on: {
      ___ItemUI_Button1_click: onClick,
      __iconFile_mouseOver: () => eum && DescribeTooltip.show(eum.name, eum.itemDesc), __iconFile_mouseOut: () => DescribeTooltip.hide(),
      __descriptText_mouseOver: () => { if (showAll) DescribeTooltip.show(eum.name, eum.desc); }, __descriptText_mouseOut: () => DescribeTooltip.hide(),
    },
  };
};

// ---------- MedalUI: finish now with coins ----------
const useMedalUI: UseHook = (api, p) => {
  const medal = useSelect(game, s => (s.info as any)?.medal ?? 0);
  const need = useRef(0);
  const bean = p?.beans, queue = p?.buildQueueBean, speed = p?.coinSpeed;
  // refresh: how many coins it takes
  useEffect(() => {
    const castleId = curCastle()?.id; if (castleId === undefined) return;
    const onNeed = (r: any) => { if (r.ok === OK){ need.current = r.coinsNeed ?? 0; api.set('useBtn', { enabled: true }); } else alertWin(r.errorMsg ?? ''); };
    const pos = bean && bean.positionId === 32 ? -1 : bean?.positionId;
    if (speed === SPEED.ON_COIN_TECH_SPEED) cmd('tech.getCoinsNeed', { castleId }).then(onNeed);
    else if (speed === SPEED.ON_COIN_BUILD_SPEED) cmd('castle.getCoinsNeed', { castleId, positionId: pos }).then(onNeed);
    else if (speed === SPEED.ON_COIN_EQUIP_SPEED) cmd('equipmenttech.getCoinsNeed', { castleId }).then(onNeed);
    else if (speed === SPEED.ON_COIN_BUILD_QUEUE_SPEED) cmd('castle.getBuildingQueueCoinsNeed', { castleId, queueId: queue?.id }).then(onNeed);
  }, [speed, bean?.positionId, queue?.id]);
  const onClick = () => alertWin(msg('花费{0}立即完成确认', need.current), yes => {
    // onCoinSelected
    if (!yes) return;
    if (medal >= need.current){ p?.onMedal?.(); p?.$fire?.('medal'); }
    else import('./dialogs').then(m => m.showAddFund());
  });
  if (p?.$self) p.$self.onClick = onClick;
  return {
    vars: { medalAmount: p?.medalAmount ?? medal },
    on: { __useBtn_click: onClick, __iconFile_mouseOver: () => DescribeTooltip.show(msg('立即完成'), msg('使用金币立即完成提示')), __iconFile_mouseOut: () => DescribeTooltip.hide() },
  };
};

// ---------- AccomplishBuffItem ----------
const useAccomplishBuffItem: UseHook = (_api, p) => {
  const cur = Math.trunc(Number(p?.curLev ?? 0)) || 0, path = String(p?.path ?? '');
  // setImgPath: the levels reached in colour
  const img = Array.from({ length: 5 }, (_, i) => ({ path: path + (i < cur ? String(i + 1) : '0') + '.png' }));
  // levPoint: the points so far, and what the buff gives at this level
  const pointArr = String(p?.point ?? '').split(':');
  let sum = 0; for (let i = 0; i < cur; i++) sum += Math.trunc(Number(pointArr[i])) || 0;
  const curDes = (p?.dec ?? '') + String((Math.trunc(Number(p?.per)) || 0) * cur) + '%';
  const click = (i: number) => {
    const s = ':' + p?.buffType + '/' + (i + 1);
    if (p?.parent){ p.parent.callTimes = 1; p.parent.BuffLinkToCj?.(s); }
    p?.onBuffLink?.(s);
  };
  return {
    vars: { buffname: p?.buffname ?? '', curDes, finishPointValue: String(sum), tooltips: p?.tooltips, img, pointArr },
    on: Object.fromEntries([0, 1, 2, 3, 4].map(i => [`___AccomplishBuffItem_Image${i + 1}_click`, () => click(i)])),
  };
};

// ---------- CreatPlayerMap: one state of the create-a-lord map ----------
const AREAS: Record<string, number> = { Bavaria: 10, Bohemia: 3, Burgundy: 12, Carinthia: 11, Franconia: 5, Friesland: 0, Lombardy: 13, Lower: 4, Moravia: 7, NorthMarch: 2, Romagna: 15, Saxony: 1, Swabia: 9, Thuringia: 6, Tuscany: 14, UpperLorraine: 8 };
let lib: Library | null = null;
function CreatPlayerMap({ cp }: { cp: CustomProps }){
  const town = String(cp.props.town ?? ''), areaId = AREAS[town], selected = !!cp.props.selected;
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null), hit = useRef<{ c: HTMLCanvasElement; ox: number; oy: number } | null>(null);
  const frame = selected ? 'select' : over ? 'over' : 'up';
  useEffect(() => {
    const swf = clientSwf(); const id = swf?.idOf('view.ui.CreatPlayerMap_' + town); if (id === undefined) return;
    lib ??= new Library(swf);
    let live = true;
    lib.prepare(id).then(() => {
      if (!live || !lib) return;
      const d: any = lib.def(id), f = d?.labels?.get(frame) ?? 0;
      const r = lib.render(id, f); if (!r || !ref.current) return;
      // the hit area is the state's shape (mapContainer.hitArea): drawn as in "over", since "up" is transparent
      const h = lib.render(id, d?.labels?.get('over') ?? f);
      hit.current = h ? { c: h.canvas, ox: h.ox, oy: h.oy } : null;
      const c = ref.current; c.width = r.canvas.width; c.height = r.canvas.height;
      c.style.left = -r.ox + 'px'; c.style.top = -r.oy + 'px';
      c.getContext('2d')!.drawImage(r.canvas, 0, 0);
    });
    return () => { live = false; };
  }, [town, frame]);
  // the hit area is the state's shape
  const inside = (e: React.MouseEvent) => {
    const h = hit.current, c = ref.current; if (!h || !c) return false;
    // the point from the symbol's origin, then in the hit canvas
    const b = c.getBoundingClientRect(), ox = -parseFloat(c.style.left || '0'), oy = -parseFloat(c.style.top || '0');
    const x = Math.floor(e.clientX - b.left - ox + h.ox), y = Math.floor(e.clientY - b.top - oy + h.oy);
    if (x < 0 || y < 0 || x >= h.c.width || y >= h.c.height) return false;
    return h.c.getContext('2d')!.getImageData(x, y, 1, 1).data[3] > 0;
  };
  const ev = (name: string) => bus.emit(name, { mapName: town, areaId });
  const s: CSSProperties = { ...cp.style, width: cp.style.width ?? 140, height: cp.style.height ?? 130, overflow: 'visible' };
  return (
    <div data-v={cp.node.id ?? 'CreatPlayerMap'} style={s}>
      <canvas ref={ref} style={{ position: 'absolute', cursor: over ? 'pointer' : undefined }}
        onMouseMove={e => { const i = inside(e); if (i !== over){ setOver(i); ev(i ? 'CreatPlayerPanel.areaOver' : 'CreatPlayerPanel.areaOut'); } if (i) ev('CreatPlayerPanel.areaMove'); }}
        onMouseLeave={() => { if (over){ setOver(false); ev('CreatPlayerPanel.areaOut'); } }}
        onClick={e => { if (inside(e)) ev('CreatPlayerPanel.areaChange'); }} />
    </div>
  );
}

export function register(){
  nested('view.ui.FlagSelectWin', useFlagSelectWin);
  nested('view.ui.CoordinatesUI', useCoordinatesUI);
  nested('view.ui.BuildingType', useBuildingType);
  nested('view.ui.ItemUI', useItemUI);
  nested('view.ui.MedalUI', useMedalUI);
  nested('view.ui.AccomplishBuffItem', useAccomplishBuffItem);
  for (const [t, h] of [['view.ui.FlagSelectWin', useFlagSelectWin], ['view.ui.CoordinatesUI', useCoordinatesUI], ['view.ui.BuildingType', useBuildingType], ['view.ui.ItemUI', useItemUI],
    ['view.ui.MedalUI', useMedalUI], ['view.ui.AccomplishBuffItem', useAccomplishBuffItem]] as Array<[string, UseHook]>) viewCode.set(t, h);
  custom.set('view.ui.CreatPlayerMap', cp => <CreatPlayerMap cp={cp} />);
  void useSecond;
}
