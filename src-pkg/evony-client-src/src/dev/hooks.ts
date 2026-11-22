// window.__evony: handles for tests and the browser console (open a window, read the state, send a command).
import { game, curCastle, setCurCastle } from '../state/game';
import { ui } from '../state/ui';
import { windows, switchToFuncWindow, switchToBuildingWindow, closeAll, WIN_IDS } from '../ui/windows/allWindows';
import { net } from '../net/socket';
import { cmd } from '../net/cmd';
import { popupView } from '../ui/windows/popups';
import { msg } from '../data/client';

const w = window as any;
w.__evony = {
  game, ui, windows, net, cmd, msg, popupView, switchToFuncWindow, switchToBuildingWindow, closeAll, setCurCastle,
  castle: () => curCastle(),
  windowEvents: () => Object.keys(WIN_IDS),
  // the city / map views (MainFrame): __evony.world().spot(positionId) gives where a building is on the page
  world: () => import('../views/world/frame').then(m => m.mainFrame),
  // open the window of the first building of a type in the current city (BuildingSpace.showBuildingWindows)
  building(typeId: number){ const b = (curCastle()?.buildings ?? []).find(x => x.typeId === typeId); if (!b) return false; import('../views/castle/BuildingSpace').then(m => m.showBuildingWindows(b)); return true; },
};
