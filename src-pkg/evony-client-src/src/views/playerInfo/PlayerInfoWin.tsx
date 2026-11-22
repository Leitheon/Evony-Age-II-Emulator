// PlayerInfoWin.as: the lord's profile. Portrait (change it once: PlayerFaceSelect), name (NameChangeWin), alliance,
// office, title, population, cities, heroes, rank, prestige, honor, state (StageChangeWin: normal, truce, vacation),
// flag (FlagChangeWin), the Security Code, and the heroes with where they are and which ones other lords see.
// Also HeroSelect.as: recruit a hero with a portrait and rerolled attributes.
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, setCurCastle, serverNow } from '../../state/game';
import { ui } from '../../state/ui';
import { windows, closeAll, switchToBuildingWindow } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { LogoEumDefine } from '../../shims/eum';
import { Coordinate } from '../../shims/factory';
import { checkItem } from '../../shims/conditions';
import { funcWindow, playerPopup, selfEvents, registerPlayerFlex } from '../../shims/playerFlex';
import { hasItem, castleId, sha1, showAddFund } from '../../shims/playerUtil';
import { shared } from '../../shims/commonState';
import { showSecurityCode } from './Security';
import C from '../../data/constants.json';
import type { CastleBean, HeroBean, PlayerBean } from '../../net/protocol';

const HC = (C as any).HeroConstants, BC = (C as any).BuildingConstants, CM = (C as any).CommonConstants;

interface HeroListBean { id: number; name: string; level: number; attack: number; politics: number; intelligence: number; location: string; selected: boolean }

// UIUtil.checkOffice: past beginner's days, or a Town Hall above level 4 somewhere
export function checkOffice(){
  const s = game.get(), created = s.info?.createrTime ?? 0;
  if (created && Math.trunc((serverNow() - created) / 86400000) - (CM.FRESH_PLAYER_DAY_MAX ?? 7) >= 0) return true;
  return s.castles.some(c => (c.buildings ?? []).some(b => b.typeId === BC.TYPE_TOWN_HALL && (b.level ?? 0) > 4));
}
// heroLoca: the city, or the valley a guarding hero is camped in
function heroLoca(castles: CastleBean[], id: number){
  let loc: string | undefined;
  for (const c of castles) for (const h of c.heros ?? []){
    if (h.id !== id) continue;
    if (h.status === HC.HERO_GUARD_STATU){
      for (const f of c.fields ?? []) for (const a of f.armys ?? []) if ((a as any).heroid === id || (a as any).heroId === id) loc = f.name + ' Lv' + f.level;
    } else loc = c.name;
  }
  return loc ?? '';
}
const shownIds = (p: PlayerBean | null) => new Set((p?.setshowinfro ?? []).map(x => x.selectshowheroid));
// getHeroList + sortByLevel
function heroList(p: PlayerBean | null, castles: CastleBean[]): HeroListBean[] {
  const shown = shownIds(p), out: HeroListBean[] = [];
  for (const c of castles) for (const h of c.heros ?? []){
    if (h.status === HC.HERO_SEIZED_STATU) continue;
    out.push({ id: h.id ?? 0, name: h.name ?? '', level: h.level ?? 0, attack: (h.attack ?? 0) + (h.power ?? 0), politics: (h.politics ?? 0) + (h.management ?? 0),
      intelligence: (h.intelligence ?? 0) + (h.stratagem ?? 0), location: heroLoca(castles, h.id ?? 0), selected: shown.has(h.id) });
  }
  return out.sort((a, b) => b.level - a.level);
}
const findHero = (id: number): { castle: CastleBean; hero: HeroBean } | null => {
  for (const c of game.get().castles) for (const h of c.heros ?? []) if (h.id === id) return { castle: c, hero: h };
  return null;
};

const usePlayerInfoWin: UseHook = () => {
  const player = useSelect(game, s => s.player), info = useSelect(game, s => s.info), castles = useSelect(game, s => s.castles), buffs = useSelect(game, s => s.buffs);
  useSelect(windows, s => (s.event === 'PlayerInfoWin.open' ? s.seq : 0));
  // checkBuffs
  const playerPeaceBuff = buffs.some(b => b.typeId === 'PlayerPeaceBuff' || b.typeId === 'PlayerPeaceUniteServerBuff');
  const playerPeaceCoolDownBuff = buffs.some(b => b.typeId === 'PlayerPeaceCoolDownBuff');
  const playerNewBuff = !checkOffice();
  const stateText = playerPeaceBuff ? msg('免战') : playerNewBuff ? msg('新手') : msg('正常');
  return {
    vars: {
      player: { ...player, castles }, playerInfoBean: info ?? {}, heroList: heroList(player, castles), playerPeaceBuff, playerNewBuff,
      totalPeople: castles.reduce((n, c) => n + Number((c.resource as any)?.curPopulation ?? 0), 0),   // setPopTotal
      heroTotal: castles.reduce((n, c) => n + (c.heros?.length ?? 0), 0),                                // setHeroTotal
    },
    on: {
      __changePicBtn_click: () => showPlayerFaceSelect(),
      __changeNameBtn_click: () => showNameChangeWin(),
      // btnHandle
      __statusChangeBtn_click: () => { if (!playerPeaceBuff || !playerPeaceCoolDownBuff) showStageChangeWin(stateText); else alertWin(msg('免战状态或免战冷却状态中不能再使用免战')); },
      __flagChangeBtn_click: () => showFlagChangeWin(),
      __accProtectBtn_click: () => import('./Security').then(m => m.showAccountProtectionWin()),
      ___PlayerInfoWin_Button5_click: () => showSecurityCode(),
      ___PlayerInfoWin_Image1_click: () => {},
    },
  };
};

// The hero list's cells: the name opens the hero (HeroProperties), the place goes there, the box shows the hero
// to other lords (hero.SetShowHeroId).
function onClickHero(b: HeroListBean | undefined){
  const hit = b && findHero(b.id); if (!hit) return;
  // new HeroProperties()._heroMes = hero: the Feasting Hall task's window
  import('../herosMansion/HeroProperties').then(m => m.showHeroProperties(hit.hero))
    .catch(() => playerPopup('view.module.herosMansion.HeroProperties', viewCode.get('view.module.herosMansion.HeroProperties'), { modal: false, params: { _heroMes: hit.hero } }));
}
function onClickLocation(b: HeroListBean | undefined){
  const hit = b && findHero(b.id); if (!hit) return;
  if (hit.hero.status !== HC.HERO_GUARD_STATU){ closeAll(); setCurCastle(hit.castle.id!); ui.set({ view: 'town' }); return; }
  for (const f of hit.castle.fields ?? []) for (const a of f.armys ?? []) if ((a as any).heroid === b!.id || (a as any).heroId === b!.id){
    const co = new Coordinate(f.id ?? 0);
    // CurFieldView.show(field, coordinate, "(x,y)"): the office task's window
    import('../office/OfficePopups').then(m => m.showCurFieldView(f, co, `(${co.x},${co.y})`))
      .catch(() => playerPopup('view.module.office.CurFieldView', viewCode.get('view.module.office.CurFieldView'), { modal: false, params: { fieldBean: f } }));
    return;
  }
}
function changeHero(b: HeroListBean | undefined){
  if (!b) return;
  cmd('hero.SetShowHeroId', { heroid: b.id, bAddOrDel: !b.selected }).then(r => {
    if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
    const p = game.get().player; if (p) game.set({ player: { ...p, setshowinfro: r.selectheroids ?? [] } });   // onSetShowHero
  });
}
const heroCell: UseHook = (_api, params) => ({ on: {
  ___PlayerInfoWin_inlineComponent1_Label1_click: () => onClickHero(params?.data),
  ___PlayerInfoWin_inlineComponent2_Label1_click: () => onClickLocation(params?.data),
  __chkBox_click: () => changeHero(params?.data),
} });

// ---------- PlayerFaceSelect: the portrait and gender, once ----------
export function showPlayerFaceSelect(){
  playerPopup('view.module.playerInfo.PlayerFaceSelect', (api) => {
    const info = game.get().info;
    const [st, setSt] = useState(() => {
      const sex = info?.sex ?? 0, arr = sex === 0 ? LogoEumDefine.getMalePlayerLogoArray() : LogoEumDefine.getFemalePlayerLogoArray();
      return { sex, SexFlag: sex === 0, arr, idx: Math.max(0, arr.indexOf(info?.faceUrl ?? '')) };
    });
    const change = (d: number) => setSt(s => { let i = s.idx + d; if (i < 0) i = s.arr.length - 1; else if (i >= s.arr.length) i = 0; return { ...s, idx: i }; });
    // handleSex: the other set of faces, from the first
    const sex = (n: number) => setSt(s => ({ ...s, sex: n, arr: n === 0 ? LogoEumDefine.getMalePlayerLogoArray() : LogoEumDefine.getFemalePlayerLogoArray(), idx: 0 }));
    const faceSource = st.arr[st.idx];
    return {
      vars: { SexFlag: st.SexFlag, faceSource },
      on: {
        ___PlayerFaceSelect_Button1_click: () => change(-1), ___PlayerFaceSelect_Button2_click: () => change(1),
        '_PlayerFaceSelect_RadioButton1.click': () => sex(0), '_PlayerFaceSelect_RadioButton2.click': () => sex(1),
        ___PlayerFaceSelect_Button3_click: () => cmd('common.changeUserFace', { faceUrl: faceSource, sex: st.sex }).then(r => {
          if (!r.ok) return;
          alertWin(msg('成功更改头像'));
          game.set(s => ({ info: { ...s.info, faceUrl: faceSource }, player: s.player ? { ...s.player, changedFace: true } : s.player }));
          api.close?.();
        }),
        ___PlayerFaceSelect_Button4_click: () => api.close?.(),
      },
    };
  }, { mine: true });
}

// ---------- NameChangeWin: a new lord name (New ID) ----------
const isChinese = (c: string) => /^[Α-￥]+$/.test(c.trim());
const specialChar = (s: string) => /["' ]/.test(s);   // InputTextFilter.specialCharFilter
export function showNameChangeWin(){
  playerPopup('view.module.playerInfo.NameChangeWin', (api) => {
    useEffect(() => { api.set('nameInput', { text: '' }); }, []);
    return {
      vars: { playerInfo: game.get().info ?? {} },
      on: {
        // textChange: ten units at most, a Chinese character counting two
        __nameInput_change: e => {
          const t = String(e.value ?? api.get('nameInput').text ?? ''); let n = 0;
          for (let i = 0; i < t.length; i++){ n += isChinese(t[i]) ? 2 : 1; if (n > 10){ api.set('nameInput', { text: t.substring(0, i) }); break; } }
        },
        __flagSubmitBtn_click: () => {
          const name = String(api.get('nameInput').text ?? '');
          if (specialChar(name)){ alertWin(msg('输入名字不合法')); return; }
          cmd('city.modifyUserName', { userName: name, itemId: 'player.name.1.a' }).then(r => { if (r.ok === OK){ alertWin(msg('成功更改君主名')); api.close?.(); } else alertWin(r.errorMsg ?? ''); });
        },
        ___NameChangeWin_Button2_click: () => api.close?.(),
      },
    };
  }, { mine: true });
}

// ---------- FlagChangeWin: the flag (National Flag) ----------
export function showFlagChangeWin(){
  playerPopup('view.module.playerInfo.FlagChangeWin', (api) => {
    useEffect(() => { api.set('flagInput', { text: '' }); }, []);
    const modify = () => {
      const flag = String(api.get('flagInput').text ?? '');
      cmd('city.modifyFlag', { newFlag: flag }).then(r => {
        if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
        alertWin(msg('成功更改旗号'));
        game.set(s => ({ info: { ...s.info, flag } }));
        api.close?.();
      });
    };
    return {
      vars: { playerInfo: game.get().info ?? {} },
      on: {
        __flagSubmitBtn_click: () => {
          if (hasItem('consume.changeflag.1')){
            if (specialChar(String(api.get('flagInput').text ?? ''))) alertWin(msg('输入名字不合法')); else modify();
          } else alertWin(msg('物品不足确定购买'), yes => { if (!yes) return; if (checkItem('consume.changeflag.1', 1)) modify(); else showAddFund(); });
        },
        ___FlagChangeWin_Button2_click: () => api.close?.(),
      },
    };
  }, { mine: true });
}

// ---------- StageChangeWin: normal, truce (Truce Agreement) or vacation ----------
export function showStageChangeWin(currState: string){
  const choiseArr = [{ label: msg('正常'), data: 0 }, { label: msg('免战'), data: 1 }, { label: msg('休假'), data: 2 }];
  playerPopup('view.module.playerInfo.StageChangeWin', (api) => {
    // onStageChangeChoose
    const choose = (i: number) => {
      const v = i === 2;
      api.set('cboxAutoExtend', { visible: v }); api.set('lblDays', { visible: v, includeInLayout: v }); api.set('edtDays', { visible: v, includeInLayout: v });
      api.set('stateChoise', { width: v ? 100 : 190 }); api.set('txtStatusDes', { text: msg(v ? '休假状态更改' : '更改状态描述') });
    };
    useEffect(() => { api.set('statePassword', { text: '' }); choose(Number(api.get('stateChoise').selectedIndex ?? 0)); }, []);
    const close = () => api.close?.();
    const pw = () => sha1(String(api.get('statePassword').text ?? ''));
    const stopWar = () => cmd('city.setStopWarState', { ItemId: 'player.peace.1', passWord: pw() }).then(r => { if (r.ok === OK){ alertWin(msg('成功使用外交书')); close(); } else alertWin(r.errorMsg ?? ''); });
    const furlough = () => {
      const days = parseInt(String(api.get('edtDays').text ?? '2')), auto = api.get('cboxAutoExtend').selected ?? true;
      cmd('furlough.isFurlought', { playerId: game.get().info?.id, day: days, password: pw(), isAutoFurlough: !!auto }).then(r => {
        if (r.ok === 1){ close(); location.reload(); }   // setPlayerBean + REPLAYGAME: the game starts over on the holiday screen
        else alertWin(r.errorMsg ?? '');
      });
    };
    const submit = () => {
      if (String(api.get('statePassword').text ?? '') === ''){ alertWin(msg('请输入密码')); return; }
      const i = Number(api.get('stateChoise').selectedIndex ?? 0);
      if (choiseArr[i]?.data === 1){
        if (hasItem('player.peace.1')) stopWar();
        else alertWin(msg('物品不足确定购买'), yes => { if (!yes) return; if (checkItem('player.peace.1', 1)) stopWar(); else showAddFund(); });
      } else if (i === 2){
        const t = String(api.get('edtDays').text ?? '2'), days = parseInt(t);
        if (days < 2 || t.length === 0) alertWin(msg('休假天数提示'));
        else if (game.get().enemyArmys.length > 0) alertWin(msg('UnderAttackingAlert'), yes => { if (yes) furlough(); }, 'Yes', 'No');
        else furlough();
      } else {
        cmd('common.delUniteServerPeaceStatus', {});
        game.set(s => ({ buffs: s.buffs.filter(b => b.typeId !== 'PlayerPeaceUniteServerBuff') }));
        close();
      }
    };
    return {
      vars: { _currState: currState, choiseArr },
      on: { __stateSubmitBtn_click: submit, __statePassword_enter: submit, __stateChoise_change: e => choose(e.index ?? 0), ___StageChangeWin_Button2_click: close },
    };
  }, { mine: true });
}

// ---------- HeroSelect: recruit a hero ----------
export function showHeroSelect(){
  playerPopup('view.module.playerInfo.HeroSelect', (api) => {
    const info = game.get().info;
    const [arr] = useState(() => [...LogoEumDefine.getMalePlayerLogoArray(), ...LogoEumDefine.getFemalePlayerLogoArray()]);
    const [idx, setIdx] = useState(() => Math.max(0, arr.indexOf(info?.faceUrl ?? '')));
    const [resetCount, setResetCount] = useState(0);
    // calCost: a reset costs more with each attribute kept
    const calCost = (n = resetCount, now: Record<string, boolean> = {}) => {
      if (n !== 0) return;
      const k = ['chk1', 'chk2', 'chk3'].filter(id => now[id] ?? api.get(id).selected).length;
      api.set('txtCost', { text: k === 1 ? 'This reset costs 20 coins and 20,000 gold' : k === 2 ? 'This reset costs 40 coins and 40,000 gold' : 'This reset costs 10 coins and 10,000 gold' });
    };
    const onHeroResponse = (r: any) => {
      if (!r.ok){ alertWin(r.errorMsg ?? ''); return; }
      const b = r.randomherobean ?? {};
      setResetCount(b.resetcount ?? 0); calCost(b.resetcount ?? 0);
      api.set('PoliticsTxt', { text: String(b.management ?? '') }); api.set('AttackTxt', { text: String(b.power ?? '') }); api.set('IntelligenceTxt', { text: String(b.stratagem ?? '') });
    };
    useEffect(() => { api.set('playername', { text: info?.userName ?? '' }); cmd('hero.GetRandomHero', {}).then(onHeroResponse); }, []);
    // onLockChange: not all three
    const lock = (me: string, a: string, b: string) => (e: any) => { if (api.get(a).selected && api.get(b).selected){ api.set(me, { selected: false }); return; } calCost(resetCount, { [me]: !!e?.value }); };
    const reset = () => cmd('hero.RetSetHeroAttri', { lockmanagement: !!api.get('chk1').selected, lockpower: !!api.get('chk2').selected, lockstratagem: !!api.get('chk3').selected, busecoin: false }).then(onHeroResponse);
    const faceSource = arr[idx];
    return {
      vars: { faceSource },
      on: {
        ___HeroSelect_Button1_click: () => setIdx(i => (i - 1 < 0 ? arr.length - 1 : i - 1)), ___HeroSelect_Button2_click: () => setIdx(i => (i + 1 >= arr.length ? 0 : i + 1)),
        __chk1_change: lock('chk1', 'chk2', 'chk3'), __chk2_change: lock('chk2', 'chk1', 'chk3'), __chk3_change: lock('chk3', 'chk1', 'chk2'),
        // onReset: ask first unless told not to (AlertWinCost)
        ___HeroSelect_Button3_click: () => { if (shared.costSure) alertWin(String(api.get('txtCost').text ?? ''), yes => { if (yes) reset(); }, 'Ok', 'Cancel'); else reset(); },
        // onRecruit: then the Feasting Hall
        ___HeroSelect_Button4_click: () => {
          const name = String(api.get('playername').text ?? ''); if (!name.length) return;
          cmd('hero.GenSaveRandomHero', { castleid: castleId(), heroname: name, faceurl: faceSource }).then(r => {
            if (r.ok !== 1){ alertWin(r.errorMsg ?? ''); return; }
            api.close?.();
            const b = (game.get().castles.find(c => c.id === castleId())?.buildings ?? []).find(x => x.typeId === BC.TYPE_HEROS_MANSION);
            if (b) switchToBuildingWindow('HerosMansion.show', b);
          });
        },
        ___HeroSelect_Button5_click: () => api.close?.(),
      },
    };
  }, { mine: true });
}

export function register(){
  registerPlayerFlex();
  funcWindow('view.module.playerInfo.PlayerInfoWin', usePlayerInfoWin);
  for (const n of [1, 2, 3]) viewCode.set(`view.module.playerInfo.PlayerInfoWin_inlineComponent${n}`, heroCell);
  selfEvents('view.module.playerInfo.PlayerInfoWin_inlineComponent1'); selfEvents('view.module.playerInfo.PlayerInfoWin_inlineComponent2');
}
