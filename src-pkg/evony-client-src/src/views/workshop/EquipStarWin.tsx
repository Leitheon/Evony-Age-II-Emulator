// EquipStarWin: stars for a gear technology. Manual: 1-4 delicate or flawless gems at the success rate the star
// level gives; Auto: gems four at a time up to a star level (flawless from the level chosen), buying gems with
// cents when "auto buy" is ticked; Stop. A failed attempt drops stars (the server decides).
import { useEffect, useRef, useState } from 'react';
import type { UseHook } from '../../ui/flex/FlexView';
import { useSelect, bus } from '../../state/store';
import { game } from '../../state/game';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { EquipTechEumDefine, ItemEumDefine } from '../../shims/eum';
import { popupAt } from '../../shims/buildingsUi';
import { abcString, itemCount } from '../../shims/buildingsData';
import { addFundWin } from '../../shims/buildingsFund';
import type { AvailableResearchListBean } from '../../net/protocol';

const DELICATE = 'enhanced.star.1', FLAWLESS = 'enhanced.star.2';
const BASE_RATE = [55, 50, 45, 40, 35, 30, 25, 20, 10, 0, -5, -10, -15, -15, -15];
const ADD_POINT = ['0.40', '0.75', '1.00', '1.32', '1.74', '2.30', '3.04', '4.01', '5.29', '6.98', '9.22', '12.17', '16.06', '21.20', '27.98'];
const DELICATE_ADD = 10, FLAWLESS_ADD = 15;
// the combo boxes' entries (the client's own English labels)
const handStarStone = [1, 2, 3, 4].map(n => ({ label: `Use ${n} delicate gem${n > 1 ? 's' : ''}`, data: n })).concat([1, 2, 3, 4].map(n => ({ label: `Use ${n} flawless gem${n > 1 ? 's' : ''}`, data: n })));
const autoStarLev = [{ label: 'Delicate gems only', data: 0 }, ...Array.from({ length: 15 }, (_, i) => ({ label: `Use flawless from Lv ${i + 1}`, data: i + 1 }))];
const autoStar = Array.from({ length: 15 }, (_, i) => ({ label: `Upgrade to level ${i + 1}`, data: i + 1 }));

let closeOpen: (() => void) | null = null;
export function showEquipStarWin(bean: AvailableResearchListBean){
  closeOpen?.();
  const use: UseHook = (api) => {
    const items = useSelect(game, s => s.items);
    const [star, setStar] = useState(bean.enhancedstarlv ?? 0);
    const [auto, setAuto] = useState(false);
    const st = useRef({ stop: true, autoLev: 0, target: 0, star: bean.enhancedstarlv ?? 0, itemId: '' }).current;
    st.star = star;
    const lev = bean.level ?? 0, top = lev + 6 >= 15 ? 15 : lev + 6;
    const eum = EquipTechEumDefine.getEquipTechEum(`${bean.typeId}_${bean.level}`);
    // setStarRate: the manual choices that have a chance
    const [starNumArr, starRateArr] = (() => {
      const nums: any[] = [], rates: any[] = [];
      if (star === 15) return [nums, rates];
      const base = BASE_RATE[star];
      for (let i = 1; i <= 4; i++){ const r = Math.min(100, i * DELICATE_ADD + base); if (r >= 0){ nums.push(handStarStone[i - 1]); rates.push({ label: `Success rate ${r}%`, data: i - 1 }); } }
      for (let i = 1; i <= 4; i++){ const r = Math.min(100, i * FLAWLESS_ADD + base); if (r >= 0){ nums.push(handStarStone[i + 3]); rates.push({ label: `Success rate ${r}%`, data: i + 3 }); } }
      return [nums, rates];
    })();
    useEffect(() => { api.set('handStarStoneCom', { selectedIndex: 0 }); api.set('handStarRateCom', { selectedIndex: 0 }); }, [star]);
    useEffect(() => {
      api.set('autoStarLevCom', { selectedIndex: 0 }); api.set('autoStarCom', { selectedIndex: 0 });
      api.set('desText', { htmlText: abcString("<b><font color='#ff0000'>Star levels:") });
    }, []);
    // autoStatusChange
    useEffect(() => {
      for (const id of ['autoStarCom', 'autoStarLevCom', 'useCent', 'closeBtn', 'handStarBtn']) api.set(id, { enabled: !auto });
      api.set('autoBtn', { visible: !auto }); api.set('stopBtn', { visible: auto });
      st.stop = !auto;
    }, [auto]);
    const close = () => { st.stop = true; closeOpen = null; api.close?.(); };
    const enhance = (id: string, n: number) => cmd('equipment.EnhancedStarByGemStone', { gemstoneid: id, count: n, pos: bean.typeId });
    // showBuyItem: not enough gems: buy the rest?
    const showBuyItem = (id: string, n: number, then: (bought: boolean) => void) => {
      const have = itemCount(id);
      if (have >= n) return false;
      const e = ItemEumDefine.getItemEum(id), needNum = n - have, totalCent = (e?.price ?? 0) * needNum;
      alertWin(msg('购买打星物品提示', e?.name, e?.name, needNum, totalCent), yes => {
        if (!yes){ then(false); return; }
        if ((game.get().info?.medal ?? 0) >= totalCent) cmd('shop.buy', { itemId: id, amount: needNum }).then(r => { if (r.ok === OK) then(true); else alertWin(r.errorMsg ?? ''); });
        else addFundWin();
      });
      return true;
    };
    const after = (r: any) => { if (r.ok === OK){ bean.enhancedstarlv = r.enhancedstarlv; setStar(r.enhancedstarlv ?? 0); bus.emit('workshop.refresh'); return true; } alertWin(r.errorMsg ?? ''); return false; };
    // onHandStar
    const hand = () => {
      const i = api.get('handStarStoneCom').selectedIndex ?? 0, item = starNumArr[i];
      if (!item) return;
      const id = i < 4 && i >= 0 ? DELICATE : FLAWLESS, n = Number(item.data);
      if (showBuyItem(id, n, ok => { if (ok) enhance(id, n).then(after); })) return;
      enhance(id, n).then(after);
    };
    // onAutoStar / onTimer: four gems at a time until the target
    const nextItem = () => (st.target === st.star ? '' : st.autoLev === 0 ? DELICATE : st.star >= st.autoLev - 1 ? FLAWLESS : DELICATE);
    const step = () => setTimeout(() => {
      if (st.stop) return;
      const id = nextItem(); st.itemId = id;
      if (id === ''){ alertWin("Automatically upgrade the star's level stop,you have reach the level!"); setAuto(false); return; }
      const lack = Math.max(0, 4 - itemCount(id));
      const go = () => enhance(id, 4).then(r => { if (after(r)) step(); else setAuto(false); });
      if (lack !== 0){
        if (!api.get('useCent').selected){
          showBuyItem(id, 4, ok => { if (st.stop) return; if (ok) go(); else setAuto(false); });
          return;
        }
        if ((game.get().info?.medal ?? 0) > (ItemEumDefine.getItemEum(id)?.price ?? 0) * 4) cmd('shop.buy', { itemId: id, amount: lack }).then(r => { if (r.ok === OK) go(); else { alertWin(r.errorMsg ?? ''); setAuto(false); } });
        else { alertWin("Automatically upgrade the star's level stop,your cents not enough."); setAuto(false); }
        return;
      }
      go();
    }, 1000);
    const autoStart = () => {
      const lv = api.get('autoStarLevCom'), to = api.get('autoStarCom');
      st.autoLev = Number(autoStarLev[lv.selectedIndex ?? 0]?.data ?? 0); st.target = Number(autoStar[to.selectedIndex ?? 0]?.data ?? 1);
      if (st.target <= st.star) return alertWin(msg('选择星级小'));
      setAuto(true); st.stop = false; step();
    };
    // refreshItemNum
    useEffect(() => { api.set('delicateNum', { text: String(itemCount(DELICATE)) }); api.set('flawlessNum', { text: String(itemCount(FLAWLESS)) }); }, [items]);
    return {
      vars: {
        equipTechBean: { ...bean, enhancedstarlv: star }, equipImg: eum?.iconURL, getPoint: (n: number) => ADD_POINT[n],
        starNumArr, starRateArr, autoStarLevShow: autoStarLev.slice(0, top + 1), autoStarShow: autoStar.slice(0, top),
      },
      on: {
        __closeBtn_click: close, __handStarBtn_click: hand, __autoBtn_click: autoStart, __stopBtn_click: () => setAuto(false),
        __handStarStoneCom_change: e => api.set('handStarRateCom', { selectedIndex: e.index }),
        __handStarRateCom_change: e => api.set('handStarStoneCom', { selectedIndex: e.index }),
      },
    };
  };
  closeOpen = popupAt('view.module.workshop.EquipStarWin', use, { w: 850, h: 528, centre: true, key: 'EquipStarWin' });
}
export function register(){}
