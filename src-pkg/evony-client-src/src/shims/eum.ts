// com.evony.eum: the client's data tables (from the embedded XML in the player's EvonyClient1921.swf), with the
// same lookups the Flash client's code and bindings use. Levels are indexed by the XML's own "level" attribute,
// as BuildingEum.getLevelData(level) did.
import { data } from '../data/client';

const attrs = (e: Element) => { const o: Record<string, string> = {}; for (const a of Array.from(e.attributes)) o[a.name] = a.value; return o; };
const num = (v: string | undefined | null) => (v === undefined || v === null || v === '' ? 0 : Number(v));
const kids = (e: Element | null | undefined, tag?: string) => (e ? Array.from(e.children).filter(c => !tag || c.tagName === tag) : []);

export interface LevelEum<L> { typeId: number; name: string; desc: string; wikiDesc: string; levelData: Record<number, L>; upLevelDescs: Record<number, { level: number; upLevelDesc: string }>;
  getLevelData(l: number): L | undefined; getUpLevelDesc(l: number): { level: number; upLevelDesc: string } | undefined }
export interface BuildingLevelData { level: number; workPeople: number; limit: number; produce: number; food: number; wood: number; stone: number; iron: number; time: number; buildPeople: number }
export interface TechLevelData { level: number; food: number; wood: number; iron: number; stone: number; gold: number; time: number; effect: number }

function levelTable<L>(root: Element, make: (a: Record<string, string>) => L){
  const map: Record<number, LevelEum<L>> = {};
  for (const el of kids(root)){
    const a = attrs(el); if (!a.typeId) continue;
    const e: LevelEum<L> = { typeId: num(a.typeId), name: a.name ?? '', desc: a.desc ?? '', wikiDesc: a.wikiDesc ?? '', levelData: {}, upLevelDescs: {},
      getLevelData(l){ return this.levelData[l]; }, getUpLevelDesc(l){ return this.upLevelDescs[l]; } };
    // first child: the up-level descriptions; last child: the level data (BuildingEumDefine's firstChild.nextSibling / lastChild.previousSibling)
    const groups = kids(el);
    for (const g of groups) for (const l of kids(g)){
      const la = attrs(l); if (la.level === undefined) continue;
      if (la.upLevelDesc !== undefined) e.upLevelDescs[num(la.level)] = { level: num(la.level), upLevelDesc: la.upLevelDesc };
      else e.levelData[num(la.level)] = make(la);
    }
    map[e.typeId] = e;
  }
  return map;
}

let B: Record<number, LevelEum<BuildingLevelData>> | null = null;
let Tc: Record<number, LevelEum<TechLevelData>> | null = null;
export const BuildingEumDefine = {
  get map(){ return B ??= levelTable<BuildingLevelData>(data().building, a => ({ level: num(a.level), workPeople: num(a.workPeople), limit: num(a.limit), produce: num(a.produce), food: num(a.food), wood: num(a.wood), stone: num(a.stone), iron: num(a.iron), time: num(a.time), buildPeople: num(a.buildPeople ?? a.buildPeple) })); },
  getBuildingEumByType(t: number){ return this.map[t]; },
  getName(t: number){ return this.map[t]?.name ?? `${t}:null`; },
  getDesc(t: number){ return this.map[t]?.desc ?? `${t}:null`; },
  getTime(b: { typeId?: number; level?: number }){ return this.map[b.typeId ?? 0]?.getLevelData(b.level ?? 0)?.time ?? 0; },
};
export const TechEumDefine = {
  get map(){ return Tc ??= levelTable<TechLevelData>(data().tech, a => ({ level: num(a.level), food: num(a.food), wood: num(a.wood), iron: num(a.iron), stone: num(a.stone), gold: num(a.gold), time: num(a.time), effect: num(a.effect) })); },
  getTechEumByType(t: number){ return this.map[t]; },
  getTechEumByClassName(n: string){ return Object.values(this.map).find(e => (e as any).className === n); },
  getTime(b: { typeId?: number; level?: number }){ return this.map[b.typeId ?? 0]?.getLevelData(b.level ?? 0)?.time ?? 0; },
};

export interface TroopEum { typeId: number; name: string; desc: string; wikiDesc: string; life: number; attack: number; defence: number; range: number; speed: number; load: number; food: number; wood: number; stone: number; iron: number; foodRequest: number; time: number; population: number }
let Tr: Record<number, TroopEum> | null = null;
export const TroopEumDefine = {
  get data(){
    if (!Tr){ Tr = {}; for (const el of kids(data().troop)){ const a = attrs(el); if (!a.typeId) continue; Tr[num(a.typeId)] = { typeId: num(a.typeId), name: a.name, desc: a.desc ?? '', wikiDesc: a.wikiDesc ?? '', life: num(a.life), attack: num(a.attack), defence: num(a.defence), range: num(a.range), speed: num(a.speed), load: num(a.load), food: num(a.food), wood: num(a.wood), stone: num(a.stone), iron: num(a.iron), foodRequest: num(a.foodRequest), time: num(a.time), population: num(a.population) }; } }
    return Tr;
  },
  getTroopEumByType(t: number){ return this.data[t]; },
};

export interface FortificationEum { typeId: number; name: string; desc: string; wikiDesc: string; food: number; wood: number; stone: number; iron: number; time: number; repairRate: number; space: number; life: number; defence: number; attack: number; range: number }
let F: Record<number, FortificationEum> | null = null;
export const FortificationEumDefine = {
  get map(){
    if (!F){ F = {}; for (const el of kids(data().fort)){ const a = attrs(el); if (!a.typeId) continue; F[num(a.typeId)] = { typeId: num(a.typeId), name: a.name, desc: a.desc ?? '', wikiDesc: a.wikiDesc ?? '', food: num(a.food), wood: num(a.wood), stone: num(a.stone), iron: num(a.iron), time: num(a.time), repairRate: num(a.repairRate), space: num(a.space), life: num(a.life), defence: num(a.defence), attack: num(a.attack), range: num(a.range) }; } }
    return F;
  },
  getFortificationEumByType(t: number){ return this.map[t]; },
};

export interface ItemEum { id: string; name: string; itemType: string; dayLimit: number; userLimit: number; desc: string; itemDesc: string; iconUrl: string; price: number; heroItem: boolean; playerItem: boolean }
let I: Record<string, ItemEum> | null = null;
export const ItemEumDefine = {
  get itemArray(){
    if (!I){ I = {}; for (const el of kids(data().item)){ const a = attrs(el); if (!a.id) continue; I[a.id] = { id: a.id, name: a.name ?? '', itemType: a.itemType ?? '', dayLimit: num(a.dayLimit), userLimit: num(a.userLimit), desc: a.desc ?? '', itemDesc: a.itemDesc ?? '', iconUrl: a.iconUrl ?? '', price: num(a.price), heroItem: a.heroItem === 'true', playerItem: a.playerItem === 'true' }; } }
    return I;
  },
  getItemEum(id: string){ return this.itemArray[id]; },
  getItemEumArray(){ return this.itemArray; },
  getPacketItemEumArray(){ return P1; },
  getPacketItemEumArray2(){ return P2; },
  // common.getItemDefXml: items the server knows and the client's own list doesn't (live: its newer gift boxes; the
  // local server: historic heroes its sheet adds or changes), and the "special" packs. ItemEumDefine.addPacketItem.
  addPacketItem(xml: string){
    let doc: Document;
    try { doc = new DOMParser().parseFromString(xml, 'text/xml'); } catch { return 0; }
    if (doc.getElementsByTagName('parsererror').length) return 0;
    const items = this.itemArray; let n = 0;
    for (const el of Array.from(doc.querySelectorAll('items > itemEum'))){
      const a = attrs(el); if (!a.id) continue;
      items[a.id] = { id: a.id, name: a.name ?? '', itemType: a.itemType ?? '', dayLimit: num(a.dayLimit), userLimit: num(a.userLimit), desc: a.desc ?? '', itemDesc: a.itemDesc ?? '', iconUrl: a.iconUrl ?? '', price: num(a.price), heroItem: a.heroItem === 'true', playerItem: a.playerItem === 'true' };
      n++;
    }
    const pack = (sel: string) => Array.from(doc.querySelectorAll(sel)).map(el => attrs(el).id).filter(Boolean).map(id => items[id] ?? ({ id, name: id } as ItemEum));
    P1 = pack('special > pack'); P2 = pack('special2 > pack');
    return n;
  },
};
let P1: ItemEum[] = [], P2: ItemEum[] = [];

export interface EquipTechEum { tid: string; iconURL: string; name: string; desc: string; buildArr: Array<{ name: string; typeId: string; lev: string }>; itemArr: Array<{ name: string; id: string; num: string }>; upgradeArr: Array<{ name: string; id: string; num: string }> }
let E: { techs: Record<string, EquipTechEum>; wiki: Record<number, { name: string; wikiDesc: string }> } | null = null;
export const EquipTechEumDefine = {
  get all(){
    if (!E){
      E = { techs: {}, wiki: {} };
      for (const t of kids(data().equipTech)){
        const type = t.getAttribute('type') ?? '';
        E.wiki[num(type)] = { name: t.getAttribute('name') ?? '', wikiDesc: t.getAttribute('wikides') ?? '' };
        for (const d of kids(t)){
          const list = (tag: string) => kids(kids(d, tag)[0]).map(x => ({ name: x.getAttribute('name') ?? '', id: x.getAttribute('type') ?? '', num: x.getAttribute('count') ?? '' }));
          E.techs[`${type}_${d.getAttribute('lv')}`] = { tid: `${type}_${d.getAttribute('lv')}`, iconURL: d.getAttribute('icon') ?? '', name: d.getAttribute('name') ?? '', desc: d.getAttribute('des') ?? '',
            buildArr: kids(kids(d, 'buildlist')[0]).map(x => ({ name: x.getAttribute('name') ?? '', typeId: x.getAttribute('type') ?? '', lev: x.getAttribute('lv') ?? '' })),
            itemArr: list('itemlist'), upgradeArr: list('upgradeitem') };
        }
      }
    }
    return E;
  },
  getEquipTechEum(tid: string){ return this.all.techs[tid]; },
  getEquipTechWiki(type: number){ return this.all.wiki[type]; },
};

export const LogoEumDefine = {
  getMalePlayerLogoArray: () => [8, 1, 2, 3, 4, 5, 6, 7, ...Array.from({ length: 17 }, (_, i) => i + 9)].map(n => `images/icon/player/faceA${n}.jpg`),
  getFemalePlayerLogoArray: () => Array.from({ length: 9 }, (_, i) => `images/icon/player/faceB${i + 1}.jpg`),
};
export const CityLogoEumDefine = { getCityLogoArray: () => [1, 2, 3, 4].map(n => `images/icon/cityLogo/citylogo_0${n}.png`) };
