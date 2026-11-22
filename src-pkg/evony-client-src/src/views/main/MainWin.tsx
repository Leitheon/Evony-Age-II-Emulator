// MainWin.as: the main screen around the city and map views: the player's name and ranks, the city / outside /
// map toggles, the main menu buttons, counters for new quests, reports and mail, and the window in the middle.
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { game } from '../../state/game';
import { ui, type MainView } from '../../state/ui';
import { useSelect } from '../../state/store';
import { mainFrame } from '../world/frame';
import { fieldInfo } from '../world/mapState';
import { chatStore, chatFrame } from '../frames/chatStore';
import { frames } from '../frames/framesStore';
import { questGuide } from '../frames/Questwizard';
import { windows, switchToFuncWindow, switchToBuildingWindow, closeAll, tallWin, GROW, winGrow } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { popupView } from '../../ui/windows/popups';
import { msg } from '../../data/client';
import { PlayerInfoTypeManager } from '../../shims/factory';
import type { BuildingBean } from '../../net/protocol';
import { curCastle } from '../../state/game';
import C from '../../data/constants.json';

// MainWin.sumPrestigeValue: 12345678 -> "12M"
export function sumPrestigeValue(v: number){
  const s = String(Math.trunc(Number(v) || 0)), n = s.length;
  return n >= 10 ? s.slice(0, n - 9) + 'B' : n >= 7 ? s.slice(0, n - 6) + 'M' : n > 4 ? s.slice(0, n - 3) + 'K' : s;
}
const building = (type: number) => (curCastle()?.buildings ?? []).find(b => b.typeId === type) as BuildingBean | undefined;
const BCN = (C as any).BuildingConstants;
const T = { TOWN_HALL: BCN.TYPE_TOWN_HALL, WORKSHOP: BCN.TYPE_WORKSHOP, TAVERN: BCN.TYPE_TAVERN };

// Windows other modules open (their exported show… functions), found when called so a module still being written
// can't keep the main screen from loading.
const views = import.meta.glob('../**/*.tsx');
async function callView(file: string, fn: string, ...args: unknown[]){
  const load = views[file]; if (!load) return console.warn(`MainWin: ${file} is missing`);
  try { const m: any = await load(); if (typeof m[fn] === 'function') return m[fn](...args); console.warn(`MainWin: ${file} has no ${fn}()`); }
  catch (e){ console.error(`MainWin: ${file} didn't load`, e); }
}
let randomEvent2 = 0;
// randomEvent2: five minutes without a click (upHandle restarts it) brings RandomEventWin.show(2)
function restartIdle(){ clearTimeout(randomEvent2); randomEvent2 = window.setTimeout(() => { callView('../misc/RandomEventWin.tsx', 'showRandomEvent', 2); restartIdle(); }, 300000); }

const useMainWin: UseHook = (api) => {
  const info = useSelect(game, s => s.info);
  const mail = useSelect(game, s => s.newMail.count), reports = useSelect(game, s => s.newReport.count);
  const view = useSelect(ui, s => s.view), quests = useSelect(ui, s => s.newQuestNumber), chatH = useSelect(ui, s => s.chatHeight);
  const open = useSelect(windows, s => s.event);
  useEffect(() => {
    api.set('skip_btn', { visible: false }); api.set('SkipTutorialBtn', { visible: false });
    // TownView.postInit (the login scene skipped): RandomEventWin.show(1); MainWin.init starts the idle timer
    callView('../misc/RandomEventWin.tsx', 'showRandomEvent', 1);
    restartIdle();
    const up = () => restartIdle();
    window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mouseup', up); clearTimeout(randomEvent2); };
  }, []);
  // ChatFrame drives the chat box and its World/Alliance toggle (src/views/frames/chatStore)
  const chatHtml = useSelect(chatStore, s => s.chat_HtmlMsg), worldSel = useSelect(chatStore, s => s.chatWorldSelected), worldSeq = useSelect(chatStore, s => s.chatWorldSeq);
  useEffect(() => { api.set('ChatWorld', { selected: worldSel }); }, [worldSeq]);
  // the enemy warning (ToolBarFrame.hasEnemy) and the quest guide
  const enemy = useSelect(frames, s => s.hasEnemy), guide = useSelect(questGuide, s => s.need);
  useEffect(() => { api.set('report', { visible: enemy }); }, [enemy]);
  useEffect(() => { api.set('wizadrd', { visible: guide }); }, [guide]);
  useEffect(() => {
    api.set('cityInBtn', { selected: view === 'town' }); api.set('cityOutBtn', { selected: view === 'city' }); api.set('mapBtn', { selected: view === 'map' });
    api.set('mapPosBox', { visible: view === 'map' }); api.set('autofit', { visible: view !== 'map' });
  }, [view]);
  useEffect(() => { api.set('allWindowsFrame', { visible: !!open }); }, [open]);
  // (taller than the original, Fox: the Reports window grows to show a whole report, as far as the browser window
  // allows: centred, with allWinFrmVv's lift, its top stays on screen)
  const extra = useSelect(tallWin, s => s.extra);
  // showNew: the FieldInfoWin for the map tile the player clicked (Map.onShowMsg)
  const tileSeq = useSelect(fieldInfo, s => s.seq), tileOn = useSelect(fieldInfo, s => !!s.tile);
  useEffect(() => { api.set('showNew', { visible: tileOn, includeInLayout: tileOn }); }, [tileSeq, tileOn]);
  useEffect(() => { api.set('Chat', { height: chatH }); }, [chatH]);
  const go = (v: MainView) => ui.set({ view: v });
  // MainWin fills the window: its size (this.width, this.height: the Polling Booth sits 265 above the bottom), kept
  // up to date as the window is resized
  const [{ w, h }, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => { const f = () => setSize({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  useEffect(() => {
    const base = 555, lift = h < 800 ? 0 : 30, room = Math.max(base, h - 2 * lift - 30), g = open ? GROW[open] : undefined;
    const want = open === 'InfoWin.open' ? extra : g?.by ?? 0;
    let applied = Math.max(0, Math.min(want, room - base));
    if (g?.step) applied = Math.floor(applied / g.step) * g.step;
    api.set('allWindowsFrame', { height: base + applied });
    winGrow.set({ applied });
  }, [open, extra, h]);
  return {
    vars: {
      width: w, height: h,
      playerInfoBean: info ?? {}, sumPrestigeValue, PlayerInfoTypeManager,
      newQuestNumber: quests, newUsualReportNumber: reports, newEmailNumber: mail,
      chat_HtmlMsg: chatHtml, noticeText: '', helpUrl: '', strVisitLabel: '', EvonyClient: { isTryUser: false },
      skipBtnRight: 320, skipBtnBottom: 120, saveBtnRight: 320, saveBtnBottom: 160, glRight: 320, guidLadyBottom: 0,
      // recalcPopupCenter: the window sits 150 left and 30 up on big screens
      allWinFrmHv: w < 1200 ? 0 : -150, allWinFrmVv: h < 800 ? 0 : -30,
      irisIn: null, irisOut: null, isBookMark: true,
    },
    on: {
      __cityInBtn_click: () => go('town'), __cityOutBtn_click: () => go('city'), __mapBtn_click: () => go('map'),
      ___MainWin_Button8_click: () => switchToFuncWindow('ShopWin.open'),
      ___MainWin_Button9_click: () => switchToFuncWindow('AllianceWin.open'),
      __questBtn_click: () => switchToFuncWindow('QuestWin.open'),
      ___MainWin_Button11_click: () => switchToFuncWindow('InfoWin.open'),
      ___MainWin_Button12_click: () => callView('../ui/dialogs.tsx', 'showGameOptions'),
      // onHelpUrlClick: the windows close and the Achievements open
      ___MainWin_Button13_click: () => { closeAll(); callView('../rank/cj.tsx', 'showCj'); },
      ___MainWin_Button23_click: () => callView('../playerInfo/PlayerInfoWin.tsx', 'showHeroSelect'),
      ___MainWin_Button29_click: () => callView('../rank/cj.tsx', 'showCj'),
      ___MainWin_Button30_click: () => {},      // IncreaseProduct: visitors only
      ___MainWin_Button31_click: () => callView('../ui/dialogs.tsx', 'showOtherPlayerHero', curCastle()?.heros ?? []),
      ___MainWin_Button32_click: () => {},      // WriteMessage: visitors only
      ___MainWin_Button6_click: () => chatFrame.sendMsg(),
      __ChatWorld_click: () => chatFrame.onChange(),
      __voteBtn_click: () => switchToFuncWindow('VoteWin.open'),
      __giftboxUi_click: () => switchToFuncWindow('GiftFrame.open'),
      __addMoneyPic_click: () => { callView('../ui/dialogs.tsx', 'gotoPurchasePage'); api.set('addMoneyPic', { visible: false }); },
      __gift_click: () => { callView('../misc/RandomEventWin.tsx', 'showRandomEvent', 5); api.set('gift', { visible: false }); },
      __shoe_click: () => { callView('../misc/RandomEventWin.tsx', 'showRandomEvent', 37); api.set('shoe', { visible: false }); },
      __star_click: () => callView('../misc/RandomEventWin.tsx', 'showRandomEvent', 4),
      __starPic_click: () => callView('../misc/RandomEventWin.tsx', 'showRandomEvent', 4),
      __soundBtn_click: () => api.set('soundBtn', { selected: !api.get('soundBtn').selected }),
      // addBookmark: remembered for this account (addBookMarkSo)
      __bookmark_click: () => { try { localStorage.setItem('evony.addBookMark', JSON.stringify({ accountName: info?.accountName, isBookMark: true })); } catch {} api.setVars({ isBookMark: true }); },
      __saveGameBtn_click: () => {},            // SaveGameStep1Win: trial accounts only
      ___MainWin_Button14_click: () => switchToFuncWindow('RankWin.open'),
      ___MainWin_Button15_click: () => switchToFuncWindow('MailWin.open'),
      __report_click: () => switchToFuncWindow('InfoWin.open'),
      __overview_click: () => { const b = building(T.TOWN_HALL); if (b) switchToBuildingWindow('of.onOfficeClickEvent', b); },
      __myitems_click: () => switchToFuncWindow('MyTreasureWin.open'),
      __friendslist_click: () => switchToFuncWindow('FriendList.open'),
      __equipBtn_click: () => { const b = building(T.WORKSHOP); if (b) switchToBuildingWindow('Workshop.show', b); else alertWin(msg('先建作坊')); },
      ___MainWin_Button21_click: () => {
        const b = (curCastle()?.buildings ?? []).find(x => (x.positionId ?? 0) < 1000 && x.typeId === T.TAVERN && (x.level ?? 0) >= 5);
        if (b) switchToFuncWindow('TavernNewsWin.open'); else alertWin('You have to build an Inn and upgrade it to level 5 or higher in this city first.');
      },
      ___MainWin_Button24_click: () => callView('../ui/dialogs.tsx', 'gotoPurchasePage'),
      ___MainWin_Button20_click: () => alertWin(msg('确认退出游戏') || 'Leave the game?', yes => { if (yes) location.reload(); }),
      ___MainWin_Button7_click: () => ui.set(s => ({ chatHeight: s.chatHeight === 130 ? 360 : s.chatHeight === 360 ? (window.innerHeight <= 768 ? 400 : 580) : 130 })),
      __autofit_click: () => mainFrame.onAutoFit(),
      __immediateBtn_click: () => callView('../ui/dialogs.tsx', 'showAmountInput'),
    },
  };
};

export function register(){ viewCode.set('view.MainWin', useMainWin); }
