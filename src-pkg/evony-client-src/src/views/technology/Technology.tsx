// The Academy's page (view.module.technology.Technology): the 19 research items (TechItemUI), the research going
// on in this city (TechReseachingUI) and in the lord's other cities, and the number of academies. Research is
// shared by all the lord's cities; a city's academy researches up to its own level.
import { useEffect, useRef, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, bus } from '../../state/store';
import { game, curCastle, castleById } from '../../state/game';
import { net } from '../../net/socket';
import { alertWin } from '../../ui/windows/alert';
import { cmd } from '../../net/cmd';
import { msg } from '../../data/client';
import { TechEumDefine } from '../../shims/eum';
import { ImageManager } from '../../shims/factory';
import { isConditionMatch, isResourceConditionMatch } from '../../shims/conditions';
import { Dyn, kids, useBuildingPage, useSelfSizes } from '../../shims/buildingsUi';
import { DescribeTooltip, CancelToolTip, conditionTooltipApi } from '../ui/tooltips';
import { speedUpResearch } from '../ui/speedup';
import C from '../../data/constants.json';
import type { AvailableResearchListBean, BuildingBean } from '../../net/protocol';

const K = C as any, TC = K.TechConstants, BC = K.BuildingConstants;
// the layout's items, by research type (their techTypeId bindings)
const ORDER = ['CROP_TECH', 'HEW_TECH', 'EXCAVATION_TECH', 'SMELT_TECH', 'MAKE_TECH', 'SCOUT_SKILL', 'TRAIN_SKILL', 'COMBAT_SKILL', 'DEFEND_SKILL', 'LOAD_TECH', 'MARCH_SKILL', 'DRIVE_SKILL', 'THROW_SKILL', 'STORE_TECH', 'SUPPLY_SKILL', 'BUILD_TECH', 'FORTIFICATION_TECH', 'REPAIR_TECH', 'HARRY_SKILL'];
const ITEM: Record<number, string> = Object.fromEntries(ORDER.map((k, i) => [TC[k], `_Technology_TechItemUI${i + 1}`]));
const fail = (r: { ok: number; errorMsg?: string }) => alertWin(r.errorMsg ?? '');

// ---------- Technology ----------
const useTechnology: UseHook = (api) => {
  const { bean, shown } = useBuildingPage();
  const castles = useSelect(game, s => s.castles);
  const [others, setOthers] = useState<AvailableResearchListBean[]>([]);
  const [seq, setSeq] = useState(0);
  useSelfSizes(api, { ...Object.fromEntries(Object.values(ITEM).map(id => [id, 'view.module.technology.TechItemUI'])), curCastleResearchingUI: 'view.module.technology.TechReseachingUI' });
  // countSchools: the academies of all the lord's cities
  const schoolAmout = castles.reduce((a, c) => a + (c.buildings ?? []).filter(b => b.typeId === BC.TYPE_ACADEMY).length, 0);
  // refresh(): the research list
  const refresh = () => {
    api.set('curCastleResearchingUI', { visible: false });
    setOthers([]);
    for (const id of Object.values(ITEM)) api.set(id, { isCanResearch: false });
    cmd('tech.getResearchList', { castleId: curCastle()!.id }).then(r => {
      if (!r.ok) return;
      const other: AvailableResearchListBean[] = [];
      for (const t of r.acailableResearchBeans ?? []){
        const id = ITEM[t.typeId ?? 0]; if (!id) continue;
        api.set(id, { techBean: t, isCanResearch: undefined, seq: Date.now() });
        if (t.upgradeing){
          if (t.castleId === curCastle()?.id) api.set('curCastleResearchingUI', { visible: true, bean: t, buildBean: bean, teachTypeId: t.typeId });
          else other.push(t);
        }
      }
      setOthers(other);
    });
  };
  const R = useRef(refresh); R.current = refresh;
  useEffect(() => { refresh(); }, [shown, seq]);
  useEffect(() => {
    const done = (r: { ok: number; errorMsg?: string }) => { if (r.ok === 1) R.current(); else fail(r); };
    const offs = [
      net.on('tech.research', done), net.on('tech.cancelResearch', done), net.on('tech.speedUpResearch', done),
      // a building finished (TownView / CityView EVENT_BUILDING_COMPLETE)
      net.on('server.BuildComplate', () => setSeq(x => x + 1)),
      // onResearchComplete: the list again, and "...'s X LV n research successfully!"
      net.on('server.ResearchCompleteUpdate', d => {
        setSeq(x => x + 1);
        const c = castleById(d.castleId), t = TechEumDefine.getTechEumByType(d.typeId);
        if (c && t) bus.emit('finishInfo', `<FONT COLOR='#FF0000'>${c.name}</FONT>'s <FONT COLOR='#F7B70B'>${t.name}</FONT><FONT COLOR='#FF0000'> LV ${d.level}</FONT> research successfully！`);
      }),
    ];
    return () => offs.forEach(f => f());
  }, []);
  return {
    vars: { schoolAmout },
    slots: { otherCastleResearch: <Dyn id="otherCastleResearch" children={kids('view.module.technology.TechReseachingUI', others, t => ({ bean: t }))} /> },
  };
};

// ---------- TechItemUI: one research ----------
const useTechItemUI: UseHook = (_api, params) => {
  const type = Number(params?.techTypeId ?? 0);
  const t: AvailableResearchListBean | null = params?.techBean ?? null;
  const eum = TechEumDefine.getTechEumByType(type);
  const [can, setCan] = useState(false);
  // set techBean + onConditionTime: Research lights up once the conditions and the resources are there
  useEffect(() => {
    setCan(false);
    if (!t) return;
    const check = () => {
      if (!t.permition) return false;
      const ok = isConditionMatch(t.conditionBean), res = isResourceConditionMatch(t.conditionBean);
      if (ok && res) setCan(true);
      return res;
    };
    if (check()) return;
    const id = setInterval(() => { if (check()) clearInterval(id); }, 1000);
    return () => clearInterval(id);
  }, [t, params?.seq]);
  const isCanResearch = params?.isCanResearch === false ? false : can;
  // onStudy
  const untip = () => conditionTooltipApi.destroy();
  const study = () => { if (!t) return; setCan(false); untip(); cmd('tech.research', { castleId: curCastle()!.id, techId: t.typeId }); };
  // onMouseOver: ConditionTooltip.setTechType("Research", type, level + 1), setBean
  const over = () => { if (!t) return; conditionTooltipApi.setTechType(msg('研究'), t.typeId ?? 0, (t.level ?? 0) + 1); conditionTooltipApi.setBean(t.conditionBean); conditionTooltipApi.show(); };
  useEffect(() => () => { untip(); DescribeTooltip.hide(); }, []);
  return {
    vars: { imgSource: ImageManager.getTechLogo(type), itemName: eum?.name ?? '', itemMes: eum?.desc ?? '', _techBean: t ?? {}, isCanResearch, researchBtnVisable: true },
    on: {
      ___TechItemUI_Button1_click: study, ___TechItemUI_Button2_click: study, ___TechItemUI_Button3_click: study,
      ___TechItemUI_Button1_mouseOver: over, ___TechItemUI_Button1_mouseOut: untip,
      ___TechItemUI_Button2_mouseOver: over, ___TechItemUI_Button2_mouseOut: untip,
      ___TechItemUI_Image1_mouseOver: () => { if (eum) DescribeTooltip.show(eum.name, eum.wikiDesc); },
      ___TechItemUI_Image1_mouseOut: () => DescribeTooltip.hide(),
    },
  };
};

// ---------- TechReseachingUI: a research under way ----------
const useTechReseachingUI: UseHook = (_api, params) => {
  const b: AvailableResearchListBean | null = params?.bean ?? null;
  const buildBean: BuildingBean | null = params?.buildBean ?? null;
  useEffect(() => () => CancelToolTip.hide(), []);
  return {
    vars: { _bean: b ?? {}, techName: b ? TechEumDefine.getTechEumByType(b.typeId ?? 0)?.name : '', imageSource: b ? ImageManager.getTechLogo(b.typeId ?? 0) : null, callBack: null },
    on: {
      __cancelBtn_click: () => { CancelToolTip.hide(); alertWin(msg('确定取消'), yes => { if (yes) cmd('tech.cancelResearch', { castleId: curCastle()!.id }); }); },
      __quickenUpBtn_click: () => { if (b) speedUpResearch(b, buildBean); },
      __cancelBtn_mouseOver: () => CancelToolTip.show('Academy'),
      __cancelBtn_mouseOut: () => CancelToolTip.hide(),
    },
  };
};

export function register(){
  viewCode.set('view.module.technology.Technology', useTechnology);
  viewCode.set('view.module.technology.TechItemUI', useTechItemUI);
  viewCode.set('view.module.technology.TechReseachingUI', useTechReseachingUI);
}
