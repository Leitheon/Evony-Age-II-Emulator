// SpeedupItemSelector.show(items, onSelected) as the market and the bars call it. The selector itself is ported by
// another task (./speedup.tsx); this calls what that module exports (show / showSpeedupItemSelector), passing the
// selector's instance settings the AS set first (speedType, bean, teachbean, buildQueueBean).
import { alertWin } from '../../ui/windows/alert';
import type { ItemEum } from '../../shims/eum';

// com.evony.factory.ItemManager
export const ItemManager = {
  speedItemArray: ['consume.2.a', 'consume.2.b', 'consume.2.b.1', 'consume.2.c', 'consume.2.c.1', 'consume.2.d', 'player.speedup.1'],
  speedDealArray: ['consume.transaction.1'],
  abondonColonyItemArray: ['instant.handover'],
};
// SpeedupItemSelector's speed types
export const SPEED = { ON_COIN_TECH_SPEED: 'on.coin.tech.speed', ON_COIN_BUILD_SPEED: 'on.coin.build.speed', ON_COIN_EQUIP_SPEED: 'on.coin.equip.speed', ON_COIN_BUILD_QUEUE_SPEED: 'on.coin.build.queue.speed' };

export interface SpeedupOpts { speedType?: string; bean?: any; teachbean?: any; buildQueueBean?: any }
export async function showSpeedupSelector(items: string[], onSelected: (item: ItemEum) => void, opts: SpeedupOpts = {}){
  try {
    const m: any = await import('./speedup');
    const f = m.show ?? m.showSpeedupItemSelector ?? m.SpeedupItemSelector?.show ?? m.default?.show;
    if (typeof f === 'function') return f(items, onSelected, opts);
  } catch (e){ console.warn('SpeedupItemSelector', e); }
  alertWin('Speed-up items: coming in the next build of the new client.');
}
