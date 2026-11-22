// FriendList.as: Friends List and BlockList, ten to a page. A friend's row opens FunctionUI (whisper, view, delete,
// copy name, block); "View" opens the lord's info (view.module.rank.PlayerInfo); Add asks for a name (UserInputUI).
// The lists are the player bean's friendBeans / blockBeans, replaced by every friend.* reply.
// DisappearHeroList.as: heroes lost (fled or killed) that a Stone of Finding can restore.
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, createStore, bus } from '../../state/store';
import { game } from '../../state/game';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { windows, closeAll } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { funcWindow, playerPopup, closePopup, nestedEvents, registerPlayerFlex } from '../../shims/playerFlex';
import { castleId } from '../../shims/playerUtil';
import type { PlayerInfoBean, FriendResponse } from '../../net/protocol';

// Context.getPlayerBean().friendBeansArray / blockBeansArray
export const friends = createStore<{ friends: PlayerInfoBean[]; blocks: PlayerInfoBean[] }>({ friends: [], blocks: [] });
function setLists(r: FriendResponse, which: 'both' | 'friends' | 'blocks' = 'both'){
  const patch: any = {};
  if (which !== 'blocks' && r.friendArr) patch.friends = r.friendArr;
  if (which !== 'friends' && r.blockArr) patch.blocks = r.blockArr;
  friends.set(patch);
  const p = game.get().player;
  if (p) game.set({ player: { ...p, friendBeans: friends.get().friends, blockBeans: friends.get().blocks } });
}
const me = () => game.get().info?.userName ?? '';
const PAGE = 10;
let windowOpened = false;   // FriendList.refresh() adds the add-friend/add-block listeners

const useFriendList: UseHook = (api) => {
  const shown = useSelect(windows, s => (s.event === 'FriendList.open' ? s.seq : 0));
  const lists = useSelect(friends, s => s);
  const [tab, setTab] = useState(0);
  const [curPage, setCurPage] = useState(1);
  // refresh(): the friends tab (sorted by name); the page stays
  useEffect(() => { if (!shown) return; windowOpened = true; setTab(0); api.set('buttonBar', { selectedIndex: 0 }); }, [shown]);
  const friendAry = [...lists.friends].sort((a, b) => String(a.userName ?? '').localeCompare(String(b.userName ?? '')));
  const ary = tab === 0 ? friendAry : lists.blocks;
  const totalPage = Math.ceil(ary.length / PAGE);
  // changePageNo(0) after a list changes: past the last page goes back to it
  const page = Math.max(1, Math.min(curPage, totalPage || 1));
  const each = ary.slice((page - 1) * PAGE, page * PAGE);
  const changePageNo = (d: number) => { let p = page + d; if (p > totalPage) p = totalPage; if (p > 0 && p <= totalPage) setCurPage(p); };
  return {
    vars: { totalPage, curPage: page, selectedIndex: tab, eachPageFriendArr: tab === 0 ? each : [], eachPageBlockArr: tab === 1 ? each : [], viewLable: msg('查看') },
    on: {
      __buttonBar_itemClick: e => { setTab(e.index ?? 0); setCurPage(1); },
      __toLeftBtn_click: () => changePageNo(-1), __toRightBtn_click: () => changePageNo(1),
      // addHandler
      ___FriendList_Button1_click: () => showUserInputUI(tab === 0 ? 'add.friend' : 'add.black', msg(tab === 0 ? '加为好友' : '加入黑名单')),
      ___FriendList_Button2_click: () => deleteHandler(tab === 0),
      // operatePlayerInfo: a friend's row opens the menu
      __friendsDG_itemClick: e => { selected = e.item?.userName ?? null; if (e.item) showFunctionUI(e.item); },
      ___FriendList_DataGrid2_itemClick: e => { selected = e.item?.userName ?? null; },
    },
  };
};
let selected: string | null = null;   // FriendList.userName: the row last clicked
// deleteHandler(name): from the open list
function deleteHandler(isFlag: boolean, name?: string){
  if (name != null) selected = name;
  if (selected == null) return;
  cmd(isFlag ? 'friend.deleteFriend' : 'friend.deleteBlock', { player: selected }).then(r => {
    if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
    setLists(r, isFlag ? 'friends' : 'blocks');
    alertWin(msg('删除成功'));
  });
}
// seePlayerInfo: the lord's info window (rank's PlayerInfo, with its own code)
function seePlayerInfo(bean: PlayerInfoBean | undefined){
  if (!bean) return;
  // PlayerInfo.show(bean): the rank task's window
  import('../rank/RankPopups').then(m => m.showPlayerInfo(bean)).catch(() => playerPopup('view.module.rank.PlayerInfo', viewCode.get('view.module.rank.PlayerInfo'), { params: { bean } }));
}
const viewCell: UseHook = (_api, params) => ({ on: {
  ___FriendList_inlineComponent2_CheckOutButton1_click: () => seePlayerInfo(params?.data),
  ___FriendList_inlineComponent4_CheckOutButton1_click: () => seePlayerInfo(params?.data),
} });

// FunctionUI.show(bean): the menu beside a friend's row
const FUNC = 'view.module.friendList.FunctionUI';
function showFunctionUI(bean: PlayerInfoBean){
  const userName = bean.userName ?? '';
  closePopup(FUNC);
  playerPopup(FUNC, (api) => {
    const close = () => api.close?.();
    const over = (id: string) => () => api.set(id, { alpha: 1 }), out = (id: string) => () => api.set(id, { alpha: 0 });
    const ids = ['whisperBtn', 'viewCharacterBtn', 'myBlockBtn', 'copyBtn', 'black'];
    const hover = Object.fromEntries(ids.flatMap(id => [[`__${id}_mouseOver`, over(id)], [`__${id}_mouseOut`, out(id)]]));
    return {
      on: {
        ...hover,
        __whisperBtn_click: () => { import('../frames/chatStore').then(m => m.chatFrame?.sayTo?.(userName)).catch(() => {}); close(); },
        __viewCharacterBtn_click: () => { seePlayerInfo(bean); close(); },
        __myBlockBtn_click: () => { deleteHandler(true, userName); close(); },
        __copyBtn_click: () => { try { navigator.clipboard?.writeText(userName); } catch {} close(); },
        // addBlack
        __black_click: () => {
          if (userName === me()){ alertWin(msg('不能添加自己')); return; }
          if (friends.get().blocks.some(b => b.userName === userName)){ alertWin(msg('玩家已经在列表中')); return; }
          if (friends.get().friends.some(b => b.userName === userName)){
            alertWin(msg('从好友到黑名单'), yes => { if (!yes) return; cmd('friend.deleteFriend', { player: userName }).then(r => { if (r.ok === OK){ setLists(r, 'friends'); cmd('friend.addBlock', { player: userName }); } }); close(); }, msg('确定'), msg('取消'));
          } else { cmd('friend.addBlock', { player: userName }); close(); }
        },
      },
    };
  }, { modal: false, x: Math.min(window.innerWidth - 130, mouseX + 40), y: Math.min(window.innerHeight - 130, mouseY + 55) });
}
let mouseX = 0, mouseY = 0;

// UserInputUI.show(type, title): a lord's name to add
export function showUserInputUI(addType: 'add.friend' | 'add.black', title: string){
  playerPopup('view.module.friendList.UserInputUI', (api) => {
    useEffect(() => { api.set('input', { text: '' }); }, []);
    const close = () => api.close?.();
    const add = () => {
      const name = String(api.get('input').text ?? '');
      if (name === me()){ alertWin(msg('不能添加自己')); return; }
      const other = addType === 'add.friend' ? friends.get().blocks : friends.get().friends;
      if (other.some(b => b.userName === name)){
        alertWin(msg(addType === 'add.friend' ? '从黑名单到好友' : '从好友到黑名单'), yes => {
          if (!yes) return;
          cmd(addType === 'add.black' ? 'friend.deleteFriend' : 'friend.deleteBlock', { player: name }).then(r => {
            if (r.ok !== OK) return;
            if (addType === 'add.black'){ setLists(r, 'friends'); cmd('friend.addBlock', { player: name }); }
            else { setLists(r, 'blocks'); cmd('friend.addFriend', { player: name }); }
          });
          close();
        }, msg('确定'), msg('取消'));
        return;
      }
      cmd(addType === 'add.friend' ? 'friend.addFriend' : 'friend.addBlock', { player: name });
      close();
    };
    return { vars: { title }, on: { 'submitBtn.click': add, __submitBtn_mouseDown: add, ___UserInputUI_Button2_click: close } };
  });
}

// ---------- DisappearHeroList ----------
const useDisappearHeroList: UseHook = () => {
  const shown = useSelect(windows, s => (s.event === 'DisappearHeroList.open' ? s.seq : 0));
  const [heros, setHeros] = useState<any[] | null>(null);
  useEffect(() => { if (!shown) return; cmd('hero.GetDisappearHeros', {}).then((r: any) => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); else setHeros(r.heros ?? []); }); }, [shown]);
  return { vars: { selectedIndex: 0, friendPlayerInfoAry: heros ?? friends.get().friends, viewLable: msg('查看') } };
};
// restoreHero
const restoreCell: UseHook = (_api, params) => ({ on: { ___DisappearHeroList_inlineComponent2_CheckOutButton1_click: () => {
  const b = params?.data; if (!b) return;
  cmd('hero.RecoverDisappearHero', { castleid: castleId(), id: b.id }).then(r => { if (r.ok !== OK) alertWin(r.errorMsg ?? ''); });
  closeAll();
} } });

let listening = false;
export function register(){
  registerPlayerFlex();
  funcWindow('view.module.friendList.FriendList', useFriendList, () => closePopup(FUNC));
  funcWindow('view.module.friendList.DisappearHeroList', useDisappearHeroList);
  for (const n of [2, 4]){ viewCode.set(`view.module.friendList.FriendList_inlineComponent${n}`, viewCell); nestedEvents(`view.module.friendList.FriendList_inlineComponent${n}`); }
  viewCode.set('view.module.friendList.DisappearHeroList_inlineComponent2', restoreCell); nestedEvents('view.module.friendList.DisappearHeroList_inlineComponent2');
  if (listening) return;
  listening = true;
  window.addEventListener('mousedown', e => { mouseX = e.clientX; mouseY = e.clientY; }, true);
  const init = () => { const p = game.get().player; friends.set({ friends: p?.friendBeans ?? [], blocks: p?.blockBeans ?? [] }); };
  init(); bus.on('login', init);
  // onAddFriendResponse / onAddBlockResponse (once the window has been opened, as in the client)
  for (const [c, which] of [['friend.addFriend', 'friends'], ['friend.addBlock', 'blocks']] as const){
    net.on(c, (r: FriendResponse) => {
      if (r.ok !== OK){ if (windowOpened) alertWin(r.errorMsg ?? ''); return; }
      setLists(r, which);
      if (windowOpened) alertWin(msg('添加成功'));
    });
  }
}
