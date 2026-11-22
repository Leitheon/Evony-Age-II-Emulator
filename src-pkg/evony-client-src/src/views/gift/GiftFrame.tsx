// GiftFrame.as: the package locker (My Packages). Packages waiting to be claimed and those already claimed; a
// package's name opens PackageContent (what's in it), its status claims it (common.getPackage).
import { useEffect, useState } from 'react';
import { custom, viewCode, renderNode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { windows } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { ItemEumDefine } from '../../shims/eum';
import { funcWindow, playerPopup, selfEvents, registerPlayerFlex } from '../../shims/playerFlex';
import C from '../../data/constants.json';
import type { PackageBean } from '../../net/protocol';

const OC = (C as any).ObjConstants;

// The open window's refresh (the cells' clicks call getGift / showPackageContent, as parentDocument.getGift).
let refreshGifts: (() => void) | null = null;
// getGift: only an available package can be claimed
function getGift(p: PackageBean | undefined){
  if (!p || p.status === OC.PACKAGE_STATUS_SERIAL) return;
  if (p.status === OC.PACKAGE_STATUS_AVAIBLE) cmd('common.getPackage', { ruleId: p.id, serial: '' }).then(r => { if (r.ok === OK){ refreshGifts?.(); alertWin(msg('领取成功')); } else alertWin(r.errorMsg ?? ''); });
}

const useGiftFrame: UseHook = () => {
  const shown = useSelect(windows, s => (s.event === 'GiftFrame.open' ? s.seq : 0));
  const [lists, setLists] = useState<{ claimedP: PackageBean[]; unClaimedP: PackageBean[] }>({ claimedP: [], unClaimedP: [] });
  // refresh(): the list, and the count on the main screen
  const refresh = () => {
    cmd('common.getPackageList', {}).then(r => {
      if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
      const all: PackageBean[] = (r as any).packages ?? [];
      setLists({ claimedP: all.filter(p => p.status === OC.PACKAGE_STATUS_HAD_GOT), unClaimedP: all.filter(p => p.status !== OC.PACKAGE_STATUS_HAD_GOT) });
    });
    cmd('common.getPackageNumber', {});
  };
  refreshGifts = refresh;
  useEffect(() => () => { refreshGifts = null; }, []);
  useEffect(() => { if (shown) refresh(); }, [shown]);
  return { vars: lists };
};

// The name and status cells (GiftFrame_inlineComponent1-4): the name shows what's in it, the status claims it.
const cell: UseHook = (_api, params) => ({ on: {
  ___GiftFrame_inlineComponent1_Label1_click: () => showPackageContent(params?.data), ___GiftFrame_inlineComponent3_Label1_click: () => showPackageContent(params?.data),
  ___GiftFrame_inlineComponent2_packageStatusLabel1_click: () => getGift(params?.data), ___GiftFrame_inlineComponent4_packageStatusLabel1_click: () => getGift(params?.data),
} });

// packageStatusLabel: a Label whose status setter writes the text (and drops the underline where there's nothing
// to click).
export function statusText(s: number){
  switch (s){
    case OC.PACKAGE_STATUS_SERIAL: return 'Not Active Yet';
    case OC.PACKAGE_STATUS_AVAIBLE: return msg('立即领取');
    case OC.PACKAGE_STATUS_NOT_MET: return msg('条件不足');
    case OC.PACKAGE_STATUS_HAD_GOT: return msg('已领取');
    case 0: return msg('未领取');
    default: return '';
  }
}
const plain = (s: number) => s === OC.PACKAGE_STATUS_SERIAL || s === OC.PACKAGE_STATUS_NOT_MET || s === OC.PACKAGE_STATUS_HAD_GOT;

// PackageContent.show(package): its name, status, conditions and contents.
const SPECIAL_ABC = "Includes: Chest A (Freedom Medal, Justice Medal, Nation Medal, Michelangelo's Script, Plowshares, Arch Saw, Quarrying Tools, Blower, War Ensign, Excalibur, The Wealth of Nations, Amulet) or Chest B (Primary Guidelines, Intermediate Guidelines, Hero Hunting, Merchant Fleet, Plowshares, Double Saw, Quarrying Tools, Blower, Michelangelo's Script, Tax Policy, The Wealth of Nations) or Chest C (Excalibur, War Horn, Corselect, Truce Agreement, War Ensign, Adv City Teleporter, Michelangelo's Script).";
const SPECIAL_ABC2 = "Includes: Chest A (War Ensign, War Horn, Aries Amulet) or Chest B (Epitome of Military Science, Adv City Teleporter, Wealth of Nations,  Archimedes' Note) or Chest C (Excalibur, On War, Ivory Horn, Ultra Corselet, Justice Medal)";
const CHEST_NAMES = ['Special Christmas Chest', 'Special New Year Chest', 'Special Easter Chest', 'Special Evony Happiness Chest', "Halloween Chest O'Treats", 'Special Thanksgiving Package', 'Secret Santa Chest', "Valentine's Day Chest", 'St Patrick’s Day', 'Special Easter Chest A'];
// setContent
export function giftList(p: PackageBean){
  let s = '';
  const min = p.minMedal ?? 0, max = p.maxMedal ?? 0;
  if (min > 0 && max > 0) s += min === max ? `This package contains ${min} game coins.` : `This package contains ${min} to ${max} cents game coins.`;
  for (const it of p.itemList ?? []){
    s += it.name + '*';
    if (it.minCount === it.maxCount) s += (it.minCount === 0 ? it.count : it.minCount) + '   ';
    else s += '(' + it.minCount + ' to ' + it.maxCount + ')   ';
  }
  const name = p.packageName ?? '';
  if (CHEST_NAMES.some(n => name.indexOf(n) >= 0)) s = SPECIAL_ABC;
  if (name.indexOf('Battlechest of Christmas') >= 0) s = "Sleigh-full of Goddies*1 or Elf Assault Kit*1 or Kringle's Paired Blades*1 or Rudolph's Battle Gear*1 or Santa's Christmas Eve Showdown*1";
  else if (name.indexOf("Casanova's Package") >= 0) s = 'Writings from Casanova*1 or Box of Candies*1 or Flowers and a Card*1 or Crown of Flowers*1 or Gilded Jewelry Box*1';
  if (ItemEumDefine.getPacketItemEumArray().some(e => name.indexOf(e.id) >= 0)) s = SPECIAL_ABC;
  else if (ItemEumDefine.getPacketItemEumArray2().some(e => name.indexOf(e.id) >= 0)) s = SPECIAL_ABC2;
  else if (name.indexOf('Easter Chest') === 0) s = 'Includes: Easter Bunny’s Bounty or Easter Basket or Chocolate Bunny or Painted Easter Egg or Easter Chick.';
  return s;
}
export function showPackageContent(p: PackageBean | undefined){
  if (!p) return;
  playerPopup('view.module.gift.PackageContent', api => ({
    vars: { packageContentBean: p, giftList: giftList(p) },
    on: { ___PackageContent_Button1_click: () => api.close?.() },
  }), { mine: true });
}

export function register(){
  registerPlayerFlex();
  funcWindow('view.module.gift.GiftFrame', useGiftFrame);
  for (const n of [1, 2, 3, 4]){ viewCode.set(`view.module.gift.GiftFrame_inlineComponent${n}`, cell); selfEvents(`view.module.gift.GiftFrame_inlineComponent${n}`); }
  custom.set('view.module.gift.packageStatusLabel', ({ node, ctx, style, props }) => {
    const s = Number(props.status ?? 0);
    const extra = plain(s) ? { textDecoration: 'none' } : {};
    return <>{renderNode({ ...node, type: 'mx.controls.Label', props: { ...props, text: statusText(s), ...extra }, styles: { color: 5312268, ...node.styles, ...extra } }, 'absolute', ctx as any, { ...style, ...(plain(s) ? { textDecoration: 'none' } : {}) }, true)}</>;
  });
}
