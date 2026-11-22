// Building on an empty plot: NewInnerBuilding (inside the city), NewOutsideBuilding (resource fields) and
// NewWallBuilding (the walls), all BaseNewBuildingWin: the buildings the server says can go there (one BuildingType
// tile each: picture, name, Build once the conditions and resources are met, the conditions in a tooltip), then
// castle.newBuilding, or the building queue when the Town Hall's level or a building is missing.
// AllWindows opens them with switchToFuncWindow('NewInnerBuilding.show' | 'NewOutsideBuilding.open', { positionId })
// or 'NewWallBuilding.open'.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { FlexView, custom, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { curCastle } from '../../state/game';
import { windows, closeAll } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { checkItemEx } from '../../shims/conditions';
import { Dyn, kids } from '../../shims/buildingsUi';
import C from '../../data/constants.json';
import type { AvailableBuildingListBean } from '../../net/protocol';

const K = C as any, BC = K.BuildingConstants, EC = K.ErrorCode;
type Kind = 'inner' | 'outside' | 'wall';
const EVENT: Record<Kind, string> = { inner: 'NewInnerBuilding.show', outside: 'NewOutsideBuilding.open', wall: 'NewWallBuilding.open' };
const TITLE: Record<Kind, string> = { inner: '建筑建造（城内）', outside: '建筑建造（城外）', wall: '新建城墙' };

// BaseNewBuildingWin
function useNewBuilding(kind: Kind): UseHook {
  return () => {
    const win = useSelect(windows, s => (s.event === EVENT[kind] ? s : null));
    const [list, setList] = useState<AvailableBuildingListBean[]>([]);
    // setSpace: the plot (the walls have their own)
    const d = win?.data;
    const positionId: number = kind === 'wall' ? BC.POSITION_WALL : typeof d === 'number' ? d : Number(d?.positionId ?? d?.space ?? 0);
    // refresh(): sendCommand
    useEffect(() => {
      if (!win) return;
      let live = true;
      setList([]);
      const c = curCastle(); if (!c) return;
      const p = kind === 'inner' ? cmd('castle.getAvailableBuildingListInside', { castleId: c.id })
        : kind === 'outside' ? cmd('castle.getAvailableBuildingListOutside', { castleId: c.id })
        : cmd('castle.getAvailableBuildingBean', { castleId: c.id, typeId: BC.TYPE_WALL });
      p.then((r: any) => { if (live) setList(r.builingList ?? []); });
      return () => { live = false; };
    }, [win?.seq]);
    // onNewBuildingButtonClick
    const build = (type: number) => {
      const c = curCastle()!;
      const pos = type === BC.TYPE_WALL ? BC.POSITION_WALL : positionId;
      cmd('castle.newBuilding', { castleId: c.id, positionId: pos, buildingType: type }).then(r => onBuildResponse(r, type, pos));
      closeAll();
    };
    // (BuildingType is the shared one in views/ui/components.tsx: its NewBuildingCommandEvent comes to onNewBuildingCommand)
    const children = kids('view.ui.BuildingType', list, b => ({ bean: b, height: 137, onNewBuildingCommand: (e: { buildingType: number }) => build(e.buildingType) }));
    return {
      vars: { title: msg(TITLE[kind]), className: kind === 'inner' ? 'NewInnerBuilding' : kind === 'outside' ? 'NewOutsideBuilding' : 'NewWallBuilding' },
      slots: { builtContainer: <Dyn id="builtContainer" children={children} /> },
    };
  };
}
// onBuildResponse: past what the Town Hall allows, or missing a building: queue it (needs the queue item)
function onBuildResponse(r: { ok: number; errorMsg?: string }, type: number, pos: number){
  if (r.ok === EC.TOWNHALL_LEVEL_UNSUPPORT || r.ok === EC.NO_DEPEND_BUILDING){
    alertWin(msg(checkItemEx('player.queue.building') ? '需要排队' : '需要排队及道具'), yes => {
      if (yes) cmd('castle.newBuildingQueue', { castleId: curCastle()!.id, type, level: 1, positionId: pos }).then(q => { if (q.ok !== OK) alertWin(q.errorMsg ?? ''); });
    });
  } else if (r.ok !== OK) alertWin(r.errorMsg ?? '');
}

// The window: BaseNewBuildingWin's layout, and the WinTitle BaseFunctionWindow.initClass adds on top (its close
// button: WindowChangeEvent.ID_CLOSE, which closes AllWindows).
function NewBuildingWin({ kind, style }: { kind: Kind; style: CSSProperties }){
  const [use] = useState(() => useNewBuilding(kind));
  const title: UseHook = () => ({ vars: { title: msg(TITLE[kind]) }, on: { ___WinTitle_Button1_click: () => closeAll() } });
  return (
    <div data-v={EVENT[kind]} style={{ ...style, width: 819, height: 495 }}>
      <FlexView type="view.castle.BaseNewBuildingWin" use={use} style={{ position: 'absolute', left: 0, top: 0, width: 819, height: 495 }} />
      {/* (the title's empty canvas lets clicks through to the tiles under it, as in Flash; its close button doesn't) */}
      <style>{'[data-wintitle] [data-v]:not([role=button]){pointer-events:none !important}[data-wintitle] [role=button]{pointer-events:auto}'}</style>
      <div data-wintitle="" style={{ position: 'absolute', left: 0, top: 0, width: 819, height: 169, pointerEvents: 'none' }}>
        <FlexView type="view.ui.WinTitle" use={title} style={{ position: 'absolute', left: 0, top: 0, width: 819, height: 169 }} />
      </div>
    </div>
  );
}

export function register(){
  custom.set('view.castle.NewInnerBuilding', ({ style }) => <NewBuildingWin kind="inner" style={style} />);
  custom.set('view.castle.NewOutsideBuilding', ({ style }) => <NewBuildingWin kind="outside" style={style} />);
  custom.set('view.castle.NewWallBuilding', ({ style }) => <NewBuildingWin kind="wall" style={style} />);
}
