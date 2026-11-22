// AllWindows.as: the function windows in one ViewStack; switchToFuncWindow picks the one to show.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { windows, WIN_IDS, winGrow } from '../../ui/windows/allWindows';

const useAllWindows: UseHook = (api) => {
  const { event, seq } = useSelect(windows, s => s);
  useEffect(() => { if (event && WIN_IDS[event]) api.set('viewstack1', { selectedChild: WIN_IDS[event] }); }, [event, seq]);
  // (My Items has its own 505 in this layout: it grows with AllWindows, MainWin's GROW)
  const applied = useSelect(winGrow, s => s.applied);
  useEffect(() => { api.set('myTreasureVs', { height: 505 + (event === 'MyTreasureWin.open' ? applied : 0) }); }, [event, applied]);
  return {};
};
export function register(){ viewCode.set('view.AllWindows', useAllWindows); }
