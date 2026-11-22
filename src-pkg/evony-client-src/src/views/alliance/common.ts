// What the alliance pages share: AllianceWin's WindowChangeEvents (SUBWINDOW_CLOSE, CALL_OTHER_VIEW,
// SUBWIN_GET_DATA, dispatched on MsgDispacther in the Flash client) and AllianceConstants.
import { useEffect, useRef } from 'react';
import { bus } from '../../state/store';
import { game } from '../../state/game';
import { K } from '../../shims/allianceUtil';

export const AW = K.AllianceWin as { EVENT_SHOW: string; SUBWINDOW_CLOSE: string; CALL_OTHER_VIEW: string; SUBWIN_GET_DATA: string };
export const AC = K.AllianceConstants as Record<string, number>;
export const ALLIANCE_WIN_CHANGE = 'AllianceWin.change';

// MsgDispacther.getInstance().dispatchEvent(new WindowChangeEvent(AllianceWin.X, data))
export function allianceWinEvent(id: string, data?: any){ bus.emit(ALLIANCE_WIN_CHANGE, id, data); }
export const callOtherView = (id: string, data?: any) => allianceWinEvent(AW.CALL_OTHER_VIEW, data === undefined ? { id } : { id, data });
export const subWindowClose = () => allianceWinEvent(AW.SUBWINDOW_CLOSE);

export const playerInfo = () => game.get().info ?? ({} as any);

// A page's refresh(): when it's first drawn (creationComplete -> init -> refresh) and each time AllianceWin's
// onGotoView selects it again (refreshSeq).
export function usePageRefresh(params: any, refresh: () => void){
  const ref = useRef(refresh); ref.current = refresh;
  useEffect(() => { ref.current(); }, [params?.refreshSeq]);
}
