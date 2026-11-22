// Map.as + WorldMap.as: the world map, drawn with PixiJS. The map asks the server for the tiles around its middle
// (common.mapInfoSimple: three screens' worth, two hex digits per tile, plus the cities on them), lays the ground
// picture under them, and draws each tile that's on screen with its animation (forest, hill, city...), a banner on
// cities (yellow yours, green your alliance's, blue friendly, red enemy or at war, purple preparing for war, white
// the rest, orange NPC), a little flag on your own valleys, the selection ring and a tooltip under the pointer, and an
// arrow at the left edge pointing home. The player drags it around; a click on a tile opens the tile's window.
import * as PIXI from 'pixi.js';
import { game, curCastle } from '../../state/game';
import { bus } from '../../state/store';
import { net } from '../../net/socket';
import { cmd } from '../../net/cmd';
import { EA, fieldAniId, createAnimation } from '../../art/animation';
import { FlashSymbol, invalidate, wakeAnimations, type AnimGroup } from '../../art/flashPixi';
import { getCanvas } from '../../art/art';
import { Coordinate } from '../../shims/factory';
import { MapTile, countDistance } from './MapTile';
import { mapCenter, showFieldInfo, hideFieldInfo, takePendingViewPoint } from './mapState';
import { createStore } from '../../state/store';
import C from '../../data/constants.json';
import type { Scene } from './frame';
import type { MapCastleBean, MapInfoSimpleResponse } from '../../net/protocol';

export const TILE_WIDTH = 120, TILE_HEIGHT = 75;
const F = (C as any).FieldConstants as Record<string, number>;
const AC = (C as any).AllianceConstants as Record<string, number>;
const DW = (C as any).DeclaredWarConstants as Record<string, number>;

// WorldMapToolTip: what the tooltip shows and where (drawn by MapTooltip.tsx)
export const mapTooltip = createStore<{ tile: MapTile | null; dist: number; x: number; y: number }>({ tile: null, dist: 0, x: 0, y: 0 });

type Area = { left: number; top: number; right: number; bottom: number };
interface Shown { tile: MapTile; box: PIXI.Container; anim: FlashSymbol | null; key: string }

export class MapScene implements Scene {
  readonly root = new PIXI.Container();
  readonly group: AnimGroup = { paused: true };
  width = 0; height = 0;
  private tileMap = new PIXI.Container();         // WorldMap.tileMap: moves as the map is dragged
  private ground: PIXI.TilingSprite | null = null;
  private groundFallback: PIXI.Graphics | null = null;
  private tilesLayer = new PIXI.Container();
  private select: FlashSymbol | null = null;
  private arrow: FlashSymbol | null = null;
  private tiles = new Map<string, MapTile>();      // the last answer from the server, by map position "x/y"
  private shown = new Map<string, Shown>();         // the tiles on screen, drawn
  private centerX = 0; centerY = 0;
  private restX = 0; private restY = 0;
  private lastRequest: { x: number; y: number } | null = null;
  private appRect = { width: 32, height: 32 };
  private reqSeq = 0;
  private dragStart = { x: 0, y: 0 };
  private lastDragUpdate = { x: 0, y: 0 };
  private offs: Array<() => void> = [];
  private shownOnce = false;
  private hoverTile: MapTile | null = null;
  missingArt = false;

  constructor(private area: () => Area){
    this.root.addChild(this.tileMap);
    this.tilesLayer.sortableChildren = true;
    this.tileMap.addChild(this.tilesLayer);
    this.init();
  }

  // Map.init / onFloorLoaded: the ground picture, the selection ring, the arrow, the pushes that move the map home
  private async init(){
    const pic = await getCanvas('fla/dynamic/MapViewFloorTile.swf@mapTile.jpg@2');
    if (this.root.destroyed) return;
    if (pic){
      this.ground = new PIXI.TilingSprite(PIXI.Texture.from(pic), 1, 1);
      this.tileMap.addChildAt(this.ground, 0);
    } else {
      this.missingArt = true;
      this.groundFallback = new PIXI.Graphics(); this.tileMap.addChildAt(this.groundFallback, 0);
    }
    // (the map may already be on screen: the picture arrived after the first setPoint laid an empty ground)
    this.layGround(); invalidate();
    createAnimation(EA.TYPE_Select, { group: this.group }).then(s => {
      if (!s || this.root.destroyed) return;
      this.select = s; s.visible = false; this.tileMap.addChild(s);
    });
    createAnimation(EA.TYPE_ArrowSign, { group: this.group }).then(a => {
      if (!a || this.root.destroyed) return;
      this.arrow = a; this.root.addChild(a); this.placeArrow();
    });
    // Map.onFloorLoaded: back to the city when it changes, moves, or its fields change
    this.offs.push(bus.on('castleChange', () => this.refresh()));
    this.offs.push(net.on('server.CastleUpdate', () => { if (!this.group.paused) this.refresh(); }));
    this.offs.push(net.on('server.CastleFieldUpdate', () => { if (!this.group.paused) this.refresh(); }));
    this.offs.push(bus.on('mapViewPoint', () => { const p = takePendingViewPoint(); if (p) this.viewPoint(p.x, p.y); }));
    const key = (e: KeyboardEvent) => this.onMapKeyDown(e);
    window.addEventListener('keydown', key);
    this.offs.push(() => window.removeEventListener('keydown', key));
  }
  destroy(){ for (const o of this.offs) o(); this.root.destroy({ children: true }); }

  // MainFrame.switchToWorldMap -> Map.refresh: the map opens on the current city (or where someone asked to go)
  setShown(on: boolean){
    const was = !this.group.paused;
    this.group.paused = !on; this.root.visible = on; if (on) wakeAnimations(); invalidate();
    if (!on){ this.hover(null); return; }
    if (!was){
      const p = takePendingViewPoint();
      if (p) this.viewPoint(p.x, p.y); else this.refresh();
      this.shownOnce = true;
    }
  }
  resize(w: number, h: number){
    this.width = w; this.height = h;
    this.setMapSize();
    this.placeArrow();
    if (this.shownOnce) this.setPoint(this.centerX, this.centerY);     // WorldMap.resizeListener
  }
  // WorldMap.setMapSize: the server is asked for three times the free part of the screen
  private setMapSize(){
    const a = this.area(), w = Math.max(1, a.right - a.left), h = Math.max(1, a.bottom - a.top);
    this.appRect = { width: Math.ceil(w * 3 / TILE_WIDTH), height: Math.ceil(h * 3 / TILE_HEIGHT) };
  }
  // Map.onFloorLoaded: the arrow sits at the left edge, half way down
  private placeArrow(){ if (this.arrow) this.arrow.position.set(this.arrow.offset.x, this.height / 2 + this.arrow.offset.y); }

  // Map.refresh / setcity: centre on the current city
  refresh(){
    if (this.group.paused) return;
    hideFieldInfo();
    const c = curCastle(); if (!c) return;
    const co = new Coordinate(c.fieldId ?? 0);
    this.setPoint(co.x, co.y);
  }
  // Map.viewPoint
  viewPoint(x: number, y: number){ this.setPoint(x, y); }

  // WorldMap.setPoint / setCenter: tile (x, y) in the middle of the free area, and ask for the tiles around it
  setPoint(x: number, y: number){
    this.setMapSize();
    this.centerX = x; this.centerY = y; this.restX = 0; this.restY = 0;
    const a = this.area(), cx = (a.left + a.right) / 2, cy = (a.top + a.bottom) / 2;
    this.tileMap.x = cx - TILE_WIDTH * 0.5 - x * TILE_WIDTH;
    this.tileMap.y = cy - TILE_HEIGHT * 0.5 - y * TILE_HEIGHT;
    mapCenter.set({ x: wrap(x), y: wrap(y) });
    this.sendMapInfo(x, y);
    this.layGround();
    this.updateVisibleTiles();
  }
  // WorldMap.sendmapInfo
  private sendMapInfo(x: number, y: number){
    const c = curCastle(); if (!c) return;
    this.lastRequest = { x, y };
    const w = this.appRect.width, h = this.appRect.height;
    const x1 = x - Math.ceil((w - 1) / 2), y1 = y - Math.ceil((h - 1) / 2), x2 = x + Math.floor((w - 1) / 2), y2 = y + Math.floor((h - 1) / 2);
    const seq = ++this.reqSeq;
    cmd('common.mapInfoSimple', { castleId: c.id, x1, y1, x2, y2 }).then(r => { if (seq === this.reqSeq && r.ok === 1) this.onMapInfo(r); });
  }
  // WorldMap.onMapInfo / drawWorld / newDataArray / createFields: the tiles and the cities on them
  private onMapInfo(r: MapInfoSimpleResponse){
    const x1 = r.x1 ?? 0, y1 = r.y1 ?? 0, x2 = r.x2 ?? 0, y2 = r.y2 ?? 0, str = r.mapStr ?? '';
    const mine = this.myFields();
    const castles = new Map<string, MapCastleBean>();
    for (const b of r.castles ?? []){ const co = new Coordinate(b.id ?? 0); castles.set(co.x + '/' + co.y, b); }
    const next = new Map<string, MapTile>();
    let i = 0;
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++, i++){
      const code = str.substr(i * 2, 2); if (code.length < 2) continue;
      const ax = wrap(x), ay = wrap(y), key = x + '/' + y;
      const castle = castles.get(ax + '/' + ay) ?? null;
      const t = this.tiles.get(key) ?? new MapTile(x, y);
      t.setFirstMap(code, mine.has(ax + '/' + ay), { x: ax, y: ay }, castle && (castle.powerLevel ?? 4) < 4 ? castle.powerLevel ?? 4 : 4);
      if (castle) t.setSecondMap(castle);
      next.set(key, t);
    }
    this.tiles = next;
    for (const s of this.shown.values()) s.key = '';          // redraw what's on screen from the new data
    this.layGround();
    this.updateVisibleTiles();
    this.setAngle();
  }
  // WorldMap.refreshMyFieldMap: the valleys and cities of all the player's cities
  private myFields(){
    const m = new Set<string>();
    for (const c of game.get().castles ?? []){
      for (const f of c.fields ?? []){ const co = new Coordinate(f.id ?? 0); m.add(co.x + '/' + co.y); }
    }
    return m;
  }

  // WorldMap.moveGroundMap: the ground picture repeats under the tiles, lined up with the tile grid
  private layGround(){
    const a = this.area();
    const left = a.left - this.tileMap.x - 2 * TILE_WIDTH, top = a.top - this.tileMap.y - 2 * TILE_HEIGHT;
    const w = a.right - a.left + 4 * TILE_WIDTH, h = a.bottom - a.top + 4 * TILE_HEIGHT;
    if (this.ground){
      const tw = this.ground.texture.width, th = this.ground.texture.height;
      const gx = Math.floor(left / tw) * tw, gy = Math.floor(top / th) * th;
      this.ground.position.set(gx, gy);
      this.ground.width = Math.ceil((left + w - gx) / tw + 1) * tw; this.ground.height = Math.ceil((top + h - gy) / th + 1) * th;
    } else if (this.groundFallback){
      this.groundFallback.clear().beginFill(0x55703a).drawRect(left, top, w, h).endFill();
    }
  }

  // WorldMap.updateVisibleTiles / isTileVisible: only the tiles in the free part of the screen are drawn
  private updateVisibleTiles(){
    const a = this.area();
    const x0 = Math.floor((a.left - this.tileMap.x) / TILE_WIDTH), x1 = Math.floor((a.right - this.tileMap.x) / TILE_WIDTH);
    const y0 = Math.floor((a.top - this.tileMap.y) / TILE_HEIGHT), y1 = Math.floor((a.bottom - this.tileMap.y) / TILE_HEIGHT);
    const want = new Set<string>();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++){ const k = x + '/' + y; if (this.tiles.has(k)) want.add(k); }
    for (const [k, s] of this.shown) if (!want.has(k)){ s.box.destroy({ children: true }); this.shown.delete(k); }
    invalidate();
    for (const k of want){
      const t = this.tiles.get(k)!;
      const s = this.shown.get(k);
      const key = `${t._fieldType}:${t.level}:${t.powerLevel}:${t.isHost}:${t.mapCastleBean ? JSON.stringify([t.mapCastleBean.flag, t.mapCastleBean.relation, t.mapCastleBean.declaredWarStatus, t.mapCastleBean.changeface, t.mapCastleBean.userName, t.mapCastleBean.npc]) : ''}`;
      if (s && s.key === key && s.tile === t) continue;
      if (s) s.box.destroy({ children: true });
      this.shown.set(k, this.drawTile(t, key));
    }
  }

  // Tile.addAnimation / addCastleFlag / addMyHostFlags
  private drawTile(t: MapTile, key: string): Shown {
    const box = new PIXI.Container();
    box.position.set(t.x * TILE_WIDTH, t.y * TILE_HEIGHT);
    box.zIndex = t.y * 100000 + t.x;
    this.tilesLayer.addChild(box);
    const shown: Shown = { tile: t, box, anim: null, key };
    let id = fieldAniId(t._fieldType, t.level, t.powerLevel);
    if (t.mapCastleBean && t.mapCastleBean.changeface) id = 265;
    createAnimation(id, { stopped: true, group: this.group }).then(a => {
      if (box.destroyed){ a?.destroy({ children: true }); return; }
      if (!a){ this.fallbackTile(box, t); invalidate(); return; }
      shown.anim = a; box.addChildAt(a, 0);
      if (!this.group.paused && playable()) a.playAll();
    });
    const c = t.mapCastleBean;
    if (c){
      // CastleFlag: the banner at (25, 0), its colour by who owns the city; the player's flag letters beside it
      // (the banner arrives later than the letters but goes under them, as CastleFlag added its CastleFlagMc first)
      const flagSlot = new PIXI.Container(); box.addChild(flagSlot);
      createAnimation(EA.TYPE_Banner, { stopped: true, group: this.group }).then(b => {
        if (!b || box.destroyed){ b?.destroy({ children: true }); return; }
        b.position.set(25 + b.offset.x, b.offset.y);
        const def: any = b.lib.def(b.char);
        b.show(def?.labels?.get(bannerLabel(c)) ?? 0);
        flagSlot.addChild(b); invalidate();
      }, () => {});
      if (!c.npc && c.flag){
        // (the client set the text format before the text, so the flag letters showed in the default format, and it
        // turned on autoSize CENTER while the field was empty, which shrank it to 4 pixels round its middle before
        // txt.x = 15 moved it: so the letters are centred 17 pixels into the flag, on the banner)
        const txt = new PIXI.Text(c.flag, { fontFamily: 'Times New Roman', fontSize: 12, fill: 0x000000 });
        txt.anchor.set(0.5, 0); txt.position.set(25 + 15 + 2, -2 + 2);
        box.addChild(txt);
      }
    }
    if (t.isHost){
      createAnimation(EA.TYPE_MyHost, { group: this.group }).then(m => {
        if (!m || box.destroyed){ m?.destroy({ children: true }); return; }
        m.position.set(45 + m.offset.x, 20 + m.offset.y); box.addChild(m);
      });
    }
    return shown;
  }

  // WorldMap.setAngle: the arrow at the left edge points towards the current city
  private setAngle(){
    const c = curCastle(); if (!c || !this.arrow) return;
    const co = new Coordinate(c.fieldId ?? 0); let x = co.x, y = co.y;
    if (Math.abs(x - this.centerX) > 400) x = -(800 - x);
    if (Math.abs(y - this.centerY) > 400) y = -(800 - y);
    this.arrow.rotation = Math.atan2(y * TILE_HEIGHT - this.centerY * TILE_HEIGHT, x * TILE_WIDTH - this.centerX * TILE_WIDTH + 420);
  }

  // WorldMap.onMouseDown / onMouseUp: drag the map; the middle follows by whole tiles, and new tiles are asked
  // for once it has moved a third of the way to the edge of what was asked for
  drag(dx: number, dy: number, phase: 'start' | 'move' | 'end'){
    if (phase === 'start'){
      this.dragStart = { x: this.tileMap.x, y: this.tileMap.y }; this.lastDragUpdate = { x: 0, y: 0 };
      this.stopPlayAll(); this.hover(null);
      return;
    }
    this.tileMap.position.set(this.dragStart.x + dx, this.dragStart.y + dy); invalidate();
    if (phase === 'move'){
      // WorldMap.mouseMoveHandler: the tiles coming on screen are drawn every 120 x 70 pixels of drag
      if (Math.abs(dx - this.lastDragUpdate.x) >= 120 || Math.abs(dy - this.lastDragUpdate.y) >= 70){ this.lastDragUpdate = { x: dx, y: dy }; this.layGround(); this.updateVisibleTiles(); }
      return;
    }
    const ddx = Math.trunc(this.tileMap.x - this.dragStart.x), ddy = Math.trunc(this.tileMap.y - this.dragStart.y);
    if (ddx === 0 && ddy === 0) return;
    const ox = this.centerX, oy = this.centerY;
    this.centerX -= Math.trunc(ddx / TILE_WIDTH); this.centerY -= Math.trunc(ddy / TILE_HEIGHT);
    this.restX += ddx % TILE_WIDTH; this.restY += ddy % TILE_HEIGHT;
    if (Math.trunc(this.restX / TILE_WIDTH) !== 0){ this.centerX -= Math.trunc(this.restX / TILE_WIDTH); this.restX %= TILE_WIDTH; }
    if (Math.trunc(this.restY / TILE_HEIGHT) !== 0){ this.centerY -= Math.trunc(this.restY / TILE_HEIGHT); this.restY %= TILE_HEIGHT; }
    if (ox !== this.centerX || oy !== this.centerY){
      mapCenter.set({ x: wrap(this.centerX), y: wrap(this.centerY) });
      const lr = this.lastRequest;
      if (!lr || Math.abs(lr.x - this.centerX) > this.appRect.width * 0.32 || Math.abs(lr.y - this.centerY) > this.appRect.height * 0.32) this.sendMapInfo(this.centerX, this.centerY);
    }
    this.layGround(); this.updateVisibleTiles();
    this.restorePlayAll();
  }

  // WorldMap.stopPlayAll / restorePlayAll (it plays the forests first; with the client's loop, most of the rest too)
  private stopPlayAll(){ for (const s of this.shown.values()) s.anim?.pauseAll(); }
  private restorePlayAll(){
    if (this.group.paused || !playable()) return;
    for (const s of this.shown.values()) s.anim?.playAll();
  }

  private tileAt(global: PIXI.IPointData){
    const p = this.tileMap.toLocal(global);
    return this.tiles.get(Math.floor(p.x / TILE_WIDTH) + '/' + Math.floor(p.y / TILE_HEIGHT)) ?? null;
  }
  // WorldMap.mouseUpHandler + onMouseUp: a click (no drag) on a tile -> Map.onShowMsg -> MainWin.showNew.refresh(tile)
  click(global: PIXI.IPointData){
    const t = this.tileAt(global); if (!t) return false;
    showFieldInfo(t);
    return true;
  }
  // WorldMap.mouseOverHandler / mouseMoveHandler / mouseOutHandler: the selection ring and the tooltip
  hover(global: PIXI.IPointData | null){
    const t = global ? this.tileAt(global) : null;
    if (t !== this.hoverTile){
      this.hoverTile = t; invalidate();
      if (this.select){ this.select.visible = !!t; if (t) this.select.position.set(t.x * TILE_WIDTH + this.select.offset.x, t.y * TILE_HEIGHT + this.select.offset.y); }
      if (!t) mapTooltip.set({ tile: null, dist: 0, x: 0, y: 0 });
    }
    if (t && global){
      const c = curCastle(), co = new Coordinate(c?.fieldId ?? 0);
      // WorldMapToolTip.moveToMouse: 10 right and 20 below the pointer (canvas coordinates; MapTooltip places it)
      mapTooltip.set({ tile: t, dist: countDistance({ x: co.x, y: co.y }, t.getAddress()), x: global.x + 10, y: global.y + 20 });
    }
    return { space: null, outer: false };
  }

  // Map.onMapKeyDown: the arrow keys move the map two tiles
  private onMapKeyDown(e: KeyboardEvent){
    if (this.group.paused) return;
    const el = document.activeElement as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
    const d = ({ ArrowUp: [0, -2], ArrowDown: [0, 2], ArrowLeft: [-2, 0], ArrowRight: [2, 0] } as Record<string, number[]>)[e.key];
    if (!d) return;
    e.preventDefault();
    this.setPoint(this.centerX + d[0], this.centerY + d[1]);
  }

  // ---------- without the art: a coloured square for each kind of tile, so the map can be used ----------
  private fallbackTile(box: PIXI.Container, t: MapTile){
    const col: Record<number, number> = { [F.TYPE_FLAT]: 0x7d9a4a, [F.TYPE_FOREST]: 0x2f6a2a, [F.TYPE_DESERT]: 0xc9b06a, [F.TYPE_HILL]: 0x8a7a6a, [F.TYPE_SWAMP]: 0x4a6a5a, [F.TYPE_GRASSLAND]: 0x9aba5a, [F.TYPE_LAKE]: 0x3a6aaa, [F.TYPE_CASTLE]: 0xb08a5a, [F.TYPE_NPC]: 0x8a5a3a };
    const g = new PIXI.Graphics();
    g.beginFill(col[t._fieldType] ?? 0x6a8a4a).lineStyle(1, 0x000000, 0.15).drawRect(1, 1, TILE_WIDTH - 2, TILE_HEIGHT - 2).endFill();
    box.addChildAt(g, 0);
    if (t._fieldType !== F.TYPE_FLAT){
      const label = t.isCastle() ? (t.mapCastleBean?.name ?? '') : `${t.getFieldName()} ${t.level}`;
      const txt = new PIXI.Text(label, { fontFamily: 'Tahoma', fontSize: 11, fill: 0xffffff, stroke: 0x000000, strokeThickness: 2 });
      txt.anchor.set(0.5); txt.position.set(TILE_WIDTH / 2, TILE_HEIGHT / 2 + 8); box.addChild(txt);
    }
  }
}

// CastleFlagMc.setMapCastleBean: the banner's frame
function bannerLabel(c: MapCastleBean){
  if (c.npc) return 'orange_s';
  const me = game.get().player?.playerInfo?.userName;
  if (c.userName === me) return 'yellow_s';
  if (c.relation === AC.ENEMY_ALLIANCE || c.declaredWarStatus === DW.STATUS_WAR) return 'red_s';
  if (c.relation === AC.FRIEND_ALLIANCE) return 'blue_s';
  if (c.relation === AC.SAME_ALLIANCE) return 'green_s';
  if (c.declaredWarStatus === DW.STATUS_PREPARATIONS) return 'purple_s';
  return 'white_s';
}
// WorldMap.restorePlayAll: no animation at all with the "no animation" game option
function playable(){ try { return localStorage.getItem('evony.performanceOpt') !== '0'; } catch { return true; } }
const wrap = (v: number) => ((v % 800) + 800) % 800;
