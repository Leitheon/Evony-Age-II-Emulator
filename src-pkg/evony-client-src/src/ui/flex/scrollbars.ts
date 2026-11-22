// The skin's scroll bars (ScrollBar's trackSkin, thumbUpSkin, upArrowUpSkin and downArrowUpSkin) for the page's own
// scroll bars: Chrome and Edge draw them with the pictures (::-webkit-scrollbar); Firefox only takes two colours,
// so it gets the thumb's and the track's average colours. Flex drew a horizontal scroll bar as the vertical one
// turned on its side, and so do we.
import { resolve } from './skin';
import { loadSkinInfo } from './skinart';
import type { SkinImage } from '../../art/art';

function load(url: string){ return new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; }); }
// a picture turned a quarter left (up arrow -> left arrow), with its grid turned too
async function turned(s: SkinImage): Promise<SkinImage> {
  const img = await load(s.url), c = document.createElement('canvas');
  c.width = img.height; c.height = img.width;
  const g = c.getContext('2d')!; g.translate(0, c.height); g.rotate(-Math.PI / 2); g.drawImage(img, 0, 0);
  const url = URL.createObjectURL(await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/png')));
  const grid = s.grid ? { l: s.grid.t, t: s.grid.r, r: s.grid.b, b: s.grid.l } : null;
  return { url, w: s.h, h: s.w, grid };
}
async function average(s: SkinImage){
  const img = await load(s.url), c = document.createElement('canvas'); c.width = 8; c.height = 8;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 8, 8);
  const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128){ r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
  return n ? `rgb(${Math.round(r / n)},${Math.round(gg / n)},${Math.round(b / n)})` : null;
}
const css = (s: SkinImage) => s.grid
  ? `border-style:solid;border-color:transparent;border-width:${s.grid.t}px ${s.grid.r}px ${s.grid.b}px ${s.grid.l}px;border-image:url("${s.url}") ${s.grid.t} ${s.grid.r} ${s.grid.b} ${s.grid.l} fill stretch;background:none`
  : `background:url("${s.url}") center/100% 100% no-repeat`;

let done = false;
export async function installScrollbars(){
  if (done) return; done = true;
  const d = resolve(['mx.controls.VScrollBar', 'mx.controls.scrollClasses.ScrollBar', 'mx.core.UIComponent'], undefined, undefined);
  const [track, thumb, up, down] = await Promise.all([d.trackSkin, d.thumbUpSkin ?? d.thumbSkin, d.upArrowUpSkin ?? d.upArrowSkin, d.downArrowUpSkin ?? d.downArrowSkin].map(loadSkinInfo));
  if (!track || !thumb) return;
  const [htrack, hthumb, left, right] = await Promise.all([track, thumb, up, down].map(s => s ? turned(s) : Promise.resolve(null)));
  const w = track.w || 16;
  const rules = [
    `::-webkit-scrollbar{width:${w}px;height:${w}px}`,
    `::-webkit-scrollbar-corner{background:transparent}`,
    `::-webkit-scrollbar-track:vertical{${css(track)}}`,
    `::-webkit-scrollbar-thumb:vertical{${css(thumb)};min-height:${thumb.h}px}`,
    htrack ? `::-webkit-scrollbar-track:horizontal{${css(htrack)}}` : '',
    hthumb ? `::-webkit-scrollbar-thumb:horizontal{${css(hthumb)};min-width:${hthumb.w}px}` : '',
    up ? `::-webkit-scrollbar-button:single-button:vertical:decrement{display:block;height:${up.h}px;${css(up)}}` : '',
    down ? `::-webkit-scrollbar-button:single-button:vertical:increment{display:block;height:${down.h}px;${css(down)}}` : '',
    left ? `::-webkit-scrollbar-button:single-button:horizontal:decrement{display:block;width:${left.w}px;${css(left)}}` : '',
    right ? `::-webkit-scrollbar-button:single-button:horizontal:increment{display:block;width:${right.w}px;${css(right)}}` : '',
  ];
  const [tc, kc] = await Promise.all([average(track).catch(() => null), average(thumb).catch(() => null)]);
  if (tc && kc) rules.push(`@supports not selector(::-webkit-scrollbar){*{scrollbar-color:${kc} ${tc}}}`);
  const el = document.createElement('style'); el.id = 'flex-scrollbars'; el.textContent = rules.filter(Boolean).join('\n');
  document.head.appendChild(el);
}
