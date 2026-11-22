// StowLists.as: the march window's Bookmarks: the lord's own cities, and the bookmarked places with the colonies;
// picking one sends its coordinates back to the march window.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { windows, switchToFuncWindow } from '../../ui/windows/allWindows';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { Coordinate } from '../../shims/factory';
import { functionWindow, useLabelColumns, labelRows } from '../../shims/military';
import { useParentVars } from '../ui/kit';
import { sendCoordinate } from './NewArmyWin';

const LAYOUT = 'view.module.trainningField.StowLists';
// changeCoordinate (a city: its fieldId) and changeCoordinate2 (a bookmark: x, y; a colony: its "x.y" position)
const COORD1 = { _StowLists_DataGridColumn3: (r: any) => { const c = new Coordinate(r.fieldId); return `(${c.x},${c.y})`; } };
const COORD2 = { _StowLists_DataGridColumn6: (r: any) => ('x' in r && r.x !== undefined ? `(${r.x},${r.y})` : `(${String(r.id)})`.replace('.', ',')) };

const useStowLists: UseHook = (api) => {
  const { event, seq } = useSelect(windows, s => s);
  const castles = useSelect(game, s => s.castles);
  useLabelColumns(api, LAYOUT, 'castleStow', COORD1);
  useLabelColumns(api, LAYOUT, 'otherCastleStow', COORD2);
  // refresh() when shown: the bookmarks, then the colonies not bookmarked yet (getColonyArr / setColonyArr)
  useEffect(() => {
    if (event !== 'StowList.open') return;
    const signs: any[] = [...(game.get().player?.castleSignBean ?? [])];
    api.setVars({ fieldAry: signs, refreshSeq: seq });
    let live = true;
    cmd('colony.getColonialCastlesInfo', { castleId: curCastle()!.id }).then(r => {
      if (!live || r.ok !== OK) return;
      const list = [...signs];
      for (const c of r.colonyBeans ?? []) if (!list.some(x => x.id === c.position)) list.push({ id: c.position, name: c.cityName });
      api.setVars({ fieldAry: list });
    });
    return () => { live = false; };
  }, [seq]);
  // setCoordinate(data): to the march window with the place's coordinates
  const setCoordinate = (d: any) => {
    const c = d && 'fieldId' in d && d.fieldId !== undefined ? new Coordinate(d.fieldId) : { x: Number(d?.x ?? 0), y: Number(d?.y ?? 0) };
    sendCoordinate({ x: c.x, y: c.y });
    switchToFuncWindow('NewArmy.open');
  };
  return {
    vars: { dataAry: labelRows(castles, COORD1), fieldAry: labelRows(api.vars.fieldAry ?? [], COORD2), setCoordinate, refreshSeq: api.vars.refreshSeq },
  };
};

// The "choose" cells: a radio button (cleared when the list is shown again)
const chooseCell = (id: string): UseHook => (api, p) => {
  const parent = useParentVars();
  useEffect(() => { api.set(id, { selected: false }); }, [parent.refreshSeq, p?.data]);
  return { on: { [`__${id}_click`]: () => parent.setCoordinate?.(p?.data) } };
};

export function register(){
  viewCode.set(LAYOUT, useStowLists);
  functionWindow(LAYOUT, () => msg('收藏'));
  viewCode.set('view.module.trainningField.StowLists_inlineComponent1', chooseCell('radionBtn'));
  viewCode.set('view.module.trainningField.StowLists_inlineComponent4', chooseCell('radionBtn2'));
}
