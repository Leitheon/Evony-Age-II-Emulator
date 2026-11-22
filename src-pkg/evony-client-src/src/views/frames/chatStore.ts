// ChatFrame.as and ChatContentData.as: the chat under the city view. Four channels (World, Alliance, Whispers,
// Beginners), each a list of the last 100 lines as Flash HTML; MainWin's chat box (text_chat) shows the channel
// chosen with the buttons beside it (or MainWin's World/Alliance toggle, ChatWorld). Sending: "/name text" whispers,
// anything else goes to the channel chosen (World and Beginners use a Speaker, 10 seconds apart, no repeats).
//
// MainWin (not this module) owns text_chat, text_input, ChatWorld and the Send button. What it needs from here:
//   vars.chat_HtmlMsg = useSelect(chatStore, s => s.chat_HtmlMsg)
//   ChatWorld.selected follows useSelect(chatStore, s => s.chatWorldSelected) (set it when s.chatWorldSeq changes)
//   __ChatWorld_click: () => chatFrame.onChange(),  ___MainWin_Button6_click: () => chatFrame.sendMsg()
// This module itself listens to text_input's keys (Enter sends, Up/Down recall what was said: ChatFrame.onSendMsg)
// and typing (onChatInput), sets text_input's text (sayTo, linkToName, tellRecord, clearing after a send), scrolls
// text_chat to the bottom after each new line, and opens the name menu (CallPrivaterWin) for a name clicked in
// text_chat (MainWin.linkHandler), all through the page, so MainWin needs no handlers for those.
import { createStore, bus } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { alertWin } from '../../ui/windows/alert';
import { artUrl } from '../../art/art';
import { checkOffice, judgeTime, launchConfig } from './util';
import { mouse } from '../ui/kit';
import { frames } from './framesStore';
import C from '../../data/constants.json';
import type { ChannelChatMsg, AllianceChatMsg, PrivateChatMessage, SystemInfoMsg } from '../../net/protocol';

const CM = (C as any).CommonConstants;
const PCM = (C as any).PrivateChatMessage ?? { NORMAL_CHAT: 0, GM_CHAT: 1 };
export type ChatType = 'world' | 'alliance' | 'private' | 'starter' | 'trade' | 'area';
export type ChatTab = 'privateContainUI' | 'allianceContainUI' | 'worldContainUI' | 'beginerContainUI';

export interface ChatState {
  chatType: ChatType;
  chat_HtmlMsg: string;                       // MainWin.chat_HtmlMsg (text_chat.htmlText)
  chatWorldSelected: boolean; chatWorldSeq: number;   // MainWin.ChatWorld.selected, as ChatFrame sets it
  tabEnabled: Record<ChatTab, boolean>;      // the channel buttons (the chosen one is disabled)
}
export const chatStore = createStore<ChatState>({
  chatType: 'world', chat_HtmlMsg: '', chatWorldSelected: false, chatWorldSeq: 0,
  tabEnabled: { privateContainUI: true, allianceContainUI: true, worldContainUI: true, beginerContainUI: true },
});

// ---------- ChatContentData ----------
const MAX = 100;
const lists = { world: [] as string[], private: [] as string[], union: [] as string[], starter: [] as string[] };
const tellRecordArr: string[] = [];
const add = (l: string[], s: string) => { l.push(s); if (l.length >= MAX) l.shift(); };   // checkArr: at most 99 after an add
const removeLast = (l: string[]) => { if (l.length > 0) l.pop(); };
const join = (l: string[]) => l.join('\n');
let playerName = '';

// ChatContentData.getChatPic: the Publicity Ambassador badge before a name
export function getChatPic(n: number){
  const pic = ({ [CM.SPEAK_BPAP_15 ?? 1]: 'jt_15', [CM.SPEAK_BPAP ?? 2]: 'jt_infinite', [CM.SPEAK_SPAP_15 ?? 3]: 'by_15', [CM.SPEAK_SPAP ?? 4]: 'by_infinite', [CM.SPEAK_GPAP_15 ?? 5]: 'hj_15', [CM.SPEAK_GPAP ?? 6]: 'hj_infinite' } as Record<number, string>)[n];
  return pic ? `<img src='${artUrl(`images/icon/player/${pic}.png`)}' width='15' height='15' vspace='0'>` : '';
}
const two = (n: number) => (n >= 10 ? String(n) : '0' + n);
const hhmm = () => { const d = new Date(); return two(d.getHours()) + ':' + two(d.getMinutes()); };
const nameLink = (n: string) => `[<u><b><a href="event:${n}">${n}</a></b></u>]`;
const grey = (s: string) => `<b><font color='#848484' >${s}</font></b>`;

// ChatContentData.analysisString: "/name text" or "/'two words' text" -> [name, text]
function analysisString(s: string): string[] {
  if (s.substr(0, 1) !== '/') return [];
  if (s.substr(1, 1) === "'"){
    const q = s.indexOf("'", 3); if (q < 0) return [];
    const sp = s.indexOf(' ', q); if (sp <= q) return [];
    return [s.slice(2, q), s.slice(sp + 1)];
  }
  const sp = s.indexOf(' ', 1); if (sp < 0) return [];
  return [s.slice(1, sp), s.slice(sp + 1)];
}
function filterRepeat(s: string){ if (!tellRecordArr.length || tellRecordArr[tellRecordArr.length - 1] !== s){ tellRecordArr.push(s); if (tellRecordArr.length >= MAX) tellRecordArr.shift(); } }
const bdeny = () => Number(game.get().info?.bdenyotherplayer ?? 0);

// ChatContentData.sendMes
function sendMes(text: string, type: ChatType, languageType: number){
  text = text.replace(/</g, '&lt;');
  const a = analysisString(text);
  if (a.length > 0){
    const to = a[0];
    if (playerName === to){
      add(lists.world, grey(msg('请不要自己和自己说话'))); add(lists.private, grey(msg('请不要自己和自己说话')));
      return;
    }
    if (a[1].trim().length < 1){
      add(lists.world, grey(msg('不允许发送空白或空格信息'))); add(lists.private, grey(msg('不允许发送空白或空格信息')));
      return;
    }
    cmd('common.privateChat', { targetName: to, msg: a[1] }).then(onPrivateCharMsgResponse);
    const line = `<font color='#ff00ea' >${msg('你对{0}说', ' ' + nameLink(to))}: ${a[1]}</font>`;
    add(lists.world, line); add(lists.private, line); add(lists.union, line); add(lists.starter, line);
    filterRepeat('/' + to + ' ' + a[1]);
    return;
  }
  if (text === 'showversion'){ add(lists.world, grey('091103_11')); return; }
  const deny = bdeny();
  let line = getChatPic(frames.get().iXcState) + `<font>&lt;${hhmm()}&gt;</font>` + `<b>[${playerName}]: </b>` + text;
  if (deny !== 1){ if (type === 'world') line = '[World]' + line; else if (type === 'private') line = '[Whisper]' + line; else if (type === 'alliance') line = '[Alliance]' + line; }
  else line = '[Staff]' + line;
  const victor = frames.get().bVictor;
  if (type === 'world' || type === 'private'){
    if (!victor){ const c = deny === 1 ? '#006600' : '#000000'; add(lists.world, `<font color='${c}' >${line}</font>`); add(lists.starter, `<font color='${c}' >${line}</font>`); }
    cmd('common.worldChat', { msg: text, languageType }).then(onWorldCharMsgResponse);
    filterRepeat(text);
  } else if (type === 'alliance'){
    if (!victor){ const c = deny === 1 ? '#006600' : '#0042e9'; for (const l of [lists.world, lists.union, lists.starter]) add(l, `<font color='${c}' >${line}</font>`); }
    cmd('common.allianceChat', { msg: text, languageType }).then(onAllianceCharMsgResponse);
    filterRepeat(text);
  } else if (type === 'starter'){
    if (!victor) add(lists.starter, `<font color='${deny === 1 ? '#006600' : '#000000'}' >${line}</font>`);
    cmd('common.channelChat', { channel: CM.CHAT_CHANNEL_BEGINNER ?? 'beginner', sendMsg: text, languageType }).then(onStartCharResponse);
  }
}

// ---------- ChatFrame ----------
let html = { world: '', union: '', private: '', starter: '' };
let isPrivate = false, isTimeTooShort = false, preWord: string | null = null, isCanReceive = false, upOrDownCount = 0, iSysMessCount = 0, lan = 0;
let spaceTimer = 0, saveTimer = 0, beginnerTimer = 0;
const systemTip = () => `<b><font color='#ff0000' >[<u>${msg('系统提示')}</u>]: ${msg('提示私聊方法')}</font></b>`;
const refreshHtml = (which: Array<keyof typeof html> = ['world', 'union', 'private', 'starter']) => {
  for (const k of which) html[k] = join(k === 'union' ? lists.union : lists[k as 'world' | 'private' | 'starter']);
};

// showChatText: the chosen channel into MainWin's chat box, then scroll it to the bottom
function showChatText(){
  const t = chatStore.get().chatType;
  const h = t === 'starter' ? html.starter : t === 'private' ? html.private : t === 'alliance' ? html.union : t === 'world' ? html.world : '';
  chatStore.set({ chat_HtmlMsg: h });
  setTimeout(() => { const el = document.querySelector('[data-v="text_chat"]') as HTMLElement | null; if (el) el.scrollTop = el.scrollHeight; }, 10);
}
const isWorldLimit = () => { const t = chatStore.get().chatType; return t === 'world' || t === 'starter' || (t === 'private' && !isPrivate); };
// ChatFrame.chatAcept: not on the blocklist
export const chatAcept = (name?: string) => !(frames.get().blockList ?? []).some(b => b.userName === name);

function onWorldCharMsg(d: ChannelChatMsg){
  if (d.fromUser === playerName) return;
  if (chatAcept(d.fromUser) && (lan === d.languageType || d.languageType === 0 || d.languageType == null)){
    const from = d.fromUser ?? '', item = Number(d.ownitemid ?? 0);
    let s = d.msg ?? '';
    s = (item === 7 ? '[Staff]' : '[World]') + getChatPic(item) + `&lt;${hhmm()}&gt;` + nameLink(from) + ': ' + s;
    let line: string;
    if (from.indexOf('Gove') !== -1) line = `<font color='#F05A00' >${s}</font>`;
    else if (item === 7) line = `<font color='#006600' >${s}</font>`;
    else line = `<font color='#000000' >${s}</font>`;
    if (item === 8){
      const s8 = getChatPic(item) + `&lt;${hhmm()}&gt;` + nameLink(from) + ': ' + s;
      line = `<font color='#00FF00' >[Staff]</font><font color='#F05A00' >${s8}</font>`;
    }
    add(lists.world, line); add(lists.starter, line);
  }
  // the lines show at most once a second (saveTextStrTimer)
  if (!isCanReceive){
    isCanReceive = true;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => { isCanReceive = false; refreshHtml(['world', 'starter']); showChatText(); }, 1000);
  }
}
function onBeginnerChatMsg(d: ChannelChatMsg){
  const from = d.fromUser ?? '', item = Number(d.ownitemid ?? 0);
  const s = (item === 7 ? '[Staff]' : '') + getChatPic(item) + `&lt;${hhmm()}&gt;` + nameLink(from) + ': ' + (d.msg ?? '');
  add(lists.starter, `<font color='#000000' >${s}</font>`);
  refreshHtml(['starter']); showChatText();
}
function onChannelCharMsg(d: ChannelChatMsg){
  if (d.channel === (CM.CHAT_CHANNEL_BEGINNER ?? 'beginner') && d.fromUser !== playerName && chatAcept(d.fromUser)){
    if (curCastle()?.zoneId === d.languageType || d.languageType === 0 || d.languageType == null) onBeginnerChatMsg(d);
  } else if (d.channel === (CM.CHAT_CHANNEL_WORLD ?? 'world')) onWorldCharMsg(d);
}
function onAllianceCharMsg(d: AllianceChatMsg){
  if (d.fromUser !== playerName && chatAcept(d.fromUser)){
    const from = d.fromUser ?? '', item = Number(d.ownitemid ?? 0);
    const s = (item === 7 ? '[Staff]' : '[Alliance]') + getChatPic(item) + `&lt;${hhmm()}&gt;` + nameLink(from) + ': ' + (d.msg ?? '');
    const line = `<font color='#0042e9' >${s}</font>`;
    add(lists.world, line); add(lists.union, line); add(lists.starter, line);
    refreshHtml(['world', 'union', 'starter']);
  }
  showChatText();
}
function onPrivateCharMsg(d: PrivateChatMessage){
  const from = d.fromUser ?? '';
  if ((d.chatType ?? 0) === PCM.NORMAL_CHAT){
    if (from !== playerName && chatAcept(from)){
      const tag = Number(d.ownitemid ?? 0) === 7 ? '[Staff]' : '[Whisper]';
      const line = `<font color='#ff00ea' >${tag}&lt;${hhmm()}&gt;${msg('{0}对你说', nameLink(from) + ' ')}: ${d.msg ?? ''}</font>`;
      add(lists.world, line); add(lists.private, line); add(lists.union, line); add(lists.starter, line);
      refreshHtml();
    }
  }
  if (d.chatType === PCM.GM_CHAT){
    const line = `<font color='#ff0000' >[<u><b><a>${from}</a></b></u>]: ${d.msg ?? ''}</font>`;
    add(lists.world, line); add(lists.private, line); add(lists.union, line); add(lists.starter, line);
    refreshHtml();
  }
  showChatText();
}
function onServerSystemInfoMsg(d: SystemInfoMsg){
  let s = d.msg ?? '';
  if (d.alliance){
    s = `[<u>${msg('联盟信息提示')}</u>]: ` + s;
    const line = `<b><font color='#ec6941' >${s}</font></b>`;
    add(lists.world, line); add(lists.union, line); add(lists.starter, line);
  } else if (d.noSenderSystemInfo){
    if (s.indexOf(' Ritual of Pact') > 0 || s.indexOf(' Speaker') > 0) return;
    add(lists.world, `<font color='#ff0000' >${s}</font></b>`); add(lists.starter, `<font color='#ff0000' >${s}</font></b>`);
  } else {
    if (s.indexOf(' Ritual of Pact') > 0 || s.indexOf(' Speaker') > 0) return;
    if (s.indexOf(' will be taken offline ') > 0 && iSysMessCount === 0){
      iSysMessCount++;
      const a = s.indexOf('ce on '), b = s.indexOf(', which is'), c = s.indexOf('. In most');
      alertWin(s.substring(0, a + 6) + `<font color='#e40000'  >${s.substring(a + 6, b)}</font>` + ', which is due in ' + `<font color='#e40000'  >${s.substring(b + 18, c)}</font>` + s.substring(c));
    } else if (s.indexOf('has declared war against alliance') > 0){
      s = s.replace('<', '&lt;').replace('>', '&gt;');
    }
    if (!d.tV){
      s = `[<u>${msg('系统提示')}</u>]: ` + s;
      add(lists.world, `<b><font color='#e10000' >${s}</font></b>`); add(lists.union, `<b><font color='#e10000' >${s}</font></b>`); add(lists.starter, `<font color='#e10000' >${s}</font>`);
    }
  }
  refreshHtml(['world', 'union', 'starter']); showChatText();
}
// The replies to what was sent: a refused line is taken back out and the reason shown.
function onWorldCharMsgResponse(r: { ok: number; errorMsg?: string }){
  if (r.ok !== OK){ removeLast(lists.world); add(lists.world, grey(r.errorMsg ?? '')); refreshHtml(['world']); }
  showChatText();
}
function onAllianceCharMsgResponse(r: { ok: number; errorMsg?: string }){
  if (r.ok !== OK){ removeLast(lists.union); removeLast(lists.world); add(lists.union, grey(r.errorMsg ?? '')); add(lists.world, grey(r.errorMsg ?? '')); refreshHtml(['world', 'union']); }
  showChatText();
}
function onPrivateCharMsgResponse(r: { ok: number; errorMsg?: string }){
  if (r.ok !== OK){
    for (const l of [lists.union, lists.world, lists.private, lists.starter]) removeLast(l);
    for (const l of [lists.world, lists.union, lists.private, lists.starter]) add(l, grey(r.errorMsg ?? ''));
    refreshHtml();
  }
  showChatText();
}
function onStartCharResponse(r: { ok: number; errorMsg?: string }){
  if (r.ok !== OK){ removeLast(lists.starter); add(lists.starter, grey(r.errorMsg ?? '')); refreshHtml(['starter']); }
  showChatText();
}

// The chat's own text line (MainWin.text_input): the text is set the way typing would set it, so MainWin's
// TextInput keeps it.
const inputEl = () => document.querySelector('[data-v="text_input"]') as HTMLInputElement | null;
function setInput(text: string, sel?: [number, number], focus = false){
  const el = inputEl(); if (!el) return;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  set?.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true }));
  if (focus) el.focus();
  if (sel) setTimeout(() => { try { el.setSelectionRange(sel[0], sel[1]); } catch {} }, 0);
}
const inputText = () => inputEl()?.value ?? '';

export const chatFrame = {
  // onChange: MainWin's World/Alliance toggle (ChatWorld)
  onChange(){
    const t = chatStore.get().chatType;
    if (t === 'world') chatStore.set({ chatType: 'alliance', chat_HtmlMsg: html.union });
    else if (t === 'alliance'){
      // (beginerContainUI.toggle is never set, so this goes back to World)
      chatStore.set({ chatType: 'world', chat_HtmlMsg: html.world });
    } else chatStore.set({ chatType: 'world', chat_HtmlMsg: html.world });
  },
  // onTabBtnBarClickHandle: the channel buttons beside the chat
  tab(id: ChatTab){
    const tabEnabled = { privateContainUI: true, allianceContainUI: true, worldContainUI: true, beginerContainUI: true, [id]: false };
    const sel = (v: boolean) => ({ chatWorldSelected: v, chatWorldSeq: chatStore.get().chatWorldSeq + 1 });
    if (id === 'beginerContainUI') chatStore.set({ tabEnabled, chatType: 'starter', chat_HtmlMsg: html.starter, ...sel(false) });
    else if (id === 'privateContainUI') chatStore.set({ tabEnabled, chatType: 'private', chat_HtmlMsg: html.private });
    else if (id === 'allianceContainUI') chatStore.set({ tabEnabled, chatType: 'alliance', chat_HtmlMsg: html.union, ...sel(true) });
    else chatStore.set({ tabEnabled, chatType: 'world', chat_HtmlMsg: html.world, ...sel(false) });
  },
  // onChatInput: "/name " at the start makes it a whisper
  onChatInput(text: string){
    if (text.substr(0, 1) === '/') isPrivate = text.indexOf(' ', 1) > -1;
    else isPrivate = false;
  },
  sendMsg(textIn?: string){
    const raw = textIn ?? inputText();
    const t = chatStore.get().chatType;
    if (t === 'world' || t === 'starter'){
      if (!isPrivate && bdeny() !== 1){
        const it = game.get().items.find(i => i.id === 'consume.1.a');
        if (!it || !it.count){ alertWin(msg('您没有足够的喇叭在世界频道发言,请到商城购买喇叭.')); return; }
      }
    }
    const text = raw.trim();
    if (text.length < 1){
      const g = grey(msg('不允许发送空白或空格信息'));
      if (t === 'alliance'){ add(lists.world, g); add(lists.union, g); }
      else if (t === 'world' || t === 'private') add(lists.world, g);
      else if (t === 'starter') add(lists.starter, g);
    } else {
      const limit = isWorldLimit();
      if (limit && isTimeTooShort && !isPrivate){
        if (t === 'starter') add(lists.starter, grey(msg('新手聊天发送间隔5秒'))); else add(lists.world, grey(msg('聊天发送间隔5秒')));
      } else if (limit && preWord === text){
        if (t === 'starter') add(lists.starter, grey(msg('新手频道聊天内容重复'))); else add(lists.world, grey(msg('聊天内容重复')));
      } else {
        if (limit && !isPrivate){
          isTimeTooShort = true; preWord = text;
          clearTimeout(spaceTimer); spaceTimer = window.setTimeout(() => { isTimeTooShort = false; }, 10000);
        }
        const isProtect = !checkOffice() && judgeTime() < 7;
        if (isProtect && t === 'world') add(lists.world, grey(msg('新手不能在世界频道聊天')));
        else sendMes(raw, t, 0);
      }
    }
    setInput('');
    upOrDownCount = 0;
    refreshHtml(); showChatText();
  },
  // sayTo: the name menu's Whisper: "/name " (quoted when it has a space) in the text line
  sayTo(name: string){
    const text = name.indexOf(' ') >= 0 ? `/'${name}' ` : `/${name} `;
    setInput(text);
    setTimeout(() => { const el = inputEl(); if (el){ el.focus(); try { el.setSelectionRange(text.length, text.length); } catch {} } }, 500);
  },
  linkToName(name: string){ const t = '/' + name + ' '; setInput(t, [t.length, t.length], true); },
  setFocusForWrite(){ inputEl()?.focus(); },
  onFinishInfoMSg(s: string){
    const line = `<font color='#ff0000' >[<u>${msg('系统提示')}</u>]: </font>` + s;
    add(lists.world, line); add(lists.starter, line);
    refreshHtml(['world', 'union', 'starter']); showChatText();
  },
  buildToDebugString(s: string){ add(lists.world, `<b><font color='#652d00' >${s}</font></b>`); refreshHtml(['world']); },
};

// tellRecord: Up / Down bring back what was said before
function tellRecord(dir: 'up' | 'down'){
  if (tellRecordArr.length <= 0) return;
  if (dir === 'up'){ if (--upOrDownCount < 0) upOrDownCount = tellRecordArr.length - 1; }
  else if (++upOrDownCount > tellRecordArr.length - 1) upOrDownCount = 0;
  const s = tellRecordArr[upOrDownCount], sp = s.indexOf(' ', 1);
  if (sp !== -1) setInput(s, [sp + 1, s.length], true);
  else setInput(s, [0, s.length]);
}

function onPlayerLogin(){
  playerName = game.get().info?.userName ?? '';
  tellRecordArr.length = 0;
  lists.world = []; lists.union = []; lists.private = [];
  html.world = html.private = html.union = systemTip();
  showChatText();
}

// ChatFrame.init (once, when the chat is first shown)
let started = false;
export function initChat(){
  if (started) return; started = true;
  playerName = game.get().info?.userName ?? '';
  html = { world: systemTip(), union: systemTip(), private: systemTip(), starter: systemTip() };
  lan = 0;
  if (launchConfig().multiLanguage){
    const l = (navigator.language || 'en').slice(0, 2);
    lan = ({ fr: 1, de: 2, pt: 3, es: 4 } as Record<string, number>)[l] ?? 0;
  }
  net.on('server.WorldChatMsg', onWorldCharMsg);
  net.on('server.PrivateChatMessage', onPrivateCharMsg);
  net.on('server.AllianceChatMsg', onAllianceCharMsg);
  net.on('server.ChannelChatMsg', onChannelCharMsg);
  net.on('server.SystemInfoMsg', onServerSystemInfoMsg);
  bus.on('login', onPlayerLogin);
  bus.on('finishInfo', (s: string) => chatFrame.onFinishInfoMSg(s));
  // CITY_MODIFY_USER_NAME: the lord's new name
  net.on('city.modifyUserName', (r: any) => { if (r?.ok === OK) setTimeout(() => { playerName = game.get().info?.userName ?? playerName; }, 0); });
  const isProtect = !checkOffice() && judgeTime() < 7;
  chatStore.set({ chatType: isProtect ? 'starter' : 'world' });
  // beginnerNoticeTimer: every 5 minutes until the lord leaves the beginner's stage
  const notice = () => {
    if (!checkOffice()){
      chatFrame.onFinishInfoMSg("<b><FONT COLOR='#FF0000'>You can follow the quest to make your Kingdom grow faster and become more prosperous.</font></b>");
      beginnerTimer = window.setTimeout(notice, 300000);
    }
  };
  beginnerTimer = window.setTimeout(notice, 300000);
  // ChatFrame.onSendMsg (text_input's keys) and onChatInput
  document.addEventListener('keydown', e => {
    const t = e.target as HTMLElement | null;
    if (!t || t.dataset?.v !== 'text_input') return;
    if (e.key === 'Enter'){ e.preventDefault(); chatFrame.sendMsg((t as HTMLInputElement).value); }
    else if (e.key === 'ArrowUp'){ e.preventDefault(); tellRecord('up'); }
    else if (e.key === 'ArrowDown'){ e.preventDefault(); tellRecord('down'); }
  }, true);
  document.addEventListener('input', e => {
    const t = e.target as HTMLInputElement | null;
    if (t?.dataset?.v === 'text_input') chatFrame.onChatInput(t.value);
  }, true);
  // MainWin.linkHandler: a name clicked in the chat opens the name menu
  document.addEventListener('click', e => {
    const a = (e.target as HTMLElement | null)?.closest?.('a[data-event]') as HTMLElement | null;
    if (!a || !a.closest('[data-v="text_chat"]')) return;
    e.preventDefault(); e.stopPropagation();
    const name = a.dataset.event ?? '';
    if (name !== '') import('./CallPrivaterWin').then(m => m.showCallPrivater(name, mouse()));
  }, true);
  showChatText();
}
export const stopChatTimers = () => { clearTimeout(beginnerTimer); clearTimeout(spaceTimer); clearTimeout(saveTimer); };
// (for checking in the browser console)
export const chatDebug = () => ({ lists: { ...lists }, html: { ...html }, isPrivate, isTimeTooShort, preWord, playerName });
