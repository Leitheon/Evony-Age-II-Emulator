// PlayerHeadFrame.as: the lord's portrait (click: the lord's information window), the server's name (click: the
// server list) and the server's clock, hh:mm, both with ServerTimeTooltip (view.ui.ServerTimeTooltip: used only
// here, so ported here).
// ToolBarFrame.as: no picture of its own; it watches for enemy armies on their way (MainWin's "report" warning,
// ToolBarFrame.refreshLogo: MainWin reads frames.hasEnemy).
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game } from '../../state/game';
import { onTick, two } from '../../state/clock';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { showTooltip, hideTooltip } from '../ui/tooltip';
import { serverWall, useLaunchConfig, openOther } from './util';
import { frames, startFrames } from './framesStore';

// Context.serverHours / serverMinutes... as the bindings read them (changing once a minute)
function useServerClock(){
  const read = () => { const d = serverWall(); return { serverYear: d.getFullYear(), serverMonth: d.getMonth() + 1, serverDate: d.getDate(), serverHours: d.getHours(), serverMinutes: d.getMinutes() }; };
  const [t, set] = useState(read);
  useEffect(() => onTick(() => { const n = read(); set(o => (o.serverMinutes === n.serverMinutes && o.serverHours === n.serverHours && o.serverDate === n.serverDate ? o : n)); }), []);
  return t;
}

const usePlayerHeadFrame: UseHook = () => {
  const info = useSelect(game, s => s.info);
  const cfg = useLaunchConfig();
  const clock = useServerClock();
  const tip = { over: () => showTooltip({ type: 'view.ui.ServerTimeTooltip', use: useServerTimeTooltip }, { key: 'serverTime' }), out: () => hideTooltip('serverTime') };
  // openPlayerInfoWin
  const open = () => switchToFuncWindow('PlayerInfoWin.open');
  return {
    vars: {
      playerInfoBean: info ?? {},
      GameConfig: { instance: { strserverAlias: cfg.serverAlias, serverID: cfg.serverID } },
      Context: { getInstance: () => clock },
    },
    on: {
      __myPhoto_click: open, ___PlayerHeadFrame_EvonyImage2_click: open,
      // showServerList
      ___PlayerHeadFrame_Canvas2_click: () => openOther(['showServerList'], 'view.ServerList'),
      ___PlayerHeadFrame_Label1_mouseOver: tip.over, ___PlayerHeadFrame_Label1_mouseOut: tip.out,
      __ust_mouseOver: tip.over, __ust_mouseOut: tip.out,
    },
  };
};
// ServerTimeTooltip: the server's name and id, language and date and time
const useServerTimeTooltip: UseHook = () => {
  const cfg = useLaunchConfig();
  const clock = useServerClock();
  return { vars: { GameConfig: { instance: { strserverAlias: cfg.serverAlias, serverID: cfg.serverID } }, Context: { getInstance: () => clock }, UIUtil: { FormatTwoString: two } } };
};

// ToolBarFrame.checkEnemy: an enemy army not yet looked at
const useToolBarFrame: UseHook = () => {
  const enemies = useSelect(game, s => s.enemyArmys);
  useEffect(() => { startFrames(); }, []);
  useEffect(() => { frames.set({ hasEnemy: enemies.some(a => !a.selected) }); }, [enemies]);
  return {};
};

export function register(){
  viewCode.set('view.PlayerHeadFrame', usePlayerHeadFrame);
  viewCode.set('view.ToolBarFrame', useToolBarFrame);
}
