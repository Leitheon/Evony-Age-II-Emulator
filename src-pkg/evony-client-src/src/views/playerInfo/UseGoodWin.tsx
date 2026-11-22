// UseGoodWin.as: an item from My Items, its description and "Use": the item decides what happens (open a chest
// with its key, a teleport window, the Dream Truce window, an angel/devil charm on a lord or a place, the amulet's
// Wheel of Fortune...). Most items are sent as shop.useGoods; what came out is shown by MyTreasure's listener
// (AwardShowWin, Turntable). Also AwardShowWin / AwardContainer: the items a chest gave.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { game, curCastle } from '../../state/game';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { ItemEumDefine, type ItemEum } from '../../shims/eum';
import { ImageManager } from '../../shims/factory';
import { playerPopup, closePopup, showTip, showItemTip, hideTip, DynBox } from '../../shims/playerFlex';
import { hasItem, castleId, showAddFund } from '../../shims/playerUtil';
import { shared } from '../../shims/commonState';
import C from '../../data/constants.json';
import type { ItemBean } from '../../net/protocol';

const CM = (C as any).CommonConstants, BC = (C as any).BuildingConstants;

// The UseGoodWin singleton's state the Turntable reads (_itemEum: the item's id; turnAmount: spins left), kept in
// the shared Context bits (AmountInputUI sets them too).
export const useGoodState = {
  get itemId(){ return shared.turnItemId; }, set itemId(v: string){ shared.turnItemId = v; },
  get turnAmount(){ return shared.turnAmount; }, set turnAmount(v: number){ shared.turnAmount = v; },
  itemEum: null as ItemEum | null,
};

const isLuckyCharm = (id: string) => id.length <= 22 && id.substr(0, 20) === 'player.box.gambling.';
const isDevil = (id: string) => ['player.box.present.money.75', 'player.box.present.money.76', 'player.box.present.money.77', 'player.box.present.money.74'].includes(id);
const isAngel = (id: string) => ['player.box.present.money.70', 'player.box.present.money.71', 'player.box.present.money.72'].includes(id);
const isGateControl = (id: string) => id === 'player.box.present.money.77';
// itemCanUseOrNot
const ALWAYS = new Set(['consume.key.3', 'consume.key.2', 'consume.key.1', 'consume.move.1', 'player.more.castle.1.a', 'player.heart.1.a ', 'player.pop.1.a', 'alliance.ritual_of_pact.advanced',
  'alliance.ritual_of_pact.premium', 'alliance.ritual_of_pact.ultimate', 'player.speak.bronze_publicity_ambassador.permanent', 'player.speak.bronze_publicity_ambassador.permanent.15',
  'player.speak.gold_publicity_ambassador.15', 'player.speak.gold_publicity_ambassador.permanent', 'player.speak.silver_publicity_ambassador.15', 'player.speak.silver_publicity_ambassador.permanent']);
const NOT_USABLE = new Set(['player.troop.1.a', 'player.key.evony_easter_package', 'player.item.candy', 'player.item.turkeyhunt', 'player.item.snowball', 'player.item.pieceofrainbow', 'player.item.wolfpaw',
  'player.bone.key', 'player.item.gildedhorn', 'player.item.candy.2013', 'player.item.harvesttoken', 'player.item.huntersstones', 'player.item.relicofthekrampus', 'player.item.quest.shakespear',
  'player.key.keyofcrossing', 'player.key.birthdaykey', 'player.key.malebolgian', 'player.key.keyofdonar', 'player.item.candy.2014', 'player.item.harvesttoken.2014', 'player.key.jakekeyoftheharvest',
  'player.key.starcrossedkey', 'player.key.faeryringkey', 'player.key.easterkey2015', 'player.key.birthdaykey.2015', 'player.key.thesquirrelskey', 'player.item.stygandrsbannerofthehorde',
  'player.key.wheatsheafkey', 'player.key.thewitcheskey', 'player.key.goldhollykey', 'player.key.thehornedkey', 'player.key.thehallmarkkey', 'player.key.thesquirrelskey2', 'player.key.easterkey2017',
  'player.key.birthdaykey2017', 'player.key.themoonsshard', 'player.key.bonekey', 'player.key.wheatsheafkey.2017', 'player.key.goldhollykey2017', 'player.key.thehallmarkkey2018',
  'player.key.thesquirrelskey2018', 'player.key.easterkey2018', 'player.key.birthdaykey2018', 'player.key.wheatsheafkey2018', 'player.key.thewitcheskey2018', 'player.key.goldenkeyoftheharvest2018',
  'player.key.goldhollykey2018', 'player.key.shadowshornkey2019', 'player.key.10thbirthdaykey', 'player.key.goldenkeyoftheharvest2019', 'player.item.harvesttoken2019', 'player.key.goldhollykey2019']);
export function itemCanUse(e: ItemEum){
  if (ALWAYS.has(e.id) || e.id.indexOf('equipment.box.') === 0) return true;
  if (isAngel(e.id) || isDevil(e.id)) return true;
  if (e.playerItem && !NOT_USABLE.has(e.id) && e.id.indexOf('.quest.') === -1) return true;
  return e.id === 'player.item.stoneoffinding';
}
// UIUtil.isAmulet / checkItemAmulet
export const isAmulet = (id: string) => /^player\.box\.gambling\.([1-9]|1[0-2])$/.test(id);
export function checkItemAmulet(): string | null {
  for (const it of game.get().items) if (isAmulet(it.id ?? '') && (it.count ?? 0) >= 1) return it.id!;
  if ((game.get().info?.medal ?? 0) >= (ItemEumDefine.getItemEum('player.box.gambling.1')?.price ?? Infinity)) return 'player.box.gambling.3';
  return null;
}
// the Town Hall in this city is past level 2 (UseGoodWin.checkOffice)
const checkOffice = () => (curCastle()?.buildings ?? []).some(b => b.typeId === BC.TYPE_TOWN_HALL && (b.level ?? 0) > 2);

// shop.useGoods without a callback: the reply goes to the listeners (MyTreasure, Turntable).
export const useGoods = (itemId: string, n = 1) => cmd('shop.useGoods', { castleId: castleId(), itemId, num: n });

const KEY = 'view.module.playerInfo.UseGoodWin';
export function closeUseGoodWin(){ closePopup(KEY); }

// UseGoodWin.show(itemId, amount)
export function showUseGoodWin(itemId: string, amount: number){
  const e = ItemEumDefine.getItemEum(itemId);
  if (!e) return;
  useGoodState.itemId = itemId; useGoodState.itemEum = e;
  let myAmount = amount;
  const isTrue = isLuckyCharm(itemId), isLoveVisible = isDevil(itemId), isNameVisible = isAngel(itemId), isGate = isGateControl(itemId);
  playerPopup(KEY, (api) => {
    useEffect(() => { if (isGate) api.set('submitBtn', { visible: false }); }, []);
    const close = () => { hideTip(); api.close?.(); };
    let typed: string | null = null;   // the text just typed (a change event comes before the component's state)
    const input = () => Math.trunc(Number(typed ?? api.get('input').text ?? '1')) || 0;
    const setInput = (t: string) => { typed = t; api.set('input', { text: t }); };
    // openAddMoneyUrl: no amulets and no coins for one -> AddFundWin; never more than can be paid for
    const openAddMoneyUrl = () => {
      const medal = game.get().info?.medal ?? 0, most = myAmount + Math.trunc(medal / 5);
      if (most <= 0){ close(); import('../shop/Turntable').then(m => m.closeTurntable()); showAddFund(); return false; }
      if (input() > most) setInput(String(most));
      return true;
    };
    const useGoodResponse = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK) alertWin(msg('成功使用物品')); else alertWin(r.errorMsg ?? ''); };
    // checkOut(key, box): opening a chest needs its key
    const checkOut = (need: string, use?: string) => {
      if (hasItem(need)) useGoods(use ?? need);
      else alertWin(msg('没有') + (ItemEumDefine.getItemEum(need)?.name ?? need) + msg('使用'));
    };
    const submit = () => {
      close();
      const id = e.id;
      if (id === 'player.item.stoneoffinding'){ switchToFuncWindow('DisappearHeroList.open'); return; }
      if (id === 'player.peace.1'){ alertWin(msg('外交书是在玩家信息中更改状态时使用')); return; }
      if (id === 'player.truce.dream'){ import('./StopWar').then(m => m.showStopWar(id)); return; }
      if (id === 'player.box.present.4'){ if (checkOffice()) useGoods(id); else alertWin(e.itemDesc); return; }
      if (id === 'player.box.3' || id === 'player.box.2' || id === 'player.box.1'){ checkOut('consume.key.' + id.slice(-1), id); return; }
      if (id === 'consume.move.1'){ if (hasItem(id)) import('./MoveCity').then(m => m.showMoveCityWin()); else alertWin(msg('您没有迁城令')); return; }
      if (id === 'player.more.castle.1.a'){ if (hasItem(id)) import('./MoveCity').then(m => m.showDesignatedMoveCityWin(0)); else alertWin(msg('您没有高级迁城令')); return; }
      if (id === 'player.more.castle.1.c'){ if (hasItem(id)) import('./MoveCity').then(m => m.showDesignatedMoveCityWin2()); else alertWin(msg('您没有高级迁城令')); return; }
      if (id === 'consume.key.3' || id === 'consume.key.2' || id === 'consume.key.1'){ checkOut('player.box.' + id.slice(-1)); return; }
      if (['player.heart.1.a', 'player.pop.1.a', 'player.haunted.castle', 'player.haunted.castle.adv', 'player.halloween.castle', 'player.halloween.castle.adv'].includes(id)){
        cmd('shop.useCastleGoods', { castleId: castleId(), itemId: id }).then(useGoodResponse); return;
      }
      if (id === 'player.box.hero.npc'){ useGoods(id); return; }
      if (id === 'player.box.gambling.3'){
        if (!openAddMoneyUrl()) return;
        if (isTrue) useGoodState.turnAmount = input();
        useGoods(id); return;
      }
      if (isAngel(id)){ cmd('shop.useAngelItem', { playername: String(api.get('dstName').text ?? ''), itemId: id }).then(useGoodResponse); return; }
      if (isDevil(id)){ cmd('shop.useDevilItem', { x: Math.trunc(Number(api.get('xText').text)) || 0, y: Math.trunc(Number(api.get('yText').text)) || 0, itemId: id, paramdata: '' }).then(useGoodResponse); return; }
      if (id === 'player.box.hero.e' || id === 'player.box.hero.f') alertWin('You have got a great hero! Please find him/her in your feasting hall.');
      if (id === 'player.move.castle.1.b') import('./MoveCity').then(m => m.showDesignatedMoveCityWin(1));
      if (id !== 'player.more.castle.1.b') useGoods(id);
    };
    // the Gate of Hell (money.77): open or close it
    const devil = (open: string) => { close(); cmd('shop.useDevilItem', { x: Math.trunc(Number(api.get('xText').text)) || 0, y: Math.trunc(Number(api.get('yText').text)) || 0, itemId: e.id, paramdata: open }).then(useGoodResponse); };
    return {
      vars: { itemEum: e, isTrue, isLoveVisible, isNameVisible, isGate, initNum: '1', itemCanUse: itemCanUse(e) },
      on: {
        __submitBtn_click: submit, __OpenBtn_click: () => devil('1'), __CloseBtn_click: () => devil('0'),
        ___UseGoodWin_Button4_click: close,
        // setValue
        __input_change: e => {
          typed = String(e.value ?? '');
          if (!openAddMoneyUrl()) return;
          if (input() < 1){ alertWin(msg('请至少输入一个')); setInput('1'); }
        },
        __iconFile_mouseOver: () => showTip(e.name, e.itemDesc), __iconFile_mouseOut: () => hideTip(),
      },
    };
  });
}

// ---------- AwardShowWin: what a chest gave ----------
const AW = { space_y: 63, containerWidth: 64, containerHeight: 64, maxCount: 7, distance_x: 10, distance_y: 5, space_x: 73 };
export function showAwardShowWin(itemBeans: ItemBean[]){
  const goods = itemBeans.filter(b => (b.count ?? 0) > 0);
  const n = goods.length;
  let width = 300, item_x = 63;
  if (n < AW.maxCount){ width = 450; item_x = (450 - (AW.containerWidth + (AW.distance_x + AW.containerWidth) * (n - 1))) / 2; }
  else { width = AW.space_x * 2 + AW.containerWidth + (AW.distance_x + AW.containerWidth) * (Math.ceil(n / Math.ceil(n / (AW.maxCount - 1))) - 1); item_x = AW.space_x; }
  const height = AW.space_y * 2 + AW.containerHeight + (Math.ceil(n / (AW.maxCount - 1)) - 1) * (AW.containerHeight + AW.distance_y) + 100;
  playerPopup('view.module.playerInfo.AwardShowWin', (api) => ({
    vars: { item_x },
    on: { ___AwardShowWin_Button1_click: () => { hideTip(); api.close?.(); } },
    slots: { itemHbox: <AwardItems goods={goods} /> },
  }), { width, height });
}
function AwardItems({ goods }: { goods: ItemBean[] }){
  return <DynBox id="itemHbox" items={goods.map((b, i) => ({
    key: 'a' + i, type: 'view.module.playerInfo.AwardContainer', params: { itemBean: b },
    onMouseOver: () => { if (b.id !== CM.ITEM_MEDAL_ID) showItemTip(ItemEumDefine.getItemEum(b.id ?? '')); }, onMouseOut: () => hideTip(),
  }))} />;
}
// AwardContainer.itemBean
export function itemLook(b: ItemBean | null | undefined){
  if (!b) return { itemName: '', itemImg: null, itemNum: 0 };
  if (b.id === CM.ITEM_MEDAL_ID) return { itemName: msg('元宝'), itemNum: b.count ?? 0, itemImg: ImageManager.getCommonImg(CM.ITEM_MEDAL_ID) };
  const e = ItemEumDefine.getItemEum(b.id ?? '');
  return e ? { itemName: e.name, itemImg: e.iconUrl, itemNum: b.count ?? 0 } : { itemName: b.id ?? '', itemImg: null, itemNum: b.count ?? 0 };
}
const useAwardContainer: UseHook = (_api, params) => ({ vars: itemLook(params?.itemBean) });

export function register(){
  viewCode.set('view.module.playerInfo.AwardContainer', useAwardContainer);
}
