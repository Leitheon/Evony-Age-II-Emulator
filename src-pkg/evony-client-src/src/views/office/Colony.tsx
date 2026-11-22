// The office package's colony pieces, used by the colony windows (castleList, ColonyBar):
//   ColonizeActionBtn   Deploy Garrison / Uprise (its `action` is the ColonyBean), with the uprising countdown tooltip
//   ColonyAbandonUI     an abandoning colony's countdown and its speed-up
//   AbondonColonyItemWin  showAbondonColonyItemWin(itemIds, colonyBean): the Instant Handover item
//   ColonizeTroopItem   a troop type's percentage (params: itemName, baseNum; reports changes to params.onValueChange)
import { useEffect, useState } from 'react';
import { viewCode, custom, type UseHook, type CustomProps } from '../../ui/flex/FlexView';
import { widgets } from '../../ui/flex/widgets';
import { resolve } from '../../ui/flex/skin';
import { bus } from '../../state/store';
import { game, curCastle, serverNow } from '../../state/game';
import { useSelect } from '../../state/store';
import { onTick } from '../../state/clock';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { checkItem } from '../../shims/conditions';
import { ItemEumDefine } from '../../shims/eum';
import { Dyn, kids, popupAt } from '../../shims/buildingsUi';
import { ItemManager } from '../../shims/buildingsData';
import { addFundWin } from '../../shims/buildingsFund';
import C from '../../data/constants.json';
import type { ColonyBean } from '../../net/protocol';

const CC = (C as any).ColonyConstants;
export const ABAMDON_TIME_END = (C as any).ColonyAbandonUI?.ABAMDON_TIME_END ?? 'abandonTimeEnd';

// ColonizeActionBtn.secondToString: hours and minutes, seconds only under an hour
function secondToString(s: number){
  let r = '';
  if (s >= 0){
    const h = Math.trunc(s / 3600); if (h > 0) r += h + msg('时') + ' ';
    const m = Math.trunc(s / 60) % 60; if (r.length > 0 || m > 0) r += m + msg('分') + ' ';
    if (h === 0){ const x = Math.trunc(s % 60); if (x < 10) r += '0'; r += x + msg('秒'); }
  }
  return r;
}
function ColonizeActionBtn({ node, ctx, style, props }: CustomProps){
  const c: ColonyBean | null = props.action ?? null;
  const [now, setNow] = useState(serverNow());
  const plotting = !!c && c.relation === CC.COLONY_RELATION_BEING_COLONIED && c.status !== CC.COLONY_STATUS_OCCUPIED;
  useEffect(() => (plotting ? onTick(setNow) : undefined), [plotting]);
  const p: Record<string, any> = { ...props };
  let tooltips = '';
  if (c){
    if (c.relation === CC.COLONY_RELATION_COLONYING){ p.label = msg('部署驻军'); p.enabled = !(c.status === CC.COLONY_STATUS_ABANDON || c.status === CC.COLONY_STATUS_ATTACKING); }
    else if (c.relation === CC.COLONY_RELATION_BEING_COLONIED){
      p.label = msg('起义');
      if (c.status === CC.COLONY_STATUS_OCCUPIED) p.enabled = true;
      else { p.enabled = false; tooltips = "Your city is plotting for uprise , " + c.cityName + "'s Army will fight the Suzerain’s Suppression Army in "; }
    }
  }
  if (tooltips || c) p.toolTip = tooltips + secondToString(((c?.endTime ?? 0) - now) / 1000);
  const decl = resolve([node.type, 'mx.controls.Button'], p.styleName ?? 'y165', node.styles);
  const fire = (type: string, e: any = {}) => { const h = node.events?.[type]; const fn = (h && (ctx as any).ctrl.on?.[h]) || (node.id && (ctx as any).ctrl.on?.[`${node.id}.${type}`]); if (fn) fn({ id: node.id, type, ...e }, (ctx as any).api); };
  const B = widgets.Button;
  return <B n={node} props={p} decl={decl} style={style} fire={fire} ctx={ctx} title={p.toolTip || undefined} handlers={{}} />;
}

// ---------- ColonyAbandonUI ----------
const useColonyAbandonUI: UseHook = (api, params) => {
  const b: ColonyBean | null = params?.bean ?? null;
  useEffect(() => { api.set('stackView', { selectedIndex: b?.status === CC.COLONY_STATUS_ABANDON ? 0 : 1 }); }, [b?.status]);
  // endTime: the countdown's end tells the colony windows
  useEffect(() => {
    if (!b?.endTime) return;
    let done = false;
    return onTick(now => { if (!done && now >= (b.endTime ?? 0)){ done = true; bus.emit(ABAMDON_TIME_END); } });
  }, [b?.endTime]);
  return { vars: { _bean: b ?? {} }, on: { __quickenUpBtn_click: () => { if (b) showAbondonColonyItemWin(ItemManager.abondonColonyItemArray, b); } } };
};

// ---------- AbondonColonyItemWin ----------
export function showAbondonColonyItemWin(itemIds: string[], target: ColonyBean){
  const use: UseHook = (api) => {
    const items = useSelect(game, s => s.items);
    const close = () => api.close?.();
    useEffect(() => { api.set('#self', { height: itemIds.length * 62 + 80 }); }, []);
    // onSelect
    const onSelect = (item: any) => {
      if (!checkItem(item.id, 1)) return addFundWin();
      cmd('colony.speedUpAbandonColony', { castleId: curCastle()!.id, targetCastleId: target.castleId, itemId: item.id }).then(r => {
        if (r.ok === OK){ close(); bus.emit(ABAMDON_TIME_END); }
        else alertWin(r.errorMsg ?? '');
      });
    };
    const children = kids('view.ui.ItemUI', itemIds, id => ({ itemEum: ItemEumDefine.getItemEum(id), bean: items.find(i => i.id === id) ?? null, onSelect }));
    return { slots: { itemHbox: <Dyn id="itemHbox" children={children} /> }, on: { ___AbondonColonyItemWin_Button1_click: close } };
  };
  popupAt('view.module.office.AbondonColonyItemWin', use, { w: 610, h: itemIds.length * 62 + 80, centre: true });
}

// ---------- ColonizeTroopItem: 0-100 % with up / down ----------
const useColonizeTroopItem: UseHook = (api, params) => {
  const [cur, setCur] = useState<number>(Number(params?.baseNum ?? 100));
  const report = (v: number) => { setCur(v); api.set('txtInput', { text: String(v) }); params?.onValueChange?.(v); };
  useEffect(() => { if (params?.baseNum !== undefined) report(Number(params.baseNum)); }, [params?.baseNum]);
  return {
    vars: { itemName: params?.itemName ?? '', num: 100 },
    on: {
      __txtInput_change: e => { const n = Math.trunc(Number(e.value) || 0); if (n > 100) report(100); else { setCur(n); params?.onValueChange?.(n); } },
      'maxBtn.click': () => { if (cur < 100) report(cur + 1); },
      'minBtn.click': () => { if (cur > 0) report(cur - 1); },
    },
  };
};

export function register(){
  custom.set('view.module.office.ColonizeActionBtn', ColonizeActionBtn);
  viewCode.set('view.module.office.ColonyAbandonUI', useColonyAbandonUI);
  viewCode.set('view.module.office.ColonizeTroopItem', useColonizeTroopItem);
}
