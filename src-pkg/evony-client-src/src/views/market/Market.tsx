// The Marketplace (view.module.market.*): Market (the five best offers and bids for a resource, "Buy" / "Sell"
// shortcuts), MyTradeComp (Pending Orders, with cancel), MyTransingTradeComp (Trading Status, with Merchant Fleet
// speed-ups), NewTradeWin (posting a bid or an offer), their item renderers, CancelBtn / SpeedUpBtn, Wallet /
// WalletShowAll (an amount of coins) and PresentationTooltip (the help tooltips over the market's parts).
import { useEffect, useRef } from 'react';
import { custom, viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, bus, createStore } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { useSecond } from '../../state/clock';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { liveResource } from '../../shims/resources';
import { buildingWin } from '../castle/BuildingInfoWin';
import { useHover, useParentVars, alertIfFailed, buttonOf, nested } from '../ui/kit';
import { showTooltip, hideTooltip } from '../ui/tooltip';
import { showSpeedupSelector, ItemManager } from '../ui/speedupAdapter';
import C from '../../data/constants.json';
import type { TradeBean, TransingTradeBean, MarketTradeBean } from '../../net/protocol';

const TC = (C as any).TradeConstants;
const COMMISSION: number = TC.MARKET_TRADE_COMMISSION ?? 0.005;
const RES = ['food', 'wood', 'stone', 'iron'] as const;

// ---------- PresentationTooltip ----------
export const PRESENTATION = 'PresentationTooltip';
export function showPresentation(text: string){ showTooltip({ type: 'view.module.market.PresentationTooltip', vars: { myPresentation: text } }, { key: PRESENTATION }); }
export const hidePresentation = () => hideTooltip(PRESENTATION);
// overHandler + presentation = text / outHandler, for a layout component's mouseOver / mouseOut
const tip = (key: string) => ({ over: () => showPresentation(msg(key)), out: hidePresentation });

// ---------- Market ----------
// AutomaticTradeEvent: the "Buy" / "Sell" shortcuts fill in the new order (NewTradeWin listens through MsgDispacther)
export const AUTOMATIC_TRADE = 'AutomaticTradeEvent';

const useMarket: UseHook = (api) => {
  const bean = useSelect(buildingWin, s => s.bean);
  const castleId = useSelect(game, s => s.curCastleId);
  const trades = useSelect(game, s => curCastle(s)?.trades);
  const transing = useSelect(game, s => curCastle(s)?.transingTrades);
  const st = useRef({ resType: 0, resName: msg('粮食'), sellArray: [] as MarketTradeBean[], buyArray: [] as MarketTradeBean[], seq: 0 }).current;
  const v = api.vars;
  // searchTrades: the new order's resource, then the five best of each side, highest price first
  const searchTrades = () => {
    newTrade.refresh(st.resType, st.resName);
    api.setVars({ sellArray: [], buyArray: [] });
    const my = ++st.seq;
    cmd('trade.searchTrades', { resType: st.resType }).then(r => {
      if (my !== st.seq) return;
      const desc = (a?: MarketTradeBean[]) => (a ?? []).slice().sort((x, y) => Number(y.price) - Number(x.price));
      api.setVars({ sellArray: desc(r.sellers), buyArray: desc(r.buyers) });
    });
  };
  // refresh() (when the window shows): the city's orders and shipments, and the market for the chosen resource
  useEffect(() => { if (bean) searchTrades(); }, [bean?.positionId, castleId]);
  useEffect(() => { api.set('myTradeComp', { tradesArray: trades ?? [], onNewTrade: () => api.set('viewstack1', { selectedIndex: 1 }) }); }, [trades]);
  useEffect(() => { api.set('myTransingTradeComp', { transingTradeArray: transing ?? [] }); }, [transing]);
  // the new order's page tells the market when it's done (EVENT_BACK, EVENT_TRADE_COMPLETE)
  useEffect(() => bus.on('NewTradeWin.back', () => api.set('viewstack1', { selectedIndex: 0 })), []);
  useEffect(() => bus.on('NewTradeWin.tradeComplete', () => { searchTrades(); api.set('viewstack1', { selectedIndex: 0 }); }), []);
  useEffect(() => () => hidePresentation(), []);
  useHover({ _Market_DataGrid1: tip('当前市场中贩卖价格最低的五个交易挂单'), _Market_DataGrid2: tip('当前市场中购买价格最高的五个交易挂单') });
  // tradeResource: buy at the lowest offer, or sell at the highest bid
  const tradeResource = (which: 'bid' | 'offer') => {
    api.set('viewstack1', { selectedIndex: 1 });
    const sell: MarketTradeBean[] = v.sellArray ?? [], buy: MarketTradeBean[] = v.buyArray ?? [];
    const price = which === 'bid' ? (sell.length > 0 ? sell[sell.length - 1].price : 0) : (buy.length > 0 ? buy[0].price : 0);
    bus.emit(AUTOMATIC_TRADE, which === 'bid' ? 'sell' : 'buy', String(price));
  };
  return {
    vars: { sellArray: v.sellArray ?? [], buyArray: v.buyArray ?? [], sellStr: msg('卖'), buyStr: msg('买'), buildingBean: bean },
    on: {
      ___Market_ToggleButtonBar1_itemClick: e => { st.resType = e.index ?? 0; st.resName = String(e.item ?? ''); searchTrades(); },
      ___Market_Button1_click: () => searchTrades(),
      ___Market_Button1_mouseOver: () => showPresentation(msg('请随时对当前的市场交易信息进行跟踪刷新,以保障显示内容的准确性')),
      ___Market_Button1_mouseOut: hidePresentation,
      __bidBtn_click: () => tradeResource('bid'),
      __offerBtn_click: () => tradeResource('offer'),
    },
  };
};

// ---------- NewTradeWin ----------
// Its state lives here, as the Flex component's did while the market's other page showed.
interface NewTrade { resType: number; resName: string; tradeType: number; amount: number; price: number; priceStr: string; commission: number; total: number; canPost: boolean; amountText: string; priceText: string }
const nt = createStore<NewTrade>({ resType: 0, resName: '', tradeType: 0, amount: 0, price: 0, priceStr: '', commission: 0, total: 0, canPost: false, amountText: '0', priceText: '' });
const resources = () => liveResource(curCastle());
// calcCommission (and onMaxAmount when the numbers went wrong)
function calc(s: NewTrade): NewTrade {
  const r = resources(), gold = r?.gold ?? 0, have = r ? r[RES[s.resType] ?? 'food'] : 0;
  let n = { ...s, total: s.amount * s.price, canPost: false };
  n.commission = n.total * COMMISSION;
  if (n.total < 0 || n.commission < 0) return maxAmount(n);
  if (n.price > 0 && n.amount > 0) n.canPost = n.tradeType === 0 ? gold >= n.total + n.commission : n.amount <= have && gold >= n.commission;
  return n;
}
function maxAmount(s: NewTrade): NewTrade {
  const r = resources(), gold = r?.gold ?? 0, have = r ? r[RES[s.resType] ?? 'food'] : 0;
  let amount = s.amount;
  if (s.price > 0){
    if (s.tradeType === 0){ const q = gold / (s.price * (1 + COMMISSION)); amount = q > 100000000 ? 99999999 : Math.floor(q); }
    else amount = have > 100000000 ? 99999999 : Math.floor(have);
  }
  return calc(setAmount(s, amount));
}
// amount changes show in the amount box (the binding amountInput.text = amount)
const setAmount = (s: NewTrade, amount: number): NewTrade => (amount === s.amount ? s : { ...s, amount, amountText: String(amount) });
const setPriceStr = (s: NewTrade, priceStr: string): NewTrade => (priceStr === s.priceStr ? s : { ...s, priceStr, priceText: priceStr });
export const newTrade = {
  refresh(resType: number, resName: string){ nt.set(s => calc({ ...s, resType, resName })); },
  // automaticTradeHandle
  automatic(type: string, count: string){
    nt.set(s => {
      let n = setAmount(s, 0);
      n = setPriceStr({ ...n, price: Number(count), commission: 0, total: 0 }, count);
      if (type === 'buy') n.tradeType = 1;
      if (type === 'sell') n.tradeType = 0;
      return n;
    });
  },
};

const useNewTradeWin: UseHook = (api) => {
  const s = useSelect(nt, x => x);
  useSecond();   // the city's gold and resources as they grow
  const r = resources();
  // the boxes show the store's texts (what was typed, or what the code put there)
  useEffect(() => { api.set('amountInput', { text: s.amountText }); }, [s.amountText]);
  useEffect(() => { api.set('priceInout', { text: s.priceText }); }, [s.priceText]);
  useEffect(() => { api.set('buyRadio', { selected: s.tradeType === 0 }); api.set('sellRadio', { selected: s.tradeType === 1 }); }, [s.tradeType]);
  useEffect(() => () => hidePresentation(), []);
  const selectTradeType = (t: number) => nt.set(x => calc({ ...x, tradeType: t }));
  return {
    vars: {
      resName: s.resName, resInfo: { amount: r ? r[RES[s.resType] ?? 'food'] : 0 }, resourceBean: { gold: r?.gold ?? 0 },
      amount: s.amount, priceStr: s.priceStr, commission: s.commission, total: s.total, canPost: s.canPost,
      // onAmountChange (NumberInput's onDataChange)
      onAmountChange: (n: number, text?: string) => nt.set(x => calc(n !== x.amount ? { ...x, amount: n, amountText: String(n) } : { ...x, amountText: text ?? String(n) })),
    },
    on: {
      // onPriceChange
      __priceInout_change: e => {
        const text = String(e.value ?? ''); let p = Number(text);
        nt.set(x => {
          if (p >= 0){
            let priceText = text;
            if (p >= 150){ p = 150; priceText = '150'; }
            return calc({ ...x, price: p, priceText });
          }
          return { ...x, priceText: '0' };
        });
      },
      'buyRadio.click': () => selectTradeType(0), 'sellRadio.click': () => selectTradeType(1),
      ___NewTradeWin_Button3_click: () => nt.set(x => maxAmount(x)),
      ___NewTradeWin_Button3_mouseOver: () => showPresentation(msg('市场最大按扭提示')),
      ___NewTradeWin_Button3_mouseOut: hidePresentation,
      __post_mouseOver: () => showPresentation(msg('发布交易按钮提示')),
      __post_mouseOut: hidePresentation,
      ___NewTradeWin_Button2_click: () => bus.emit('NewTradeWin.back'),
      // onNewTradeClick
      __post_click: () => {
        const x = nt.get();
        if (!(x.amount > 0)) return;
        cmd('trade.newTrade', { castleId: curCastle()!.id, resType: x.resType, tradeType: x.tradeType, amount: x.amount, price: String(x.price) }).then(res => {
          if (res.ok !== OK) return alertWin(res.errorMsg ?? '');
          alertWin(msg('市场下单成功'), () => bus.emit('NewTradeWin.tradeComplete'), 'Ok', null);
          nt.set(y => setPriceStr({ ...setAmount(y, 0), canPost: false, price: 0 }, '0'));
        });
      },
    },
  };
};

// ---------- MyTradeComp: Pending Orders ----------
const useMyTradeComp: UseHook = (api, p) => {
  useHover({ _MyTradeComp_DataGrid1: tip('你在市场中正在进行交易挂单的资源信息') });
  useEffect(() => () => hidePresentation(), []);
  const trades: TradeBean[] = p?.tradesArray ?? curCastle()?.trades ?? [];
  return {
    vars: {
      tradesArray: trades, cancelStr: msg('撤单'),
      // onCancleClick
      onCancleClick: (bean: TradeBean) => alertWin(msg('确定撤单提示'), yes => { if (yes) cmd('trade.cancelTrade', { castleId: curCastle()!.id, tradeId: bean.id }).then(alertIfFailed); }, 'Ok', 'Cancel'),
    },
    on: {
      ___MyTradeComp_Button1_click: () => p?.onNewTrade?.(),
      ___MyTradeComp_Button1_mouseOver: () => showPresentation(msg('在这里进行交易的挂单内容填写')),
      ___MyTradeComp_Button1_mouseOut: hidePresentation,
    },
  };
};
const useMyTradeRenderer: UseHook = (_api, p) => {
  const parent = useParentVars();
  return { on: { ___MyTradeComp_inlineComponent1_CancelBtn1_click: () => parent.onCancleClick?.(p?.data) } };
};

// ---------- MyTransingTradeComp: Trading Status ----------
const useMyTransingTradeComp: UseHook = (_api, p) => {
  useHover({ _MyTransingTradeComp_DataGrid1: tip('你在市场中已经购买成功并正在运输的资源信息') });
  useEffect(() => () => hidePresentation(), []);
  return {
    vars: {
      transingTradeArray: (p?.transingTradeArray ?? curCastle()?.transingTrades ?? []) as TransingTradeBean[],
      // onSpeedUpBtnClick: a Merchant Fleet from the speed-up selector
      onSpeedUpBtnClick: (bean: TransingTradeBean) => showSpeedupSelector(ItemManager.speedDealArray, item => {
        cmd('trade.speedUpTrans', { castleId: curCastle()!.id, transingTradeId: bean.id, itemId: item.id }).then(alertIfFailed);
      }),
    },
  };
};
const useMyTransingRenderer: UseHook = (_api, p) => {
  const parent = useParentVars();
  return { on: { ___MyTransingTradeComp_inlineComponent2_SpeedUpBtn1_click: () => parent.onSpeedUpBtnClick?.(p?.data) } };
};

// ---------- Wallet / WalletShowAll: set medal ----------
const useWallet: UseHook = (_api, p) => ({ vars: { myMedal: p?.medal ?? 0, textColor: p?.fontColor ?? 6630656 } });

export function register(){
  viewCode.set('view.module.market.Market', useMarket);
  nested('view.module.market.NewTradeWin', useNewTradeWin);
  nested('view.module.market.MyTradeComp', useMyTradeComp);
  viewCode.set('view.module.market.MyTradeComp_inlineComponent1', useMyTradeRenderer);
  nested('view.module.market.MyTransingTradeComp', useMyTransingTradeComp);
  viewCode.set('view.module.market.MyTransingTradeComp_inlineComponent2', useMyTransingRenderer);
  nested('view.module.market.Wallet', useWallet);
  nested('view.module.market.WalletShowAll', useWallet);
  // CancelBtn / SpeedUpBtn: a Button styled by its styleType
  custom.set('view.module.market.CancelBtn', cp => <>{buttonOf(cp, {}, 'cancelStyle')}</>);
  custom.set('view.module.market.SpeedUpBtn', cp => <>{buttonOf(cp, {}, 'quickenUp')}</>);
  bus.on(AUTOMATIC_TRADE, (type: string, count: string) => newTrade.automatic(type, count));
}
