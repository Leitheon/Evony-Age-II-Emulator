// TownView.as and CityView.as: inside and outside the city, drawn with PixiJS. The floor art (an animation listed in
// aniInfo) marks where each building stands with hidden children named pos0, pos1...; each spot is a BuildingSpace:
// its building's animation for the type, level and status, the level badge (BuildingLevelUC), the construction
// animations while it's being built, and a click that opens the building's window, or for an empty plot the
// new-building window.
import * as PIXI from 'pixi.js';
import { game, curCastle, isInner, serverNow } from '../../state/game';
import { ui } from '../../state/ui';
import { bus } from '../../state/store';
import { EA, buildingAniId, loadAnimation, createAnimation } from '../../art/animation';
import { FlashSymbol, invalidate, wakeAnimations, type AnimGroup } from '../../art/flashPixi';
import { Library } from '../../art/vector';
import { loadImage, artUrl } from '../../art/art';
import { clientSwf } from '../../data/client';
import { showBuildingWindows } from '../castle/BuildingSpace';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import C from '../../data/constants.json';
import type { BuildingBean, CastleBean } from '../../net/protocol';

const BC = (C as any).BuildingConstants;
const { STATUS_NORMAL: NORMAL, STATUS_DESTRUCTING: DESTRUCTING, STATUS_WAITING: WAITING } = BC as Record<string, number>;

// TownView.unMapPos: the floor's spot -> the building's positionId (12 is the Town Hall, 33 the walls).
const TOWN_UNMAP = [0, 1, 2, 14, 15, 16, 3, 4, 5, 17, 18, 19, -1, 6, 20, 21, 22, 7, 23, 24, 25, 8, 9, 10, 26, 27, 28, 11, 12, 13, 29, 30, 31, -2];
export const TOWN_WIDTH = 2363, TOWN_HEIGHT = 1364, CITY_WIDTH = 2450, CITY_HEIGHT = 1400;

// TownView.setBuildingStatus / getBuildingStatus: a barracks animates only while it trains troops (Barrack sets it).
const produceStatus = new Map<string, boolean>();
export function setBuildingStatus(castleId: number, positionId: number, on: boolean){ produceStatus.set(castleId + ':' + positionId, on); bus.emit('buildingStatus'); }
const buildingStatus = (castleId: number, positionId: number) => produceStatus.get(castleId + ':' + positionId) ?? false;

// GameOptionsWin.performanceOpt (0 none, 1 less, 2 more, 3 automatic by frame rate) -> TownView.getMaxCocurrentNumber
function maxConcurrent(fps: number){
  let o = 3; try { const v = localStorage.getItem('evony.performanceOpt'); if (v !== null) o = Number(v); } catch {}
  if (o === 0) return 0; if (o === 1) return 6; if (o === 2) return 15;
  return fps < 10 ? 3 : fps < 19 ? 6 : 30;
}

interface Space {
  index: number; pos: number; x: number; y: number; visible: boolean;
  bean: BuildingBean | null; key: string; layer: PIXI.Container;
  mc: FlashSymbol | null; hitShape: PIXI.Graphics | null; badge: PIXI.Container | null; timer: number;
}

export class CityScene {
  readonly root = new PIXI.Container();
  readonly group: AnimGroup = { paused: true };
  readonly width: number; readonly height: number;
  private spaces: Space[] = [];
  private ready = false;
  private unsub: Array<() => void> = [];
  private badgeLib: Library | null = null;
  private hammers: FlashSymbol | null = null;
  private outer: PIXI.Sprite | null = null;
  private outerKey = '';
  private outerPos = { x: 0, y: 0 };
  private lastCastle: CastleBean | null | undefined;
  missingArt = false;

  constructor(readonly kind: 'town' | 'city'){
    this.width = kind === 'town' ? TOWN_WIDTH : CITY_WIDTH;
    this.height = kind === 'town' ? TOWN_HEIGHT : CITY_HEIGHT;
    this.init();
  }

  // TownView.init / onFloorTileLoaded / postInit
  private async init(){
    const a = await loadAnimation(this.kind === 'town' ? EA.TYPE_TownviewFloorTile : EA.TYPE_CityViewFloorTile);
    if (this.root.destroyed) return;
    let floor: FlashSymbol | null = null;
    if (a){
      floor = new FlashSymbol(a.lib, a.char);
      floor.position.set(a.dx, a.dy);
      floor.stopAll(true);
      this.root.addChild(floor);
    } else { this.missingArt = true; this.fallbackFloor(); }
    try { this.badgeLib = new Library(clientSwf()); } catch {}
    const at = (i: number) => { const p = floor?.named('pos' + i); return p ? { x: Math.trunc(p.x), y: Math.trunc(p.y) } : this.fallbackPos(i); };
    if (floor) for (let i = 0; i <= 40; i++) floor.hideNamed('pos' + i);     // the pos children only mark places
    if (this.kind === 'town'){
      this.addSpace(0, -2, at(33));
      for (let i = 0; i < 33; i++) this.addSpace(i + 1, TOWN_UNMAP[i], at(i));
    } else {
      for (let i = 0; i < 40; i++) this.addSpace(i, 1001 + i, at(i));
      this.outerPos = at(40);
    }
    this.ready = true;
    this.refresh(true);
    this.unsub.push(game.subscribe(() => this.refresh()));
    this.unsub.push(ui.subscribe(() => { const on = ui.get().showBuildingLevel; for (const s of this.spaces) if (s.badge) s.badge.visible = on; }));
    this.unsub.push(bus.on('buildingStatus', () => this.adjustConcurrent()));
    this.unsub.push(bus.on('performanceOpt', () => this.adjustConcurrent()));
  }
  destroy(){ for (const u of this.unsub) u(); for (const s of this.spaces) clearInterval(s.timer); this.root.destroy({ children: true }); }

  // MainFrame.switchTo*: the scene on screen plays, the others stop (stopPlayAll / restorePlayAll)
  setShown(on: boolean){ this.group.paused = !on; this.root.visible = on; if (on){ this.adjustConcurrent(); wakeAnimations(); } else this.hover(null); invalidate(); }

  private addSpace(index: number, pos: number, p: { x: number; y: number }){
    const layer = new PIXI.Container();
    this.root.addChild(layer);
    this.spaces.push({ index, pos, x: p.x, y: p.y, visible: true, bean: null, key: '', layer, mc: null, hitShape: null, badge: null, timer: 0 });
  }

  // TownView.refresh / CityView.refresh (+ CityView.updateSpace): each spot's building; a queued one shows as waiting
  refresh(force = false){
    if (!this.ready) return;
    const c = curCastle();
    if (!force && c === this.lastCastle) return;
    this.lastCastle = c;
    const inside = this.kind === 'town';
    const beans = new Map<number, BuildingBean>();
    for (const b of c?.buildings ?? []) if (isInner(b.positionId ?? 0) === inside) beans.set(b.positionId!, b);
    for (const q of c?.buildingQueues ?? []){
      const p = q.positionId ?? 0; if (isInner(p) !== inside) continue;
      const b = beans.get(p);
      if (!b) beans.set(p, { endTime: q.costTime, level: 1, name: q.name, positionId: p, startTime: 0, status: WAITING, typeId: q.typeId } as BuildingBean);
      else if (b.status === NORMAL) beans.set(p, { ...b, status: WAITING });
    }
    const th = (c?.buildings ?? []).find(b => b.typeId === BC.TYPE_TOWN_HALL);
    const open = 13 + ((th?.level ?? 1) - 1) * 3;
    const haunted = this.haunted();
    let changed = false;
    for (const s of this.spaces){
      const b = beans.get(s.pos) ?? null;
      const bean = b && !((b.level ?? 0) === 0 && b.status === NORMAL) ? b : null;     // BuildingSpace.setBean
      s.visible = inside || s.index < open;
      const key = !s.visible ? 'hidden' : bean ? `${bean.typeId}:${bean.status}:${bean.level}:${bean.appearance ?? 0}:${bean.startTime ?? 0}:${bean.endTime ?? 0}:${s.pos === -2 && haunted}` : 'empty';
      s.bean = bean;
      if (key !== s.key){ s.key = key; this.draw(s); changed = true; }
    }
    if (!inside) this.drawOuterTownHall(th?.level ?? 1);
    if (changed) this.adjustConcurrent();
  }
  // a Haunted Castle buff turns the walls into their Halloween look (animation 266)
  private haunted(){ return (game.get().buffs ?? []).some((b: any) => b.typeId === 'HauntedCastleBuf' || b.typeId === 'HauntedCastleAdvBuf'); }

  // BuildingSpace.playNormalAnimtion
  private async draw(s: Space){
    const key = s.key;
    clearInterval(s.timer);
    for (const o of s.layer.removeChildren()) o.destroy({ children: true });
    s.mc = null; s.hitShape = null; s.badge = null; (s as any).fallback = null;
    if (this.hovered === s) this.hovered = undefined;
    s.layer.visible = s.visible;
    if (!s.visible) return;
    const b = s.bean;
    const opt = { stopped: true, group: this.group };
    if (!b){
      if (s.pos === -2) return this.place(s, key, await createAnimation(EA.TYPE_WallCLv1, opt));
      if (this.kind === 'city') return this.place(s, key, await createAnimation(EA.TYPE_OuterSpace, opt), true);
      // an empty plot inside: an invisible lozenge to click (EvonyAnimation.drawLozenge(220, 110)) at x - 110, y - 55
      const g = new PIXI.Graphics(); g.beginFill(0xffffff, 0.001).drawPolygon([0, 55, 110, 0, 220, 55, 110, 110]).endFill();
      g.position.set(s.x - 110, s.y - 55); s.hitShape = g; s.layer.addChild(g);
      if (this.missingArt) this.fallbackEmpty(s);
      return;
    }
    const status = b.status === WAITING ? NORMAL : b.status ?? NORMAL;
    let id = buildingAniId(b.typeId ?? 0, status, b.level ?? 0, b.appearance ?? 0);
    if (b.typeId === BC.TYPE_WALL && this.haunted()) id = 266;
    const building = await createAnimation(id, status === NORMAL ? opt : { group: this.group });
    let front: FlashSymbol | null = null, back: FlashSymbol | null = null;
    if (status !== NORMAL){
      const wall = b.typeId === BC.TYPE_WALL, hall = b.typeId === BC.TYPE_TOWN_HALL;
      [front, back] = await Promise.all([
        createAnimation(wall ? EA.TYPE_WallWorker : hall ? EA.TYPE_constructTWFrontUp : EA.TYPE_constructFrontUp, { group: this.group }),
        createAnimation(wall ? EA.TYPE_WallWorker : hall ? EA.TYPE_constructTWBackUp : EA.TYPE_constructBackUp, { group: this.group }),
      ]);
      if (front) front.position.set(s.x + front.x + (wall ? -700 : 0), s.y + front.y + (wall ? -100 : 0));
      if (back) back.position.set(s.x + back.x + (wall ? -100 : 0), s.y + back.y + (wall ? -400 : 0));
    }
    if (s.key !== key){ for (const o of [building, front, back]) o?.destroy({ children: true }); return; }
    if (back) s.layer.addChild(back);
    this.place(s, key, building);
    if (front) s.layer.addChild(front);
    // while it's being built the animation runs to its end over the time left (EvonyAnimation.setMovieDuration);
    // here it follows the share of the time already spent, so it's right whenever the scene is drawn
    if (building && status !== NORMAL){
      const start = Number(b.startTime ?? 0), end = Number(b.endTime ?? 0), rev = status === DESTRUCTING;
      building.pauseAll();
      const upd = () => { if (!building.destroyed) building.setPercent(end > start ? Math.max(0, Math.min(1, (serverNow() - start) / (end - start))) : 0, rev); };
      upd(); s.timer = window.setInterval(upd, 1000);
    }
    if (!building) this.fallbackBuilding(s, b);
    invalidate();
    this.drawBadge(s, b);
  }
  private place(s: Space, key: string, mc: FlashSymbol | null, outerEmpty = false){
    if (s.key !== key){ mc?.destroy({ children: true }); return; }
    if (!mc){ if (outerEmpty || s.pos === -2) this.fallbackEmpty(s); return; }
    mc.position.set(s.x + mc.x, s.y + mc.y);
    s.mc = mc; s.layer.addChild(mc); invalidate();
  }

  // BuildingLevelUC: the badge (embedded in the client) with the level, on a background chosen by the building's type
  private drawBadge(s: Space, b: BuildingBean){
    const lib = this.badgeLib;
    const c = new PIXI.Container();
    c.position.set(s.x + (s.pos === -2 ? 548 : 0), s.y + (s.pos === -2 ? -254 : 0));
    c.visible = ui.get().showBuildingLevel;
    s.badge = c; s.layer.addChild(c);
    const bgId = lib?.swf.idOf('view.castle.building.BuildingLevelUC_buildingBgClass'), numId = lib?.swf.idOf('view.castle.building.BuildingLevelUC_buildingNumClass');
    if (!lib || bgId === undefined || numId === undefined){ this.fallbackBadge(c, b); return; }
    Promise.all([lib.prepare(bgId), lib.prepare(numId)]).then(() => {
      if (c.destroyed) return;
      const bg = new FlashSymbol(lib, bgId), num = new FlashSymbol(lib, numId);
      bg.stopAll(); num.stopAll(); num.position.set(3, 2);
      const L: Record<number, string> = { [BC.TYPE_BARRACK]: 'Barrack', [BC.TYPE_MARKET]: 'Market', [BC.TYPE_TAVERN]: 'Tavern', [BC.TYPE_TRAINNING_FEILD]: 'TrainningField', [BC.TYPE_HEROS_MANSION]: 'Tavern' };
      const label = L[b.typeId ?? 0] ?? ((b.level ?? 0) > 5 ? 'level1' : 'level2');
      const def: any = lib.def(bgId);
      bg.show(def?.labels?.get(label) ?? 0);
      num.show(b.level ?? 0);       // numMC.gotoAndStop(level + 1)
      c.addChild(bg, num);
    });
  }

  // CityView: the castle picture at pos40 (OuterTownHallBuilding), bigger as the Town Hall grows; a click goes inside
  private async drawOuterTownHall(level: number){
    const n = level >= 3 && level <= 6 ? 2 : level >= 7 && level <= 9 ? 3 : level === 10 ? 4 : 1;
    const src = `images/imagesNewUI/OutSideCastle${n}.png`;
    if (src === this.outerKey) return;
    this.outerKey = src;
    const img = await loadImage(artUrl(src));
    if (this.root.destroyed || this.outerKey !== src) return;
    this.outer?.destroy();
    const sp = new PIXI.Sprite(img ? PIXI.Texture.from(img) : PIXI.Texture.WHITE);
    if (!img){ sp.width = 180; sp.height = 130; sp.tint = 0x8a6a3a; }
    sp.anchor.set(0.5);      // loadComplete centers the bitmap on the spot
    sp.position.set(this.outerPos.x, this.outerPos.y);
    this.outer = sp; this.root.addChild(sp); invalidate();
  }

  // TownView.adjustCocurrent / CityView.adjustCocurrent: which buildings animate. Building work always does;
  // a barracks only while training, the watch tower only with enemies coming, the Rally Spot never (armyNum stays
  // 0 in the client); the rest up to the limit the game options allow, chosen at random.
  adjustConcurrent(){
    if (!this.ready || this.group.paused) return;
    const castleId = curCastle()?.id ?? 0;
    const enemy = (game.get().enemyArmys ?? []).length > 0;
    const candidates: Space[] = [];
    for (const s of this.spaces){
      const mc = s.mc; if (!mc || !s.visible) continue;
      const b = s.bean;
      if (!b){ mc.pauseAll(); continue; }
      if (b.status !== NORMAL && b.status !== WAITING) continue;
      const t = b.typeId;
      if (t === BC.TYPE_BARRACK ? buildingStatus(castleId, s.pos) : t === BC.TYPE_SENTRY_BUILDING ? enemy : t !== BC.TYPE_TRAINNING_FEILD) candidates.push(s);
      else mc.pauseAll();
    }
    const max = maxConcurrent(fps());
    const keep = new Set(candidates.length > max ? shuffle(candidates.slice()).sort((a, b) => special(b) - special(a)).slice(0, max) : candidates);
    for (const s of candidates){ if (keep.has(s)){ if (s.mc!.stopped) s.mc!.playAll(); } else s.mc!.pauseAll(); }
  }

  // ---------- pointer (BuildingSpace's roll over / out / click) ----------
  spaceAt(global: PIXI.IPointData): Space | null {
    for (let i = this.spaces.length - 1; i >= 0; i--){ const s = this.spaces[i]; if (s.visible && this.hits(s, global)) return s; }
    return null;
  }
  private outerAt(global: PIXI.IPointData){
    const o = this.outer; if (!o || !o.visible) return false;
    const p = o.toLocal(global), w = o.texture.width / 2, h = o.texture.height / 2;
    return o.texture === PIXI.Texture.WHITE ? Math.abs(p.x) <= 8 && Math.abs(p.y) <= 8 : Math.abs(p.x) <= w && Math.abs(p.y) <= h;
  }
  // BuildingSpace.onClick (and OuterTownHallBuilding's: MainWin.onCityInClick)
  click(global: PIXI.IPointData){
    if (this.kind === 'city' && this.outerAt(global)){ bus.emit('cityIn'); return true; }
    const s = this.spaceAt(global); if (!s) return false;
    if (s.bean) showBuildingWindows(s.bean);
    else if (s.pos === -2) switchToFuncWindow('NewWallBuilding.open');
    else switchToFuncWindow(s.pos < 32 ? 'NewInnerBuilding.show' : 'NewOutsideBuilding.open', { positionId: s.pos });
    return true;
  }
  // BuildingSpace.overHandler / outHandler: hammers over an empty plot, the building at half alpha
  private hovered: Space | null | undefined;
  private outerHover = false;
  hover(global: PIXI.IPointData | null): { space: Space | null; outer: boolean } {
    const outer = !!global && this.kind === 'city' && this.outerAt(global);
    if (outer !== this.outerHover){ this.outerHover = outer; if (this.outer) this.outer.alpha = outer ? 0.5 : 1; invalidate(); }
    const s = global && !outer ? this.spaceAt(global) : null;
    if (s === this.hovered) return { space: s, outer };
    const old = this.hovered; this.hovered = s; invalidate();
    if (old?.mc) old.mc.alpha = 1;
    this.hammers?.destroy({ children: true }); this.hammers = null;
    if (s){
      if (!s.bean && s.pos !== -2){
        createAnimation(EA.TYPE_HammerIn, { group: this.group }).then(h => {
          if (!h) return; if (this.hovered !== s || this.root.destroyed){ h.destroy({ children: true }); return; }
          h.position.set(s.x + h.x, s.y + h.y); this.hammers = h; s.layer.addChild(h);
        });
      } else if (s.mc) s.mc.alpha = 0.5;
    }
    return { space: s, outer };
  }
  private hits(s: Space, g: PIXI.IPointData){
    if (s.mc && s.mc.hit(g)) return true;
    if (s.hitShape){ const p = s.hitShape.toLocal(g); return Math.abs(p.x - 110) / 110 + Math.abs(p.y - 55) / 55 <= 1; }
    const fb = (s as any).fallback as PIXI.Graphics | null;
    if (fb && !fb.destroyed){ const p = fb.toLocal(g); return Math.abs(p.x) / 70 + Math.abs(p.y) / 35 <= 1; }
    return false;
  }

  // ---------- without the art (until the art cache is there): plain shapes in the same places ----------
  private fallbackFloor(){
    const g = new PIXI.Graphics();
    g.beginFill(this.kind === 'town' ? 0x5f7f32 : 0x6a8a38).drawPolygon([0, this.height / 2, this.width / 2, 0, this.width, this.height / 2, this.width / 2, this.height]).endFill();
    this.root.addChild(g);
  }
  private fallbackPos(i: number){
    const cx = this.width / 2, top = this.height * 0.22;
    if (this.kind === 'town'){
      if (i === 33) return { x: cx, y: this.height * 0.86 };
      const r = Math.floor(i / 6), c = i % 6; return { x: cx + (c - r) * 130, y: top + (c + r) * 65 };
    }
    if (i === 40) return { x: cx, y: this.height / 2 };
    const ring = [[-3, -3], [-2, -3], [-1, -3], [0, -3], [1, -3], [2, -3], [3, -3], [3, -2], [3, -1], [3, 0], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [-1, 3], [-2, 3], [-3, 3], [-3, 2], [-3, 1], [-3, 0], [-3, -1], [-3, -2]];
    const [c, r] = i < 24 ? ring[i] : [((i - 24) % 4) - 1.5, Math.floor((i - 24) / 4) - 1.5].map(v => v * 1.9);
    return { x: cx + (c - r) * 140, y: this.height / 2 + (c + r) * 70 };
  }
  private fallbackBuilding(s: Space, b: BuildingBean){
    const g = new PIXI.Graphics();
    g.beginFill(b.status === NORMAL || b.status === WAITING ? 0xc9a060 : 0x8a6a40).lineStyle(2, 0x3a2a10).drawPolygon([-70, 0, 0, -35, 70, 0, 0, 35]).endFill();
    g.position.set(s.x, s.y); (s as any).fallback = g; s.layer.addChildAt(g, 0);
    const t = new PIXI.Text(b.name ?? '', { fontSize: 12, fill: 0x1a1006, fontFamily: 'Tahoma' }); t.anchor.set(0.5); t.position.set(s.x, s.y - 6); s.layer.addChild(t);
  }
  private fallbackEmpty(s: Space){
    const g = new PIXI.Graphics(); g.beginFill(0x000000, 0.12).lineStyle(1, 0x2a3a10, 0.5).drawPolygon([-70, 0, 0, -35, 70, 0, 0, 35]).endFill();
    g.position.set(s.x, s.y); (s as any).fallback = g; s.layer.addChildAt(g, 0);
  }
  private fallbackBadge(c: PIXI.Container, b: BuildingBean){
    const g = new PIXI.Graphics(); g.beginFill(0x2a1a08, 0.85).lineStyle(1, 0xd8b060).drawRoundedRect(0, 0, 22, 18, 4).endFill();
    const t = new PIXI.Text(String(b.level ?? 0), { fontSize: 12, fill: 0xffe8a0, fontFamily: 'Tahoma', fontWeight: 'bold' }); t.anchor.set(0.5); t.position.set(11, 9);
    c.addChild(g, t);
  }
}

// TownView's buildings that keep animating when the limit is reached (the Town Hall, the barracks, the tower).
const special = (s: Space) => { const t = s.bean?.typeId; return t === BC.TYPE_TOWN_HALL || t === BC.TYPE_BARRACK || t === BC.TYPE_SENTRY_BUILDING ? 1 : 0; };
function shuffle<T>(a: T[]){ for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// MainWin.getCurrentFPS
const fps = () => Math.round(PIXI.Ticker.shared.FPS || 60);
