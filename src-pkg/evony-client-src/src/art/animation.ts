// EvonyAnimation: the client's art catalogue. fla/aniInfo.txt (from the art server) lists every animation by id:
// "id, file, symbol, dx, dy"; the ids are EvonyAnimation's TYPE_ constants, and which one a building shows depends
// on its type, status and level (getAniIdFromCityAndTownBuildingType, ported below).
import { artUrl, getSwf } from './art';
import { Library } from './vector';
import { FlashSymbol, animate, type AnimGroup } from './flashPixi';
import C from '../data/constants.json';

const EA = (C as any).EvonyAnimation as Record<string, number>;
const BC = (C as any).BuildingConstants as Record<string, number>;
const FC = (C as any).FieldConstants as Record<string, number>;
export { EA };

export interface AniInfo { id: number; file: string; symbol: string; dx: number; dy: number }
let info: Promise<Map<number, AniInfo>> | null = null;
export function aniInfo(): Promise<Map<number, AniInfo>> {
  if (!info) info = fetch(artUrl('fla/aniInfo.txt')).then(r => (r.ok ? r.text() : '')).then(t => {
    const m = new Map<number, AniInfo>();
    for (const line of t.split('\n')){
      const x = /^[ \t]*(\d+)[ \t]*,[ \t]*([^ \t\r\n,]+)[ \t]*,[ \t]*([^ \t\r\n,]+)[ \t]*,[ \t]*(-*\d+)[ \t]*,[ \t]*(-*\d+)/.exec(line);
      if (x) m.set(Number(x[1]), { id: Number(x[1]), file: 'fla/' + x[2], symbol: x[3], dx: Number(x[4]), dy: Number(x[5]) });
    }
    return m;
  }).catch(() => new Map());
  return info;
}

const libs = new Map<string, Promise<Library | null>>();
export function library(file: string){
  let p = libs.get(file);
  if (!p){ p = getSwf(file).then(s => (s ? new Library(s) : null)); libs.set(file, p); }
  return p;
}

// An animation ready to show: its symbol in a library, and the offset aniInfo gives it.
export async function loadAnimation(id: number): Promise<{ lib: Library; char: number; dx: number; dy: number } | null> {
  const a = (await aniInfo()).get(id); if (!a) return null;
  const lib = await library(a.file); if (!lib) return null;
  const char = lib.swf.idOf(a.symbol); if (char === undefined) return null;
  await lib.prepare(char);
  return { lib, char, dx: a.dx, dy: a.dy };
}
// A new display object for an animation (null when the art isn't there), playing unless stopped.
// (EvonyAnimation.load's bStopped: a building's animation starts stopped, and the scene plays the ones it chooses.)
export async function createAnimation(id: number, opts: { stopped?: boolean; reverse?: boolean; group?: AnimGroup } = {}){
  const a = await loadAnimation(id); if (!a) return null;
  const s = new FlashSymbol(a.lib, a.char);
  s.position.set(a.dx, a.dy); s.offset = { x: a.dx, y: a.dy };
  if (opts.stopped) s.stopAll(!opts.reverse);
  animate(s, opts.group);
  return s;
}

// EvonyAnimation.GetLevelDep: level 1-3, 4-6, 7-9, 10+
const levelDep = (l: number) => (l <= 3 ? 0 : l <= 6 ? 1 : l <= 9 ? 2 : 3);
const fieldLevelDep = (l: number) => (l <= 3 ? 0 : l <= 8 ? 1 : 2);

// EvonyAnimation.getAniIdFromCityAndTownBuildingType(type, status, level, appearance)
export function buildingAniId(type: number, status: number, level: number, appearance = 0){
  const base: Record<number, string> = {
    [BC.TYPE_HOUSE]: 'TYPE_CottageCLv1', [BC.TYPE_WAREHOUSE]: 'TYPE_StoreHouseCLv1', [BC.TYPE_TAVERN]: 'TYPE_InnCLv1', [BC.TYPE_MARKET]: 'TYPE_MarketPlaceCLv1',
    [BC.TYPE_SENTRY_BUILDING]: 'TYPE_WatchTowerCLv1', [BC.TYPE_TRANSPORT_STATION]: 'TYPE_ReleifStationCLv1', [BC.TYPE_BLACKSMITH]: 'TYPE_ForgeCLv1',
    [BC.TYPE_TRAINNING_FEILD]: 'TYPE_RallyPointCLv1', [BC.TYPE_HEROS_MANSION]: 'TYPE_FeastingHallCLv1', [BC.TYPE_EMBASSY]: 'TYPE_EmbassyCLv1',
    [BC.TYPE_BARRACK]: 'TYPE_BarracksCLv1', [BC.TYPE_STABLE]: 'TYPE_StablesCLv1', [BC.TYPE_ACADEMY]: 'TYPE_AcademyCLv1', [BC.TYPE_WORKSHOP]: 'TYPE_WorkShopCLv1',
    [BC.TYPE_TOWN_HALL]: 'TYPE_TownhallCLv1', [BC.TYPE_WALL]: 'TYPE_WallCLv1', [BC.TYPE_LUMBER_MILL]: 'TYPE_LumberCLv1', [BC.TYPE_STONE_MINE]: 'TYPE_StoneCLv1',
    [BC.TYPE_IRON_MINE]: 'TYPE_IronCLv1', [BC.TYPE_FARM_LAND]: 'TYPE_FarmCLv1',
  };
  const k = base[type]; if (!k) return 0;
  const alt = type === BC.TYPE_HOUSE && appearance % 2 !== 0 ? 256 : 0;
  return alt + EA[k] + (status === BC.STATUS_NORMAL ? 0 : 1) + 2 * levelDep(level);
}
// EvonyAnimation.getAniIdFromFieldType(fieldType, level, powerLevel): the map's tiles.
export function fieldAniId(type: number, level: number, power: number){
  switch (type){
    case FC.TYPE_FLAT: return EA.TYPE_FlatLv1;
    case FC.TYPE_CASTLE: case FC.TYPE_NPC: return power < 4 ? EA.TYPE_HistoryCastleLv3 + 3 - power : EA.TYPE_CastleLvl + levelDep(level);
    case FC.TYPE_FOREST: return EA.TYPE_ForestLv1 + fieldLevelDep(level);
    case FC.TYPE_DESERT: return EA.TYPE_DesertLv1 + fieldLevelDep(level);
    case FC.TYPE_HILL: return EA.TYPE_MountainLv1 + fieldLevelDep(level);
    case FC.TYPE_SWAMP: return EA.TYPE_SwampLv1 + fieldLevelDep(level);
    case FC.TYPE_GRASSLAND: return EA.TYPE_GrassLv1 + fieldLevelDep(level);
    case FC.TYPE_LAKE: return EA.TYPE_LakeLv1 + fieldLevelDep(level);
    default: return -1;
  }
}
