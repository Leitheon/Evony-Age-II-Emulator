// FieldInfoWin.as: the window for the map tile the player clicked (MainWin.showNew; the map puts the tile in
// mapState's fieldInfo store, as Map.onShowMsg called showNew.refresh(tile)): its name and picture, the lord, the
// state of a city, and what can be done there: enter, scout, attack, reinforce, transport, colonize, declare war,
// uprise, policies, build a city, stratagems, mail, the lord's heroes, bookmark. Also ButtonWithIcon.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle, setCurCastle } from '../../state/game';
import { ui } from '../../state/ui';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { msg, msg2 } from '../../data/client';
import { ImageManager, Coordinate } from '../../shims/factory';
import { liveResource } from '../../shims/resources';
import { FC, OC, BC, ItemManager } from '../../shims/military';
import { nested } from '../ui/kit';
import { showSpeedupItemSelector, SpeedType } from '../ui/speedup';
import { fieldInfo, hideFieldInfo } from '../world/mapState';
import type { MapTile } from '../world/MapTile';
import { showPoliciesView } from './PoliciesView';
import C from '../../data/constants.json';
import type { MapCastleBean } from '../../net/protocol';

const K = C as any, DW = K.DeclaredWarConstants, AC = K.AllianceConstants, CC = K.ColonyConstants, AR = K.ArmyConstants, CM = K.CommonConstants;
const WAR_END_ADD = 174600000, WAR_DECLARE_END_ADD = 1800000;
const mapSizeX = () => game.get().player?.mapSizeX || 800;
const me = () => game.get().info;

const getCastleName = (l: number) => msg(l < 4 ? '村庄' : l <= 6 ? '小镇' : l <= 9 ? '要塞' : l === 10 ? '城池' : '') || ' ';
const getNpcCastleName = (l: number) => (l < 4 ? msg('野蛮人村庄') : l <= 6 ? msg('野蛮人小镇') : l <= 9 ? msg('野蛮人要塞') : l === 10 ? msg('野蛮人城池') : ' ');
// UIUtil.judgeTime / judgeTimeBeginner: whole days since the lord began; checkOffice: past beginner's protection
const daysPlayed = () => Math.trunc((Date.now() - (me()?.createrTime ?? Date.now()) - game.get().timeDiff) / 1000 / 3600 / 24);
const checkOffice = () => daysPlayed() - (CM.FRESH_PLAYER_DAY_MAX ?? 7) >= 0 || game.get().castles.some(c => (c.buildings ?? []).some(b => b.typeId === BC.TYPE_TOWN_HALL && (b.level ?? 0) > 4));
// remainTime: "1h 2m" (seconds only under an hour)
function remainTime(end: number){
  let left = Math.trunc((end + game.get().timeDiff - Date.now()) / 1000), s = '';
  if (left < 0) return s;
  const h = Math.trunc(left / 3600); if (h > 0) s += h + msg('时') + ' ';
  const m = Math.trunc(left / 60) % 60; if (s.length > 0 || m > 0) s += m + msg('分') + ' ';
  if (h === 0) s += (left % 60) + msg('秒');
  return s;
}

interface State {
  tile: MapTile | null; fieldX: number; fieldY: number; fieldId: number; fieldBuildId: number; imgSrc: any; castleLevelName: string; fieldName: string; fieldDesc: string;
  hasTrainingField: boolean; isCanBuild: boolean; isMineCastle: boolean; isMineField: boolean; isBuildVisible: boolean; isCurField: boolean;
  bean: MapCastleBean | null; isCanSendMail: boolean; isCanTrans: boolean; isCanSend: boolean; isCanAddcl: boolean; declareWarVisible: boolean; colonyBtnVisible: boolean;
  isProtect: boolean; xuanzhanTooltip: string; attackBtnEnabled: boolean; attackTooltip: string | null; hasTrainingFieldTooltip: string; isCanPolicies: boolean;
}
const blank = (): State => ({ tile: null, fieldX: 0, fieldY: 0, fieldId: 0, fieldBuildId: 0, imgSrc: null, castleLevelName: '', fieldName: '', fieldDesc: '', hasTrainingField: false, isCanBuild: false,
  isMineCastle: false, isMineField: false, isBuildVisible: false, isCurField: false, bean: null, isCanSendMail: false, isCanTrans: false, isCanSend: false, isCanAddcl: false,
  declareWarVisible: false, colonyBtnVisible: false, isProtect: false, xuanzhanTooltip: '', attackBtnEnabled: false, attackTooltip: null, hasTrainingFieldTooltip: '', isCanPolicies: false });
let st = blank();

// getIsMineField (and the field to build on), getIsMineCastle, checkIsBuilding
function isMineField(){ for (const c of game.get().castles) for (const f of c.fields ?? []) if (f.id === st.fieldId){ st.fieldBuildId = f.id!; return true; } return false; }
const isMineCastle = () => game.get().castles.some(c => c.fieldId === st.fieldId && st.fieldId !== curCastle()?.fieldId);
const isBuilding = () => game.get().selfArmys.some(a => st.fieldBuildId === a.targetFieldId && a.missionType === OC.ARMY_MISSION_CONSTRUCT && a.direction === AR.ARMY_FORWARD);
// isFitCondition: 10,000 of each resource, 250 workers, and a title with room for another city
function isFitCondition(){
  const c = curCastle(), r = liveResource(c);
  return !!r && r.wood >= 10000 && r.food >= 10000 && r.gold >= 10000 && r.stone >= 10000 && r.iron >= 10000 && (c?.troop?.peasants ?? 0) >= 250 && (me()?.titleId ?? 0) >= game.get().castles.length;
}

// refresh(tile)
function refresh(tile: MapTile){
  const s = blank(); st = s;
  s.tile = tile;
  s.hasTrainingField = (curCastle()?.buildings ?? []).some(b => b.typeId === BC.TYPE_TRAINNING_FEILD);
  const a = tile.getAddress(); s.fieldX = a.x; s.fieldY = a.y; s.fieldId = mapSizeX() * s.fieldY + s.fieldX;
  const pos = `(${a.x},${a.y})`, type = tile.fieldType, power = tile.getPowerLevel(), level = tile.getLevel();
  if (type === FC.TYPE_NPC){
    if (power < 4){
      s.imgSrc = ImageManager.getMcFieldImg(FC.TYPE_CASTLE, power);
      s.castleLevelName = 'Historic City ' + tile.getFieldName() + ['. City ', '. Fort ', '. Town ', '. Village '][power];
    } else { s.imgSrc = ImageManager.getFieldImg(FC.TYPE_CASTLE, level); s.castleLevelName = getCastleName(level); }
  } else if (type === FC.TYPE_CASTLE){ s.imgSrc = tile.mapCastleBean?.playerLogoUrl ?? null; s.castleLevelName = getCastleName(level); }
  else s.imgSrc = ImageManager.getFieldImg(type, level);
  if (tile.isCastle()){
    if (type === FC.TYPE_NPC){
      if (power < 4){ s.fieldName = tile.getFieldName(); s.fieldDesc = msg2(s.fieldName); }
      else { s.fieldName = getNpcCastleName(level); s.fieldDesc = msg('野蛮人城池的说明'); }
    } else s.fieldName = tile.getFieldName() + ' ' + pos;
  } else s.fieldName = tile.getFieldName() + ' ' + msg('等级（简）') + level + ' ' + pos;
  cmd('field.getOtherFieldInfo', { castleId: curCastle()!.id, fieldId: s.fieldId });
  s.isCanBuild = isMineField() && type === FC.TYPE_FLAT && isFitCondition() && !isBuilding();
  s.isMineCastle = isMineCastle(); s.isMineField = isMineField();
  s.isBuildVisible = s.isMineField && type === FC.TYPE_FLAT;
  s.isCurField = s.fieldId === curCastle()?.fieldId;
}
// checkToolTip: may the city be attacked now (a declared war's preparation, a lord on vacation)
function checkToolTip(){
  const b = st.bean;
  if (!st.hasTrainingField){ st.attackBtnEnabled = false; st.attackTooltip = msg('请先建造校场'); st.hasTrainingFieldTooltip = msg('请先建造校场'); return; }
  st.hasTrainingFieldTooltip = '';
  if (!b) return;
  if (b.furlough){
    if (b.powerLevel !== FC.POWER_NORMAL) st.attackBtnEnabled = true;
    else { st.attackBtnEnabled = false; st.attackTooltip = msg('休假无法宣战'); }
  } else if (!(b.type === FC.TYPE_CASTLE && b.powerLevel === FC.POWER_NORMAL) || b.relation === AC.ENEMY_ALLIANCE){ st.attackBtnEnabled = true; st.attackTooltip = null; }
  else if (b.declaredWarStatus === DW.STATUS_PREPARATIONS){ st.attackBtnEnabled = false; st.attackTooltip = 'War begins in ' + (remainTime((b.declaredWarStartTime ?? 0) + WAR_DECLARE_END_ADD) || '1m'); }
  else if (b.declaredWarStatus === DW.STATUS_WAR){ st.attackBtnEnabled = true; st.attackTooltip = 'War ends in ' + (remainTime((b.declaredWarStartTime ?? 0) + WAR_END_ADD) || '1m'); }
  else st.attackTooltip = null;
}
// onOtherFieldInfo
function onOtherFieldInfo(r: any){
  if (!st.tile || r.ok !== OK || !r.bean) return;
  const b: MapCastleBean = r.bean, s = st, cur = curCastle();
  if (s.tile!.fieldType === FC.TYPE_CASTLE && s.imgSrc == null) s.imgSrc = b.playerLogoUrl ?? null;
  s.bean = b;
  s.isCanSendMail = b.userName != null && b.userName !== me()?.userName;
  s.isCanTrans = !!b.canTrans && s.fieldId !== cur?.fieldId;
  s.isCanSend = (!!b.canSend && s.fieldId !== cur?.fieldId) || isMineField() || isMineCastle();
  s.isCanAddcl = s.tile!.fieldType === FC.TYPE_CASTLE && b.userName !== me()?.userName;
  s.declareWarVisible = b.declaredWarStatus === DW.STATUS_PEACE && b.relation === AC.MIDDLE_ALLIANCE && b.type === FC.TYPE_CASTLE && b.powerLevel === FC.POWER_NORMAL;
  s.colonyBtnVisible = ((!!b.canOccupy && !s.isProtect && !b.freshMan && !b.furlough) || b.declaredWarStatus === DW.STATUS_PREPARATIONS || b.declaredWarStatus === DW.STATUS_WAR) && b.colonialRelation === CC.COLONY_RELATION_FREE && b.powerLevel === FC.POWER_NORMAL;
  s.isProtect = !checkOffice() && daysPlayed() < 7;
  s.xuanzhanTooltip = s.isProtect ? msg('新手保护期内无法进行该操作') : b.freshMan ? msg('无法对新手玩家，同盟玩家，友盟玩家提出宣战') : '';
  checkToolTip();
  s.isCanPolicies = (cur?.powerlevel ?? 4) < 4 && !s.isCanSend && !(s.isCurField || s.isMineField || s.isMineCastle) && (s.tile!.fieldType === FC.TYPE_CASTLE || s.tile!.fieldType === FC.TYPE_NPC);
}

const useFieldInfoWin: UseHook = (api) => {
  const tile = useSelect(fieldInfo, s => s.tile), seq = useSelect(fieldInfo, s => s.seq);
  const render = () => api.setVars({ v: (api.vars.v ?? 0) + 1 });
  useEffect(() => { if (tile){ refresh(tile); render(); } else st = blank(); }, [seq]);
  useEffect(() => {
    const offs = [
      net.on('field.getOtherFieldInfo', (r: any) => { if (st.tile && r.ok === OK && r.bean?.id === st.fieldId){ onOtherFieldInfo(r); render(); } }),
      net.on('city.constructCastle', (r: any) => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); }),
      // setWarStatusSucess: the war's state changed: ask again
      net.on('server.DeclaredWarStatusChange', () => { if (st.tile) cmd('field.getOtherFieldInfo', { castleId: curCastle()!.id, fieldId: st.fieldId }); }),
    ];
    return () => offs.forEach(f => f());
  }, []);
  const s = st, b = s.bean;
  // onNewArmy: the march window with this place and mission
  const onNewArmy = (missionType: number) => {
    const t = s.tile;
    switchToFuncWindow('NewArmy.open', { x: s.fieldX, y: s.fieldY, missionType, isNpc: !t?.mapCastleBean || t.mapCastleBean.playerLogoUrl == null });
    hideFieldInfo();
  };
  return {
    vars: {
      ...s, tile: s.tile ?? { fieldType: -1, getFieldName: () => '', getLevel: () => 0 }, bean: b ?? {},
      attackBtnEnabled: s.attackBtnEnabled, attackTooltip: s.attackTooltip,
    },
    on: {
      ___FieldInfoWin_Button1_click: () => hideFieldInfo(),
      // onEnterCastle: one of the lord's cities (inside it), or one of its valleys (CurFieldView)
      ___FieldInfoWin_ButtonWithIcon1_click: () => {
        const c = game.get().castles.find(x => x.fieldId === s.fieldId);
        if (c){ setCurCastle(c.id!); ui.set({ view: 'town' }); hideFieldInfo(); return; }
        for (const cc of game.get().castles) for (const f of cc.fields ?? []) if (f.id === s.fieldId){
          const co = new Coordinate(f.id!);
          import('../office/OfficePopups').then(m => m.showCurFieldView(f, co, `(${co.x},${co.y})`)).catch(e => console.error(e));
          return;
        }
      },
      ___FieldInfoWin_ButtonWithIcon2_click: () => onNewArmy(OC.ARMY_MISSION_SCOUT),
      __attackBtn_click: () => onNewArmy(OC.ARMY_MISSION_OCCUPY),
      ___FieldInfoWin_ButtonWithIcon4_click: () => onNewArmy(OC.ARMY_MISSION_SEND),
      ___FieldInfoWin_ButtonWithIcon5_click: () => onNewArmy(OC.ARMY_MISSION_TRANS),
      ___FieldInfoWin_ButtonWithIcon9_click: () => onNewArmy(OC.ARMY_MISSION_COLONIZE),
      // DeclaredWar
      ___FieldInfoWin_ButtonWithIcon6_click: () => { if (b) cmd('common.declaredWarAgainstPlayer', { playerId: b.ownerPlayerId }).then(r => alertWin(r.ok === OK ? msg('宣战成功') : r.errorMsg ?? '')); },
      // uprise
      ___FieldInfoWin_ButtonWithIcon7_click: () => cmd('colony.uprise', { castleId: curCastle()!.id }).then(r => alertWin(r.ok === OK ? 'Uprise successfully' : r.errorMsg ?? '')),
      ___FieldInfoWin_ButtonWithIcon8_click: () => { if (b) showPoliciesView(b.id ?? 0, b.userName ?? null, b.powerLevel ?? 4); },
      // castleBuild: settle a city on this flat
      __buildBtn_click: () => {
        if (!isBuilding()){ st.isCanBuild = false; render(); cmd('city.constructCastle', { castleId: curCastle()!.id, fieldId: s.fieldBuildId, isTroopBack: true }); }
        else alertWin(msg('已在建城'), null);
      },
      // trickApply: the stratagem items (on one's own cities, or on others')
      __trickBtn_click: () => showSpeedupItemSelector(s.isCurField || s.isMineField || s.isMineCastle ? ItemManager.trickMineCastleArray : ItemManager.trickCastleItemArray,
        item => { if (b) cmd('shop.useTrickItem', { castleId: b.id, armyid: 0, itemId: item.id }).then(r => alertWin(r.ok === OK ? msg('计谋使用成功') : r.errorMsg ?? '')); }, { speedType: SpeedType.JM }),
      ___FieldInfoWin_ButtonWithIcon12_click: () => { if (b?.userName){ const n = b.userName; import('../mail/MailWin').then(m => m.writeMailToPlayer(n)).catch(e => console.error(e)); hideFieldInfo(); } },
      // checkHero: the heroes the lord shows
      ___FieldInfoWin_ButtonWithIcon13_click: () => { if (b) cmd('hero.ShowPlayerHerosByUserName', { UserName: b.userName }).then(r => {
        if (r.ok !== OK) return alertWin(r.errorMsg ?? '');
        if ((r.heros ?? []).length > 0) import('../ui/dialogs').then(m => m.showOtherPlayerHero(r.heros ?? [])).catch(e => console.error(e));
        else alertWin(msg('未设置显示英雄'));
      }); },
      // sendCoordinatesCommand: bookmark the city
      ___FieldInfoWin_ButtonWithIcon14_click: () => { if (b) cmd('castle.saveCastleSignList', { id: b.id, x: s.fieldX, y: s.fieldY }).then((r: any) => {
        if (r.ok === OK) game.set(g => ({ player: g.player ? { ...g.player, castleSignBean: r.castleSignInfoArr ?? g.player.castleSignBean } : g.player }));
        else alertWin(r.errorMsg ?? '');
      }); },
    },
  };
};

// ButtonWithIcon: a b95 button with an icon at its left; its click is the parent's (ButtonWithIcon click="...")
const useButtonWithIcon: UseHook = (api, p) => {
  const enabled = p?.enabled !== false;
  useEffect(() => { api.set('myButton', { toolTip: p?.toolTip || undefined }); }, [p?.toolTip]);
  return {
    vars: { myName: p?.myLabel ?? '', myPath: p?.MyIcon ?? null, enabled },
    on: { 'myButton.click': () => { if (enabled) p?.$fire?.('click'); } },
  };
};

export function register(){
  viewCode.set('view.castle.world.FieldInfoWin', useFieldInfoWin);
  nested('view.castle.world.ButtonWithIcon', useButtonWithIcon);
}
