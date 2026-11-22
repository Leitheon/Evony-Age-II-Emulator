// Turntable.as: the Wheel of Fortune an amulet spins. The board is the client's own turnTable.swf movie (WheelMovie.tsx);
// when it stops on the prize, as finishTurn did, the win goes to the chat and the next spin (if more were bought)
// starts after 3 s.
// TurntableRank.as: the Wheel of Fortune billboard (spins today / yesterday) and its reward.
import { useEffect, useRef, useState } from 'react';
import { type UseHook } from '../../ui/flex/FlexView';
import { useSelect, createStore, bus } from '../../state/store';
import { game } from '../../state/game';
import { windows } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { ItemEumDefine } from '../../shims/eum';
import { funcWindow, playerPopup, closePopup, showTip, hideTip, registerPlayerFlex } from '../../shims/playerFlex';
import { useGoodState, showUseGoodWin, checkItemAmulet, isAmulet, useGoods, closeUseGoodWin } from '../playerInfo/UseGoodWin';
import { showRules } from './ShopWin';
import { WheelMovie } from './WheelMovie';
import type { UseItemResultResponse, ItemBean } from '../../net/protocol';

const KEY = 'view.module.shop.Turntable';
interface Spin { seq: number; won: ItemBean; ids: string[]; nums: number[]; kinds: number[] }
const wheel = createStore<{ spin: Spin | null; open: boolean }>({ spin: null, open: false });
let seq = 0;

// setItemCount: amulets in hand
const amulets = () => game.get().items.reduce((n, it) => n + (isAmulet(it.id ?? '') ? (it.count ?? 0) : 0), 0);

// Turntable.turntableShow(response): open the wheel (once) and spin to what the server gave.
let lastResp: unknown = null;
export function turntableShow(r: UseItemResultResponse){
  // (MyTreasure's listener and AmountInputUI's callback both get the same reply, as in the client: one spin)
  if (r === lastResp) return; lastResp = r;
  const won: ItemBean = { ...(r.itemBeans?.[0] ?? {}) };
  if (won.id === '.a') won.id = 'player.box.hero.a';
  const g = r.gamblingItemsBeans ?? [];
  const spin: Spin = { seq: ++seq, won, ids: g.map(x => (x.id === '.a' ? 'player.box.hero.a' : String(x.id))), nums: g.map(x => Number((x as any).count ?? 0)), kinds: g.map(x => Number((x as any).kind ?? 4)) };
  wheel.set({ spin });
  if (!wheel.get().open){ wheel.set({ open: true }); playerPopup(KEY, useTurntable); }
}
export function closeTurntable(){ if (wheel.get().open){ wheel.set({ open: false, spin: null }); closePopup(KEY); } }

const useTurntable: UseHook = (api) => {
  const info = useSelect(game, s => s.info);
  const items = useSelect(game, s => s.items);
  const spin = useSelect(wheel, s => s.spin);
  const [st, setSt] = useState({ btnEnabled: false, stopBtnEnabld: false, closeBtnEnabled: false });
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); wheel.set({ open: false, spin: null }); }, []);
  // a new spin: buttons off while it turns
  useEffect(() => { if (spin) setSt({ btnEnabled: false, stopBtnEnabld: false, closeBtnEnabled: false }); }, [spin?.seq]);
  // showResult (finishTurn)
  const finishTurn = () => {
    if (!spin) return;
    setSt(s => ({ ...s, stopBtnEnabld: true, closeBtnEnabled: true }));
    useGoodState.turnAmount--;
    const p = game.get().info, who = (p?.sex ?? 0) !== 0 ? 'Lady' : 'Lord';
    bus.emit('finishInfo', `<FONT COLOR='#FF0000'>${who} ${p?.userName ?? ''} gained </FONT><FONT COLOR='#0066FF'>${spin.won.count} ${ItemEumDefine.getItemEum(spin.won.id ?? '')?.name ?? spin.won.id}</FONT><FONT COLOR='#FF0000'> from Amulet!</font>`);
    if (useGoodState.turnAmount > 0){
      // turnContinue, 3 s later: the next spin
      timer.current = window.setTimeout(() => { setSt(s => ({ ...s, stopBtnEnabld: false, closeBtnEnabled: false })); useGoods(useGoodState.itemId, 1); }, 3000);
    }
    if (useGoodState.turnAmount === 0) setSt({ btnEnabled: true, stopBtnEnabld: false, closeBtnEnabled: true });
  };
  const close = () => { hideTip(); closeUseGoodWin(); api.close?.(); };
  return {
    vars: { ...st, itemAmount: amulets(), player: { ...game.get().player, playerInfo: info ?? {} }, items },
    on: {
      ___Turntable_Button3_click: close,
      // useGoodWinShow: another round with an amulet in hand (or coins for one)
      __continueBtn_click: () => { const id = checkItemAmulet(); showUseGoodWin(id ?? useGoodState.itemId, amulets()); },
    },
    slots: {
      // the board (turnTable.swf); a prize's name and description under the mouse (Turntable.onMouseOver)
      itemboxUi: <WheelMovie spin={spin ? { seq: spin.seq, wonId: spin.won.id ?? '', wonCount: Number(spin.won.count ?? 0), ids: spin.ids, nums: spin.nums, kinds: spin.kinds } : null}
        style={{ position: 'absolute', left: 42, top: 50 }} onDone={finishTurn}
        onOver={i => { const e = spin ? ItemEumDefine.getItemEum(spin.ids[i]) : null; if (e) showTip(e.name, e.desc); }} onOut={() => hideTip()}
        iconOf={id => ItemEumDefine.getItemEum(id)?.iconUrl} />,
    },
  };
};

// ---------- TurntableRank ----------
// getColor: 1st, 5th and 10th place
const getColor = (r: number) => (r === 1 ? 255 : r === 5 || r === 10 ? 16646359 : 6630656);
const PAGE_SIZE = 100;
const useTurntableRank: UseHook = (api) => {
  const shown = useSelect(windows, s => (s.event === 'TurntableRank.open' ? s.seq : 0));
  const [st, setSt] = useState({ questTypeArray: [] as any[], pageNo: 1, totalPage: 0, curSelectRankIndex: 0 });
  const onRank = (r: any) => { if (r) setSt(s => ({ ...s, questTypeArray: r.gamblingRankingBeans ?? [], pageNo: r.pageNo ?? 1, totalPage: r.totalPage ?? 0 })); };
  const today = (page: number, size: number) => cmd('gamblingranking.getGamblingRankingToday', { pageNo: page, pageSize: size }).then(onRank);
  const yesterday = (page: number, size: number) => cmd('gamblingranking.getGamblingRankingYesterday', { pageNo: page, pageSize: size }).then(onRank);
  // refresh(): today's board
  useEffect(() => { if (!shown) return; api.set('questTypeTBB', { selectedIndex: 0 }); setSt(s => ({ ...s, curSelectRankIndex: 0 })); today(1, 10); }, [shown]);
  const changePageNo = (d: number) => {
    const p = st.pageNo + d;
    if (p > 0 && p <= st.totalPage){ setSt(s => ({ ...s, pageNo: p })); if (st.curSelectRankIndex === 0) today(p, PAGE_SIZE); else yesterday(p, PAGE_SIZE); }
  };
  return {
    vars: {
      ...st, getColor,
      getIcon1: (id: string) => ItemEumDefine.getItemEum(id)?.iconUrl, getDesc: (id: string) => ItemEumDefine.getItemEum(id)?.itemDesc,
      getCount1: (b: any) => b?.count ?? 0, onCreationComplete: () => {},
    },
    on: {
      __questTypeTBB_itemClick: e => {
        if (e.index === 0){ today(1, PAGE_SIZE); setSt(s => ({ ...s, curSelectRankIndex: 0 })); }
        else if (e.index === 1){ yesterday(1, PAGE_SIZE); setSt(s => ({ ...s, curSelectRankIndex: 1 })); }
      },
      __toLeftBtn_click: () => changePageNo(-1), __toRightBtn_click: () => changePageNo(1),
      ___TurntableRank_Button3_click: () => showRules(),
      ___TurntableRank_Button4_click: () => cmd('gamblingranking.getGamblingRankingReward', {}).then(r => alertWin(r.ok === OK ? msg('奖励已领取') : r.errorMsg ?? '')),
    },
  };
};

export function register(){
  registerPlayerFlex();
  funcWindow('view.module.shop.TurntableRank', useTurntableRank);
}
