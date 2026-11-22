// The Flex controls the client's layouts use, as React: Label, Text, Button, TextInput, DataGrid, ToggleButtonBar...
// Each keeps its state (text, selectedIndex) in the view's component state, where the window's code reads it, as
// the AS code read numInput.text or buttonBar.selectedIndex.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { LNode } from './layouts';
import { loadLayout } from './layouts';
import type { FlexEvent } from './FlexView';
import { FlexView } from './FlexView';
import { msg } from '../../data/client';
import { hex, resolve, classDecl, INHERIT, type Decl } from './skin';
import { Img } from './Img';
import { skinUrl, skinInfo, skinCss } from './skinart';
import type { SkinImage } from '../../art/art';
import { SkinFill } from './SkinFill';
import { embeddedFamilies } from '../../art/fonts';
import { UIUtil } from './expr';

export interface WProps {
  n: LNode; props: Record<string, any>; decl: Decl; style: CSSProperties; title?: string; handlers: Record<string, any>;
  fire: (type: string, e?: Partial<FlexEvent>) => void; ctx: any;
}
const num = (v: any) => { if (v === undefined || v === null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; };
const text = (v: any) => (v === undefined || v === null ? '' : typeof v === 'object' && v.$lang !== undefined ? msg(v.$lang) : String(v));
const setComp = (w: WProps, patch: Record<string, any>) => { if (w.n.id) w.ctx.api.set(w.n.id, patch); };

// Flash's htmlText: a small HTML subset (FONT, B, U, I, A, BR, P). FONT's SIZE is in pixels in Flash, so it
// becomes a CSS font size; event: links become data-event attributes the view's code can catch.
export function flashHtml(s: string){
  return s
    .replace(/<font\b([^>]*)>/gi, (m, a: string) => {
      const css: string[] = []; let rest = a;
      rest = rest.replace(/\bsize\s*=\s*['"]?\s*(\d+)\s*['"]?/i, (_x, n) => { css.push(`font-size:${n}px`); return ''; });
      rest = rest.replace(/\bface\s*=\s*['"]([^'"]*)['"]/i, (_x, f) => { css.push(`font-family:${f}`); return ''; });
      return css.length ? `<font${rest} style="${css.join(';')}">` : m;
    })
    .replace(/<a\s+href=['"]event:([^'"]*)['"]/gi, '<a href="#" data-event="$1"')
    .replace(/<textformat\b[^>]*>|<\/textformat>/gi, '');
}
const html = (s: string) => ({ __html: flashHtml(s) });

function Label(w: WProps){
  const { props, style, title, handlers } = w;
  const t = props.htmlText !== undefined ? null : text(props.text);
  // (Flex's text fields keep a 2-pixel gutter round the text, and a Label measures 5 wider and 4 taller than it)
  const s: CSSProperties = { whiteSpace: 'nowrap', overflow: props.truncateToFit === false ? 'visible' : 'hidden', textOverflow: props.truncateToFit === false ? undefined : 'ellipsis', lineHeight: 'normal', cursor: props.buttonMode ? 'pointer' : undefined, padding: '2px 3px 2px 2px', boxSizing: 'border-box', ...style };
  if (props.selectable) s.userSelect = 'text';
  if (props.htmlText !== undefined) return <div data-v={w.n.id} title={title} style={s} {...handlers} dangerouslySetInnerHTML={html(String(props.htmlText))} />;
  return <div data-v={w.n.id} title={title} style={s} {...handlers}>{t}</div>;
}
function Text(w: WProps){
  const { props, style, title, handlers } = w;
  const s: CSSProperties = { whiteSpace: 'pre-wrap', wordWrap: 'break-word', overflow: 'hidden', padding: 2, boxSizing: 'border-box', ...style };
  if (props.htmlText !== undefined) return <div data-v={w.n.id} title={title} style={s} {...handlers} dangerouslySetInnerHTML={html(String(props.htmlText))} />;
  return <div data-v={w.n.id} title={title} style={s} {...handlers}>{text(props.text)}</div>;
}

// Buttons: the skin's up/over/down/disabled images when the skin has them (and a selected set for toggles), else a
// gold gradient.
function Button(w: WProps){
  const { props, decl, style, title, fire } = w;
  const [hover, setHover] = useState(false), [down, setDown] = useState(false);
  const enabled = props.enabled !== false;
  const selected = !!props.selected;
  const state = !enabled ? 'disabled' : down ? 'down' : hover ? 'over' : 'up';
  const skinKey = (selected ? 'selected' + state[0].toUpperCase() + state.slice(1) : state) + 'Skin';
  // (all the state pictures are asked for at once; until the one for this state has arrived the up picture stands
  // in, so the button never shrinks to nothing under the mouse between mousedown and mouseup and loses its click)
  const upImg = skinInfo(decl[selected ? 'selectedUpSkin' : 'upSkin'] ?? decl.upSkin ?? decl.skin);
  for (const k of ['overSkin', 'downSkin', 'disabledSkin']) skinInfo(decl[selected ? 'selected' + k[0].toUpperCase() + k.slice(1) : k]);
  const img = skinInfo(decl[skinKey] ?? decl[state + 'Skin'] ?? decl.skin) ?? upImg;
  const fill = Array.isArray(decl.fillColors) ? decl.fillColors : null;
  const s: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', cursor: enabled ? 'pointer' : 'default', userSelect: 'none', whiteSpace: 'nowrap',
    // the label sits between paddingLeft and paddingRight (10 each by default) and is cut short when it doesn't fit;
    // the skin is drawn as a layer under it, so its edges don't take any of that room (as in Flex)
    padding: `0 ${num(decl.paddingRight) ?? 10}px 0 ${num(decl.paddingLeft) ?? 10}px`, position: 'relative',
    ...(img ? {}
      : { background: fill ? `linear-gradient(${hex(fill[down ? 1 : 0])}, ${hex(fill[down ? 0 : 1])})` : '#d4a040', border: `1px solid ${hex(decl.borderColor ?? 0x7a4a10)}`, borderRadius: num(decl.cornerRadius) ?? 3, filter: hover && enabled ? 'brightness(1.12)' : undefined }),
    minHeight: img ? undefined : 22, opacity: enabled || img ? 1 : 0.55, color: !enabled && decl.disabledColor !== undefined ? hex(decl.disabledColor) : undefined, ...style,
  };
  // Flash drew text in a device font (one the client doesn't embed) at full strength whatever the alpha: a button
  // made see-through (the hero window's set menu: alpha 0 until the mouse is over it) still shows its label.
  const fade = typeof style.opacity === 'number' && style.opacity < 1 && !embeddedFamilies.has(String(decl.fontFamily ?? '').split(',')[0].trim()) ? style.opacity : undefined;
  if (fade !== undefined){
    s.opacity = enabled || img ? 1 : 0.55;
    // (a button drawn without a skin picture: its own background and border fade, its label doesn't)
    if (!img){ s.background = 'transparent'; s.border = '1px solid transparent'; }
  }
  // a skinned button with no size of its own is as big as its picture (Flex measured the skin)
  if (img && style.width === undefined && s.flexGrow === undefined) s.minWidth = img.w;
  if (img && style.height === undefined) s.minHeight = img.h;
  if (!img && decl.$fallbackButton === 'close'){ Object.assign(s, { width: 22, height: 22, padding: 0, fontWeight: 'bold' }); }
  const label = props.label !== undefined ? text(props.label) : decl.$fallbackButton === 'close' ? '✕' : '';
  const icon = props.icon ?? decl.icon;
  return (
    <div data-v={w.n.id} role="button" title={title} style={s}
      onMouseEnter={() => { setHover(true); if (w.n.events?.mouseOver) fire('mouseOver'); }} onMouseLeave={() => { setHover(false); setDown(false); if (w.n.events?.mouseOut) fire('mouseOut'); }}
      onMouseDown={e => { setDown(true); if (w.n.events?.mouseDown) fire('mouseDown', { native: e }); }} onMouseUp={e => { setDown(false); if (w.n.events?.mouseUp) fire('mouseUp', { native: e }); }}
      onDoubleClick={w.handlers?.onDoubleClick}
      onClick={e => { e.stopPropagation(); if (!enabled) return; if (props.toggle) setComp(w, { selected: !selected }); fire('click', { native: e }); }}>
      {img && <SkinLayer img={img} opacity={fade} />}
      {icon && <Img source={icon} style={{ marginRight: label ? 4 : 0, flex: 'none', position: 'relative', opacity: fade }} />}
      {label !== '' && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, maxWidth: '100%', position: 'relative' }}>{label}</span>}
    </div>
  );
}
// A control's skin picture filling it, under its label (9-slice when the picture has a grid)
function SkinLayer({ img, opacity }: { img: SkinImage; opacity?: number }){ return <SkinFill img={img} style={opacity !== undefined ? { opacity } : undefined} />; }
function LinkButton(w: WProps){
  const { props, style, title, fire } = w;
  return <span data-v={w.n.id} title={title} style={{ cursor: 'pointer', textDecoration: 'underline', ...style }} onClick={e => { e.stopPropagation(); if (props.enabled !== false) fire('click', { native: e }); }}>{text(props.label)}</span>;
}
function CheckBox(w: WProps){
  const { props, decl, style, title, fire } = w;
  const radio = w.n.type.endsWith('RadioButton');
  const [hover, setHover] = useState(false);
  // the skin's box pictures (upIcon, selectedUpIcon...), else the browser's own box
  const on = !!props.selected, st = props.enabled === false ? 'Disabled' : hover ? 'Over' : 'Up';
  const icon = skinInfo(decl[(on ? 'selected' + st : st.toLowerCase()) + 'Icon'] ?? decl[on ? 'selectedUpIcon' : 'upIcon']);
  return (
    <label data-v={w.n.id} title={title} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', whiteSpace: 'nowrap', ...style }} onClick={e => e.stopPropagation()}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      {icon && <span style={{ display: 'inline-block', width: icon.w, height: icon.h, backgroundImage: `url("${icon.url}")`, flex: 'none' }} />}
      <input type={radio ? 'radio' : 'checkbox'} name={props.groupName} checked={!!props.selected} disabled={props.enabled === false}
        style={icon ? { position: 'absolute', opacity: 0, width: 0, height: 0, margin: 0 } : undefined}
        onChange={e => {
          if (radio && props.groupName){
            const others = new Set<string>();
            for (const [id, c] of Object.entries(w.ctx.comp as Record<string, any>)) if (c.groupName === props.groupName) others.add(id);
            const walk = (x: any) => { if (!x) return; if (x.id && x.props?.groupName === props.groupName) others.add(x.id); x.children?.forEach(walk); };
            walk(w.ctx.layout.root);
            for (const id of others) if (id !== w.n.id) w.ctx.api.set(id, { selected: false, groupName: props.groupName });
          }
          setComp(w, { selected: e.target.checked, groupName: props.groupName }); fire('change', { value: e.target.checked }); fire('click', { value: e.target.checked });
        }} />
      {text(props.label)}
    </label>
  );
}
function TextInput(w: WProps){
  const { props, decl, style, title, fire } = w;
  const area = w.n.type.endsWith('TextArea');
  const [local, setLocal] = useState('');
  const value = w.n.id ? text(props.text) : local;
  const s: CSSProperties = { boxSizing: 'border-box', font: 'inherit', color: hex(decl.color ?? 0xffffff), background: decl.backgroundAlpha === 0 ? 'transparent' : hex(decl.backgroundColor ?? 0x1c130b, num(decl.backgroundAlpha) ?? 1),
    border: decl.borderStyle === 'none' ? 'none' : `1px solid ${hex(decl.borderColor ?? 0x8a6a3a)}`, padding: '2px 4px', outline: 'none', resize: 'none', ...style };
  if (!area && style.height === undefined) s.height = 22;
  // a skinned field (the skin's borderSkin, 9-slice) with the padding its style gives
  const bskin = skinInfo(decl.borderSkin);
  if (bskin){
    // (the skin is drawn as a layer under the field, see `wrap` below; the text keeps Flex's padding)
    Object.assign(s, { background: 'transparent', border: 'none' });
    s.padding = `${num(decl.paddingTop) ?? 2}px ${num(decl.paddingRight) ?? 4}px ${num(decl.paddingBottom) ?? 2}px ${num(decl.paddingLeft) ?? 4}px`;
  }
  // a background picture (the chat box's parchment: ChatText's backgroundImage, stretched with backgroundSize 100%)
  const bimg = decl.backgroundImage ? skinInfo(typeof decl.backgroundImage === 'string' ? { $skin: decl.backgroundImage } : decl.backgroundImage) : null;
  if (bimg){ s.backgroundImage = `url("${bimg.url}")`; s.backgroundSize = decl.backgroundSize === '100%' ? '100% 100%' : 'auto'; s.backgroundRepeat = 'no-repeat'; s.backgroundPosition = 'center'; }
  const onChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    let v = e.target.value;
    if (props.restrict){ try { const re = new RegExp(`[^${String(props.restrict).replace(/\\\\/g, '\\')}]`, 'g'); v = v.replace(re, ''); } catch {} }
    if (props.maxChars) v = v.slice(0, Number(props.maxChars));
    if (w.n.id) setComp(w, { text: v }); else setLocal(v);
    fire('change', { value: v });
  };
  const common = { 'data-v': w.n.id, title, style: s, value, disabled: props.enabled === false, readOnly: props.editable === false, onChange,
    onMouseEnter: w.handlers?.onMouseEnter, onMouseLeave: w.handlers?.onMouseLeave, onFocus: () => fire('focusIn'), onBlur: () => fire('focusOut'),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !area) fire('enter', { value }); }, onClick: (e: React.MouseEvent) => e.stopPropagation() };
  // a skinned field: the skin in a box placed where the field goes, the field filling it
  const wrap = (el: React.ReactElement) => {
    if (!bskin) return el;
    const { position, left, right, top, bottom, width, height, transform, flexGrow, flexShrink, flexBasis, minWidth, minHeight, maxWidth, maxHeight, margin, visibility, alignSelf } = s as any;
    const outer: CSSProperties = { position: position ?? 'relative', left, right, top, bottom, width, height: height ?? 22, transform, flexGrow, flexShrink, flexBasis, minWidth, minHeight, maxWidth, maxHeight, margin, visibility, alignSelf, display: 'inline-block', boxSizing: 'border-box' };
    const fill = width !== undefined || (left !== undefined && right !== undefined) || flexGrow !== undefined;
    return <div style={outer}><SkinFill img={bskin} />{React.cloneElement(el, { style: { ...el.props.style, position: 'relative', left: 0, top: 0, right: undefined, bottom: undefined, transform: undefined, margin: 0,
      width: fill ? '100%' : undefined, height: '100%', minWidth: undefined, maxWidth: undefined, flexGrow: undefined, display: 'block' } })}</div>;
  };
  if (area){
    if (props.htmlText !== undefined) return wrap(<div data-v={w.n.id} title={title} style={{ ...s, overflow: 'auto', whiteSpace: 'pre-wrap' }} dangerouslySetInnerHTML={html(String(props.htmlText))} />);
    return wrap(<textarea {...common} />);
  }
  return wrap(<input {...common} type={props.displayAsPassword ? 'password' : 'text'} />);
}
// ComboBox: the skin's pictures for the closed box (skin / overSkin / downSkin: a white field with the gold arrow at
// the right, arrowButtonWidth wide), the chosen item's label in it, and on a click a list of the items below it
// (dropdownStyleName's colours: the row under the mouse rollOverColor, the chosen one selectionColor).
function ComboBox(w: WProps){
  const { props, decl, style, title, fire } = w;
  const list: any[] = Array.isArray(props.dataProvider) ? props.dataProvider : [];
  const label = (x: any) => (x == null ? '' : typeof x === 'object' ? text(x[props.labelField ?? 'label'] ?? x.name ?? x.data) : String(x));
  const sel = num(props.selectedIndex) ?? 0;
  const enabled = props.enabled !== false;
  const [open, setOpen] = useState(false), [hover, setHover] = useState(false), [over, setOver] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('mousedown', close, true);
    return () => window.removeEventListener('mousedown', close, true);
  }, [open]);
  const up = skinInfo(decl.upSkin ?? decl.skin);
  const img = (open ? skinInfo(decl.downSkin) : hover ? skinInfo(decl.overSkin) : null) ?? up;
  for (const k of ['overSkin', 'downSkin']) skinInfo(decl[k]);
  const dd = { ...decl, ...classDecl(decl.dropdownStyleName) };
  // ComboBox.measure: the height of a line of its text + 6 + its border (HaloBorder: 2 a side for "inset", the
  // thickness for "solid"), at least 22, + paddingTop + paddingBottom; the skin picture (31 high) is stretched to
  // that, not the other way round. A 12-pixel font: 15 + 6 + 4 = 25.
  const fsz = num(decl.fontSize) ?? 12, bs = String(decl.borderStyle ?? 'inset');
  const bm = ['inset', 'outset', 'dropdown', 'comboNonEdit'].includes(bs) ? 2 : bs === 'solid' ? num(decl.borderThickness) ?? 1 : bs === 'alert' ? 3 : bs === 'menuBorder' ? 1 : 0;
  const h = num(style.height) ?? Math.max(Math.ceil(fsz * 1.215) + 6 + 2 * bm, 22) + (num(decl.paddingTop) ?? 0) + (num(decl.paddingBottom) ?? 0), aw = num(decl.arrowButtonWidth) ?? 22;
  const pick = (i: number) => { setOpen(false); if (i !== sel){ setComp(w, { selectedIndex: i, selectedItem: list[i] }); fire('change', { index: i, item: list[i] }); } };
  const ta = decl.textAlign === 'center' ? 'center' : decl.textAlign === 'right' ? 'right' : 'left';
  return (
    <div ref={box} data-v={w.n.id} title={title} style={{ position: 'relative', boxSizing: 'border-box', height: h, minWidth: img ? undefined : 60, cursor: enabled ? 'pointer' : 'default', userSelect: 'none', opacity: enabled ? 1 : 0.6, ...style }}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onClick={e => { e.stopPropagation(); if (enabled) setOpen(o => !o); }}>
      {img ? <SkinLayer img={img} /> : <span style={{ position: 'absolute', inset: 0, background: '#fff', border: `1px solid ${hex(decl.borderColor ?? 0x002647)}`, borderRadius: 3 }} />}
      <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, right: aw, display: 'flex', alignItems: 'center', justifyContent: ta === 'center' ? 'center' : ta === 'right' ? 'flex-end' : 'flex-start',
        padding: `0 ${num(decl.paddingRight) ?? 5}px 0 ${num(decl.paddingLeft) ?? 5}px`, overflow: 'hidden', whiteSpace: 'nowrap', color: hex(decl.color ?? 0x0b333c) }}>{label(list[sel])}</span>
      {open && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: h, zIndex: 1000, maxHeight: 22 * Math.min(list.length, num(props.rowCount) ?? 5) + 2, overflowY: 'auto', boxSizing: 'border-box',
          background: hex(dd.backgroundColor ?? 0xffffff), border: `1px solid ${hex(dd.borderColor ?? 0x002647)}`, color: hex(dd.color ?? decl.color ?? 0x0b333c), textAlign: ta, boxShadow: '2px 2px 4px rgba(0,0,0,.4)' }}
          onMouseLeave={() => setOver(-1)}>
          {list.map((x, i) => (
            <div key={i} onMouseEnter={() => setOver(i)} onClick={e => { e.stopPropagation(); pick(i); }}
              style={{ height: 22, lineHeight: '22px', padding: '0 5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                background: i === over ? hex(dd.rollOverColor ?? 0xb2e1ff) : i === sel ? hex(dd.selectionColor ?? 0x7fceff) : undefined }}>{label(x)}</div>
          ))}
        </div>
      )}
    </div>
  );
}
function Image(w: WProps){
  const { props, decl, style, title, handlers } = w;
  const s: CSSProperties = { ...style };
  const hasW = style.width !== undefined || style.flexGrow !== undefined || (style.left !== undefined && style.right !== undefined);
  const hasH = style.height !== undefined || (style.top !== undefined && style.bottom !== undefined);
  const keep = props.maintainAspectRatio !== false && props.scaleContent !== false;
  // With only its width set (or only its height), a Flex Image keeps the picture's own height (width) and scales it
  // evenly to fit, so never past its own size: the divider lines (images/Controls/tab/line.png, 183 x 1, at
  // percentWidth 100) stay 183 long, at the left (horizontalAlign "left", Flex's default).
  const one = keep && hasW !== hasH;
  const align = decl.horizontalAlign === 'center' ? 'center' : decl.horizontalAlign === 'right' ? 'flex-end' : 'flex-start';
  return <div data-v={w.n.id} title={title} style={{ ...s, lineHeight: 0, ...(one ? { display: 'flex', justifyContent: align, alignItems: 'flex-start' } : null) }} {...handlers}>
    <Img source={props.source} style={num(props.imgWidth) !== undefined
      // EvonyImage.imgWidth: the picture stretched to that width (progress bars)
      ? { width: num(props.imgWidth), height: style.height !== undefined ? '100%' : undefined, objectFit: 'fill' }
      : one ? (hasW ? { maxWidth: '100%', height: 'auto' } : { maxHeight: '100%', width: 'auto' })
      // (a picture with scaleContent false and no size of its own, like the chat's background, stays at its own size)
      : style.width !== undefined || style.height !== undefined ? { width: '100%', height: '100%', objectFit: props.maintainAspectRatio === false ? 'fill' : props.scaleContent === false ? 'none' : 'contain' } : undefined} />
  </div>;
}
function Spacer(w: WProps){ return <div style={w.style} />; }
// Flex's HRule / VRule: strokeWidth thick (here 1 when no style sets it), strokeColor; past 1 the last pixel is
// shadowColor. (They stood at 80% of strokeColor before; WarReport.swf's 1px #FACE93 rules showed the difference.)
function rule(w: WProps, across: 'Top' | 'Left'){
  const sw = Math.max(1, Number(w.decl.strokeWidth ?? 1) || 1), stroke = hex(w.decl.strokeColor ?? 0x8a6a3a), shadow = hex(w.decl.shadowColor ?? w.decl.strokeColor ?? 0x8a6a3a);
  const line = sw === 1 ? { [`border${across}`]: `1px solid ${stroke}` } : { [`border${across}`]: `${sw - 1}px solid ${stroke}`, [`border${across === 'Top' ? 'Bottom' : 'Right'}`]: `1px solid ${shadow}` };
  return across === 'Top' ? { height: 0, ...line, ...w.style, minHeight: 0 } : { width: 0, ...line, ...w.style };
}
function HRule(w: WProps){ return <div style={rule(w, 'Top')} />; }
function VRule(w: WProps){ return <div style={rule(w, 'Left')} />; }
function FormHeading(w: WProps){ return <div style={{ fontWeight: 'bold', ...w.style }}>{text(w.props.label)}</div>; }

function ProgressBar(w: WProps){
  const { props, decl, style } = w;
  const v = num(props.value) ?? 0, max = num(props.maximum) ?? 100, min = num(props.minimum) ?? 0;
  const pct = Math.max(0, Math.min(100, ((v - min) / (max - min || 1)) * 100));
  return (
    <div data-v={w.n.id} style={{ position: 'relative', height: 12, background: '#222', border: '1px solid #000', ...style }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, background: hex(decl.barColor ?? 0x6fbf3a) }} />
      {props.label !== undefined && <div style={{ position: 'absolute', inset: 0, textAlign: 'center', fontSize: 10, lineHeight: '12px' }}>{text(props.label)}</div>}
    </div>
  );
}
function HSlider(w: WProps){
  const { props, style, fire } = w;
  return <input data-v={w.n.id} type="range" min={num(props.minimum) ?? 0} max={num(props.maximum) ?? 10} step={num(props.snapInterval) ?? 1} value={num(props.value) ?? 0} style={style}
    onClick={e => e.stopPropagation()}
    onChange={e => { const v = Number(e.target.value); setComp(w, { value: v }); fire('change', { value: v }); }} />;
}
function NumericStepper(w: WProps){
  const { props, style, fire } = w;
  return <input data-v={w.n.id} type="number" min={num(props.minimum) ?? 0} max={num(props.maximum) ?? 10} step={num(props.stepSize) ?? 1} value={num(props.value) ?? 0} style={{ width: 60, ...style }}
    onClick={e => e.stopPropagation()}
    onChange={e => { const v = Number(e.target.value); setComp(w, { value: v }); fire('change', { value: v }); }} />;
}

// ToggleButtonBar / TabBar / ButtonBar: one button per dataProvider entry, each a Button styled by the bar's
// firstButtonStyleName / buttonStyleName / lastButtonStyleName (a TabBar's tab... names), so it wears the skin's
// pictures for its state (up, over, down, and selectedUp... for the chosen one) and the bar's text styles; the chosen
// button's label also takes selectedButtonTextStyleName. Buttons share the bar's width when it has one.
function ButtonBar(w: WProps){
  const { props, decl, style, fire, n } = w;
  const list: any[] = Array.isArray(props.dataProvider) ? props.dataProvider : [];
  const toggle = !n.type.endsWith('.ButtonBar');
  const sel = num(props.selectedIndex) ?? (toggle ? 0 : -1);
  const vertical = props.direction === 'vertical';
  const gap = num(vertical ? decl.verticalGap : decl.horizontalGap) ?? 0;
  const label = (x: any) => (x == null ? '' : typeof x === 'object' ? text(x.label ?? x.name) : String(x));
  const fill = (vertical ? style.height : style.width) !== undefined || style.flexGrow !== undefined;
  return (
    <div data-v={n.id} style={{ display: 'flex', flexDirection: vertical ? 'column' : 'row', gap, ...style }}>
      {list.map((x, i) => (
        <BarButton key={i} bar={decl} index={i} count={list.length} tab={n.type.endsWith('TabBar')} selected={toggle && i === sel} fill={fill} vertical={vertical} room={num(props.$labelRoom)}
          label={label(x)} icon={typeof x === 'object' ? x?.icon : undefined} title={typeof x === 'object' ? x?.toolTip : undefined} enabled={props.enabled !== false}
          height={num(style.height)} onClick={() => { if (toggle) setComp(w, { selectedIndex: i }); fire('itemClick', { index: i, item: x }); fire('change', { index: i, item: x }); }} />
      ))}
    </div>
  );
}

// One button of a button bar (also used by views that draw their own bar, like the city panel's icon tabs).
// room: a bar whose buttons are never narrower than their label plus this much (the rest sharing what's left
// equally, as Flex's Box shares out space above each child's minimum): set by a view whose live bar looks so.
export function BarButton({ bar, index, count, tab = false, selected, fill = true, vertical = false, label, icon, title, enabled = true, height, room, onClick }: {
  bar: Decl; index: number; count: number; tab?: boolean; selected: boolean; fill?: boolean; vertical?: boolean; label?: string; icon?: unknown; title?: string;
  enabled?: boolean; height?: number; room?: number; onClick: () => void;
}){
  const [hover, setHover] = useState(false), [down, setDown] = useState(false);
  const p = tab ? 'Tab' : 'Button';
  const styleName = index === 0 ? bar[`first${p}StyleName`] ?? bar[`${p.toLowerCase()}StyleName`] : index === count - 1 ? bar[`last${p}StyleName`] ?? bar[`${p.toLowerCase()}StyleName`] : bar[`${p.toLowerCase()}StyleName`];
  const inherit: Decl = {}; for (const k of INHERIT) if (bar[k] !== undefined) inherit[k] = bar[k];
  const d = resolve(['mx.controls.Button', 'mx.core.UIComponent'], styleName, undefined, inherit);
  const textD: Decl = selected ? classDecl(bar[`selected${p}TextStyleName`]) : {};
  const state = !enabled ? 'disabled' : down ? 'down' : hover ? 'over' : 'up';
  const key = (selected ? 'selected' + state[0].toUpperCase() + state.slice(1) : state) + 'Skin';
  const up = skinInfo(d[selected ? 'selectedUpSkin' : 'upSkin'] ?? d.upSkin ?? d.skin);
  const img = skinInfo(d[key] ?? d[state + 'Skin']) ?? up;
  const bw = num(bar[vertical ? 'buttonHeight' : 'buttonWidth']), bh = num(bar[vertical ? 'buttonWidth' : 'buttonHeight']);
  const color = textD.color ?? d.color;
  const s: CSSProperties = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, boxSizing: 'border-box', whiteSpace: 'nowrap', overflow: 'hidden',
    cursor: enabled ? 'pointer' : 'default', userSelect: 'none', minWidth: 0, flex: bw === undefined && fill ? '1 1 0px' : 'none',
    [vertical ? 'height' : 'width']: bw, height: vertical ? undefined : bh ?? height ?? img?.h ?? 24,
    padding: room !== undefined ? `0 ${room / 2}px` : `0 ${num(d.paddingRight) ?? 10}px 0 ${num(d.paddingLeft) ?? 10}px`, position: 'relative',
    ...(room !== undefined && !vertical ? { minWidth: 'max-content' } : null),
    ...(img ? {} : { background: selected ? 'linear-gradient(#f6c35a,#c9811e)' : 'linear-gradient(#ffd75a,#e8a020)', border: '1px solid #a8741e', borderRadius: '4px 4px 0 0' }),
    color: color !== undefined ? hex(color) : undefined, fontFamily: d.fontFamily ? `${textD.fontFamily ?? d.fontFamily}, Tahoma, Arial, sans-serif` : undefined,
    fontSize: num(textD.fontSize ?? d.fontSize), fontWeight: (textD.fontWeight ?? d.fontWeight) === 'bold' ? 'bold' : 'normal', opacity: enabled ? 1 : 0.6,
  };
  for (const k of ['overSkin', 'downSkin', 'selectedUpSkin', 'selectedOverSkin']) skinInfo(d[k]);
  return (
    <div role="tab" aria-selected={selected} title={title} style={s}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => { setHover(false); setDown(false); }}
      onMouseDown={() => setDown(true)} onMouseUp={() => setDown(false)}
      onClick={e => { e.stopPropagation(); if (enabled) onClick(); }}>
      {img && <SkinLayer img={img} />}
      {icon ? <Img source={icon} style={{ flex: 'none', position: 'relative' }} /> : null}
      {label ? <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', position: 'relative' }}>{label}</span> : null}
    </div>
  );
}

// DataGrid and the lists: rows from dataProvider, each cell from its column's item renderer (one of the client's own
// views, drawn from its layout with `data` set to the row) or the row's dataField. Long lists draw only what shows.
function DataGrid(w: WProps){
  const { props, decl, style, fire, n } = w;
  const rows: any[] = Array.isArray(props.dataProvider) ? props.dataProvider : [];
  // (a column's `visible`, bound or set in code, hides it)
  const cols: any[] = (Array.isArray(props.columns) ? props.columns : []).map((c: any) => ({ ...c, ...(c.$id ? w.ctx.bound.get(c.$id) : undefined), ...(c.$id ? w.ctx.comp[c.$id] : undefined) }))
    .filter((c: any) => c.visible !== false && c.visible !== 'false');
  const pt = num(decl.paddingTop) ?? 2, pb = num(decl.paddingBottom) ?? 2;
  // DataGrid.calculateRowHeight: an item renderer's own height, else a line of text, plus paddingTop and paddingBottom
  const renderers = cols.map(c => c.itemRenderer?.$renderer).filter(Boolean) as string[];
  const rendererH = useRendererHeight(renderers);
  const fs = num(decl.fontSize) ?? 12;
  // (variableRowHeight: each row is as tall as its renderer measures, plus the padding, whatever rowHeight says)
  const variable = props.variableRowHeight === true || props.variableRowHeight === 'true';
  const rh = (variable && rendererH !== undefined ? rendererH + pt + pb : undefined) ?? num(props.rowHeight) ?? Math.max(Math.ceil(fs * 1.25) + 4, rendererH ?? 0) + pt + pb;
  const hh = props.showHeaders === false ? 0 : num(props.headerHeight) ?? Math.ceil(fs * 1.25) + 4 + pt + pb;
  const sel = num(props.selectedIndex) ?? -1;
  const [over, setOver] = useState(-1);
  const body = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState(0), [height, setHeight] = useState(400);
  // Sorting (Flex: a click on a column's header sorts the rows by it, ascending then descending; sortableColumns and a
  // column's sortable turn it off). The rows keep their own indexes (selection, events): only the order shown changes.
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const sortable = props.sortableColumns !== false && props.sortableColumns !== 'false';
  const colKey = (c: any, i: number) => String(c.$id ?? c.dataField ?? i);
  const order = useMemo(() => {
    const idx = rows.map((_, i) => i);
    const ci = sort ? cols.findIndex((c, i) => colKey(c, i) === sort.key) : -1;
    if (ci < 0) return idx;
    const c = cols[ci], value = (row: any) => {
      if (c.dataField) return row?.[c.dataField];
      const lf = c.labelFunction?.$ref, fn = lf ? (String(lf).startsWith('UIUtil.') ? (UIUtil as any)[String(lf).slice(7)] : w.ctx.vars?.[String(lf)] ?? w.ctx.ctrl?.on?.[String(lf)]) : null;
      return typeof fn === 'function' ? fn(row, c) : row;
    };
    const vals = rows.map(value);
    const cmp = (a: any, b: any) => {
      const x = Number(a), y = Number(b);
      if (a !== '' && b !== '' && a != null && b != null && Number.isFinite(x) && Number.isFinite(y)) return x - y;
      return String(a ?? '').localeCompare(String(b ?? ''), undefined, { sensitivity: 'base', numeric: true });
    };
    idx.sort((i, j) => cmp(vals[i], vals[j]) * (sort!.desc ? -1 : 1) || i - j);
    return idx;
  }, [rows, cols, sort]);
  const clickHeader = (c: any, i: number) => {
    if (!sortable || c.sortable === false || c.sortable === 'false') return;
    const key = colKey(c, i);
    setSort(sv => (sv && sv.key === key ? { key, desc: !sv.desc } : { key, desc: false }));
  };
  // (how many rows to draw follows the list's height, which a window may change after it opens: the hero window's
  // list grows to 11 rows)
  const [gridW, setGridW] = useState(0);
  useEffect(() => {
    const el = body.current; if (!el) return;
    const f = () => { setHeight(el.clientHeight || 400); setGridW(el.clientWidth); }; f();
    const ro = new ResizeObserver(f); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const first = Math.max(0, Math.floor(scroll / rh) - 4), last = Math.min(rows.length, Math.ceil((scroll + height) / rh) + 4);
  const widthOf = (c: any) => (num(c.width) !== undefined ? num(c.width) : undefined);
  const alt: number[] = Array.isArray(decl.alternatingItemColors) ? decl.alternatingItemColors : [0xf7f7f7, 0xffffff];
  // the header: the skin's headerBackgroundSkin picture (else Flex's headerColors gradient), its separator picture
  // between columns, and the text style headerStyleName names
  const hbg = skinInfo(decl.headerBackgroundSkin), hsep = skinInfo(decl.headerSeparatorSkin);
  const headerBg: CSSProperties = hbg ? { backgroundImage: `url("${hbg.url}")`, backgroundSize: '100% 100%' }
    : { background: Array.isArray(decl.headerColors) ? `linear-gradient(${hex(decl.headerColors[0])}, ${hex(decl.headerColors[1])})` : '#e6e6e6' };
  const hd = { ...decl, ...classDecl(decl.headerStyleName) };
  const align = (a: unknown) => (a === 'center' ? 'center' : a === 'right' ? 'flex-end' : 'flex-start');
  const vline = decl.verticalGridLines !== false && decl.verticalGridLines !== 'false' ? `1px solid ${hex(decl.verticalGridLineColor ?? 0x666666)}` : undefined;
  const cell = (c: any, row: any, i: number): ReactNode => {
    const r = c.itemRenderer?.$renderer;
    if (r) return <FlexView type={r} vars={{ data: row, listData: { rowIndex: i, label: row?.[c.dataField] }, outerDocument: w.ctx.vars, parentDocument: w.ctx.vars }} params={{ data: row }} style={{ position: 'relative', width: '100%', height: '100%' }} />;
    // labelFunction(item, column): the window's own method (from its code's vars or handlers) or UIUtil's
    const lf = c.labelFunction?.$ref;
    if (lf){
      const name = String(lf), fn = name.startsWith('UIUtil.') ? (UIUtil as any)[name.slice(7)] : w.ctx.vars?.[name] ?? w.ctx.ctrl?.on?.[name];
      if (typeof fn === 'function') return <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{text(fn(row, c))}</span>;
    }
    const v = c.dataField ? row?.[c.dataField] : row;
    return <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{v == null ? '' : typeof v === 'object' ? '' : String(v)}</span>;
  };
  // Column widths as DataGrid.calculateColumnSizes (Flex 3.5): with horizontalScrollPolicy off (the default) the columns
  // fill the grid. Columns without a width of their own (100 each) are scaled to fill what the others leave, the last of
  // them taking what rounding leaves over; when every column has a width (or the grid is too narrow) they are all scaled
  // in proportion. With scrolling on, each keeps its width.
  const fixed = props.horizontalScrollPolicy === 'on' || props.horizontalScrollPolicy === 'auto';
  const minW = num(props.minColumnWidth) ?? 20;
  const widths = useMemo(() => {
    if (fixed || !gridW) return null;
    const ws = cols.map(c => widthOf(c) ?? 100), free = cols.map(c => widthOf(c) === undefined && c.resizable !== false && c.resizable !== 'false');
    const total = ws.reduce((a, b) => a + b, 0) || 1;
    const floor = ws.reduce((a, w, i) => a + (free[i] ? minW : w), 0), nFree = free.filter(Boolean).length;
    const out = ws.slice();
    let last = -1;
    if (gridW > floor && nFree){
      for (let i = 0; i < ws.length; i++) if (free[i]){
        const r = total > gridW ? (ws[i] - minW) / (total - floor) : ws[i] / total;
        out[i] = Math.max(minW, ws[i] - (total - gridW) * r); last = i;
      }
    } else { for (let i = 0; i < ws.length; i++) out[i] = gridW * ws[i] / total; last = ws.length - 1; }
    const left = gridW - out.reduce((a, b) => a + b, 0);
    if (last >= 0 && left) out[last] += left;
    return out;
  }, [cols, gridW, fixed]);
  const colStyle = (c: any): CSSProperties => {
    const cw = widthOf(c);
    if (fixed) return { width: cw ?? 100, flex: 'none', boxSizing: 'border-box' };
    const i = cols.indexOf(c);
    if (widths && i >= 0) return { width: widths[i], flex: 'none', minWidth: 0, boxSizing: 'border-box' };
    return { flex: `${cw ?? 100} 1 0px`, minWidth: 0, boxSizing: 'border-box' };
  };
  // (DataGrid.drawRowBackground fills the alternating colours with the grid's backgroundAlpha: a grid made see-through,
  // like the city panel's hero list, shows the panel behind it; the selection and roll-over are drawn on top in full)
  const bgAlpha = num(decl.backgroundAlpha) ?? 1;
  const mouseOn = props.mouseEnabled !== false && props.mouseEnabled !== 'false' && props.selectable !== false && props.selectable !== 'false';
  // (at: the row's place on screen, for the alternating colours; i: the item's own index, for selection and roll-over)
  const rowColor = (at: number, i: number = at) => (mouseOn && i === sel ? hex(decl.selectionColor ?? 0x7fceff) : mouseOn && i === over ? hex(decl.rollOverColor ?? 0xb2e1ff) : bgAlpha <= 0 ? 'transparent' : hex(alt[at % alt.length], bgAlpha));
  const rowText = (i: number) => (mouseOn && i === sel ? decl.textSelectedColor : mouseOn && i === over ? decl.textRollOverColor : undefined);
  return (
    <div data-v={n.id} style={{ display: 'flex', flexDirection: 'column', boxSizing: 'border-box', border: decl.borderStyle === 'none' ? 'none' : `1px solid ${hex(decl.borderColor ?? 0xb7babc)}`, background: hex(decl.backgroundColor ?? 0xffffff, num(decl.backgroundAlpha) ?? 1), color: decl.color !== undefined ? hex(decl.color) : undefined, ...style }}>
      {hh > 0 && <div style={{ display: 'flex', height: hh, flex: 'none', ...headerBg, color: hd.color !== undefined ? hex(hd.color) : undefined, fontWeight: hd.fontWeight === 'normal' ? 'normal' : 'bold', fontFamily: hd.fontFamily ? `${hd.fontFamily}, Tahoma, Arial, sans-serif` : undefined, fontSize: num(hd.fontSize) }}>
        {cols.map((c, i) => <div key={i} onClick={() => clickHeader(c, i)} style={{ ...colStyle(c), position: 'relative', padding: `0 ${num(decl.paddingRight) ?? 0}px 0 ${num(decl.paddingLeft) ?? 2}px`, display: 'flex', alignItems: 'center', justifyContent: align(c.headerAlign ?? classDecl(decl.headerStyleName).textAlign ?? 'center'), overflow: 'hidden', whiteSpace: 'nowrap', cursor: sortable && c.sortable !== false && c.sortable !== 'false' ? 'pointer' : undefined }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{text(c.headerText ?? c.dataField ?? '')}</span>
          {sort && sort.key === colKey(c, i) && <span aria-hidden style={{ fontSize: '0.7em', marginLeft: 3, flex: 'none' }}>{sort.desc ? '▼' : '▲'}</span>}
          {i < cols.length - 1 && (hsep ? <span style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: hsep.w, backgroundImage: `url("${hsep.url}")`, backgroundSize: '100% 100%' }} /> : <span style={{ position: 'absolute', right: 0, top: 2, bottom: 2, width: 1, background: 'rgba(0,0,0,.25)' }} />)}
        </div>)}
      </div>}
      <div ref={body} onScroll={e => setScroll((e.target as HTMLDivElement).scrollTop)} onMouseLeave={() => setOver(-1)} style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', position: 'relative' }}>
        {/* (ListBase.drawRowBackgrounds colours every row the grid has room for, filled or not) */}
        <div style={{ height: rows.length * rh, minHeight: '100%', position: 'relative', background: bgAlpha > 0 && alt.length ? emptyRows(alt, rh, bgAlpha) : undefined }}>
          {order.slice(first, last).map((i, k) => {
            const row = rows[i], at = first + k, tc = rowText(i);
            return (
              <div key={i} onClick={e => { e.stopPropagation(); setComp(w, { selectedIndex: i, selectedItem: row }); fire('itemClick', { index: i, item: row }); fire('change', { index: i, item: row }); }}
                onDoubleClick={() => fire('itemDoubleClick', { index: i, item: row })} onMouseEnter={() => setOver(i)}
                style={{ position: 'absolute', top: at * rh, left: 0, right: 0, height: rh, display: 'flex', alignItems: 'center', cursor: 'default', background: rowColor(at, i), color: tc !== undefined ? hex(tc) : undefined }}>
                {cols.map((c, j) => <div key={j} style={{ ...colStyle(c), padding: c.itemRenderer ? 0 : `${pt}px ${num(decl.paddingRight) ?? 0}px ${pb}px ${num(decl.paddingLeft) ?? 2}px`, height: '100%', display: 'flex', alignItems: 'center', justifyContent: align(c.textAlign ?? decl.textAlign), overflow: 'hidden', position: 'relative', borderRight: j < cols.length - 1 ? vline : undefined }}>{cell(c, row, i)}</div>)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
// The alternating row colours as a background repeating every alt.length rows (for the rows with nothing in them).
function emptyRows(alt: number[], rh: number, a: number){
  const stops = alt.map((c, i) => `${hex(c, a)} ${i * rh}px ${(i + 1) * rh}px`).join(', ');
  return `repeating-linear-gradient(to bottom, ${stops})`;
}
// The tallest of the item renderers' own heights (their layouts' height, or their children's explicit heights)
function useRendererHeight(types: string[]): number | undefined {
  const key = types.join('|');
  const [h, setH] = useState<number | undefined>(undefined);
  useEffect(() => {
    let live = true;
    Promise.all(types.map(t => loadLayout(t))).then(ls => {
      let best: number | undefined;
      for (const l of ls){
        if (!l) continue;
        const own = num(l.self.props.height) ?? num(l.root?.props?.height);
        const kids = (l.root?.children ?? []).map(c => num(c.props?.height)).filter((x): x is number => x !== undefined);
        const v = own ?? (kids.length ? Math.max(...kids) + (num(l.self.props.paddingTop) ?? 0) + (num(l.self.props.paddingBottom) ?? 0) : undefined);
        if (v !== undefined) best = Math.max(best ?? 0, v);
      }
      if (live) setH(best);
    });
    return () => { live = false; };
  }, [key]);
  return h;
}
function List(w: WProps){
  const { props, decl, style, fire, n } = w;
  const rows: any[] = Array.isArray(props.dataProvider) ? props.dataProvider : [];
  const sel = num(props.selectedIndex) ?? -1;
  const r = props.itemRenderer?.$renderer;
  const horizontal = n.type.endsWith('HorizontalList'), tile = n.type.endsWith('TileList');
  const label = (x: any) => (x == null ? '' : typeof x === 'object' ? text(x[props.labelField ?? 'label'] ?? x.name) : String(x));
  return (
    <div data-v={n.id} style={{ display: 'flex', flexDirection: horizontal ? 'row' : 'column', flexWrap: tile ? 'wrap' : 'nowrap', overflow: 'auto', boxSizing: 'border-box', ...style }}>
      {rows.map((row, i) => (
        <div key={i} onClick={e => { e.stopPropagation(); setComp(w, { selectedIndex: i, selectedItem: row }); fire('itemClick', { index: i, item: row }); fire('change', { index: i, item: row }); }}
          style={{ position: 'relative', flex: 'none', width: num(props.columnWidth), height: num(props.rowHeight), background: i === sel ? hex(decl.selectionColor ?? 0x7a5a28) : undefined, cursor: 'default' }}>
          {r ? <FlexView type={r} vars={{ data: row, outerDocument: w.ctx.vars }} params={{ data: row }} style={{ position: 'relative' }} /> : label(row)}
        </div>
      ))}
    </div>
  );
}

export const widgets: Record<string, (w: WProps) => any> = {
  Label, Text, Button, LinkButton, CheckBox, RadioButton: CheckBox, TextInput, TextArea: TextInput, ComboBox, Image, EvonyImage: Image, SWFLoader: Image,
  Spacer, HRule, VRule, FormHeading, ProgressBar, HSlider, NumericStepper,
  ToggleButtonBar: ButtonBar, TabBar: ButtonBar, ButtonBar, LinkBar: ButtonBar,
  DataGrid, AdvancedDataGrid: DataGrid, List, TileList: List, HorizontalList: List,
};
