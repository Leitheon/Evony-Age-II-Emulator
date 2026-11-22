// HeroProperties.as: a hero's details: face, name, level, experience, loyalty, attributes with the points to add,
// stamina, salary, the gear on it (AccoutContainer slots), and Fire / Persuade / Release / Rename / Reward / Level up
// / Reset points / Appoint mayor / Save; the city's heroes below to switch between. Also AwardHero (reward with gold,
// an item or a jewel), AwardJewelry (pick the item), UseGoodItemStatus and HeroChangeName.
import { useEffect, useRef } from 'react';
import type { UseHook, FlexApi } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { msg } from '../../data/client';
import { ItemEumDefine, type ItemEum } from '../../shims/eum';
import { checkItem } from '../../shims/conditions';
import { HC, ItemManager, openPopup, closePopup, slotChildren } from '../../shims/military';
import { showAddFund } from '../ui/dialogs';
import { showHeroDescribe } from './HerosMansion';
import C from '../../data/constants.json';
import type { HeroBean, EquipmentBean } from '../../net/protocol';

export const HERO_PROPERTIES = 'HeroProperties';
const ET = (C as any).EquipmentTech;
const cid = () => curCastle()!.id;
// HeroProperties.fixNumber: two decimals at most, none when whole
export function fixNumber(n: number){
  const s = Number(n).toFixed(2);
  if (s.indexOf('.00') !== -1) return Number(n).toFixed(0);
  if (s.lastIndexOf('0') === s.length - 1) return Number(n).toFixed(1);
  return s;
}
// the three attributes: text box, the hero's base, its bonus, buff
const ATTR = [
  { box: 'heroInterior', add: 'addInterior', base: (h: HeroBean) => (h.management ?? 0) + (h.politics ?? 0), buff: (h: HeroBean) => h.managementBuffAdded ?? 0 },
  { box: 'heroPower', add: 'addPower', base: (h: HeroBean) => (h.power ?? 0) + (h.attack ?? 0), buff: (h: HeroBean) => h.powerBuffAdded ?? 0 },
  { box: 'heroWisdom', add: 'addWisdom', base: (h: HeroBean) => (h.stratagem ?? 0) + (h.intelligence ?? 0), buff: (h: HeroBean) => h.stratagemBuffAdded ?? 0 },
];
const attrText = (base: number, buff: number) => (buff === 0 ? fixNumber(base) : fixNumber(base) + (buff > 0 ? '+' : '') + Math.round(base * buff / 100));
// the gear slots and the positions they show (accoutCont.posId)
const SLOTS: Array<[string, string]> = [['accoutCont01', 'HEAD'], ['accoutCont02', 'NECKLACE'], ['accoutCont03', 'SHOULDERS'], ['accoutCont04', 'CHEST'], ['accoutCont05', 'BACK'], ['accoutCont06', 'WAIST'],
  ['accoutCont07', 'WRIST'], ['accoutCont08', 'RING_L'], ['accoutCont08_2', 'RING_R'], ['accoutCont09', 'ACCESORIES_L'], ['accoutCont09_2', 'ACCESORIES_R'], ['accoutCont10', 'FEET'],
  ['accoutCont11', 'MOUNT_L'], ['accoutCont12', 'WEAPON_L'], ['accoutCont12_2', 'SHIELD_L'], ['accoutCont12_3', 'LEG_L']];

// seeAbout(hero): the window, on this hero
let pick: ((h: HeroBean | null) => void) | null = null;
export function showHeroProperties(hero: HeroBean){
  if (pick){ pick(hero); return; }
  openPopup('view.module.herosMansion.HeroProperties', (api) => {
    const heroList = useSelect(game, s => curCastle(s)?.heros ?? []);
    const st = useRef({ heroId: hero.id as number | null, counts: [0, 0, 0], curCallAlert: '', seq: 0 }).current;
    const v = api.vars;
    // the hero as the server last described it (HeroUpdate replaces the bean)
    const heroMes: HeroBean | null = st.heroId == null ? null : heroList.find(h => h.id === st.heroId) ?? (st.heroId === hero.id ? hero : null);
    const total = st.counts[0] + st.counts[1] + st.counts[2];
    // set _heroMes: a new hero, the points not saved dropped, its gear in the slots
    const setHero = (h: HeroBean | null) => {
      st.heroId = h ? h.id ?? null : null; st.counts = [0, 0, 0];
      api.setVars({ seq: ++st.seq, heroEquipEnable: !!h && h.status !== HC.HERO_SEIZED_STATU && h.status !== HC.HERO_FLEE_STATU });
    };
    useEffect(() => { pick = h => setHero(h); setHero(hero); return () => { pick = null; }; }, []);
    useEffect(() => { api.set('heroListDG', { height: 127 + LIST_EXTRA() }); }, []);
    // refreshInitData + setAccountBean when the hero (or what the server says of it) changes
    useEffect(() => {
      for (const a of ATTR) api.set(a.box, { text: heroMes ? attrText(a.base(heroMes), a.buff(heroMes)) : '' });
      const gear: EquipmentBean[] = heroMes?.equipmentbean ?? [];
      for (const [id, pos] of SLOTS){ const g = heroMes ? gear.find(e => e.heroPos === ET[`EQUIPMENT_SLOT_${pos}`]) ?? null : null; api.set(id, { itemBean: g, heroId: heroMes?.id ?? 0 }); }
      api.set('oneSetChange', { enabled: gear.some(e => (e.lv ?? 0) !== 0) });
    }, [heroMes, v.seq]);
    // the replies the window listens to
    useEffect(() => {
      const first = () => (curCastle()?.heros ?? [])[0] ?? null;
      const offs = [
        net.on('hero.fireHero', (r: any) => {
          if (r.ok === OK){ const h = first(); if (h) setHero(h); else { setHero(null); api.close?.(); } }
          else alertWin(r.errorMsg ?? '');   // (-200: the Security Code; its message)
        }),
        net.on('hero.addPoint2', (r: any) => alertWin(r.ok === OK ? msg('保存成功') : r.errorMsg ?? '')),
        net.on('hero.levelUp', (r: any) => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); }),
        net.on('hero.resetPoint', (r: any) => { if (r.ok === OK) setHero(heroOf(st.heroId)); else alertWin(r.errorMsg ?? ''); }),
        net.on('hero.releaseHero', (r: any) => { if (r.ok === OK) setHero(first()); else alertWin(r.errorMsg ?? '', null); }),
        net.on('hero.tryGetSeizedHero', (r: any) => { if (r.ok === OK) api.setVars({ heroEquipEnable: true }); else alertWin(r.errorMsg ?? '', null); }),
      ];
      return () => offs.forEach(f => f());
    }, []);
    const h = heroMes;
    const confirm = (text: string, what: string) => { st.curCallAlert = what; alertWin(text, onAlertClose, msg('确定'), msg('取消')); };
    // onAlertClose
    const onAlertClose = (yes: boolean) => {
      if (!yes || !h) return;
      if (st.curCallAlert === 'washHero'){
        const n = Math.ceil((h.level ?? 0) / 10);
        if (game.get().items.some(i => i.id === 'hero.reset.1' && (i.count ?? 0) >= n)) cmd('hero.resetPoint', { castleId: cid(), heroId: h.id });
        else alertWin(msg('物品不足确定购买'), buy => { if (buy){ if (checkItem('hero.reset.1', n)) cmd('hero.resetPoint', { castleId: cid(), heroId: h.id }); else showAddFund(); } }, msg('确定'), msg('取消'));
      } else if (st.curCallAlert === 'fireHero') cmd('hero.fireHero', { castleId: cid(), heroId: h.id });
      else if (st.curCallAlert === 'releaseHero') cmd('hero.releaseHero', { castleId: cid(), heroId: h.id });
      else if (st.curCallAlert === 'persuadeSurrender') cmd('hero.tryGetSeizedHero', { castleId: cid(), heroId: h.id });
    };
    // onAddProperty: a point more, shown in the box
    const addPoint = (i: number) => {
      if (!h) return;
      const a = ATTR[i], cur = String(api.get(a.box).text ?? attrText(a.base(h), a.buff(h)));
      const n = Number(/[0-9]*/.exec(cur)?.[0] || 0) + 1, buff = a.buff(h);
      api.set(a.box, { text: buff === 0 ? fixNumber(n) : fixNumber(n) + '+' + Math.round(n * buff / 100) });
      st.counts[i]++; api.setVars({ seq2: ++st.seq });
    };
    const close = () => api.close?.();
    return {
      vars: { heroMes: h ?? {}, heroList, addPointCounts: total, fixNumber, heroEquipEnable: v.heroEquipEnable ?? false },
      on: {
        __exitBtn_click: close,
        // a hero in the list (the grid's rows, and its status cells: onHeroSelect / onHeroSelect2)
        'heroListDG.itemClick': e => { if (e.item) setHero(e.item); },
        __persuadeSurrenderBtn_click: () => { if (h) confirm(h.itemId && (h.itemAmount ?? 0) > 0 ? msg('招降英雄{0}需要花费黄金{1}', h.name, (h.level ?? 0) * 1000) + ', ' + msg('需要{0}{1}', h.itemAmount, ItemEumDefine.getItemEum(h.itemId)?.name ?? h.itemId) : msg('招降英雄{0}需要花费黄金{1}', h.name, (h.level ?? 0) * 1000), 'persuadeSurrender'); },
        __fireBtn_click: () => { if (h) confirm(msg('确定解雇英雄{0}', h.name), 'fireHero'); },
        __washBtn_click: () => { if (h) confirm(msg('需要花费洗髓丹{0}', Math.ceil((h.level ?? 0) / 10)), 'washHero'); },
        __releaseBtn_click: () => { if (h) confirm(msg('确定释放英雄{0}', h.name), 'releaseHero'); },
        __releaseBtn2_click: () => { if (h) confirm(msg('确定释放英雄{0}', h.name), 'releaseHero'); },
        __playerBtn_click: () => { if (h) showHeroDescribe(h.infro ?? ''); },
        __awardBtn_click: () => { if (h) showAwardHero(h); },
        __changeNameBtn_click: () => { if (h) showHeroChangeName(h); },
        __updateBtn_click: () => { if (h) cmd('hero.levelUp', { castleId: cid(), heroId: h.id }); },
        __addInterior_click: () => addPoint(0), __addPower_click: () => addPoint(1), __addWisdom_click: () => addPoint(2),
        // onSubmitHero
        __submitBtn_click: () => {
          if (!h) return;
          cmd('hero.addPoint2', { castleId: cid(), heroId: h.id, management: st.counts[0], power: st.counts[1], stratagem: st.counts[2] });
          st.counts = [0, 0, 0]; api.setVars({ seq2: ++st.seq });
        },
        // onHireChief
        ___HeroProperties_Button16_click: () => { if (h) cmd('hero.promoteToChief', { castleId: cid(), heroId: h.id }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); }); },
        __buyExpBook_click: () => { if (h) showAwardJewelry(ItemManager.heroExpItemArray, h); },
        __buyStrBook_click: () => { if (h) showAwardJewelry(ItemManager.heroStrItemArray, h); },
        // setAllShow: OneSetUI (the Gear window's code)
        __oneSetChange_click: () => { if (h) import('../accouter/Accouter').then(m => (m as any).showOneSetUI?.(h.id)).catch(e => console.error(e)); },
        // takeOfAll: every piece of gear off (the slots follow the hero's update)
        ___HeroProperties_Image13_click: () => { if (h) cmd('equipment.TakeOffAllEquipmenttech', { heroid: h.id }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); }); },
        // onShopBtnClick
        ___HeroProperties_Button19_click: () => { close(); switchToFuncWindow('ShopWin.open'); },
      },
    };
  }, { key: HERO_PROPERTIES, height: 530 + LIST_EXTRA(), style: { transform: `translate(-150px, -${heroWinLift()}px)` } });
}
// Taller than the original (Fox): the hero list shows 11 heroes rather than 4, the window growing by as much (152
// pixels) where the browser window has the room, and sitting less far above the middle to keep its top on screen.
const LIST_ROWS_EXTRA = 152;
const LIST_EXTRA = () => Math.max(0, Math.min(LIST_ROWS_EXTRA, window.innerHeight - 8 - 530));
const heroWinLift = () => Math.round(Math.min(40, Math.max(0, (window.innerHeight - 530 - LIST_EXTRA()) / 2 - 4)));
const heroOf = (id: number | null) => (curCastle()?.heros ?? []).find(h => h.id === id) ?? null;

// ---------- AwardHero: reward a hero with gold (not the lord's own), an attribute item, or a jewel ----------
export function showAwardHero(h0: HeroBean){
  const items = [
    ...(h0.isHero !== 2 ? [{ label: msg('黄金'), data: 'gold' }] : []),
    ...['hero.intelligence.1', 'hero.management.1', 'hero.power.1'].map(id => ({ label: ItemEumDefine.getItemEum(id)?.name ?? id, data: id })),
    ...(h0.isHero !== 2 ? [{ label: msg('珠宝'), data: 'jewelry' }] : []),
  ];
  closePopup('AwardHero');
  openPopup('view.module.herosMansion.AwardHero', (api) => {
    const heroMes = useSelect(game, s => (curCastle(s)?.heros ?? []).find(x => x.id === h0.id) ?? h0);
    const close = () => api.close?.();
    const selected = () => items[Number(api.get('awardTypeCB').selectedIndex ?? 0)] ?? items[0];
    // onAwardItem
    const onAwardItem = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK){ alertWin(msg('赏赐成功')); close(); } else alertWin(r.errorMsg ?? ''); };
    const useItem = (id: string) => cmd('hero.useItem', { castleId: cid(), heroId: heroMes.id, itemId: id }).then(onAwardItem);
    useEffect(() => net.on('hero.awardGold', (r: any) => { if (r.ok === OK){ alertWin(msg('赏赐成功')); close(); } else alertWin(r.errorMsg ?? ''); }), []);
    return {
      vars: { heroMes, itemArrayCB: items },
      on: {
        // onItemChange (when the list closes)
        'awardTypeCB.change': () => {
          const d = selected().data;
          api.set('itemDescText', { text: d === 'gold' ? msg('赏赐英雄{0}', (heroMes.level ?? 0) * 100) : d === 'jewelry' ? msg('赏赐英雄珠宝') : ItemEumDefine.getItemEum(d)?.desc ?? '' });
        },
        // onAwardHero
        __awardBtn_click: () => {
          const d = selected().data;
          if (d === 'gold') cmd('hero.awardGold', { castleId: cid(), heroId: heroMes.id });
          else if (d === 'jewelry'){
            const own = game.get().items.filter(i => ItemManager.jewelryItemArray.includes(i.id ?? '') && (i.count ?? 0) > 0).map(i => i.id!).sort();
            if (own.length > 0) showAwardJewelry(own, heroMes); else alertWin(msg('缺乏可赏赐的珠宝'));
          } else if (game.get().items.some(i => i.id === d && (i.count ?? 0) > 0)){ useItem(d); close(); }
          // doExpenseGoods
          else alertWin(msg('物品不足确定购买'), yes => { if (yes){ if (checkItem(d, 1)) useItem(d); else showAddFund(); } });
        },
        ___AwardHero_Button2_click: close,
      },
    };
  }, { key: 'AwardHero' });
}

// ---------- AwardJewelry: the items to give the hero (jewels, experience or stamina items), one ItemUI each ----------
export function showAwardJewelry(ids: string[], hero: HeroBean){
  openPopup('view.module.herosMansion.AwardJewelry', (api) => {
    const items = useSelect(game, s => s.items);
    // onSelect: the item, bought if needed (the server buys it when it's used)
    const onSelect = (it: ItemEum) => {
      if (checkItem(it.id, 1)) cmd('hero.useItem', { castleId: cid(), heroId: hero.id, itemId: it.id }).then(r => { if (r.ok === OK) api.close?.(); else alertWin(r.errorMsg ?? ''); });
      else showAddFund();
    };
    const kids = ids.map((id, i) => ({ type: 'view.ui.ItemUI', id: `__jewel${i}`, props: { itemEum: ItemEumDefine.getItemEum(id), bean: items.find(x => x.id === id) ?? null, onSelect } }));
    return {
      slots: { itemHbox: slotChildren('itemHbox', kids) },
      on: { ___AwardJewelry_Button1_click: () => api.close?.() },
    };
  }, { key: 'AwardJewelry', height: ids.length * 62 + 80, offset: true });
}

// ---------- UseGoodItemStatus: a hero's item effects, and Reward ----------
export function showUseGoodItemStatus(hero: HeroBean){
  openPopup('view.module.herosMansion.UseGoodItemStatus', (api) => ({
    vars: { heroMes: hero },
    on: { ___UseGoodItemStatus_Button1_click: () => { showAwardHero(hero); api.close?.(); }, ___UseGoodItemStatus_Button2_click: () => api.close?.() },
  }), { key: 'UseGoodItemStatus' });
}

// ---------- HeroChangeName ----------
const isChinese = (s: string) => /^[\u0391-\uFFE5]+$/.test(s.trim());
export function showHeroChangeName(hero: HeroBean){
  openPopup('view.module.herosMansion.HeroChangeName', (api) => {
    useEffect(() => { api.set('newName', { text: '', maxChars: 20 }); }, []);
    return {
      vars: { heroMes: hero },
      on: {
        // textChange: no quotes or backslashes, ten "characters" (a Chinese one counts two)
        __newName_change: e => fixName(api, String(e.value ?? '')),
        // changeName: no quote or space
        __changeBtn_click: () => {
          const name = String(api.get('newName').text ?? '');
          if (/["' ]/.test(name)) return alertWin(msg('名字不合法'));
          cmd('hero.changeName', { castleId: cid(), heroId: hero.id, newName: name }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); });
          api.close?.();
        },
        ___HeroChangeName_Button2_click: () => api.close?.(),
      },
    };
  }, { key: 'HeroChangeName' });
}
function fixName(api: FlexApi, text: string){
  let t = text;
  const q = t.search(/["'\\]/); if (q >= 0) t = t.slice(0, q);
  let n = 0;
  for (let i = 0; i < t.length; i++){
    n += isChinese(t[i]) ? 2 : 1;
    if (n > 10){ t = t.slice(0, i); api.set('newName', { text: t, maxChars: t.length }); return; }
  }
  if (t !== text) api.set('newName', { text: t });
}
