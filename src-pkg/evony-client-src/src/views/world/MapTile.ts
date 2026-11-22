// Tile.as without the drawing: one square of the world map as the map windows see it (FieldInfoWin.refresh(tile),
// WorldMapToolTip.setTile(tile)). The map's code (two hex digits per tile: type, level) sets it with setFirstMap; a
// city on it adds its MapCastleBean (setSecondMap).
import C from '../../data/constants.json';
import { msg } from '../../data/client';
import type { MapCastleBean } from '../../net/protocol';

const F = (C as any).FieldConstants as Record<string, number>;

export class MapTile {
  _fieldType = -1;
  level = 0;
  powerLevel = 0;
  isHost = false;
  address = { x: 0, y: 0 };
  mapCastleBean: MapCastleBean | null = null;
  // where it is in the map's own coordinates (they don't wrap around the world's edge)
  constructor(public x: number, public y: number){}

  setFirstMap(code: string, isHost: boolean, address: { x: number; y: number }, powerLevel: number){
    const type = parseInt(code.charAt(0), 16), level = parseInt(code.charAt(1), 16);
    this.isHost = isHost; this.address = address;
    if (type !== this._fieldType || level !== this.level || powerLevel !== this.powerLevel){
      this._fieldType = type;
      this.level = level + (4 - powerLevel) * 2;
      this.powerLevel = powerLevel;
      this.mapCastleBean = null;
    }
  }
  setSecondMap(c: MapCastleBean){ this.mapCastleBean = c; }

  get fieldType(){ return this._fieldType; }
  getAddress(){ return this.address; }
  getLevel(){ return this.level; }
  getPowerLevel(){ return this.powerLevel; }
  getIsHost(){ return this.isHost; }
  isCastle(){ return this._fieldType === F.TYPE_CASTLE || this._fieldType === F.TYPE_NPC; }
  getFieldName(){
    if (this.isCastle()) return this.mapCastleBean ? this.mapCastleBean.name ?? '' : 'Loading...';
    return this.getFieldName_sub(this._fieldType, this.level, this.powerLevel);
  }
  getFieldDesc(){ return this.getFieldDesc_sub(this._fieldType, this.level, this.powerLevel); }
  getFieldName_sub(type: number, _level: number, _power: number){ return describe(type, _level)[0]; }
  getFieldDesc_sub(type: number, level: number, _power: number){ return describe(type, level)[1]; }
}

// Tile.getFieldName_sub / getFieldDesc_sub: a valley's name and what it adds to production
function describe(type: number, level: number): [string, string] {
  switch (type){
    case F.TYPE_DESERT: return [msg('荒漠'), msg('石料产量增加{0}%', level * F.PRODUCE_DESERT_RATE + F.PRODUCE_DESERT_BASE)];
    case F.TYPE_FLAT: return [msg('平地'), msg('可以筑城')];
    case F.TYPE_FOREST: return [msg('森林'), msg('木材产量增加{0}%', level * F.PRODUCE_FOREST_RATE + F.PRODUCE_FOREST_BASE)];
    case F.TYPE_GRASSLAND: return [msg('草原'), msg('粮食产量增加{0}%', level * F.PRODUCE_GRASSLAND_RATE + F.PRODUCE_GRASSLAND_BASE)];
    case F.TYPE_HILL: return [msg('山地'), msg('铁矿产量增加{0}%', level * F.PRODUCE_HILL_RATE + F.PRODUCE_HILL_BASE)];
    case F.TYPE_LAKE: return [msg('湖泊'), msg('粮食产量增加{0}%', level * F.PRODUCE_LAKE_RATE + F.PRODUCE_LAKE_BASE)];
    case F.TYPE_SWAMP: return [msg('沼泽'), msg('粮食产量增加{0}%', level * F.PRODUCE_SWAP_RATE + F.PRODUCE_SWAP_BASE)];
    default: return ['', ''];
  }
}

// NewArmyWin.countDistance: the shortest way between two tiles, the world wrapping around at its edges
export function countDistance(a: { x: number; y: number }, b: { x: number; y: number }, sx = 800, sy = 800){
  let d = Infinity;
  for (const ox of [0, sx, -sx]) for (const oy of [0, sy, -sy]) d = Math.min(d, Math.hypot(a.x - (b.x + ox), a.y - (b.y + oy)));
  return d;
}
