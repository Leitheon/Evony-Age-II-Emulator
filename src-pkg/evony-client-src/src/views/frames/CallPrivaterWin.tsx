// CallPrivaterWin.as: the menu a lord's name opens (a name clicked in the chat): Mute (the Governor only),
// Whisper, View Character, Copy Name, Add Friend, Block, Write a letter, Alliance invite, Report. It sits by the
// mouse and closes on any click that isn't on one of its buttons.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { FlexView, type UseHook } from '../../ui/flex/FlexView';
import { addPopup } from '../../ui/windows/popups';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { resolve, hex } from '../../ui/flex/skin';
import { skinUrl } from '../../ui/flex/skinart';
import { game } from '../../state/game';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { frames } from './framesStore';
import { chatFrame } from './chatStore';
import { openOther } from './util';

const KEY = 'view.ui.CallPrivaterWin';
// CallPrivaterWin.blockPlayerArr (its own list, filled by addBlockName, which nothing calls)
const blockPlayerArr: string[] = [];
let closeOpen: (() => void) | null = null;
let isCanClick = false;

// show(name): by the mouse (MainFrame.mouseX + 10, mouseY - 160)
export function showCallPrivater(name: string, at: { x: number; y: number }){
  closeOpen?.();
  isCanClick = false;
  const x = at.x + 10, y = Math.max(0, at.y - 160);
  // (Flex measured the menu from its column: the name, the buttons and the rules between them, 1.1 apart)
  const mute = Number(game.get().info?.bdenyotherplayer ?? 0) === 1;
  const height = Math.ceil(2 + 22 + 8 * 22 + (mute ? 22 : 0) + 9 * 2 + 17 * 1.1);
  const remove = addPopup(close => <FlexView type={KEY} use={useCallPrivaterWin} params={{ playerName: name }} onClose={close} style={{ position: 'relative', width: 121, height }} />, { key: KEY, x, y });
  closeOpen = () => { remove(); closeOpen = null; };
}
const onClose = () => closeOpen?.();

// The menu's buttons are drawn at alpha 0 with Flash device text, which ignores alpha: the labels always show and
// the button's skin appears under the mouse (onChatBtnOver / onChatBtnOut).
function GhostButton({ label, toolTip, width, height, onClick }: { label: string; toolTip?: string; width: number; height: number; onClick: () => void }){
  const [over, setOver] = useState(false);
  const d = resolve(['mx.controls.Button'], 'chatPopupBtn', {});
  const img = over ? skinUrl(d.overSkin ?? d.upSkin ?? d.skin) : null;
  const s: CSSProperties = { position: 'relative', flexShrink: 0, width, height, display: height ? 'flex' : 'none', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none',
    color: hex(over ? (d.textRollOverColor ?? d.color ?? 0xffffff) : (d.color ?? 0xffffff)), fontSize: Number(d.fontSize ?? 12), fontWeight: d.fontWeight ?? 'bold',
    background: img ? `url("${img}") 0 0 / 100% 100%` : over ? 'rgba(255,255,255,.18)' : 'transparent' };
  return (
    <div data-v-ghost title={toolTip || undefined} style={s}
      onMouseEnter={() => { setOver(true); isCanClick = true; }} onMouseLeave={() => { setOver(false); isCanClick = false; }}
      onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onClick(); }}>{label}</div>
  );
}

const useCallPrivaterWin: UseHook = (_api, params) => {
  const playerName: string = params?.playerName ?? '';
  const isCanMute = Number(game.get().info?.bdenyotherplayer ?? 0);
  // init: a mouse-down anywhere but on a button closes the menu (onOutMouseUp)
  useEffect(() => {
    const f = () => { if (!isCanClick) onClose(); };
    window.addEventListener('mousedown', f, true);
    return () => window.removeEventListener('mousedown', f, true);
  }, []);
  // setBtnState
  const blocked = blockPlayerArr.includes(playerName);
  const blockLabel = blocked ? msg('取消屏蔽') : msg('屏蔽'), blockTip = blocked ? '' : msg('屏蔽功能说明');

  // addHandler: Add Friend / Block, moving the lord from the other list after asking
  const addHandler = (type: 'addFriend' | 'addBlock') => {
    const me = game.get().info?.userName;
    if (playerName === me){ alertWin(msg('不能添加自己')); return; }
    const { friendList, blockList } = frames.get();
    const onIsSure = (yes: boolean) => {
      if (!yes) return;
      // onDeleteFriend: then add to the other list
      if (type === 'addBlock') cmd('friend.deleteFriend', { player: playerName }).then(r => { if (r.ok === OK) cmd('friend.addBlock', { player: playerName }).then(onAddResponse); });
      else cmd('friend.deleteBlock', { player: playerName }).then(r => { if (r.ok === OK) cmd('friend.addFriend', { player: playerName }).then(onAddResponse); });
      onClose();
    };
    if (type === 'addFriend'){
      if (friendList.some(b => b.userName === playerName)){ alertWin(msg('玩家已经在列表中')); return; }
      if (blockList.some(b => b.userName === playerName)){ alertWin(msg('从黑名单到好友'), onIsSure, msg('确定'), msg('取消')); return; }
      cmd('friend.addFriend', { player: playerName }).then(onAddResponse);
      onClose();
    } else {
      if (blockList.some(b => b.userName === playerName)){ alertWin(msg('玩家已经在列表中')); return; }
      if (friendList.some(b => b.userName === playerName)){ alertWin(msg('从好友到黑名单'), onIsSure, msg('确定'), msg('取消')); return; }
      cmd('friend.addBlock', { player: playerName }).then(onAddResponse);
      onClose();
    }
  };
  // onAddFriendResponse / onAddBlockResponse
  const onAddResponse = (r: { ok: number; errorMsg?: string }) => alertWin(r.ok !== OK ? r.errorMsg ?? '' : msg('添加成功'));

  const onWhisper = () => { onClose(); chatFrame.sayTo(playerName); };
  // onSeeAboutPlayer: the lord's row in the prestige ranking, then his PlayerInfo window
  const onSeeAboutPlayer = () => cmd('rank.getPlayerRank', { key: playerName, pageNo: 1, pageSize: 10, sortType: 2 }).then(r => {
    if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
    const beans = (r as any).beans ?? [];
    if (beans.length > 0) for (const b of beans) if (b.userName === playerName) openOther(['showPlayerInfo'], 'view.module.rank.PlayerInfo', [b], { memberInfo: b });
  });
  const onCopyName = () => { try { navigator.clipboard?.writeText(playerName); } catch {} onClose(); };
  const writeHandler = () => { switchToFuncWindow('MailWin.open', { targetUsername: playerName, isWrite: true }); onClose(); };
  const allianceInvite = () => { cmd('alliance.addUsertoAlliance', { userName: playerName }).then(r => alertWin(r.ok === OK ? msg('邀请成功') : r.errorMsg ?? '')); onClose(); };
  const onMute = () => cmd('common.denyPlayerSpeak', { playername: playerName, time: 30 }).then(r => {
    if (r.ok === OK){ alertWin('You have muted ' + playerName + ' for 30 mins.'); onClose(); }
    else alertWin(r.errorMsg ?? '');
  });
  const onReportPlayer = () => openOther(['showReportPlayer', 'showReportPlayerWin'], 'view.ui.ReportPlayerWin');

  const btn = (label: string, onClick: () => void, h = 22, toolTip?: string) => <GhostButton label={label} toolTip={toolTip} width={119} height={h} onClick={onClick} />;
  return {
    vars: { playerName, isCanMute },
    slots: {
      MuteBtn: btn('Mute', onMute, isCanMute === 1 ? 22 : 0),
      whisperBtn: btn(msg('悄悄话'), onWhisper),
      viewCharacterBtn: btn(msg('查看角色'), onSeeAboutPlayer),
      copyBtn: btn(msg('复制名称'), onCopyName),
      _CallPrivaterWin_Button5: btn(msg('添加好友'), () => addHandler('addFriend')),
      myBlockBtn: btn(blockLabel, () => addHandler('addBlock'), 22, blockTip),
      writeBtn: btn(msg('写信'), writeHandler),
      inviteBtn: btn(msg('联盟邀请'), allianceInvite),
      reportPlayer: btn(msg('举报'), onReportPlayer),
    },
  };
};
