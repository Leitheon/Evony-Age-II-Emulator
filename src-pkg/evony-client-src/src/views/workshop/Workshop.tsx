// The Workshop's page (view.module.workshop.Workshop): one EquipmentTechItemUI per gear technology: its picture,
// level, stars, cooldown, Research (with the items it needs bought first, when the buildings are there) and Star
// (EquipStarWin.tsx).
import { useEffect, useRef, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, bus } from '../../state/store';
import { game, curCastle, serverNow } from '../../state/game';
import { net } from '../../net/socket';
import { onTick } from '../../state/clock';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { EquipTechEumDefine, ItemEumDefine } from '../../shims/eum';
import { timeToString } from '../../state/clock';
import { Dyn, kids, useBuildingPage } from '../../shims/buildingsUi';
import { DescribeTooltip, equipConditionTooltipApi } from '../ui/tooltips';
import { equipTechBuildRow, equipTechTreasureRow, equipTechItemRow, MATCH_FONT_COLOR, itemCount, type CondRow } from '../../shims/buildingsData';
import { addFundWin } from '../../shims/buildingsFund';
import { showEquipStarWin } from './EquipStarWin';
import type { AvailableResearchListBean } from '../../net/protocol';

// Context.equipTechArr: the last list, for whoever needs it
export let equipTechArr: AvailableResearchListBean[] = [];

// ---------- Workshop ----------
const useWorkshop: UseHook = () => {
  const { shown } = useBuildingPage();
  const [list, setList] = useState<AvailableResearchListBean[]>([]);
  const refresh = () => cmd('equipmenttech.getResearchList', { castleId: curCastle()!.id }).then(r => {
    if (r.ok === OK){ equipTechArr = r.acailableResearchBeans ?? []; setList(equipTechArr); }
    else alertWin(r.errorMsg ?? '');
  });
  const R = useRef(refresh); R.current = refresh;
  useEffect(() => { refresh(); }, [shown]);
  useEffect(() => {
    const offs = [
      net.on('equipmenttech.cancelResearch', (r: any) => { if (r.ok === OK) R.current(); }),
      net.on('equipmenttech.research', (r: any) => { if (r.ok === OK) R.current(); else alertWin(r.errorMsg ?? ''); }),
      net.on('equipmenttech.speedUpResearch', (r: any) => { if (r.ok === OK) R.current(); }),
      // onEquipmentComplete
      net.on('server.EquipmentResearchCompleteUpdate', d => {
        R.current();
        const e = EquipTechEumDefine.getEquipTechEum(`${d.typeId}_${d.level}`);
        if (e) bus.emit('finishInfo', `<FONT COLOR='#F7B70B'>${e.name}</FONT><FONT COLOR='#FF0000'> LV ${d.level}</FONT> research successfully！`);
      }),
      // (a star changed in EquipStarWin)
      bus.on('workshop.refresh', () => R.current()),
    ];
    return () => offs.forEach(f => f());
  }, []);
  return { slots: { productContain: <Dyn id="productContain" children={kids('view.module.workshop.EquipmentTechItemUI', list, t => ({ techBean: t }))} /> } };
};

// ---------- EquipmentTechItemUI: one gear technology ----------
const useEquipmentTechItemUI: UseHook = (_api, params) => {
  const b: AvailableResearchListBean | null = params?.techBean ?? null;
  const items = useSelect(game, s => s.items), buildings = useSelect(game, s => curCastle(s)?.buildings);
  const type = b?.typeId ?? 0, lev = b?.level ?? 0;
  const eum = EquipTechEumDefine.getEquipTechEum(`${type}_${lev}`), next = EquipTechEumDefine.getEquipTechEum(`${type}_${lev + 1}`);
  // countCondition
  const rows: CondRow[] = [];
  let buildingFlag = true, itemFlag = true, updataItemFlag = true;
  if (lev !== 10 && next){
    for (const x of next.buildArr){ const r = equipTechBuildRow(x); rows.push(r); if (r.styleName === MATCH_FONT_COLOR) buildingFlag = false; }
    for (const x of next.upgradeArr){ const r = equipTechTreasureRow(x); rows.push(r); if (r.styleName === MATCH_FONT_COLOR) updataItemFlag = false; }
    for (const x of next.itemArr){ const r = equipTechItemRow(x); rows.push(r); if (r.styleName === MATCH_FONT_COLOR) itemFlag = false; }
  }
  void items; void buildings;
  // the cooldown: Research is back when it ends (RemainTimeLabel.callBack = endTime)
  const [now, setNow] = useState(serverNow());
  useEffect(() => ((b?.endTime ?? 0) > now ? onTick(setNow) : undefined), [b?.endTime]);
  const researchBtnEnable = !(b?.endTime) || (b.endTime ?? 0) <= now;
  // setToolTip: EquipConditionTooltip
  const tip = () => {
    if (!b || !eum) return;
    equipConditionTooltipApi.setBeanArr(rows as any);
    if (lev === 10) equipConditionTooltipApi.setDetail(null as any, `${eum.name} ${msg('到等级10（最高）')}`, null as any);
    else equipConditionTooltipApi.setDetail(next?.desc ?? '', `${msg('升级')} ${next?.name ?? ''} to lv.${lev + 1}`, timeToString(b.conditionBean?.time ?? 0));
    equipConditionTooltipApi.show();
  };
  const untip = () => equipConditionTooltipApi.destroy();
  useEffect(() => () => { untip(); DescribeTooltip.hide(); }, []);
  const research = () => cmd('equipmenttech.research', { castleId: curCastle()!.id, techId: type });
  // sureFun: research, or first buy what it needs (when the buildings are there)
  const sure = (yes: boolean) => {
    if (!yes || !b || !next) return;
    if (buildingFlag && (!updataItemFlag || !itemFlag)){
      const need: Array<{ name: string; id: string; needNum: number; totalPrice: number }> = [];
      if (!updataItemFlag){ const e = ItemEumDefine.getItemEum('equipment.tech.upgrade.book1'); need.push({ name: e?.name ?? '', id: 'equipment.tech.upgrade.book1', needNum: 1, totalPrice: e?.price ?? 0 }); }
      for (const x of next.itemArr){
        const n = Number(x.num) - itemCount(x.id), price = ItemEumDefine.getItemEum(x.id)?.price ?? 0;
        if (n > 0) need.push({ name: x.name, id: x.id, needNum: n, totalPrice: n * price });
      }
      const text = need.map(x => `${x.needNum} ${x.name}(${x.totalPrice} cents) `).join('');
      alertWin(text + msg('购买所需物品提示'), ok => {
        if (!ok) return;
        const total = need.reduce((a, x) => a + x.totalPrice, 0);
        if (total > (game.get().info?.medal ?? 0)) return addFundWin();
        // buyItems, then research once every item is there (shopBuyResponse)
        Promise.all(need.map(x => cmd('shop.buy', { itemId: x.id, amount: x.needNum }))).then(() => {
          if (next.itemArr.every(x => itemCount(x.id) >= Number(x.num))) research();
        });
      });
    } else research();
  };
  const stars = b?.enhancedstarlv ?? 0;
  return {
    vars: { imgSource: eum?.iconURL, itemName: eum?.name ?? '', equipBean: b ?? {}, researchBtnVisable: true, researchBtnEnable, conditionItemsArr: rows, reSetStar: () => false },
    slots: { ui: <Dyn id="ui" children={stars ? [{ type: 'mx.controls.Image', props: { source: `fla/dynamic/starLevs.swf@LV${stars}` } }] : []} /> },
    on: {
      __researchBtn_click: () => { untip(); alertWin(msg('升级星降级提示'), sure); },
      __researchBtn_mouseOver: tip, __researchBtn_mouseOut: untip,
      ___EquipmentTechItemUI_Image1_mouseOver: () => { const w = EquipTechEumDefine.getEquipTechWiki(type); if (w) DescribeTooltip.show(w.name, w.wikiDesc); },
      ___EquipmentTechItemUI_Image1_mouseOut: () => DescribeTooltip.hide(),
      ___EquipmentTechItemUI_Button2_click: () => { if (b) showEquipStarWin(b); },
    },
  };
};

export function register(){
  viewCode.set('view.module.workshop.Workshop', useWorkshop);
  viewCode.set('view.module.workshop.EquipmentTechItemUI', useEquipmentTechItemUI);
}
