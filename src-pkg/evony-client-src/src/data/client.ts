// What the new client reads from the player's own copy of the Flash client (served by the local server as
// /EvonyClient1921.swf): the English texts (Lang.msg), the data tables (buildings, troops, research, items...), and
// the bitmaps embedded in it. Nothing from the game ships with this client.
// A battle report link's page (ui/ReportPage) reads the official battle report viewer, WarReport.swf, instead: it
// has its own texts, the same data tables and its own pictures.
import { Swf } from './swf';

export interface Tables {
  building: Element; tech: Element; troop: Element; fort: Element; item: Element; equipTech: Element;
  castleLogo: Element | null; playerLogo: Element | null; guide: Element | null; guideStep: Element | null; buff: Element | null;
}

let swf: Swf | null = null;
const lang = new Map<string, string>();
const lang2 = new Map<string, string>();
let tables: Tables | null = null;

function xml(text: string | null): Element | null {
  if (!text) return null;
  // (a bare & is escaped first: Flash read WarReport.swf's "Alliance & Private Chats"; the browser's parser stops there)
  const doc = new DOMParser().parseFromString(text.replace(/^﻿/, '').replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;'), 'text/xml');
  return doc.documentElement && doc.documentElement.nodeName !== 'parsererror' ? doc.documentElement : null;
}

// Lang.as: each <value key="..."> holds the Chinese, French and English texts; English is the third.
function readLang(root: Element | null, into: Map<string, string>){
  if (!root) return;
  const walk = (el: Element) => {
    for (const c of Array.from(el.children)){
      const key = c.getAttribute('key');
      if (!key){ walk(c); continue; }
      // (WarReport.swf's Lang has the English alone: <value key="...">English</value>)
      if (!c.children.length){ into.set(key, c.textContent ?? ''); continue; }
      const en = c.getElementsByTagName('english')[0] ?? c.children[2] ?? c.children[0];
      into.set(key, en ? en.textContent ?? '' : '');
    }
  };
  walk(root);
}

export async function loadClient(onProgress?: (done: number, total: number) => void): Promise<void> {
  const res = await fetch(new URL('/EvonyClient1921.swf', location.href));
  if (!res.ok) throw new Error('The server has no EvonyClient1921.swf (put it in the server\'s client folder).');
  const total = Number(res.headers.get('content-length')) || 0;
  let buf: ArrayBuffer;
  if (res.body && total && onProgress){
    const reader = res.body.getReader(), parts: Uint8Array[] = []; let got = 0;
    for (;;){ const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProgress(got, total); }
    const all = new Uint8Array(got); let o = 0; for (const p of parts){ all.set(p, o); o += p.length; } buf = all.buffer;
  } else buf = await res.arrayBuffer();
  swf = await Swf.parse(buf);
  readLang(xml(swf.text('com.evony.Lang_xmlClass')), lang);
  // Lang2: Historic City descriptions and other long texts, keyed the same way.
  readLang(xml(swf.text('com.evony.Lang2_xmlClass')), lang2);
  const need = (n: string) => { const e = xml(swf!.text(n)); if (!e) throw new Error(`The client file has no ${n}. Is it EvonyClient1921.swf?`); return e; };
  tables = {
    building: need('com.evony.eum.GetDataXML_XMLBuilding'), tech: need('com.evony.eum.GetDataXML_XMLTech'), troop: need('com.evony.eum.GetDataXML_XMLTroop'),
    fort: need('com.evony.eum.GetDataXML_XMLFort'), item: need('com.evony.eum.GetDataXML_XMLItem'), equipTech: need('com.evony.eum.GetDataXML_XMLEquipTech'),
    castleLogo: xml(swf.text('com.evony.eum.GetDataXML_XMLCastleLogo')), playerLogo: xml(swf.text('com.evony.eum.GetDataXML_XMLPlayerLogo')),
    guide: xml(swf.text('view.questWizard.GuideData_xmlClass')), guideStep: xml(swf.text('com.evony.data.GuideStepData_xmlClass')),
    buff: xml(swf.text('view.module.rank.cj_xmlClass')),
  };
}

// The battle report viewer (WarReport.swf, served as /WarReport.swf): false when the server doesn't have it.
export async function loadWarReport(onProgress?: (done: number, total: number) => void): Promise<boolean> {
  const res = await fetch(new URL('/WarReport.swf', location.href));
  if (!res.ok) return false;
  onProgress?.(0, 1);
  const s = await Swf.parse(await res.arrayBuffer());
  const t = (n: string) => xml(s.text('com.evony.eum.GetDataXML_' + n));
  const building = t('XMLBuilding'), tech = t('XMLTech'), troop = t('XMLTroop'), fort = t('XMLFort'), item = t('XMLItem'), equipTech = t('XMLEquipTech');
  if (!building || !tech || !troop || !fort || !item || !equipTech) return false;
  swf = s; lang.clear(); lang2.clear();
  readLang(xml(s.text('com.evony.Lang_xmlClass')), lang);
  tables = { building, tech, troop, fort, item, equipTech, castleLogo: t('XMLCastleLogo'), playerLogo: t('XMLPlayerLogo'), guide: null, guideStep: null, buff: null };
  onProgress?.(1, 1);
  return true;
}

export const clientSwf = () => swf!;
export const data = () => tables!;

// Lang.msg: the English for a key ({0}, {1}... filled in), or the key itself when the client has none.
export function msg(key: string, ...args: unknown[]): string {
  let s = lang.get(key);
  if (s === undefined) s = key;
  if (args.length) s = s.replace(/\{(\d+)\}/g, (m, i) => (args[Number(i)] === undefined ? m : String(args[Number(i)])));
  return s;
}
export const hasMsg = (key: string) => lang.has(key);
export const msg2 = (key: string) => lang2.get(key) ?? '';
