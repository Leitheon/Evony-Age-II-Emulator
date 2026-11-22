// What the world map shares with the windows around it:
//  - fieldInfo: the tile the player clicked (Map.onShowMsg -> MainWin.showNew, a FieldInfoWin, refresh(tile));
//  - mapCenter: the tile in the middle of the map (Map.gx / gy and MapPos.gx / gy show it);
//  - viewPoint(x, y): move the map there (Map.viewPoint; MainFrame.setMapYet), e.g. MapPos's Go button or a
//    coordinate link in a report; showMapAt(x, y) also switches to the map first.
import { createStore, bus } from '../../state/store';
import { ui } from '../../state/ui';
import type { MapTile } from './MapTile';

export const fieldInfo = createStore<{ tile: MapTile | null; seq: number }>({ tile: null, seq: 0 });
export const mapCenter = createStore<{ x: number; y: number }>({ x: 0, y: 0 });

export function showFieldInfo(tile: MapTile | null){ fieldInfo.set(s => ({ tile, seq: s.seq + 1 })); }
export function hideFieldInfo(){ if (fieldInfo.get().tile) fieldInfo.set(s => ({ tile: null, seq: s.seq + 1 })); }

let pending: { x: number; y: number } | null = null;
export function viewPoint(x: number, y: number){ pending = { x, y }; bus.emit('mapViewPoint', x, y); }
export function takePendingViewPoint(){ const p = pending; pending = null; return p; }
export function showMapAt(x: number, y: number){ ui.set({ view: 'map' }); viewPoint(x, y); }
