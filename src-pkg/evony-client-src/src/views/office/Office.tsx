// The Town Hall's page (view.module.office.Office): its tabs Buildings (AllConstruction), Production
// (ResourceProduce, one ResourceProduction column per resource), Valleys (AllFieldView) and Cities (AllCastleView),
// and the Tax Rate, Comfort, Levy and Rename City buttons (OfficePopups.tsx).
import { useEffect, useMemo, useState } from 'react';
import { viewCode, custom, useFlexCtx, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { BuildingEumDefine } from '../../shims/eum';
import { Coordinate } from '../../shims/factory';
import { UIUtil } from '../../ui/flex/expr';
import { useBuildingPage, buttonLike, useSelfSizes } from '../../shims/buildingsUi';
import { showBuildingWindows } from '../castle/BuildingSpace';
import { showAdjustmentCess, showPacifyPeople, showCollectionMaterials, showModifyCastleName, showGiveupCastle, showCurFieldView } from './OfficePopups';
import { widgets } from '../../ui/flex/widgets';
import C from '../../data/constants.json';
import type { BuildingBean, CastleBean, ResourceProduceDataBean } from '../../net/protocol';

const K = C as any, BC = K.BuildingConstants, CC = K.ColonyConstants, FC = K.FieldConstants, HR = K.HeroResponse;

// AllConstruction / Office.buildingView: a building row opens that building's window
function buildingView(item: any){
  const b: BuildingBean | undefined = item?.myBuilding; if (!b) return;
  const live = (curCastle()?.buildings ?? []).find(x => x.positionId === b.positionId);
  if (live) showBuildingWindows(live);
}

// ---------- Office ----------
const useOffice: UseHook = (api) => {
  const { shown } = useBuildingPage();
  const castle = useSelect(game, s => curCastle(s));
  const player = useSelect(game, s => s.player);
  // refresh(): back to the Buildings tab
  useEffect(() => { api.set('officeViewstack', { selectedChild: 'allBuildingView' }); api.set('buttonBar', { selectedIndex: 0 }); }, [shown]);
  // changeBuildiingArr: what's being built (the constructionView grid)
  const buildingArr = (castle?.buildings ?? []).filter(b => b.status !== BC.STATUS_NORMAL).map(b => ({
    id: b.positionId, action: msg(b.status === BC.STATUS_DESTRUCTING ? '拆除' : '升级'), targetLevel: b.status === BC.STATUS_DESTRUCTING ? (b.level ?? 0) - 1 : (b.level ?? 0) + 1,
    curLevel: b.level, building: BuildingEumDefine.getName(b.typeId ?? 0), remainTime: UIUtil.getRemainTime((b.endTime ?? 0) / 1000), endTime: UIUtil.getFinishDate((b.endTime ?? 0) / 1000), myBuilding: b,
  }));
  const c = () => curCastle()!;
  return {
    vars: { curCastle: castle ?? {}, player: player ?? {}, buildingArr },
    on: {
      // clickHandler: the tabs
      __buttonBar_itemClick: e => api.set('officeViewstack', { selectedChild: ['allBuildingView', 'resourceProduceView', 'allFieldView', 'allCastleView'][e.index ?? 0] }),
      __buildingDG_itemClick: e => buildingView(e.item),
      __modifyTaxRateBtn_click: () => showAdjustmentCess(c()),
      __pacifyPeopleBtn_click: () => showPacifyPeople(c()),
      __taxationBtn_click: () => showCollectionMaterials(c()),
      __modifyCastleNameBtn_click: () => showModifyCastleName(c()),
    },
  };
};

// ---------- AllConstruction: the city's buildings, outside and inside ----------
const stateType = (s: number) => (s === 0 ? msg('正常') : s === 1 ? msg('升级中') : s === 2 ? msg('拆除中') : undefined);
const useAllConstruction: UseHook = () => {
  const buildings = useSelect(game, s => curCastle(s)?.buildings);
  const [buildingInArr, buildingOutArr] = useMemo(() => {
    const inn: any[] = [], out: any[] = [];
    for (const b of buildings ?? []){
      const row = { id: b.positionId, typeName: BuildingEumDefine.getName(b.typeId ?? 0), state: stateType(b.status ?? 0), level: b.level, myBuilding: b };
      (UIUtil.isInnerBuilding(b.positionId ?? 0) ? inn : out).push(row);
    }
    return [inn, out];
  }, [buildings]);
  return {
    vars: { buildingInArr, buildingOutArr },
    on: { __builtOutDG_itemClick: e => buildingView(e.item), __builtInDG_itemClick: e => buildingView(e.item) },
  };
};

// ---------- ResourceProduce: labour and production ----------
const useResourceProduce: UseHook = (api) => {
  useSelfSizes(api, Object.fromEntries(['foodProduction', 'woodProduction', 'stoneProduction', 'ironProduction', 'allProduction'].map(id => [id, 'view.module.office.production.ResourceProduction'])));
  const castle = useSelect(game, s => curCastle(s));
  const [beans, setBeans] = useState<Record<number, ResourceProduceDataBean>>({});
  const [pct, setPct] = useState<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const [allPct, setAllPct] = useState(0);
  const [maxLabourNum, setMax] = useState(0);
  const res = castle?.resource;
  const worker = (res?.curPopulation ?? 0) - (res?.buildPeople ?? 0);
  // init(): the server's production data
  useEffect(() => {
    let live = true;
    const c = curCastle(); if (!c) return;
    cmd('interior.getResourceProduceData', { castleId: c.id }).then(r => {
      if (!live) return;
      const b: Record<number, ResourceProduceDataBean> = {}, p: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 }; let m = 0;
      for (const x of r.resourceProduceDataBean ?? []){ b[x.typeid ?? 0] = x; p[x.typeid ?? 0] = x.commenceRate ?? 0; m += x.maxLabour ?? 0; }
      setBeans(b); setPct(p); setMax(m); setAllPct(0);
    });
    return () => { live = false; };
  }, []);
  // countProductionEfficiency
  const people = (t: number) => Math.trunc((beans[t]?.maxLabour ?? 0) * (pct[t] ?? 0) / 100);
  const commenceDemandsNum = people(1) + people(2) + people(3) + people(4);
  const productionEfficiency = commenceDemandsNum === 0 ? 100 : worker >= commenceDemandsNum ? 100 : worker / commenceDemandsNum * 100;
  const productionEfficiencyHandleYet = commenceDemandsNum === 0 ? 100 : worker >= commenceDemandsNum ? 100 : Math.trunc(worker / commenceDemandsNum * 10000) / 100;
  // onChange(people, bean, percentage): one resource, or (the All column) all four
  const onChange = (_n: number, bean: ResourceProduceDataBean | null, v: number) => {
    if (bean) setPct(p => ({ ...p, [bean.typeid ?? 0]: v }));
    else { setAllPct(v); setPct({ 1: v, 2: v, 3: v, 4: v }); }
  };
  // colonies pay their suzerain: a suzerain receives, a colony pays
  const suz = castle?.colonization === CC.CASTLE_COLONIZATION_SUZERAIN;
  const col = (t: number) => ({ food: res?.colonyFood, wood: res?.colonyWood, stone: res?.colonyStone, iron: res?.colonyIron } as Record<string, number | undefined>)[['', 'food', 'wood', 'stone', 'iron'][t]] ?? 0;
  useEffect(() => {
    const ids = ['', 'foodProduction', 'woodProduction', 'stoneProduction', 'ironProduction'];
    for (let t = 1; t <= 4; t++) api.set(ids[t], { myResourceProduceDataBean: beans[t] ?? null, percent: pct[t] ?? 0, _receiveResource: suz ? col(t) : 0, _paidResource: suz ? 0 : col(t) });
    api.set('allProduction', { lookLabelOnOff: 'OFF', percent: allPct });
  }, [beans, pct, allPct, suz, res?.colonyFood, res?.colonyWood, res?.colonyStone, res?.colonyIron]);
  return {
    vars: { worker, maxLabourNum, commenceDemandsNum, productionEfficiency, productionEfficiencyHandleYet, onChange },
    on: {
      // modifyHandle
      __modifyBtn_click: () => cmd('interior.modifyCommenceRate', { castleId: curCastle()!.id, foodrate: pct[1], woodrate: pct[2], stonerate: pct[3], ironrate: pct[4] }).then(r => {
        if (r.ok === OK) alertWin(msg('成功修改开工率'));
        else if (r.ok === K.CommandResponse.OK_INVALID_REQUEST) alertWin(r.errorMsg ?? '');
      }),
    },
  };
};

// ---------- ResourceProduction: one resource's column ----------
const useResourceProduction: UseHook = (api, params) => {
  const bean: ResourceProduceDataBean | null = params?.myResourceProduceDataBean ?? null;
  const v = Number(params?.percent ?? 0), productivity = Number(params?.myProductivity ?? 100);
  const troopCostFood = useSelect(game, s => curCastle(s)?.resource?.troopCostFood ?? 0);
  const off = params?.lookLabelOnOff === 'OFF';
  useEffect(() => { api.set('myPercentage', { value: v }); }, [v]);
  // lookLabelOnOff = "OFF": only the percentage shows (the All column)
  useEffect(() => {
    if (!off) return;
    for (const id of ['myLabel1', 'myLabel2', 'myLabel3', 'myLabel4', 'myLabel5', 'myLabel6', 'myLabel7', 'myLabel8', 'myLabel9', 'myMaxLabour', 'myDemand']) api.set(id, { visible: false });
  }, [off]);
  const typeName = bean ? msg(['', '粮食', '木材', '石料', '铁矿'][bean.typeid ?? 0] ?? '') : '';
  const armyCost = bean?.typeid === 1 ? -troopCostFood : 0;
  const receive = Number(params?._receiveResource ?? 0), paid = Number(params?._paidResource ?? 0);
  // countTotal
  const part = (x?: number) => Math.trunc((x ?? 0) * v * productivity / 10000);
  const productionTotal = bean ? part(bean.productionCapacity) + Math.trunc(bean.naturalPercentage ?? 0) + part(bean.technologicalPercentage) + armyCost + part(bean.heroPercentage) + part(bean.fieldPercentage) + part(bean.cimeliaPercentage) + Math.trunc(receive) + Math.trunc(paid) : 0;
  const change = (e: any) => {
    let n = Number(e.value); if (!Number.isFinite(n)) n = 0; n = Math.max(0, Math.min(100, Math.trunc(n)));
    params?.onDataChange?.(Math.trunc((bean?.maxLabour ?? 0) * n / 100), bean, n);
  };
  return {
    vars: { resourceProduceDataBean: bean ?? {}, typeName, armyCost, productivity, receiveResource: UIUtil.FormatInt(receive), paidResource: UIUtil.FormatInt(paid), productionTotal },
    on: { __myPercentage_change: change },
  };
};

// ---------- AllCastleView: the lord's cities ----------
const useAllCastleView: UseHook = (api) => {
  const castles = useSelect(game, s => s.castles), cur = useSelect(game, s => curCastle(s));
  // setCastleArr
  const castleArr = castles.map(c => {
    const co = new Coordinate(c.fieldId ?? 0);
    const chief = (c.heros ?? []).find(h => h.status === HR.CHIEF_HERO_STATUS);
    return { id: c.id, castleName: c.name, location: `(${co.x},${co.y})`, hero: chief ? chief.name : '--', population: c.resource?.curPopulation, support: c.resource?.support, chief };
  });
  return {
    vars: {
      castleArr, trashStr: msg('废弃'),
      castleView: (data: any) => showGiveupCastle(cur as CastleBean, data.id, data.castleName),
    },
  };
};
// the Abandon button of a city's row
const useAllCastleViewAction: UseHook = (_api, params) => {
  const parent = useFlexCtx() as any;
  return { on: { ___AllCastleView_inlineComponent3_CheckOutButton1_click: () => parent?.vars?.castleView?.(params?.data) } };
};

// ---------- AllFieldView: the city's valleys ----------
const useAllFieldView: UseHook = () => {
  const fields = useSelect(game, s => curCastle(s)?.fields);
  return { vars: { fieldArr: fields ?? [], lookUpStr: msg('查看'), fieldView: (f: any) => { const co = new Coordinate(f.id ?? 0); showCurFieldView(f, co, `(${co.x},${co.y})`); } } };
};
const useAllFieldViewAction: UseHook = (_api, params) => {
  const parent = useFlexCtx() as any;
  return { on: { ___AllFieldView_inlineComponent4_CheckOutButton1_click: () => parent?.vars?.fieldView?.(params?.data) } };
};
// FieldPositionLabel.fieldId: "(x,y)"
const useFieldPosition: UseHook = (api, params) => {
  const id = params?.data?.id;
  useEffect(() => { const co = new Coordinate(Number(id) || 0); api.set('#self', { text: co.x < 0 || co.y < 0 ? '(- -)' : `(${co.x},${co.y})` }); }, [id]);
};

// ---------- small controls of the office package, drawn as the Flex controls they extend ----------
// FieldStatusLabel.myStatus
function fieldStatus(s: number){
  return s === FC.STAUTS_IDLE ? msg('空闲') : s === FC.STAUTS_INCOMINE ? msg('有人正在过来') : s === FC.STAUTS_OCCUPIED ? msg('占领') : s === FC.STAUTS_CASTLE ? msg('已建城') : '';
}
// CheckOutButton: btnLable (a Lang key), btnEnable (enabled for the lord's own name), colonyBtnEnable
const checkOutButton = buttonLike(p => {
  if (p.btnLable !== undefined) p.label = msg(String(p.btnLable));
  if (p.btnEnable !== undefined) p.enabled = p.btnEnable === game.get().info?.userName;
  if (p.colonyBtnEnable !== undefined) p.enabled = p.colonyBtnEnable !== CC.COLONY_STATUS_ABANDON;
  if (p.height === undefined) p.height = 25;
  return p;
}, 'b75');

export function register(){
  viewCode.set('view.module.office.Office', useOffice);
  viewCode.set('view.module.office.AllConstruction', useAllConstruction);
  viewCode.set('view.module.office.ResourceProduce', useResourceProduce);
  viewCode.set('view.module.office.production.ResourceProduction', useResourceProduction);
  viewCode.set('view.module.office.AllCastleView', useAllCastleView);
  viewCode.set('view.module.office.AllCastleView_inlineComponent3', useAllCastleViewAction);
  viewCode.set('view.module.office.AllFieldView', useAllFieldView);
  viewCode.set('view.module.office.AllFieldView_inlineComponent4', useAllFieldViewAction);
  viewCode.set('view.module.office.AllFieldView_inlineComponent2', useFieldPosition);
  custom.set('view.module.office.CheckOutButton', checkOutButton);
  custom.set('view.module.office.FieldStatusLabel', ({ node, ctx, style, props, decl }) => {
    const L = widgets.Label;
    return <L n={node} props={{ ...props, text: fieldStatus(Number(props.myStatus)) }} decl={decl} style={style} fire={() => {}} ctx={ctx} handlers={{}} />;
  });
}
