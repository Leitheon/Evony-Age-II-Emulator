// MainFrame.as: the area behind the windows that shows inside the city (TownView), outside it (CityView) or the
// world map (Map). Each view is a big picture the player drags around (downHandle / moveHandle, kept inside the
// part of the screen the frames leave free), zooms with the wheel (onZoomIn / onZoomOut, 1.1x a step up to 1.6x and
// down to filling the screen) or fits to the screen with the autofit button (onAutoFit). One PixiJS application
// draws whichever view is shown; the others are kept but stopped (stopPlayAll).
import * as PIXI from 'pixi.js';
import { CityScene } from './CityScene';
import { MapScene } from './MapScene';
import { ui, type MainView } from '../../state/ui';
import { bus } from '../../state/store';
import { closeAll } from '../../ui/windows/allWindows';
import { invalidate, takeDirty, onInvalidate } from '../../art/flashPixi';

export interface Scene {
  root: PIXI.Container; width: number; height: number;
  setShown(on: boolean): void;
  click(global: PIXI.IPointData): boolean;
  hover(global: PIXI.IPointData | null): unknown;
  destroy(): void;
  // the map moves itself (it's endless) instead of being dragged as one picture
  drag?(dx: number, dy: number, phase: 'start' | 'move' | 'end'): void;
  resize?(w: number, h: number): void;
}

// The BuildingSpace tooltips (BuildingTooltip / SpaceTooltip), if that module is there.
type Tips = { showBuildingTooltip(b: any, x: number, y: number): void; showSpaceTooltip(pos: number, inner: boolean, x: number, y: number): void; moveBuildingTooltip(x: number, y: number): void; hideBuildingTooltips(): void };
const tipModules = import.meta.glob('../newBuilding/BuildingTooltips.tsx');
let tips: Tips | null = null;
for (const load of Object.values(tipModules)) load().then(m => { tips = m as unknown as Tips; }).catch(() => {});

class MainFrame {
  app: PIXI.Application | null = null;
  host: HTMLElement | null = null;
  private scenes = new Map<MainView, Scene>();
  private holders = new Map<MainView, PIXI.Container>();
  private centered = new Set<MainView>();
  private moved = new Set<MainView>();
  private lastArea = '';
  private view: MainView | null = null;
  private autoFit = false;
  private lastZoom = 0;
  private shownAt = performance.now();

  attach(host: HTMLElement){
    if (this.app) this.detach();
    this.host = host;
    const app = new PIXI.Application({ resizeTo: host, backgroundAlpha: 0, antialias: false, autoDensity: true, resolution: Math.min(2, window.devicePixelRatio || 1), autoStart: false, sharedTicker: false });
    this.app = app;
    // draw on demand (see flashPixi.invalidate): at most once a display frame, only after a change
    let raf = 0;
    const draw = () => { raf = 0; if (this.app && takeDirty()) this.app.render(); };
    const ask = () => { if (!raf) raf = requestAnimationFrame(draw); };
    this.offs.push(onInvalidate(ask));
    // (a safety net for a change nobody announced, such as a picture that finished loading: a quiet redraw twice a
    // second for the first 15 seconds after the view is shown, then every 3 seconds)
    // and while the frames around are still loading their pictures (which sets the free area), a view the player
    // hasn't moved yet stays centred in it
    let tick = 0;
    const t = window.setInterval(() => {
      tick++;
      if (performance.now() - this.shownAt < 15000 || tick % 6 === 0) invalidate();
      if (this.view && this.view !== 'map' && !this.moved.has(this.view)){ const a = JSON.stringify(this.area()); if (a !== this.lastArea){ this.lastArea = a; this.doCenter(); } }
    }, 500);
    this.offs.push(() => { clearInterval(t); if (raf) cancelAnimationFrame(raf); });
    invalidate(); ask();
    const canvas = app.view as HTMLCanvasElement;
    canvas.style.position = 'absolute'; canvas.style.inset = '0'; canvas.style.display = 'block';
    host.appendChild(canvas);
    this.pointer(canvas);
    app.renderer.on('resize', () => { this.clampAll(); invalidate(); const s = this.view && this.scenes.get(this.view); s?.resize?.(app.screen.width, app.screen.height); });
    this.offs.push(bus.on('cityIn', () => ui.set({ view: 'town' })));
    this.offs.push(bus.on('castleChange', () => { this.shownAt = performance.now(); }));   // the other city's pictures load
    if (this.view){ const v = this.view; this.view = null; this.show(v); }
  }
  private offs: Array<() => void> = [];
  detach(){
    for (const o of this.offs) o(); this.offs = [];
    for (const s of this.scenes.values()) s.destroy();
    this.scenes.clear(); this.holders.clear(); this.centered.clear();
    this.app?.destroy(true, { children: true }); this.app = null; this.host = null;
  }

  private scene(v: MainView): Scene | null {
    let s = this.scenes.get(v);
    if (!s && this.app){
      s = v === 'map' ? new MapScene(() => this.area()) : new CityScene(v);
      const holder = new PIXI.Container();
      holder.addChild(s.root);
      this.app.stage.addChild(holder);
      this.scenes.set(v, s); this.holders.set(v, holder);
      if (v === 'map') s.resize?.(this.app.screen.width, this.app.screen.height);
    }
    return s ?? null;
  }

  // switchToInner / switchToOutside / switchToWorldMap: the window in the middle closes, the views swap
  show(v: MainView){
    if (this.view === v && this.scenes.has(v)) return;
    const was = this.view;
    this.view = v; this.shownAt = performance.now();
    if (was) closeAll();
    if (!this.app) return;
    for (const [k, s] of this.scenes){ s.setShown(k === v); this.holders.get(k)!.visible = k === v; }
    const s = this.scene(v); if (!s) return;
    s.setShown(true); this.holders.get(v)!.visible = true;
    if (v !== 'map' && (!this.centered.has(v) || v === 'city')){ this.centered.add(v); this.moved.delete(v); this.doCenter(); }
    tips?.hideBuildingTooltips();
    invalidate();
  }
  // (dev) where a building's spot is on the page, for tests that click on it
  spot(positionId: number){
    const s = this.curScene() as any, o = this.cur(), r = this.host?.getBoundingClientRect();
    const sp = s?.spaces?.find((x: any) => x.pos === positionId); if (!sp || !o || !r) return null;
    return { x: r.left + o.x + sp.x * o.scale.x, y: r.top + o.y + sp.y * o.scale.y };
  }
  private cur(){ return this.view && this.view !== 'map' ? this.holders.get(this.view) ?? null : null; }
  private curScene(){ return this.view ? this.scenes.get(this.view) ?? null : null; }

  // UIUtil.getTopLeftPoint / getBottomRightPoint: the part of the screen the frames leave free
  area(){
    const r = this.host?.getBoundingClientRect(); const w = r?.width ?? 0, h = r?.height ?? 0;
    const q = (id: string) => { const e = document.querySelector(`[data-v="${id}"]`) as HTMLElement | null; const b = e?.getBoundingClientRect(); return b && r ? { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height } : null; };
    const tb = q('Tborder2'), rt = q('rightTopBg'), rb = q('RB');
    return {
      left: 0, top: tb ? tb.y + tb.h - 3 : 0,
      right: rt && rt.w > 0 ? rt.x : w,
      bottom: rb && rb.h > 0 ? Math.min(h, rb.y + 50) : h,
    };
  }
  private clamp(o: PIXI.Container, s: Scene){
    const a = this.area(), W = s.width * o.scale.x, H = s.height * o.scale.y;
    if (o.x >= a.left) o.x = a.left;
    if (o.y >= a.top) o.y = a.top;
    if (o.x + W <= a.right) o.x = a.right - W;
    if (o.y + H <= a.bottom) o.y = a.bottom - H;
  }
  private clampAll(){ for (const [v, o] of this.holders) if (v !== 'map') this.clamp(o, this.scenes.get(v)!); }

  // doCenter: the view's middle on the middle of the free area
  doCenter(){
    const o = this.cur(), s = this.curScene(); if (!o || !s) return;
    const a = this.area();
    o.x = Math.round((a.left + a.right) / 2 - s.width * o.scale.x / 2);
    o.y = Math.round((a.top + a.bottom) / 2 - s.height * o.scale.y / 2);
    invalidate();
  }
  // onZoomIn: 1.1x around the view's own middle, up to 1.6x
  zoomIn(){
    const o = this.cur(), s = this.curScene(); if (!o || !s) return;
    if (performance.now() - this.lastZoom < 100) return; this.lastZoom = performance.now();
    const k = Math.min(1.6, o.scale.x * 1.1), dw = s.width * k - s.width * o.scale.x, dh = s.height * k - s.height * o.scale.y;
    o.x -= dw / 2; o.y -= dh / 2; o.scale.set(k); invalidate();
  }
  // onZoomOut: 0.9x, never smaller than the free area, stepping back towards 1 until the view covers it
  zoomOut(){
    const o = this.cur(), s = this.curScene(); if (!o || !s) return;
    if (performance.now() - this.lastZoom < 100) return; this.lastZoom = performance.now();
    const a = this.area(), aw = a.right - a.left, ah = a.bottom - a.top;
    let kx = o.scale.x * 0.9, ky = kx;
    if (s.width * kx < aw) kx = aw / s.width;
    if (s.height * ky < ah) ky = ah / s.height;
    let k = Math.max(kx, ky);
    const step = Math.abs(o.scale.x - k) / 20; if (step < 1e-7) return;
    for (let i = 0; i < 20; i++, k += step){
      const W = s.width * k, H = s.height * k, x = o.x - (W - s.width * o.scale.x) / 2, y = o.y - (H - s.height * o.scale.y) / 2;
      if (!(x > a.left || x + W < a.right || y > a.top || y + H < a.bottom)){ o.x = x; o.y = y; o.scale.set(k); invalidate(); break; }
    }
  }
  // onAutoFit: fill the screen (doAutofit), or back to 1:1 (doRestore)
  onAutoFit(){
    const o = this.cur(), s = this.curScene(); if (!o || !s || !this.host) return;
    if (!this.autoFit){
      const r = this.host.getBoundingClientRect();
      const k = Math.max(r.height / s.height, r.width / s.width);
      o.scale.set(k); this.autoFit = true;
    } else { o.scale.set(1); this.autoFit = false; }
    this.doCenter(); this.clamp(o, s); invalidate();
  }

  // downHandle / moveHandle / upHandle, and BuildingSpace's click (only when the view didn't move) and roll over
  private pointer(canvas: HTMLCanvasElement){
    let down: { x: number; y: number; ox: number; oy: number; moved: boolean; id: number } | null = null;
    let hoverAt: { x: number; y: number } | null = null, raf = 0, tipTimer = 0, tipFor: unknown = null;
    const global = (e: { clientX: number; clientY: number }) => { const r = canvas.getBoundingClientRect(); return new PIXI.Point(e.clientX - r.left, e.clientY - r.top); };
    const doHover = () => {
      raf = 0;
      const s = this.curScene(); if (!s || !hoverAt) return;
      const h = s.hover(global({ clientX: hoverAt.x, clientY: hoverAt.y })) as { space?: any } | undefined;
      const sp = h?.space ?? null;
      if (sp !== tipFor){
        tipFor = sp; clearTimeout(tipTimer); tips?.hideBuildingTooltips();
        if (sp){ const at = { ...hoverAt }; tipTimer = window.setTimeout(() => { if (tipFor !== sp) return; if (sp.bean) tips?.showBuildingTooltip(sp.bean, at.x, at.y); else tips?.showSpaceTooltip(sp.pos, this.view === 'town', at.x, at.y); }, 200); }
      } else if (sp) tips?.moveBuildingTooltip(hoverAt.x + 20, hoverAt.y + 10);
    };
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const o = this.cur();
      down = { x: e.clientX, y: e.clientY, ox: o?.x ?? 0, oy: o?.y ?? 0, moved: false, id: e.pointerId };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    });
    canvas.addEventListener('pointermove', e => {
      if (down && e.pointerId === down.id){
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        const o = this.cur(), s = this.curScene();
        if (!down.moved && Math.abs(dx) + Math.abs(dy) >= 3){ down.moved = true; s?.drag?.(0, 0, 'start'); clearTimeout(tipTimer); tipFor = null; tips?.hideBuildingTooltips(); }
        if (!down.moved) return;
        if (s?.drag) s.drag(dx, dy, 'move');
        else if (o && s){ o.x = down.ox + dx; o.y = down.oy + dy; this.clamp(o, s); invalidate(); if (this.view) this.moved.add(this.view); }
        return;
      }
      hoverAt = { x: e.clientX, y: e.clientY };
      if (!raf) raf = requestAnimationFrame(doHover);
    });
    const up = (e: PointerEvent, cancel = false) => {
      if (!down || e.pointerId !== down.id) return;
      const d = down; down = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      const s = this.curScene();
      if (d.moved) s?.drag?.(e.clientX - d.x, e.clientY - d.y, 'end');
      else if (!cancel && s){ tips?.hideBuildingTooltips(); s.click(global(e)); }
    };
    canvas.addEventListener('pointerup', e => up(e));
    canvas.addEventListener('pointercancel', e => up(e, true));
    canvas.addEventListener('pointerleave', () => { hoverAt = null; tipFor = null; clearTimeout(tipTimer); tips?.hideBuildingTooltips(); this.curScene()?.hover(null); });
    // TownView / CityView.onMouseWheel -> MainFrame.onMouseWheel (the map scrolls its own way)
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const s = this.curScene() as any;
      if (this.view === 'map'){ s?.wheel?.(e); return; }
      if (e.deltaY < 0) this.zoomIn(); else this.zoomOut();
    }, { passive: false });
  }
}

export const mainFrame = new MainFrame();
