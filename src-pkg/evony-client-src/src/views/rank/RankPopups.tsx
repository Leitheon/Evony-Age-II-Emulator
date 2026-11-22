// The rankings' popups: PlayerInfo.as (a lord: show his heroes, add him to the friends or block list, write to him)
// and AllianceInfo.as (an alliance: apply to join it).
import { useEffect, useState } from 'react';
import { type UseHook } from '../../ui/flex/FlexView';
import { removeByKey } from '../../ui/windows/popups';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { game } from '../../state/game';
import { useSelect } from '../../state/store';
import { send, keepListening, minePopup, popup, OK } from '../../shims/allianceUtil';

const RANK_ALLIANCE = 'view.module.rank.AllianceInfo', PLAYER = 'view.module.rank.PlayerInfo';
export function closeRankPopups(){ removeByKey(RANK_ALLIANCE); }

// ---------- PlayerInfo.show(bean): a MinePopupManager popup, modal ----------
export function showPlayerInfo(bean: any){
  // init()'s listeners: the popup closes as it sends, and the (static) instance kept listening
  keepListening('rank.PlayerInfo', {
    'friend.addFriend': r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); else { setLists({ friendBeans: r.friendArr ?? [] }); alertWin(msg('添加成功')); } },
    'friend.addBlock': r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); else { setLists({ blockBeans: r.blockArr ?? [] }); alertWin(msg('添加成功')); } },
  });
  minePopup(PLAYER, usePlayerInfo, { params: { bean } });
  send('common.getRelationship', { playerId: bean?.id });
}
const friends = () => (game.get().player as any)?.friendBeans ?? [];
const blocks = () => (game.get().player as any)?.blockBeans ?? [];
// Context.getPlayerBean().friendBeansArray / blockBeansArray = ... (and the Friends List window's copy of them,
// view.module.friendList, which writes its lists back over the player bean's)
let friendList: any = null;   // (that module, once loaded: register() asks for it)
const setLists = (patch: { friendBeans?: any[]; blockBeans?: any[] }) => {
  game.set(s => ({ player: { ...(s.player as any), ...patch } }));
  friendList?.friends?.set?.({ ...(patch.friendBeans ? { friends: patch.friendBeans } : {}), ...(patch.blockBeans ? { blocks: patch.blockBeans } : {}) });
};

const usePlayerInfo: UseHook = (api, params) => {
  const memberInfo = params?.bean ?? {};
  const close = () => api.close?.();
  // onIsSure -> deleteFriend / deleteBlock -> onDeleteFriend -> addBlock / addFriend
  const move = (type: string) => {
    const del = type === 'addBlock' ? 'friend.deleteFriend' : 'friend.deleteBlock';
    send(del, { player: memberInfo.userName }).then(r => {
      if (r.ok !== OK) return;
      if (type === 'addBlock'){ setLists({ friendBeans: r.friendArr ?? [] }); send('friend.addBlock', { player: memberInfo.userName }); }
      else { setLists({ blockBeans: r.blockArr ?? [] }); send('friend.addFriend', { player: memberInfo.userName }); }
    });
    close();
  };
  // addHandler
  const addHandler = (type: 'addFriend' | 'addBlock') => {
    if (memberInfo.userName === game.get().info?.userName) return alertWin(msg('不能添加自己'));
    const has = (l: any[]) => l.some(x => x.userName === memberInfo.userName);
    const [mine, other, cmdName, moveMsg] = type === 'addFriend' ? [friends(), blocks(), 'friend.addFriend', '从黑名单到好友'] : [blocks(), friends(), 'friend.addBlock', '从好友到黑名单'];
    if (has(mine)) return alertWin(msg('玩家已经在列表中'));
    if (has(other)) return alertWin(msg(moveMsg), yes => { if (yes) move(type); }, msg('确定'), msg('取消'));
    send(cmdName, { player: memberInfo.userName });
    close();
  };
  return {
    vars: { memberInfo },
    on: {
      // checkHero
      ___PlayerInfo_Button1_click: () => send('hero.ShowPlayerHerosByUserName', { UserName: memberInfo.userName }).then(r => {   // showHeroResponse
        if (r.ok !== OK) return alertWin(r.errorMsg ?? '');
        // (view.ui.OtherPlayerHero is ported with the view.ui dialogs)
        if ((r.heros ?? []).length > 0) import('../ui/dialogs').then(m => m.showOtherPlayerHero(r.heros)).catch(e => console.error(e));
        else alertWin(msg('未设置显示英雄'));
      }),
      ___PlayerInfo_Button2_click: () => addHandler('addFriend'),
      ___PlayerInfo_Button3_click: () => addHandler('addBlock'),
      // writeMessage: MailWin.writeMailToPlayer(name)
      ___PlayerInfo_Button4_click: () => { import('../mail/MailWin').then(m => m.writeMailToPlayer(memberInfo.userName)).catch(e => console.error(e)); close(); },
      ___PlayerInfo_Button5_click: close,
    },
  };
};

// ---------- AllianceInfo (one per rankings window, PopUpManager, modal, centred) ----------
export function showRankAllianceInfo(bean: any){ popup(RANK_ALLIANCE, useRankAllianceInfo, { modal: true, key: RANK_ALLIANCE, params: { name: bean?.name, rank: bean?.rank } }); }
const useRankAllianceInfo: UseHook = (api, params) => {
  const AllianceName: string = params?.name;
  const [info, setInfo] = useState<Record<string, any>>({});
  useSelect(game, s => s.info?.levelId);   // (Apply shows for a lord without an alliance)
  // setAllianceName -> getAllianceInfo -> onGetAllianceInfo
  useEffect(() => {
    send('alliance.getAllianceInfo', { allianceName: AllianceName }).then(r => {
      if (r.ok !== OK) return;
      setInfo({ _leader: r.leader, _creater: r.creator, _memberCount: r.memberCount, _ranking: r.ranking, _prestigeCount: r.prestigeCount,
        _allianceInfo: r.allinaceInfo != null ? '<b>' + msg('联盟介绍') + '</b>\n\n' + r.allinaceInfo : r.allinaceInfo });
    });
  }, [AllianceName]);
  return {
    vars: { AllianceName, curRank: params?.rank, ...info },
    on: {
      // joinUnion
      ___AllianceInfo_Button1_click: () => send('alliance.userWantInAlliance', { allianceName: AllianceName }).then(r => alertWin(r.ok === OK ? msg('申请成功{0}', AllianceName) : r.errorMsg ?? '')),
      ___AllianceInfo_Button2_click: () => api.close?.(),
    },
  };
};

export function register(){ import('../friendList/FriendList').then(m => { friendList = m; }).catch(() => {}); }
