// The Warehouse's page (view.module.warehouse.WareHouse): each resource's amount, limit, share of the warehouse space
// (Store Percent, 0-100 together), what's stored and what isn't; Modify saves the percentages.
import { useEffect, useRef, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { net } from '../../net/socket';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { useBuildingPage } from '../../shims/buildingsUi';
import { liveResource } from '../../shims/resources';
import C from '../../data/constants.json';
import type { StoreBean } from '../../net/protocol';

const BC = (C as any).BuildingConstants;
const KEYS = ['food', 'wood', 'stone', 'iron'] as const;
type Key = typeof KEYS[number];
const NAMES: Record<Key, string> = { food: '粮食', wood: '木材', stone: '石料', iron: '铁矿' };
const NS: Record<Key, string> = { food: 'foodNS', wood: 'woodNS', stone: 'stoneNS', iron: 'ironNS' };
// WareHouseBean (its setters floor every amount)
interface WBean { typeId: number; typeName: string; amount: number; storePercent: number; storage: number; resLimt: number; stock: number; unStock: number }

const useWareHouse: UseHook = (api) => {
  const { shown } = useBuildingPage();
  const castle = useSelect(game, s => curCastle(s));
  const [storage, setStorage] = useState(0);
  const [, setStores] = useState<Partial<Record<Key, StoreBean>>>({});
  const [pct, setPct] = useState<Record<Key, number>>({ food: 0, wood: 0, stone: 0, iron: 0 });
  const lim = useRef<Record<Key, number>>({ food: 0, wood: 0, stone: 0, iron: 0 });
  const foodTouched = useRef(false);
  // refresh(): the list from the server
  const load = () => cmd('city.getStoreList', { castleId: curCastle()!.id }).then(r => {
    const st: Partial<Record<Key, StoreBean>> = {}, p: Record<Key, number> = { food: 0, wood: 0, stone: 0, iron: 0 };
    for (const b of r.storeBeans ?? []){ const k = KEYS[(b.storeTypeId ?? 0) - 1]; if (!k) continue; st[k] = b; p[k] = b.storePercent ?? 0; lim.current[k] = b.resLimt ?? 0; }
    foodTouched.current = false; setStorage(r.totalCap ?? 0); setStores(st); setPct(p);
    for (const k of KEYS) api.set(NS[k], { value: p[k], maximum: 100 });
  });
  useEffect(() => { load(); }, [shown]);
  // onBuildingComplete: a warehouse built or upgraded
  useEffect(() => net.on('server.BuildComplate', d => { if (d.buildingBean?.typeId === BC.TYPE_WAREHOUSE) load(); }), []);
  // the beans (getStoreListResponse / eventChange)
  const bean = (k: Key): WBean => {
    const amount = Math.floor(liveResource(castle)?.[k] ?? 0), sp = pct[k], sto = Math.floor(Math.ceil(storage * sp / 100));
    const stock = Math.floor(amount > sto ? sto : amount);
    // (eventChange: food's limit gains its storage as the percentage moves; the others keep the server's)
    const resLimt = Math.floor(k === 'food' && foodTouched.current ? lim.current.food + sto : lim.current[k]);
    return { typeId: 1, typeName: msg(NAMES[k]), amount, storePercent: sp, storage: sto, resLimt, stock, unStock: Math.floor(amount - stock) };
  };
  const foodBean = bean('food'), woodBean = bean('wood'), stoneBean = bean('stone'), ironBean = bean('iron');
  const idleSpace = storage - foodBean.storage - woodBean.storage - stoneBean.storage - ironBean.storage;
  // eventChange: a stepper can't take the total past 100
  const change = (k: Key) => (e: any) => {
    const v = Math.trunc(Number(e.value) || 0);
    const others = KEYS.filter(x => x !== k).reduce((a, x) => a + pct[x], 0);
    for (const x of KEYS) api.set(NS[x], { maximum: 100 });
    api.set(NS[k], { maximum: 100 - others });
    // (the stepper's new maximum clamps its value, as Flex's NumericStepper does)
    const n = Math.max(0, Math.min(v, 100 - others));
    if (n !== v) api.set(NS[k], { value: n });
    if (k === 'food') foodTouched.current = true;
    setPct(p => ({ ...p, [k]: n }));
  };
  const wareHouseNum = (castle?.buildings ?? []).filter(b => b.typeId === BC.TYPE_WAREHOUSE).length;
  return {
    vars: { dataArr: [foodBean, woodBean, stoneBean, ironBean], foodBean, woodBean, stoneBean, ironBean, wareHouseNum, storage, idleSpace },
    on: {
      __foodNS_change: change('food'), __woodNS_change: change('wood'), __stoneNS_change: change('stone'), __ironNS_change: change('iron'),
      // modifyHandle
      __modifyBtn_click: () => {
        const v = (k: Key) => Number(api.get(NS[k]).value ?? pct[k]);
        cmd('city.modifyStorePercent', { castleId: curCastle()!.id, foodrate: v('food'), woodrate: v('wood'), stonerate: v('stone'), ironrate: v('iron') })
          .then(r => alertWin(r.ok === OK ? msg('成功修改仓库存储容量') : r.errorMsg ?? ''));
      },
    },
  };
};

export function register(){
  viewCode.set('view.module.warehouse.WareHouse', useWareHouse);
}
