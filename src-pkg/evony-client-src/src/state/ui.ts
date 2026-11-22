// Client-side screen state: which view the main frame shows (inside the city, outside, the world map).
import { createStore } from './store';
export type MainView = 'town' | 'city' | 'map';
export const ui = createStore<{
  view: MainView; mapCenter: { x: number; y: number } | null; chatHeight: number; newQuestNumber: number;
  // MsgDispacther.showBuildingLevel: the level badges on the buildings (GameOptionsWin's "hide levels" toggles it)
  showBuildingLevel: boolean;
}>({ view: 'town', mapCenter: null, chatHeight: 130, newQuestNumber: 0, showBuildingLevel: true });
