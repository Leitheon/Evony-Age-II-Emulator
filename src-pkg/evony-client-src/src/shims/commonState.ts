// Bits of Context / singletons' state the client's popups share with other modules (task "common"):
//   costSure      Context.bCostSure: AlertWinCost's "Do not show this again" turns it off (HeroSelect reads it)
//   turnAmount    UseGoodWin.getInstance().turnAmount: how many chests AmountInputUI asked to open (Turntable counts
//                 it down); turnItemId: UseGoodWin's _itemEum
//   isBuildHelp   Context.isBuildHelp (Facebook "build with help": always false here)
// and FbData (com.evony.data.FbData): the feed table the client reads its event pictures and texts from.
import { clientSwf } from '../data/client';

export const shared = { costSure: true, turnAmount: 0, turnItemId: '', isBuildHelp: false };

export interface FbEntry { id: string; type: string; action_link_type: string; desc: string; contentA: string; contentB: string; img: string; title: string; strYesBtnText: string; strNoBtnText: string }
let fb: Map<string, FbEntry> | null = null;
function xml(name: string): Element | null {
  try {
    const t = clientSwf()?.text(name); if (!t) return null;
    const d = new DOMParser().parseFromString(t.replace(/^﻿/, ''), 'text/xml');
    return d.documentElement && d.documentElement.nodeName !== 'parsererror' ? d.documentElement : null;
  } catch { return null; }
}
// FbData.getInstance().getValue(id)
export function fbValue(id: number | string): FbEntry | undefined {
  if (!fb){
    fb = new Map();
    const root = xml('com.evony.data.FbData_xmlClass');
    for (const e of Array.from(root?.children ?? [])){
      const a = (k: string) => e.getAttribute(k) ?? '';
      fb.set(a('id'), { id: a('id'), type: a('type'), action_link_type: a('action_link_type'), desc: a('desc'), contentA: a('contentA'), contentB: a('contentB'), img: a('img'), title: a('title'), strYesBtnText: a('strYesBtnText'), strNoBtnText: a('strNoBtnText') });
    }
  }
  return fb.get(String(id));
}
// An XML table embedded in the client (EffortFinishWin_BuffxmlClass, cj_xmlClass...): its children's attributes.
export function embeddedRows(className: string): Array<Record<string, string>> {
  const root = xml(className);
  return Array.from(root?.children ?? []).map(e => Object.fromEntries(Array.from(e.attributes).map(a => [a.name, a.value])));
}
