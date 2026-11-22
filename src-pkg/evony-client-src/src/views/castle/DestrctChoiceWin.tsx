// DestrctChoiceWin.as: demolish one level, or the whole building with a Dynamite (player.destroy.1.a).
import { popupView } from '../../ui/windows/popups';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { curCastle } from '../../state/game';
import { checkItemEx } from '../../shims/conditions';
import { ItemEumDefine } from '../../shims/eum';
import C from '../../data/constants.json';
import type { BuildingBean } from '../../net/protocol';

const EC = (C as any).ErrorCode, BC = (C as any).BuildingConstants;
const DYNAMITE = 'player.destroy.1.a';
// Context.getDemolishQueueMinLevel
const demolishQueueMin = (pos: number) => (curCastle()?.buildingQueues ?? []).filter(q => q.positionId === pos && q.queueType === BC.BUILDING_QUEUE_DEMOLISHING).reduce((m, q) => Math.min(m, q.level ?? 100), 100);

export function showDestructChoice(b: BuildingBean){
  popupView('view.castle.building.DestrctChoiceWin', (api) => {
    const close = () => api.close?.();
    const castleId = () => curCastle()!.id;
    const queued = (level: number) => cmd('castle.demolishBuildingQueue', { castleId: castleId(), type: b.typeId, level, positionId: b.positionId }).then((r: any) => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); close(); });
    const askQueue = (then: (yes: boolean) => void) => alertWin(msg(checkItemEx('player.queue.building') ? '拆除需要排队' : '拆除需要排队及道具'), then);
    const onBuildCommand = (r: { ok: number; errorMsg?: string }) => {
      if (r.ok === EC.TOWNHALL_LEVEL_UNSUPPORT){
        if (demolishQueueMin(b.positionId ?? 0) > 0) askQueue(yes => { if (!yes) return; const m = demolishQueueMin(b.positionId ?? 0); queued(m === 100 ? (b.level ?? 0) - 1 : m - 1); });
        else alertWin(r.errorMsg ?? '');
      } else if (r.ok !== OK) alertWin(r.errorMsg ?? '');
      else close();
    };
    // the whole building: demolish one level, then the Dynamite finishes it
    const canDestruc = (r: { ok: number; errorMsg?: string }) => {
      if (r.ok === EC.TOWNHALL_LEVEL_UNSUPPORT){
        if (demolishQueueMin(b.positionId ?? 0) > 0) askQueue(yes => { if (yes) queued(-1); });
        else alertWin(r.errorMsg ?? '');
      } else if (r.ok === OK) cmd('castle.speedUpBuildCommand', { castleId: castleId(), positionId: b.positionId, itemId: DYNAMITE }).then(x => { if (x.ok === OK) close(); else alertWin(x.errorMsg ?? ''); });
      else alertWin(r.errorMsg ?? '');
    };
    return {
      on: {
        ___DestrctChoiceWin_Button2_click: () => alertWin(msg('确认拆除一级建筑{0}(等级{1})', b.name, b.level), yes => { if (yes) cmd('castle.destructBuilding', { castleId: castleId(), positionId: b.positionId }).then(onBuildCommand); }),
        ___DestrctChoiceWin_Button1_click: () => alertWin(msg('确认完全拆除建筑{0}(等级{1})', b.name, b.level), yes => {
          if (!yes) return;
          if (checkItemEx(DYNAMITE)) cmd('castle.destructBuilding', { castleId: castleId(), positionId: b.positionId }).then(canDestruc);
          else alertWin(msg('买并使用{0}', ItemEumDefine.getItemEum(DYNAMITE)?.name ?? DYNAMITE), buy => {
            if (buy) cmd('shop.buy', { itemId: DYNAMITE, amount: 1 } as any).then(r => { if (r.ok === OK) cmd('castle.destructBuilding', { castleId: castleId(), positionId: b.positionId }).then(canDestruc); else alertWin(r.errorMsg ?? ''); });
          });
        }),
        ___DestrctChoiceWin_Button3_click: close, ___DestrctChoiceWin_Button4_click: close,
      },
    };
  });
}
