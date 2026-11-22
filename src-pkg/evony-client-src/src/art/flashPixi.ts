// Flash art on the GPU: a SWF symbol becomes a PIXI display tree the way Flash built its display list. Each shape is
// drawn once into a texture (art/vector.ts); a sprite is a container whose children are placed frame by frame from
// its timeline; nested sprites play on their own, as MovieClips did. Moving, fading and animating is then just
// transforms on the GPU, so a city full of animated buildings costs little.
import * as PIXI from 'pixi.js';
import { Library, type Matrix, type SpriteDef } from './vector';

const shapeTextures = new WeakMap<Library, Map<string, { tex: PIXI.Texture; ox: number; oy: number; canvas: HTMLCanvasElement; scale: number } | null>>();
export let RESOLUTION = Math.min(2, window.devicePixelRatio || 1);

// The stage is drawn only when something on it changed (a frame of an animation, a move, a new picture), not 60
// times a second: a city that isn't moving costs nothing. Anything that changes the stage calls invalidate().
let dirty = true;
const redrawers = new Set<() => void>();
export function invalidate(){ if (!dirty){ dirty = true; for (const f of redrawers) f(); } }
export function takeDirty(){ const d = dirty; dirty = false; return d; }
export function onInvalidate(f: () => void){ redrawers.add(f); return () => { redrawers.delete(f); }; }

function shapeTexture(lib: Library, id: number){
  let m = shapeTextures.get(lib); if (!m) shapeTextures.set(lib, m = new Map());
  const key = `${id}@${RESOLUTION}`;
  if (m.has(key)) return m.get(key)!;
  const r = lib.render(id, 0, RESOLUTION);
  const v = r ? { tex: PIXI.Texture.from(r.canvas), ox: r.ox, oy: r.oy, canvas: r.canvas, scale: RESOLUTION } : null;
  m.set(key, v);
  return v;
}

const setMatrix = (o: PIXI.Container, m: Matrix) => { o.transform.setFromMatrix(new PIXI.Matrix(m[0], m[1], m[2], m[3], m[4], m[5])); };

// A mask: a shape becomes a solid sprite (a sprite mask, clipping by its outline); a sprite mask (rare) clips by what
// its pieces cover (a stencil). The holder is placed in the display list so it moves with the symbol; Pixi doesn't
// draw an object while it's used as a mask.
interface MaskObj { char: number; holder: PIXI.Container; mask: PIXI.Container }
const maskTextures = new WeakMap<Library, Map<string, { tex: PIXI.Texture; ox: number; oy: number; scale: number } | null>>();
function makeMask(lib: Library, char: number): MaskObj {
  const d = lib.def(char);
  if (d && d.kind === 'shape'){
    let m = maskTextures.get(lib); if (!m) maskTextures.set(lib, m = new Map());
    const key = `${char}@${RESOLUTION}`;
    if (!m.has(key)){ const r = lib.renderMask(char, RESOLUTION); m.set(key, r ? { tex: PIXI.Texture.from(r.canvas), ox: r.ox, oy: r.oy, scale: RESOLUTION } : null); }
    const t = m.get(key);
    // (the holder is never drawn: Flash never showed a mask layer, even with nothing under it, and Pixi would draw
    // an unused mask; a sprite mask works from its texture and place alone)
    const holder = new PIXI.Container(); holder.renderable = false;
    if (t){ const s = new PIXI.Sprite(t.tex); s.scale.set(1 / t.scale); s.position.set(-t.ox / t.scale, -t.oy / t.scale); holder.addChild(s); return { char, holder, mask: s }; }
    // (an empty mask shows nothing, as in Flash)
    const g = new PIXI.Graphics(); holder.addChild(g); return { char, holder, mask: g };
  }
  // (a sprite used as a mask is drawn into the stencil by the mask system itself, whatever its holder says)
  const holder = new PIXI.Container(); holder.renderable = false;
  const f = new FlashSymbol(lib, char); holder.addChild(f);
  return { char, holder, mask: f };
}

// One placed symbol: a shape (a sprite with its texture) or a sprite (a container running its timeline).
export class FlashSymbol extends PIXI.Container {
  frame = 0;
  playing = true;
  // where aniInfo places the animation in its EvonyAnimation (createAnimation sets it)
  offset = { x: 0, y: 0 };
  readonly frames: number;
  private kids = new Map<number, { char: number; obj: FlashSymbol | PIXI.Sprite }>();
  private def: SpriteDef | null;
  onLastFrame: (() => void) | null = null;
  private hidden: Set<string> | null = null;
  private masks: Map<number, MaskObj> | null = null;

  constructor(readonly lib: Library, readonly char: number){
    super();
    const d = lib.def(char);
    invalidate();
    this.def = d && d.kind === 'sprite' ? d : null;
    this.frames = this.def ? this.def.frames.length : 1;
    if (!this.def){
      const t = shapeTexture(lib, char);
      if (t){ const s = new PIXI.Sprite(t.tex); s.scale.set(1 / t.scale); s.position.set(-t.ox / t.scale, -t.oy / t.scale); (s as any).__shape = t; this.addChild(s); }
    } else this.show(0);
  }
  // Show a frame of this sprite's own timeline (children keep their own frames, as nested MovieClips do).
  show(frame: number){
    if (!this.def) return;
    const f = Math.max(0, Math.min(this.frames - 1, frame));
    if (f !== this.frame || !this.kids.size) invalidate();
    this.frame = f;
    const list = this.def.frames[this.frame] ?? [];
    const seen = new Set<number>(), seenMasks = new Set<number>();
    // Masks: a placement with a clip depth isn't drawn; it clips the layers above it up to that depth (an animation
    // drawn as a strip of poses shows one pose at a time through its mask, so without it the whole strip shows)
    const masks: Array<{ until: number; obj: PIXI.Container }> = [];
    let i = 0;
    for (const pl of list){
      if (pl.clipDepth){
        seenMasks.add(pl.depth);
        let mk = this.masks?.get(pl.depth);
        if (!mk || mk.char !== pl.char){ mk?.holder.destroy({ children: true }); mk = makeMask(this.lib, pl.char); (this.masks ??= new Map()).set(pl.depth, mk); }
        setMatrix(mk.holder, pl.matrix);
        if (mk.holder.parent !== this) this.addChild(mk.holder);
        masks.push({ until: pl.clipDepth, obj: mk.mask });
        continue;
      }
      seen.add(pl.depth);
      let k = this.kids.get(pl.depth);
      if (!k || k.char !== pl.char){
        if (k) k.obj.destroy({ children: true });
        const obj = new FlashSymbol(this.lib, pl.char);
        k = { char: pl.char, obj }; this.kids.set(pl.depth, k);
      }
      setMatrix(k.obj, pl.matrix);
      if (k.obj.parent !== this || this.getChildIndex(k.obj) !== i){ this.addChildAt(k.obj, Math.min(i, this.children.length)); }
      i++;
      const m = masks.find(x => pl.depth <= x.until)?.obj ?? null;
      if (k.obj.mask !== m) k.obj.mask = m;
      if (this.hidden) k.obj.visible = !(pl.name && this.hidden.has(pl.name));
      k.obj.alpha = Math.max(0, Math.min(1, pl.cx[3] + pl.cx[7] / 255));
    }
    for (const [depth, k] of this.kids) if (!seen.has(depth)){ k.obj.destroy({ children: true }); this.kids.delete(depth); }
    if (this.masks) for (const [depth, mk] of this.masks) if (!seenMasks.has(depth)){ mk.holder.destroy({ children: true }); this.masks.delete(depth); }
  }
  // Advance this symbol and every nested sprite by one frame (Flash's enterFrame).
  step(){
    if (this.def && this.playing && this.frames > 1){
      const next = this.frame + 1;
      if (next >= this.frames){ this.onLastFrame?.(); this.show(0); } else this.show(next);
    }
    for (const k of this.kids.values()) if (k.obj instanceof FlashSymbol) k.obj.step();
    if (this.masks) for (const mk of this.masks.values()) if (mk.mask instanceof FlashSymbol) mk.mask.step();
  }
  // Set every timeline, this one and the nested ones, to a fraction of its length (EvonyAnimation.setPercentageAndStop).
  setPercent(p: number, reverse = false){
    if (this.def && this.frames > 1){ const f = Math.floor((this.frames - 1) * p); this.show(reverse ? this.frames - 1 - f : f); }
    for (const k of this.kids.values()) if (k.obj instanceof FlashSymbol) k.obj.setPercent(p, reverse);
  }
  stopAll(atFirst = true){ this.playing = false; if (this.def) this.show(atFirst ? 0 : this.frames - 1); for (const k of this.kids.values()) if (k.obj instanceof FlashSymbol) k.obj.stopAll(atFirst); }
  // EvonyAnimation.stop(): every timeline stops where it is
  pauseAll(){ this.playing = false; for (const k of this.kids.values()) if (k.obj instanceof FlashSymbol) k.obj.pauseAll(); }
  get stopped(){ return !this.playing; }
  playAll(){ this.playing = true; for (const k of this.kids.values()) if (k.obj instanceof FlashSymbol) k.obj.playAll(); }
  // Named children of the current frame ("pos0"...).
  named(name: string){ const pl = this.def?.frames[this.frame]?.find(p => p.name === name); return pl ? { x: pl.matrix[4], y: pl.matrix[5] } : null; }
  // Hide a named child (TownView hides the floor's pos markers), now and in later frames.
  hideNamed(name: string){ (this.hidden ??= new Set()).add(name); this.show(this.frame); }
  // Pixel-exact hit test against the drawn shapes (Flash's hitTestPoint with shapeFlag).
  hit(global: PIXI.IPointData): boolean {
    if (!this.visible || this.alpha <= 0.01) return false;
    for (let i = this.children.length - 1; i >= 0; i--){
      const c = this.children[i] as any;
      if (c.isMask) continue;
      if (c instanceof FlashSymbol){ if (c.children.length === 1 && (c.children[0] as any).isMask) continue; if (c.hit(global)) return true; continue; }
      const t = c.__shape; if (!t) continue;
      const p = c.toLocal(global);
      const x = Math.floor(p.x), y = Math.floor(p.y);
      if (x < 0 || y < 0 || x >= t.canvas.width || y >= t.canvas.height) continue;
      if (alphaAt(t.canvas, x, y) > 16) return true;
    }
    return false;
  }
}

const alphaCache = new WeakMap<HTMLCanvasElement, Uint8ClampedArray>();
function alphaAt(c: HTMLCanvasElement, x: number, y: number){
  let a = alphaCache.get(c);
  if (!a){ a = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data; alphaCache.set(c, a); }
  return a[(y * c.width + x) * 4 + 3];
}

// Every running animation steps at the SWF frame rate (Evony's art is 24 fps), on one ticker. A scene that isn't on
// screen pauses its own animations (MainFrame's stopPlayAll / restorePlayAll) by setting its group's paused flag.
export interface AnimGroup { paused: boolean }
const running = new Map<FlashSymbol, AnimGroup | undefined>();
let acc = 0, started = false;
export function animate(s: FlashSymbol, group?: AnimGroup){ running.set(s, group); s.once('destroyed', () => running.delete(s)); wakeAnimations(); }
export function unanimate(s: FlashSymbol){ running.delete(s); }
// The ticker stops while every animation is paused (no view with animations on screen) and starts again with the
// next one (animate, or a scene shown again: wakeAnimations), so an idle page asks for no display frames at all.
export function wakeAnimations(){
  if (!started){
    started = true;
    PIXI.Ticker.shared.add(() => {
      acc += PIXI.Ticker.shared.deltaMS;
      const step = 1000 / 24;
      if (acc < step) return;
      const n = Math.min(3, Math.floor(acc / step)); acc -= n * step;
      let any = false;
      for (let i = 0; i < n; i++) for (const [s, g] of running) if (!s.destroyed && !g?.paused){ s.step(); any = true; }
      if (!any){ acc = 0; PIXI.Ticker.shared.stop(); }
    });
  }
  if (!PIXI.Ticker.shared.started) PIXI.Ticker.shared.start();
}
