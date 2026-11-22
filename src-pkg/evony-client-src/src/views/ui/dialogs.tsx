// The client's small popups in view.ui (and ModifyCastleNameView): each has a show() as the AS's static show did.
//   GameOptionsWin, QuitGameWin, AddFavoriteWin, AddFundWin (+ gotoPurchasePage), RegisterInfoWin, ReportPlayerWin,
//   AlertWinEx, AlertWinCost, EffortFinishWin, HolidayTips, help, AmountInputUI, ModifyCastleNameView,
//   OtherPlayerHero, UICallEscape, UIEscapeCamp.
import { useEffect, useRef, useState } from 'react';
import { FlexView, viewCode, type UseHook } from '../../ui/flex/FlexView';
import { addPopup } from '../../ui/windows/popups';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { net, sha1 } from '../../net/socket';
import { msg } from '../../data/client';
import { game, curCastle } from '../../state/game';
import { ui } from '../../state/ui';
import { bus, useSelect } from '../../state/store';
import { ItemEumDefine } from '../../shims/eum';
import { CityLogoEumDefine } from '../../shims/eum';
import { shared, fbValue, embeddedRows } from '../../shims/commonState';
import { md5 } from '../../shims/commonHash';
import { openPopup, LEFT_OF_MIDDLE, soGet, soSet, validateEmail, textChange, alertIfFailed, callExport, useParentVars, Nested, nested } from './kit';
import C from '../../data/constants.json';
import type { HeroBean, QuestBean } from '../../net/protocol';

const K = C as any;
const player = () => game.get().player as any;
const info = () => game.get().info as any;
const userName = () => info()?.accountName ?? info()?.userName ?? '';
const homePage = () => new URL('/', location.href).toString();

// ---------- AlertWinEx / AlertWinCost: AlertWin with HTML text (and a "don't ask again" box) ----------
export function alertWinEx(text: string, onAnswer: ((yes: boolean) => void) | null = null, yes = 'Ok', no: string | null = 'Cancel'){
  // (its button texts start as 确定 / 取消 and other texts are replaced by them)
  const yesTxt = msg('确定'), noTxt = msg('取消');
  void yes;
  openPopup('view.ui.AlertWinEx', (api) => {
    const click = (v: boolean) => { api.close?.(); onAnswer?.(v); };
    useEffect(() => {
      // keyDownHandle: Enter answers yes; linkHandler: the text's links open the mobile game's page
      const k = (e: KeyboardEvent) => { if (e.key === 'Enter') click(true); };
      const l = (e: MouseEvent) => { const a = (e.target as Element)?.closest?.('a[data-event]'); if (a && a.closest('[data-v=_AlertWinEx_TextArea1]')){ e.preventDefault(); window.open('http://m.evony.com', '_blank'); } };
      window.addEventListener('keydown', k); document.addEventListener('click', l, true);
      return () => { window.removeEventListener('keydown', k); document.removeEventListener('click', l, true); };
    }, []);
    return {
      vars: { title: text, yesTxt, noTxt, hasNoBtn: onAnswer != null && no != null },
      on: { ___AlertWinEx_Button1_click: () => click(true), ___AlertWinEx_Button2_click: () => click(false), ___AlertWinEx_Button3_click: () => api.close?.() },
    };
  });
}
export function alertWinCost(text: string, onAnswer: ((yes: boolean) => void) | null = null, yes = 'Ok', no: string | null = 'Cancel'){
  const yesTxt = yes !== 'Ok' && yes !== 'Yes' && yes !== 'Get Key' ? msg('确定') : yes;
  const noTxt = no !== 'Cancel' && no !== 'No' ? msg('取消') : no;
  openPopup('view.ui.AlertWinCost', (api) => {
    const click = (v: boolean) => { api.close?.(); onAnswer?.(v); };
    useEffect(() => {
      const k = (e: KeyboardEvent) => { if (e.key === 'Enter') click(true); };
      window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
    }, []);
    return {
      vars: { title: text, yesTxt, noTxt, hasNoBtn: onAnswer != null && no != null },
      on: {
        ___AlertWinCost_Button1_click: () => click(true), ___AlertWinCost_Button2_click: () => click(false), ___AlertWinCost_Button3_click: () => api.close?.(),
        // onChange: "Do not show this again" (Context.bCostSure)
        __chk1_change: e => { if (e.value) shared.costSure = false; },
      },
    };
  });
}

// ---------- GameOptionsWin ----------
let changeIeSelected = false;   // the window was a singleton: its check boxes kept their state
let skipLoaded = false;
// GameOptionsWin.performanceOpt (0 none, 1 less, 2 more, 3 automatic by FPS), kept where the city scenes read it
export function performanceOpt(): number { try { const v = localStorage.getItem('evony.performanceOpt'); return v == null ? 3 : Number(v); } catch { return 3; } }
const useGameOptionsWin: UseHook = (api, params) => {
  const opened = useRef(!!params?.$sized);
  // MainWin opens it with popupView, which doesn't size it: open it again the size it is
  useEffect(() => { if (!opened.current){ api.close?.(); showGameOptions(); } }, []);
  const [updateBtn, setUpdateBtn] = useState(changeIeSelected);
  const [attack, setAttack] = useState<boolean>(!!player()?.isReceiveIncomingAttack);
  useEffect(() => {
    // init: the animation setting, "skip the opening", incoming attack mails
    let opt = performanceOpt();
    try { if (localStorage.getItem('evony.performanceOpt') == null) localStorage.setItem('evony.performanceOpt', String(opt)); } catch {}
    const radio = ['noAni', 'lessAni', 'moreAni', 'ByFpsAni'][opt] ?? 'ByFpsAni';
    for (const id of ['noAni', 'lessAni', 'moreAni', 'ByFpsAni']) api.set(id, { selected: id === radio });
    const skip = soGet('skipAnimation'); if (skip != null) api.set('skip', { selected: !!skip });
    api.set('hidelv', { selected: !ui.get().showBuildingLevel });
    api.set('changeIe', { selected: changeIeSelected });
    const fb = soGet('hideFbBar'); if (fb != null) api.set('hideFbBar', { selected: !!fb });
    skipLoaded = true;
  }, []);
  const close = () => api.close?.();
  const onResponse = (r: { ok: number; errorMsg?: string }) => { if (r.ok === OK) showAddEmail(); else alertWin(r.errorMsg ?? ''); };
  const setOpt = (v: number) => {
    for (const id of ['noAni', 'lessAni', 'moreAni', 'ByFpsAni']) api.set(id, { selected: ['noAni', 'lessAni', 'moreAni', 'ByFpsAni'][v] === id });
    try { localStorage.setItem('evony.performanceOpt', String(v)); } catch {}
    bus.emit('performanceOpt', v);
  };
  return {
    vars: { isIncomingAttackFlag: attack, updateBtn },
    on: {
      ___GameOptionsWin_Button5_click: close, __closeBtn_click: close,
      // modifyBuildingLevel
      __hidelv_click: () => ui.set(s => ({ showBuildingLevel: !s.showBuildingLevel })),
      // modifyIeTitle
      __changeIe_click: e => { changeIeSelected = !!e.value; if (e.value){ setUpdateBtn(true); api.set('ietitleName2', { text: '' }); } else setUpdateBtn(false); },
      // modifyBtnHandle: the browser's title (SetIeTitle) and the headline on the server
      __modifyBtn_click: () => { const t = String(api.get('ietitleName2').text ?? ''); document.title = t; cmd('common.changeHeadline', { headline: t }); },
      __skip_click: e => soSet('skipAnimation', !!e.value),
      // OnhideFbBar (the Facebook bar itself isn't shown by this client)
      __hideFbBar_click: e => soSet('hideFbBar', !!e.value),
      // OnAttackWarning
      __AttackWarning_click: e => {
        if (e.value){
          setAttack(true);
          if (player()?.isEvonyMember) cmd('common.setReceiveIncomingAttack', { isAccept: true }).then(onResponse);
          else alertWinEx('You need an Evony Member card to use this feature.  The Evony Member grants you Evony Membership for 30 days.  Evony members will receive Incoming Attack Warning Email immediately once per 4 hours when they are getting attacked.  Buy an Evony Member card?', yes => {
            // updateEmail
            if (yes){ cmd('common.setEovnyMember', {}); cmd('common.setReceiveIncomingAttack', { isAccept: true }).then(onResponse); }
            else { setAttack(false); api.set('AttackWarning', { selected: false }); }
          }, 'Yes', 'No');
        } else { setAttack(false); cmd('common.setReceiveIncomingAttack', { isAccept: false }); }
      },
      'noAni.click': () => setOpt(0), 'lessAni.click': () => setOpt(1), 'moreAni.click': () => setOpt(2), 'ByFpsAni.click': () => setOpt(3),
      // goForum
      ___GameOptionsWin_Button2_click: () => window.open(homePage(), '_blank'),
      // logoutGameHandle: back to the home page, or first offer to bookmark it
      __logoutGameBtn_click: () => {
        const so = soGet('addFavorite');
        const fav = so && so.accountName === info()?.accountName ? !!so.isFavorite : false;
        if (fav) location.reload(); else showAddFavorite();
      },
    },
  };
};
export function showGameOptions(){ return openPopup('view.ui.GameOptionsWin', useGameOptionsWin, { params: { $sized: true } }); }
void skipLoaded;

// ---------- QuitGameWin / AddFavoriteWin / AddFundWin / RegisterInfoWin ----------
export function showQuitGame(){
  openPopup('view.ui.QuitGameWin', (api) => ({ on: { __YesSubmitBtn_click: () => showRegisterInfo(), __NoSubmitBtn_click: () => api.close?.(), ___QuitGameWin_Button3_click: () => api.close?.() } }));
}
export function showAddFavorite(){
  openPopup('view.ui.AddFavoriteWin', (api) => ({
    on: {
      // btnHandle: remember the bookmark, then back to the home page (refreshPage)
      __YesSubmitBtn_click: () => { soSet('addFavorite', { accountName: info()?.accountName, isFavorite: true }); api.close?.(); location.reload(); },
      __NoSubmitBtn_click: () => api.close?.(), ___AddFavoriteWin_Button3_click: () => api.close?.(),
    },
  }));
}
// AddFundWin.gotoPurchasePage: the server's coins page (GameConfig.addFund + "&user=")
export function gotoPurchasePage(){ window.open(new URL(`/coins?from=game&user=${encodeURIComponent(userName())}`, location.href).toString(), '_blank'); }
export function showAddFund(){
  openPopup('view.ui.AddFundWin', (api) => ({
    on: { ___AddFundWin_Button1_click: () => { gotoPurchasePage(); api.close?.(); }, ___AddFundWin_Button2_click: () => api.close?.(), ___AddFundWin_Button3_click: () => api.close?.() },
  }), { offset: LEFT_OF_MIDDLE });
}
export function showRegisterInfo(flag = true){
  openPopup('view.ui.RegisterInfoWin', (api) => {
    const t = (id: string) => String(api.get(id).text ?? '');
    const register = () => {
      if (t('user_txt') === '' || t('regiserpass') === '' || t('regiserRepass') === '') return alertWin(msg('输入不能为空'), null);
      if (!validateEmail(t('user_txt'))) return alertWin(msg('邮箱格式不正确'), null);
      if (t('regiserpass').length < 6) return alertWin(msg('密码不能少于六位'), null);
      if (/^[Α-￥]+$/.test(t('regiserpass').trim())) return alertWin(msg('密码不合法'));
      if (t('regiserpass') !== t('regiserRepass')) return alertWin(msg('确认密码不正确'), null);
      // saveUnregisterInfo
      const pw = t('regiserpass').trim();
      cmd('common.saveUnregisteredPlayer', { account: t('user_txt').trim(), password: sha1(pw) + '=' + md5(pw) }).then(r => {
        if (r.ok !== OK) return alertWin(r.errorMsg ?? '');
        api.close?.();
        if (flag) showAddFavorite(); else alertWin('Save game successfully.');
      });
    };
    return {
      on: {
        __user_txt_change: e => textChange(api, 'user_txt', String(e.value ?? '')), __regiserpass_change: e => textChange(api, 'regiserpass', String(e.value ?? '')),
        __regiserRepass_change: e => textChange(api, 'regiserRepass', String(e.value ?? '')),
        __user_txt_enter: register, __regiserpass_enter: register, __regiserRepass_enter: register, __SaveSubmitBtn_click: register,
        ___RegisterInfoWin_Button2_click: () => api.close?.(),
      },
    };
  });
}

// ---------- ReportPlayerWin ----------
export function showReportPlayer(){
  openPopup('view.ui.ReportPlayerWin', (api) => ({
    on: {
      // onReportPalyerMail
      ___ReportPlayerWin_Button1_click: () => {
        const text = String(api.get('reportPlayerContent').text ?? '');
        if (text === '') return alertWin(msg('邮件内容不能为空'));
        cmd('mail.reportPlayer', { subject: 'In game Spam report ' + (info()?.userName ?? ''), content: text }).then(r => {
          if (r.ok === OK){ alertWin(msg('发送成功')); api.set('reportPlayerContent', { text: '' }); } else alertWin(r.errorMsg ?? '');
        });
      },
      ___ReportPlayerWin_Button2_click: () => api.close?.(), ___ReportPlayerWin_Button3_click: () => api.close?.(),
    },
  }));
}

// ---------- EffortFinishWin: an achievement's congratulations ----------
const GRATS = ['amazing.png', 'awesome.png', 'brilliant.png', 'excellent.png', 'glorious.png', 'incredible.png', 'magnificent.png', 'marvelous.png', 'perfect.png', 'splendid.png', 'Superb.png', 'wonderful.png'];
export function showEffortFinish(quest: QuestBean | null){
  // showGrats
  const vars: Record<string, any> = { grats: 'images/dynamicImages/effortfinish/' + GRATS[Math.floor(Math.random() * 12)], showBuffPic: false };
  if (quest){
    vars.des = `<FONT COLOR='#FBF805'>${String(quest.manual ?? '').toUpperCase()}</FONT>`;
    // parseDescription: "...:buffId/level" names the buff it gives
    const d = String(quest.description ?? ''), c = d.search(':');
    if (c !== -1){
      const slash = d.search('/'), buff = d.slice(c + 1, slash), lev = d.slice(slash + 1);
      vars.showBuffPic = true;
      const rows = embeddedRows('view.ui.EffortFinishWin_BuffxmlClass');
      const row = rows.find(r => r.id === buff);
      vars.smallPicPath = (row?.img ?? '') + lev + '.png';
      if (row) vars.toolTipStr = row.desc + String(Math.trunc(Number(row.per)) * Math.trunc(Number(lev))) + '%';
    }
    vars.imgPath = fbValue(Number(quest.questId))?.img || null;
    vars.awardPoint = '+' + quest.award;
  }
  openPopup('view.ui.EffortFinishWin', (api) => ({
    vars,
    // facebookshare (closes; the sharing is Facebook's) / close
    on: { ___EffortFinishWin_Button1_click: () => api.close?.(), ___EffortFinishWin_Button2_click: () => api.close?.() },
  }));
}

// ---------- HolidayTips: logging in while on vacation ----------
// msg: the login reply's "hours,minutes,total hours"
export function showHolidayTips(remain: string){
  const [h, m, total] = String(remain ?? '').split(',');
  openPopup('view.ui.HolidayTips', (api) => {
    useEffect(() => { api.set('lblTime', { text: msg('{0}小时{1}分', h, m) }); }, []);
    void total;
    return {
      on: {
        // onBtnCancelHoliday
        __btnCancelHoliday_click: () => cmd('furlough.cancelFurlought', { playerId: info()?.id ?? 0 }).then(r => {
          if (r.ok === 1) alertWin(msg('取消休假成功')); else alertWin(r.errorMsg ?? '');
          api.close?.();
        }),
        // onBtnReturnMainPage: ReplayEvent.REPLAYGAME, back to the login
        __btnReturnMainPage_click: () => { api.close?.(); location.reload(); },
      },
    };
  });
}

// ---------- help ----------
const HELP_DATA = () => [{ label: msg('帮助1'), data: 1 }];
const HELP_INFO = () => ['内容1', '内容2', '内容3', '内容4', '内容2', '内容3', '内容4', '内容4', '内容2', '内容3', '内容4'].map((k, i) => ({ label: msg(k), data: (i % 4) + 1 }));
const useHelp: UseHook = (api) => {
  const [pageNo, setPage] = useState(1);
  const totalPage = 10, info = HELP_INFO();
  const change = (d: number) => { const p = pageNo + d; if (p > 0 && p <= totalPage){ setPage(p); api.set('helpinfo', { text: info[p - 1].label }); } };
  return {
    vars: { helpData: HELP_DATA(), helpInfo: info, pageNo, totalPage },
    on: { __toLeftBtn_click: () => change(-1), __toRightBtn_click: () => change(1), __cjitem_itemClick: () => api.set('helpinfo', { text: info[0].label }) },
  };
};
export function showHelp(){
  // init: a WinTitle ("Help") with the close button on top
  addPopup(close => (
    <div style={{ position: 'relative', width: 819, height: 475 }}>
      <FlexView type="view.ui.help" use={useHelp} onClose={close} style={{ position: 'absolute', left: 0, top: 0, width: 819, height: 475 }} />
      <Nested type="view.ui.WinTitle" params={{ title: msg('帮助'), onClose: close }} style={{ position: 'absolute', left: 0, top: 0 }} />
    </div>
  ), { modal: true, key: 'view.ui.help' });
}

// ---------- WinTitle ----------
const useWinTitle: UseHook = (_api, p) => ({
  vars: { title: p?.title ?? '' },
  // onCloseClick: onClose, or the "onClose" event
  on: { ___WinTitle_Button1_click: () => { if (typeof p?.onClose === 'function') p.onClose(); else p?.$fire?.('onClose'); } },
});

// ---------- AmountInputUI: how many chests to open ----------
// UIUtil.checkItemAmulet: a chest the lord has, or the coins for one
function checkItemAmulet(): string | null {
  for (const it of game.get().items) if (/^player\.box\.gambling\.(1[0-2]|[1-9])$/.test(it.id ?? '') && (it.count ?? 0) >= 1) return it.id!;
  if ((info()?.medal ?? 0) >= (ItemEumDefine.getItemEum('player.box.gambling.1')?.price ?? Infinity)) return 'player.box.gambling.3';
  return null;
}
export function showAmountInput(){
  const itemId = 'player.box.gambling.3';
  openPopup('view.ui.AmountInputUI', (api) => {
    const medal = useSelect(game, s => (s.info as any)?.medal ?? 0);
    const itemAmount = () => game.get().items.find(i => i.id === itemId)?.count ?? 0;
    // openAddMoneyUrl: no more than the chests he has plus what his coins buy
    const clamp = (text: string) => {
      const most = itemAmount() + Math.trunc(medal / 5);
      if (most <= 0){ api.close?.(); showAddFund(); return text; }
      if (Math.trunc(Number(text)) > most){ api.set('input', { text: String(most) }); return String(most); }
      return text;
    };
    // useChest
    const useChest = () => {
      shared.turnAmount = Math.trunc(Number(api.get('input').text)) || 0; shared.turnItemId = itemId;
      const id = checkItemAmulet();
      if (id) cmd('shop.useGoods', { castleId: curCastle()!.id, itemId: id, num: 1 }).then(async (r: any) => {
        // useGoodsResponse: the wheel turns (Turntable.turntableShow)
        if (r.ok !== OK) return alertWin(r.errorMsg ?? '');
        if (r.gamblingItemsBeans?.length && !(await callExport('turntableShow', r))) bus.emit('Turntable.show', r);
      });
      else showAddFund();
      api.close?.();
    };
    return {
      vars: { itemEum: ItemEumDefine.getItemEum(itemId) ?? {}, initNum: '1', Context: { getInstance: () => ({ getPlayerBean: () => ({ playerInfo: { medal } }) }) } },
      on: {
        // setValue
        __input_change: e => { const t = clamp(String(e.value ?? '')); if (!(Math.trunc(Number(t)) >= 1)){ alertWin(msg('请至少输入一个')); api.set('input', { text: '1' }); } },
        'submitBtn.click': useChest,
        ___AmountInputUI_Button2_click: () => api.close?.(),
      },
    };
  });
}

// ---------- ModifyCastleNameView: rename a city, change its flag picture ----------
let badWords: string[] | null = null;
function loadBadWords(){
  if (badWords) return;
  badWords = [];
  fetch(new URL('/badWord.txt', location.href)).then(r => (r.ok && /text\/plain/.test(r.headers.get('content-type') ?? '') ? r.text() : '')).then(t => { if (t) badWords = t.split('\r\n'); }).catch(() => {});
}
export function showModifyCastleName(castle: any = curCastle()){
  loadBadWords();
  openPopup('view.module.office.ModifyCastleNameView', (api) => {
    const faces = CityLogoEumDefine.getCityLogoArray();
    const st = useRef({ index: Math.max(0, faces.indexOf(castle?.logUrl)), face: castle?.logUrl ?? faces[0] }).current;
    useEffect(() => { api.set('newName', { text: '' }); api.set('logo', { source: st.face }); }, []);
    const changeFace = (d: number) => {
      st.index += d;
      if (st.index < 0) st.index = faces.length - 1; else if (st.index >= faces.length) st.index = 0;
      st.face = faces[st.index]; api.set('logo', { source: st.face });
    };
    return {
      vars: { curCastle: castle ?? {} },
      on: {
        __newName_change: e => textChange(api, 'newName', String(e.value ?? '')),
        ___ModifyCastleNameView_Button1_click: () => changeFace(-1), ___ModifyCastleNameView_Button2_click: () => changeFace(1),
        __closeBtn_click: () => api.close?.(), ___ModifyCastleNameView_Button5_click: () => api.close?.(),
        // submitHandle
        __submitBtn_click: () => {
          const name = String(api.get('newName').text ?? '');
          if (name === '') return alertWin(msg('城市名不能为空'));
          if (name.length > 10) return alertWin(msg('城市名不能超过10个字符'));
          if (badWords?.includes(name)) return alertWin(msg('名字不合法'));
          cmd('city.modifyCastleName', { castleId: castle.id, name, logUrl: st.face }).then(r => {
            // modifyResponse: the city's new name and picture
            if (r.ok === OK){
              game.set(s => ({ castles: s.castles.map(c => (c.id === castle.id ? { ...c, name, logUrl: st.face } : c)) }));
              alertWin(msg('成功修改城市名'), null);
            } else alertWin(r.errorMsg ?? '');
          });
          api.close?.();
        },
      },
    };
  });
}

// ---------- OtherPlayerHero: another lord's heroes and their gear ----------
const SLOTS: Record<string, string> = {
  accoutCont01: 'EQUIPMENT_SLOT_HEAD', accoutCont04: 'EQUIPMENT_SLOT_CHEST', accoutCont12: 'EQUIPMENT_SLOT_WEAPON_L', accoutCont12_2: 'EQUIPMENT_SLOT_SHIELD_L', accoutCont12_3: 'EQUIPMENT_SLOT_LEG_L',
  accoutCont09: 'EQUIPMENT_SLOT_ACCESORIES_L', accoutCont08: 'EQUIPMENT_SLOT_RING_L', accoutCont11: 'EQUIPMENT_SLOT_MOUNT_L', accoutCont02: 'EQUIPMENT_SLOT_NECKLACE', accoutCont03: 'EQUIPMENT_SLOT_SHOULDERS',
  accoutCont05: 'EQUIPMENT_SLOT_BACK', accoutCont07: 'EQUIPMENT_SLOT_WRIST', accoutCont06: 'EQUIPMENT_SLOT_WAIST', accoutCont09_2: 'EQUIPMENT_SLOT_ACCESORIES_R', accoutCont08_2: 'EQUIPMENT_SLOT_RING_R', accoutCont10: 'EQUIPMENT_SLOT_FEET',
};
export function showOtherPlayerHero(heroList: HeroBean[]){
  openPopup('view.ui.OtherPlayerHero', (api) => {
    const [sel, setSel] = useState(0);
    const list = heroList ?? [], heroMes: any = list[sel] ?? null;
    // setAccountBean: each slot shows the hero's piece for it (AccoutContainer.itemBean / setHeroId)
    useEffect(() => {
      if (!heroMes) return;
      for (const [id, slot] of Object.entries(SLOTS)){
        const pos = K.EquipmentTech?.[slot];
        const eq = (heroMes.equipmentbeans ?? heroMes.equipmentbean ?? []).find((e: any) => e.heroPos === pos);
        if (eq) api.set(id, { itemBean: eq, heroId: heroMes.id });
      }
    }, [sel]);
    // changeHero: the chosen hero's box lights up
    useEffect(() => { ['hero_1', 'hero_2', 'hero_3'].forEach((id, i) => api.set(id, { backgroundColor: i === sel ? 16508084 : 11590641 })); }, [sel]);
    return {
      vars: { heroList: list, hero1: list[0] ?? null, hero2: list[1] ?? null, hero3: list[2] ?? null, heroMes: heroMes ?? {} },
      on: { __hero_1_click: () => setSel(0), __hero_2_click: () => setSel(1), __hero_3_click: () => setSel(2), __exitBtn_click: () => api.close?.() },
    };
  }, { key: 'view.ui.OtherPlayerHero' });
}
const useOtherPlayerHeroItem: UseHook = (_api, p) => {
  if (p?.$self) p.$self.onClick = () => p.$fire?.('click');
  return { vars: { heroMes: p?.heroMes ?? {} } };
};

// ---------- UICallEscape: heroes who ran away ----------
export function showCallEscape(){
  openPopup('view.ui.UICallEscape', (api) => {
    const [heros, setHeros] = useState<HeroBean[]>([]);
    const st = useRef({ medalName: '', rewardNeed: 0 }).current;
    // onUpdateFleeHero
    const update = (r: any) => {
      const list: HeroBean[] = r.heros ?? [];
      for (const h of list) if ((h.level ?? 0) > 50){ st.medalName = ItemEumDefine.getItemEum((h as any).itemId)?.name ?? ''; st.rewardNeed = (h as any).itemAmount ?? 0; }
      setHeros(list);
    };
    const refresh = () => cmd('hero.getFleeHeroList', { castleId: curCastle()!.id }).then(update);
    useEffect(() => { refresh(); }, []);
    return {
      vars: {
        mArrHeros: heros.map(h => ({ name: h.name, level: h.level, loyalty: h.loyalty, $bean: h })),
        // onBtnHeroPersuade (the row's Recruit button)
        onBtnHeroPersuade: (row: any) => {
          const goldNeed = Math.trunc(Number(row?.level)) * 1000;
          alertWin(msg('劝说你的英雄回归需要花费{0}黄金和{1}{2}奖章。', goldNeed, st.rewardNeed, st.medalName), yes => {
            if (yes) cmd('hero.recruitFleeHero', { castleId: curCastle()!.id, heroName: row?.$bean?.name ?? row?.name }).then(r => { if (r.ok !== 1) alertWin(r.errorMsg ?? ''); else refresh(); });
          });
        },
      },
      on: { ___UICallEscape_Button1_click: () => api.close?.() },
    };
  }, { offset: LEFT_OF_MIDDLE });
}
const useCallEscapeRow: UseHook = (_api, p) => {
  const outer = useParentVars();
  return { on: { ___UICallEscape_inlineComponent1_Button1_click: () => outer.onBtnHeroPersuade?.(p?.data) } };
};

// ---------- UIEscapeCamp: troops who deserted ----------
const TYPE_ARY = ['archer', 'carriage', 'swordsmen', 'catapult', 'scouter', 'militia', 'pikemen', 'ballista', 'heavyCavalry', 'lightCavalry', 'batteringRam', 'peasants'];
const TYPE_MSG = ['弓箭手', '辎重车', '刀盾兵', '投石车', '斥候', '义兵', '枪兵', '车弩', '铁骑兵', '轻骑兵', '冲车', '民夫'];
export function showEscapeCamp(){
  openPopup('view.ui.UIEscapeCamp', (api) => {
    const [arms, setArms] = useState<Array<{ type: string; amount: number }>>([]);
    const [enabled, setEnabled] = useState(false);
    const st = useRef({ goldNeed: 0, castleId: curCastle()?.id }).current;
    useEffect(() => {
      // onUpdateFleeArmy (server.FleeTroopUpdate)
      const off = net.on('server.FleeTroopUpdate', (d: any) => {
        if (d.castleId !== st.castleId) return;
        st.goldNeed = d.goldNeed ?? 0;
        const t = d.troop ?? {}, rows = TYPE_ARY.map((k, i) => ({ type: msg(TYPE_MSG[i]), amount: t[k] })).filter(r => Math.trunc(Number(r.amount)) > 0);
        setArms(rows);
        if (rows.length > 0) setEnabled(true);
      });
      cmd('army.getFleeTroop', { castleId: st.castleId });
      return off;
    }, []);
    return {
      vars: { mArrArms: arms, btnEnabled: enabled },
      on: {
        __btnPersuade_click: () => alertWin(msg('劝说你的士兵归营需要花费{0}黄金。', st.goldNeed), yes => { if (yes) cmd('army.recruitFleeTroop', { castleId: curCastle()!.id }).then(r => { if (r.ok !== 1) alertWin(r.errorMsg ?? ''); }); }),
        __btnDismiss_click: () => cmd('army.disbandFleeTroop', { castleId: curCastle()!.id }),
        ___UIEscapeCamp_Button3_click: () => api.close?.(),
      },
    };
  }, { offset: LEFT_OF_MIDDLE });
}

// AddEmail lives in ../misc; imported lazily so the two modules don't need each other at load
function showAddEmail(){ import('../misc/AddEmail').then(m => m.showAddEmail()); }

export function register(){
  viewCode.set('view.ui.GameOptionsWin', useGameOptionsWin);
  nested('view.ui.WinTitle', useWinTitle);
  viewCode.set('view.ui.WinTitle', useWinTitle);
  nested('view.ui.OtherPlayerHeroItem', useOtherPlayerHeroItem);
  viewCode.set('view.ui.UICallEscape_inlineComponent1', useCallEscapeRow);
  void alertIfFailed;
}
