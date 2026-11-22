// AllWindows: the one big window in the middle of the screen (819 x 505), showing one function window at a time
// (AllWindows.switchToFuncWindow / switchToBuildingWindow / closeAll in the Flash client).
import { createStore, bus } from '../../state/store';
import type { BuildingBean } from '../../net/protocol';

// The window each show-event opens: AllWindows.init's winMap (event -> the ViewStack child's id).
export const WIN_IDS: Record<string, string> = {
  'AllianceWin.open': 'allianceVs', 'ShopWin.open': 'shopWinVs', 'InfoWin.open': 'infoWinVs', 'PlayerInfoWin.open': 'playerInfoVs',
  'MyTreasureWin.open': 'myTreasureVs', 'MailWin.open': 'mailWinVs', 'QuestWin.open': 'qusetWinVs', 'RankWin.open': 'rankWinVs',
  'NewInnerBuilding.show': 'newInnerBuildingVs', 'NewOutsideBuilding.open': 'newOutsideBuildingVs', 'NewWallBuilding.open': 'newWallVs',
  'NewArmy.open': 'newArmyVs', 'Maneuver.open': 'maneuverVs', 'StowList.open': 'stowListVs', 'BuildingInfoWin.open': 'buildingInfoVs',
  'GiftFrame.open': 'giftVS', 'NoticeWin.open': 'noticeVS', 'FriendList.open': 'FriendListVS', 'DayMessageRss.open': 'DayMessageVs',
  'TavernNewsWin.open': 'TavernNewsVS', 'TurntableRank.open': 'TurntableRankVS', 'VoteWin.open': 'voteWin', 'VoteCurWin.open': 'voteCurWin',
  'VotePreWin.open': 'votePreWin', 'VoteHisWin.open': 'voteHisWin', 'DisappearHeroList.open': 'DisappearHeroListVS',
};

export interface WinState { event: string | null; data: any; seq: number }
export const windows = createStore<WinState>({ event: null, data: null, seq: 0 });

export function switchToFuncWindow(event: string, data: any = null){
  windows.set(s => ({ event, data, seq: s.seq + 1 }));
  bus.emit('windowChange', event, data);
}
// A building's window: BuildingInfoWin with the building and which of its pages to show (ClickBuildDate).
export function switchToBuildingWindow(event: string, bean: BuildingBean){ switchToFuncWindow('BuildingInfoWin.open', { bean, sub: event }); }
export function closeAll(){ windows.set(s => ({ event: null, data: null, seq: s.seq + 1 })); bus.emit('windowChange', null, null); }

// Taller than the original (Fox): how much more height the open function window would like (the Reports window, to
// show a whole report without scrolling); MainWin grows AllWindows by as much as the browser window has room for.
export const tallWin = createStore<{ extra: number }>({ extra: 0 });
// Windows that are always taller than the original (Fox): My Items and the Shop show two more rows of items (120
// each). step: grow only by whole rows when the browser window hasn't room for all of it.
export const GROW: Record<string, { by: number; step?: number }> = { 'MyTreasureWin.open': { by: 240, step: 120 }, 'ShopWin.open': { by: 240, step: 120 } };
// How much taller AllWindows is right now (MainWin sets it; the windows that grow read it).
export const winGrow = createStore<{ applied: number }>({ applied: 0 });
