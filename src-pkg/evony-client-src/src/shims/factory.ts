// com.evony.factory: the client's image paths and name lookups (ImageManager, PlayerInfoTypeManager,
// BuffManager), and com.evony.Coordinate.
import { msg } from '../data/client';
import C from '../data/constants.json';
const K = C as any;
const TF = K.TFConstants, TC = K.TechConstants, HC = K.HeroConstants, PB = K.PLayerBuffConstants, AC = K.AllianceConstants, CC = K.CityConstants;

const map = (pairs: Array<[any, string]>) => Object.fromEntries(pairs) as Record<string, string>;
const troopsLarge = map([[TF.T_PEASANTS, 'Peasants'], [TF.T_MILITIA, 'militia'], [TF.T_SCOUTER, 'scouter'], [TF.T_PIKEMAN, 'Pikeman'], [TF.T_SWORDSMEN, 'swordsmen'], [TF.T_ARCHER, 'Archer'], [TF.T_LIGHTCAVALRY, 'lightCavalry'], [TF.T_HEAVYCAVALRY, 'heavyCavalry'], [TF.T_CARRIAGE, 'carriage'], [TF.T_BALLISTA, 'Ballista'], [TF.T_BATTERINGRAM, 'BatteringRam'], [TF.T_CATAPULT, 'Catapult']].map(([k, v]) => [k, `images/icon/army/${v}.png`]));
const troopsSmall = map([[TF.T_PEASANTS, 1], [TF.T_MILITIA, 7], [TF.T_SCOUTER, 2], [TF.T_PIKEMAN, 8], [TF.T_SWORDSMEN, 3], [TF.T_ARCHER, 9], [TF.T_LIGHTCAVALRY, 4], [TF.T_HEAVYCAVALRY, 10], [TF.T_CARRIAGE, 5], [TF.T_BALLISTA, 11], [TF.T_BATTERINGRAM, 6], [TF.T_CATAPULT, 12]].map(([k, v]) => [k, `images/Controls/tab/icon_t3_${v}.png`]));
const fortSmall = map([[TF.F_TRAP, 1], [TF.F_ABATIS, 2], [TF.F_ARROWTOWER, 3], [TF.F_ROLLINGLOGS, 4], [TF.F_ROCKFALL, 5]].map(([k, v]) => [k, `images/Controls/tab/icon_t4_${v}.png`]));
const fortBig = map([[TF.F_TRAP, '64xianjing'], [TF.F_ABATIS, '64juma'], [TF.F_ARROWTOWER, '64jianta'], [TF.F_ROLLINGLOGS, '64gunmu'], [TF.F_ROCKFALL, '64leishi']].map(([k, v]) => [k, `images/icon/fortification/${v}.png`]));
const techs = map(['CROP_TECH:CropTech', 'HEW_TECH:HewTech', 'EXCAVATION_TECH:ExcavationTech', 'SMELT_TECH:SmeltTech', 'MAKE_TECH:MakeTech', 'SCOUT_SKILL:ScoutSkill', 'TRAIN_SKILL:TrainSkill', 'COMBAT_SKILL:CombatSkill', 'DEFEND_SKILL:DefendSkill', 'LOAD_TECH:LoadTech', 'MARCH_SKILL:MarchSkill', 'DRIVE_SKILL:DriveSkill', 'THROW_SKILL:ThrowSkill', 'STORE_TECH:StoreTech', 'SUPPLY_SKILL:SupplySkill', 'BUILD_TECH:BuildTech', 'FORTIFICATION_TECH:FortificationTech', 'REPAIR_TECH:RepairTech', 'HARRY_SKILL:HarrySkill'].map(s => { const [k, v] = s.split(':'); return [TC[k], `images/dynamicImages/tech/${v}.png`]; }));
const resources: Record<string, string> = { food: 'images/Controls/tab/icon_t1_1.png', iron: 'images/Controls/tab/icon_t1_4.png', stone: 'images/Controls/tab/icon_t1_3.png', wood: 'images/Controls/tab/icon_t1_2.png', gold: 'images/Controls/Icon/CityInfo/icon_16.png' };
const alliance = map([[AC.TOP_POWER_FOR_ALLIANCE, 5], [AC.TOP2_POWER_FOR_ALLIANCE, 4], [AC.MIDDLE_POWER_FOR_ALLIANCE, 3], [AC.MIDDLE2_POWER_FOR_ALLIANCE, 2], [AC.LAST_POWER_FOR_ALLIANCE, 1]].map(([k, v]) => [k, `images/EmbedImages/alliance/lv${v}.png`]));
const buffs = map([['PLAYER_NEW_BUFF', 'newPlayer'], ['INCFOODPRODUCE_BUFF', 'food'], ['INCIRONPRODUCE_BUFF', 'iron'], ['INCSTONEPRODUCE_BUFF', 'stone'], ['INCWOODPRODUCE_BUFF', 'lumber'], ['INCGOLDPRODUCE_BUFF', 'gold'], ['PLAYERINCARMYATTACH_BUFF', 'attack'], ['PLAYERINCARMYDEFENCE_BUFF', 'defence'], ['PLAYERPEACE_BUFF', 'peace'], ['PLAYERNOPEACE_BUFF', 'nopeace'], ['PLAYERPEACECOOLDOWN_BUFF', 'cooldownpeace'], ['TROOPRELIVE_BUFF', 'penicillin'], ['KEEPSILENCE_BUFF', 'jinyan'], ['RITUALOFPACTBUF', 'ritualOfPactBuf'], ['RITUALOFPACTDELAYBUF', 'ritualOfPactDelayBuf'], ['RITUALOFPACTBUFX', 'ritualOfPactBufX'], ['RITUALOFPACTDELAYBUFX', 'ritualOfPactDelayBufX'], ['RITUALOFPACTBUFXX', 'ritualOfPactBufXX'], ['RITUALOFPACTDELAYBUFXX', 'ritualOfPactDelayBufXX']].map(([k, v]) => [PB[k], `images/EmbedImages/buffer/${v}.png`]));
const heroStatus = map([[HC.HERO_FREE_STATU, 'spare'], [HC.HERO_CHIEF_STATU, 'mayor'], [HC.HERO_GUARD_STATU, 'camp'], [HC.HERO_SEND_STATU, 'march'], [HC.HERO_BACK_STATU, 'march'], [HC.HERO_SEIZED_STATU, 'captive']].map(([k, v]) => [k, `images/EmbedImages/castleInfo/heroStatus/${v}.png`]));

// The battle report viewer (WarReport.swf) has its own troop, fortification and resource pictures embedded
// (com.evony.factory.ImageManager_ts1Class...), where the client loads them from the art server.
export function useWarReportImages(){
  const e = (c: string) => 'embed:com.evony.factory.ImageManager_' + c;
  const troops = [TF.T_PEASANTS, TF.T_MILITIA, TF.T_SCOUTER, TF.T_PIKEMAN, TF.T_SWORDSMEN, TF.T_ARCHER, TF.T_LIGHTCAVALRY, TF.T_HEAVYCAVALRY, TF.T_CARRIAGE, TF.T_BALLISTA, TF.T_BATTERINGRAM, TF.T_CATAPULT];
  troops.forEach((t, i) => { troopsSmall[t] = e(`ts${i + 1}Class`); troopsLarge[t] = e(`tl${i + 1}Class`); });
  [TF.F_TRAP, TF.F_ABATIS, TF.F_ARROWTOWER, TF.F_ROLLINGLOGS, TF.F_ROCKFALL].forEach((f, i) => { fortSmall[f] = e(`cs${i + 1}`); fortBig[f] = e(`cc${i + 1}`); });
  for (const k of ['food', 'wood', 'stone', 'iron', 'gold']) resources[k] = e(k);
}

export const ImageManager = {
  getTroopLargeLogo: (t: number) => troopsLarge[t], getTroopSmallLogo: (t: number) => troopsSmall[t],
  getFortBigLogo: (t: number) => fortBig[t], getFortSmallLogo: (t: number) => fortSmall[t],
  getTechLogo: (t: number) => techs[t], getResourceLogo: (k: string) => resources[k],
  getAllianceLevelMap: (l: number) => alliance[l], getBufferMap: (k: string) => buffs[k], getHeroStatusImgMap: (s: number) => heroStatus[s],
  getCommonImg: (k: string) => (k === K.CommonConstants?.ITEM_MEDAL_ID ? 'images/icon/shop/Medal.png' : undefined),
  // field pictures are drawn by the map view (FieldImageMc); the windows get a description to draw
  getFieldImg: (type: number, level: number) => ({ $field: { type, level, power: 4 } }),
  getMcFieldImg: (type: number, power: number) => ({ $field: { type, level: 10, power } }),
};

const pick = (keys: string[]) => (i: number) => (keys[i] !== undefined ? msg(keys[i]) : '');
export const PlayerInfoTypeManager = {
  getTitle: pick(['平民', '骑士', '准男爵', '男爵', '子爵', '伯爵', '侯爵', '公爵', '下级亲王', '上级亲王']),
  getOffice: pick(['平民', '少尉', '上尉', '少校', '上校', '将军']),
  getState(s: number){ return ({ [CC.CASTLE_NOMAL_STATE]: msg('和平'), [CC.CASTLE_ANTI_BATTLE_STATE]: msg('免战'), [CC.CASTLE_FRESH_MAN_STATE]: msg('新手'), [CC.CASTLE_AT_WAR]: msg('战斗'), [CC.CASTLE_VACATION_STATE]: msg('休假'), [CC.CASTLE_DREAM_TRUCE_STATE]: msg('时间段休战') } as Record<number, string>)[s] ?? ''; },
};

const ORDER = [PB.INCGOLDPRODUCE_BUFF, PB.INCFOODPRODUCE_BUFF, PB.INCWOODPRODUCE_BUFF, PB.INCSTONEPRODUCE_BUFF, PB.INCIRONPRODUCE_BUFF, PB.PLAYERINCARMYATTACH_BUFF, PB.PLAYERINCARMYDEFENCE_BUFF, PB.TROOPRELIVE_BUFF, PB.PLAYERPEACE_BUFF];
const CM = K.CommonConstants ?? {};
const HIDDEN = [CM.INCGOLDPRODUCEEFFORTBUFF, CM.INCFOODPRODUCEEFFORTBUFF, CM.INCWOODPRODUCEEFFORTBUFF, CM.INCSTONEPRODUCEEFFORTBUFF, CM.INCIRONPRODUCEEFFORTBUFF, CM.DECPRODUCEMILITIAEFFORTBUFF, 'DecProduceCavalryEffortBuff', CM.DECPRODUCEMACHINEEFFORTBUFF, CM.DECPRODUCEBUILDEFFORTBUFF, CM.INCCASTLESUPPORTEFFORTBUFF, CM.INCGETITEMRATEAFTERWAREFFORTBUFF, CM.INCHURTEDSOLIDEREFFORTBUFF, 'TruceAgreementBuff', 'DecProcduceCavalryEffortBuf'];
export const BuffManager = {
  // a stable sort by the client's buff order (unknown buffs count as the first)
  sortBuffArray<T extends { typeId?: string }>(a: T[]){ const id = (t?: string) => Math.max(0, ORDER.indexOf(t)); return a.slice().sort((x, y) => id(x.typeId) - id(y.typeId)); },
  buffFilter<T extends { typeId?: string }>(a: T[]){ return a.filter(b => !HIDDEN.includes(b.typeId)); },
};

export const MAP_SIZE = 800;
export class Coordinate {
  x: number; y: number;
  constructor(fieldId: number){ this.x = fieldId % MAP_SIZE; this.y = Math.floor(fieldId / MAP_SIZE); }
  static toId(x: number, y: number){ return ((y % MAP_SIZE + MAP_SIZE) % MAP_SIZE) * MAP_SIZE + ((x % MAP_SIZE + MAP_SIZE) % MAP_SIZE); }
}
