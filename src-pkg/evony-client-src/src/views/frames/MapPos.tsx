// MapPos.as: the coordinates box over the world map: the current city's name (click: the bookmarked places, each
// with go-there and delete; view.ui.CoordinatesUI, used only here), X and Y of the map's middle, Go, and back to
// the current city. The map itself is the world view's (src/views/world/mapState: mapCenter, viewPoint).
import { useEffect, useRef } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { ui } from '../../state/ui';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { alertWin } from '../../ui/windows/alert';
import { Coordinate } from '../../shims/factory';
import { Dyn } from '../../shims/buildingsUi';
import { mapCenter, viewPoint } from '../world/mapState';
import { sizedView } from './util';
import type { CastleSignInfoBean } from '../../net/protocol';
import type { LNode } from '../../ui/flex/layouts';

const useMapPos: UseHook = (api) => {
  const castle = useSelect(game, s => curCastle(s));
  const view = useSelect(ui, s => s.view);
  const center = useSelect(mapCenter, s => s);
  const v = api.vars;
  const list: CastleSignInfoBean[] = v.CoordinateData ?? game.get().player?.castleSignBean ?? [];
  const setXY = (x: number, y: number) => { api.set('gx', { text: String(x) }); api.set('gy', { text: String(y) }); };
  // setcity: on the map, back to the current city
  const setcity = () => {
    const c = curCastle(); if (!c || ui.get().view !== 'map') return;
    api.setVars({ castleName: c.name });
    const p = new Coordinate(Number(c.fieldId ?? 0));
    setXY(p.x, p.y);
    viewPoint(p.x, p.y);
  };
  // init / onCurCastleChange (and Context.EVENT_CASTLE_MOVE: the city's place changed)
  useEffect(() => { setcity(); }, [castle?.id, castle?.fieldId, view]);
  // the map moved (Map.viewPoint / onMapKeyDown wrote gx, gy)
  const first = useRef(true);
  useEffect(() => { if (first.current){ first.current = false; return; } setXY(center.x, center.y); }, [center.x, center.y]);
  // castle_saveCastle / castle_deleteCastle: whoever bookmarks or deletes a place, the list follows
  useEffect(() => {
    const a = net.on('castle.saveCastleSignList', (r: any) => {
      if (r?.ok === OK){ api.setVars({ CoordinateData: r.castleSignInfoArr ?? [] }); patchPlayer(r.castleSignInfoArr ?? []); alertWin(msg('收藏成功')); }
      else alertWin(r?.errorMsg ?? '');
    });
    const b = net.on('castle.deleteCastleSign', (r: any) => { api.setVars({ CoordinateData: r?.castleSignInfoArr ?? [] }); patchPlayer(r?.castleSignInfoArr ?? []); });
    return () => { a(); b(); };
  }, []);
  // showCoordinates: the list slides open (20 steps of 18 px) or closed
  const anim = useRef({ show: false, busy: false });
  const showCoordinates = () => {
    const s = anim.current; if (s.busy) return;
    let h = s.show ? 360 : 1;
    s.show = !s.show; s.busy = true;
    if (s.show) api.set('castleSign_Cmbox', { visible: true, height: 1 });
    let n = 0;
    const t = setInterval(() => {
      if (s.show){ if (h < 360) h += 18; } else h -= 18;
      api.set('castleSign_Cmbox', { height: Math.max(0, h), verticalScrollPolicy: 'off' });
      if (++n >= 20){ clearInterval(t); s.busy = false; api.set('castleSign_Cmbox', { verticalScrollPolicy: 'auto', ...(s.show ? {} : { visible: false }) }); }
    }, 15);
  };
  // changeGotoPoint: a bookmark clicked
  const changeGotoPoint = (x: number, y: number, name?: string) => {
    anim.current.show = false; api.set('castleSign_Cmbox', { visible: false });
    viewPoint(Math.trunc(x), Math.trunc(y)); setXY(x, y);
    api.setVars({ castleName: name });
  };
  const gotoPoint = () => viewPoint(Math.trunc(Number(api.get('gx').text ?? 0)) || 0, Math.trunc(Number(api.get('gy').text ?? 0)) || 0);
  // the Repeater: one CoordinatesUI per bookmark
  // (view.ui.CoordinatesUI is the common task's: it reports onChangeClick / onDeleteClick to the handlers named here)
  const kids: LNode[] = list.map((it, i) => ({ type: 'view.ui.CoordinatesUI', id: `coord${i}`, props: { width: 154, height: 22, cityname: it.name, cityXY: `${it.x}.${it.y}` },
    events: { onChangeClick: `coordChange${i}`, onDeleteClick: `coordDelete${i}` } }));
  const rowHandlers: Record<string, () => void> = {};
  list.forEach((it, i) => {
    rowHandlers[`coordChange${i}`] = () => changeGotoPoint(Number(it.x), Number(it.y), it.name);
    rowHandlers[`coordDelete${i}`] = () => { cmd('castle.deleteCastleSign', { id: it.id }); };
  });
  return {
    vars: { castleName: v.castleName ?? castle?.name ?? '', CoordinateData: list },
    // (the Repeater's rows go straight into its Tile)
    slots: { castleSign_Cmbox: <Dyn id="castleSign_Cmbox" children={kids} /> },
    on: {
      ...rowHandlers,
      ___MapPos_Label1_click: showCoordinates,
      ___MapPos_Button1_click: setcity,
      __go_click: gotoPoint, __gx_enter: gotoPoint, __gy_enter: gotoPoint,
    },
  };
};
function patchPlayer(list: CastleSignInfoBean[]){ const p = game.get().player; if (p) game.set({ player: { ...p, castleSignBean: list } }); }

export function register(){
  // (MainWin places it by its right edge without a size: it's 327 wide)
  sizedView('view.newUI.MapPos', 327, 35);
  viewCode.set('view.newUI.MapPos', useMapPos);
}
