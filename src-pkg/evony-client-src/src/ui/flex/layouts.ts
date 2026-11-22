// The Flash client's view layouts (src/layouts, from tools/extract-layouts.mjs), loaded on demand.
import { useEffect, useState } from 'react';

export interface LNode {
  type: string; id?: string;
  props?: Record<string, any>; styles?: Record<string, any>; events?: Record<string, string>;
  children?: LNode[];
}
export interface Layout {
  name: string; base: string | null; error?: string | null;
  self: { props: Record<string, any>; styles: Record<string, any>; events: Record<string, string> };
  root: LNode | null;
  bindings: Array<{ to: string; lang?: string; expr?: string }>;
}

const files = import.meta.glob(['../../layouts/*.json', '!../../layouts/_index.json'], { import: 'default' }) as Record<string, () => Promise<Layout>>;
const byName = new Map<string, () => Promise<Layout>>();
for (const [p, f] of Object.entries(files)){ const n = p.replace(/^.*\//, '').replace(/\.json$/, ''); if (n !== '_index') byName.set(n, f); }
// The battle report viewer's own versions of the report views (WarReport.swf; tools/extract-layouts.mjs on its
// decompiled code, only those that differ from the client's), used on a battle report link's page (ui/ReportPage).
const warFiles = import.meta.glob('../../layouts-warreport/*.json', { import: 'default' }) as Record<string, () => Promise<Layout>>;
const warByName = new Map<string, () => Promise<Layout>>();
for (const [p, f] of Object.entries(warFiles)) warByName.set(p.replace(/^.*\//, '').replace(/\.json$/, ''), f);
let useWar = false;
export function useWarReportLayouts(){ useWar = true; }
export const warReportLayouts = () => useWar;
const loaded = new Map<string, Layout>();
const loading = new Map<string, Promise<Layout | null>>();

// Some layouts name a client class by its short name (AllWindows' NewArmyWin): the full name, when it's unique.
const shortNames = new Map<string, string | null>();
for (const n of byName.keys()){ const k = n.slice(n.lastIndexOf('.') + 1); shortNames.set(k, shortNames.has(k) ? null : n); }
export const fullName = (t: string) => (t.includes('.') ? t : shortNames.get(t) ?? t);

export const hasLayout = (name: string) => byName.has(name);
export function loadLayout(name: string): Promise<Layout | null> {
  const hit = loaded.get(name); if (hit) return Promise.resolve(hit);
  let p = loading.get(name);
  if (!p){
    const f = (useWar ? warByName.get(name) : undefined) ?? byName.get(name);
    p = f ? f().then(l => merge(l)).then(l => { loaded.set(name, l); return l; }) : Promise.resolve(null);
    loading.set(name, p);
  }
  return p;
}
// An MXML view that extends another MXML view (Barrack extends BaseBuildingWindow): one layout with the base's
// children first, then its own, the base's settings under its own, and both sets of bindings.
async function merge(l: Layout): Promise<Layout> {
  if (!l.base || !byName.has(l.base)) return l;
  const b = await loadLayout(l.base);
  if (!b) return l;
  return {
    ...l, base: b.base ?? b.root?.type ?? 'mx.containers.Canvas',
    self: { props: { ...b.self.props, ...l.self.props }, styles: { ...b.self.styles, ...l.self.styles }, events: { ...b.self.events, ...l.self.events } },
    root: { type: b.root?.type ?? 'mx.containers.Canvas', props: { ...b.root?.props, ...l.root?.props }, styles: { ...b.root?.styles, ...l.root?.styles },
      children: [...(b.root?.children ?? []), ...(l.root?.children ?? [])] },
    bindings: [...b.bindings, ...l.bindings],
    chain: [l.name, ...((b as any).chain ?? [b.name])],
  } as Layout;
}
export function useLayout(name: string): Layout | null | undefined {
  const [l, set] = useState<Layout | null | undefined>(() => loaded.get(name));
  useEffect(() => {
    let live = true;
    if (loaded.get(name) !== l) set(loaded.get(name));
    if (!loaded.has(name)) loadLayout(name).then(x => { if (live) set(x); });
    return () => { live = false; };
  }, [name]);
  return l;
}
// Warm the cache for layouts a window will need.
export const preload = (...names: string[]) => Promise.all(names.map(loadLayout));
