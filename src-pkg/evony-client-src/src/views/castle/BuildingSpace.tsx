// BuildingSpace.showBuildingWindows: which window a building opens when clicked.
import { switchToBuildingWindow } from '../../ui/windows/allWindows';
import C from '../../data/constants.json';
import type { BuildingBean } from '../../net/protocol';

const BC = (C as any).BuildingConstants;
const PAGE: Record<number, string> = {
  [BC.TYPE_BARRACK]: 'Barrack.show', [BC.TYPE_WAREHOUSE]: 'WareHouse.show', [BC.TYPE_WORKSHOP]: 'Workshop.show', [BC.TYPE_TAVERN]: 'Tavern.show',
  [BC.TYPE_MARKET]: 'Market.show', [BC.TYPE_ACADEMY]: 'Technology.show', [BC.TYPE_HEROS_MANSION]: 'HerosMansion.show', [BC.TYPE_EMBASSY]: 'Embassy.show',
  [BC.TYPE_TRAINNING_FEILD]: 'TrainningField.show', [BC.TYPE_TOWN_HALL]: 'of.onOfficeClickEvent', [BC.TYPE_WALL]: 'Wall.show',
};
export function showBuildingWindows(b: BuildingBean){ switchToBuildingWindow(PAGE[b.typeId ?? 0] ?? '', b); }
