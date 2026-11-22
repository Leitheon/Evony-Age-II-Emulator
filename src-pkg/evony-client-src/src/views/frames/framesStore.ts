// What the frames keep between them (the parts of Context.as and of the frames' own statics that the shared game
// state doesn't hold): the lord's block and friend lists as the friend commands last answered, the research going
// on in each city (every tech.getResearchList reply and AcademyResearchUpdate, as _BottomToolBar and CastleTooltip
// heard them), cities' own buffs (CastleBuffUpdate), declared wars, and a few Context flags.
import { createStore, bus } from '../../state/store';
import { game } from '../../state/game';
import { net } from '../../net/socket';
import { OK } from '../../net/cmd';
import type { PlayerInfoBean, AvailableResearchListBean, BuffBean, PlayerDeclaredWarBean } from '../../net/protocol';

export interface FramesState {
  blockList: PlayerInfoBean[]; friendList: PlayerInfoBean[];
  techList: AvailableResearchListBean[];            // the last research list the server sent (_BottomToolBar.techList)
  techSeq: number;                                  // bumps on every research list reply
  academyUpdate: AvailableResearchListBean | null;  // the last AcademyResearchUpdate
  castleBuffs: Record<number, BuffBean[]>;          // CastleBean.buffs as CastleBuffUpdate changed them
  buffSeq: number;
  declaredWars: PlayerDeclaredWarBean[];
  bVictor: boolean;   // Context.bVictor (the top-votes privilege: own chat lines aren't echoed)
  iXcState: number;   // Context.iXcState (the Publicity Ambassador badge before the lord's own lines)
  hasEnemy: boolean;  // ToolBarFrame.hasEnemy: an enemy army on its way (MainWin's "report" warning shows)
}
export const frames = createStore<FramesState>({
  blockList: [], friendList: [], techList: [], techSeq: 0, academyUpdate: null, castleBuffs: {}, buffSeq: 0, declaredWars: [], bVictor: false, iXcState: 0, hasEnemy: false,
});

export const castleBuffs = (id: number) => frames.get().castleBuffs[id] ?? game.get().castles.find(c => c.id === id)?.buffs ?? [];

function fromPlayer(){
  const p = game.get().player;
  frames.set({ blockList: p?.blockBeans ?? [], friendList: p?.friendBeans ?? [], declaredWars: p?.declaredWarBeans ?? [], castleBuffs: {}, techList: [] });
}
let started = false;
export function startFrames(){
  if (started) return; started = true;
  fromPlayer();
  bus.on('login', fromPlayer);
  // friend.* replies carry the new lists (FriendResponse.friendArr / blockArr)
  for (const c of ['friend.addFriend', 'friend.addBlock', 'friend.deleteFriend', 'friend.deleteBlock'])
    net.on(c, (r: any) => {
      if (r?.ok !== OK) return;
      const patch: Partial<FramesState> = {};
      if (Array.isArray(r.friendArr)) patch.friendList = r.friendArr;
      if (Array.isArray(r.blockArr)) patch.blockList = r.blockArr;
      frames.set(patch);
    });
  net.on('tech.getResearchList', (r: any) => { if (r?.ok === OK) frames.set(s => ({ techList: r.acailableResearchBeans ?? [], techSeq: s.techSeq + 1 })); });
  net.on('server.AcademyResearchUpdate', (d: any) => frames.set({ academyUpdate: d.researchBean ?? null }));
  net.on('server.DeclaredWarUpdate', (d: any) => frames.set({ declaredWars: d.declaredWarBeans ?? [] }));
  // PLayerBuffBar.castlebuffRefresh
  net.on('server.CastleBuffUpdate', (d: any) => frames.set(s => {
    const id = d.castleid, b: BuffBean = d.buffBean ?? {};
    const list = castleBuffs(id).slice();
    const i = list.findIndex(x => x.typeId === b.typeId);
    if (i >= 0){ if (d.updateType === 1) list.splice(i, 1); else if (d.updateType === 0) list.push(b); else list[i] = { ...list[i], ...b }; }
    else if (d.updateType === 0 || d.updateType === 2) list.push(b);
    return { castleBuffs: { ...s.castleBuffs, [id]: list }, buffSeq: s.buffSeq + 1 };
  }));
}
