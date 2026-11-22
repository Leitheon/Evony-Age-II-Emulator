// ArmyInfoTooltip.as: a troop type's description and figures, next to the mouse over a troop picture
// (Barracks, Rally Spot, the march window).
import { TroopEumDefine } from '../../shims/eum';
import { showTooltip, hideTooltip } from '../ui/tooltip';

const KEY = 'ArmyInfoTooltip';
export function showArmyInfoTooltip(typeId: number){
  const troopEum = TroopEumDefine.getTroopEumByType(typeId);
  if (troopEum) showTooltip({ type: 'view.module.barrack.ArmyInfoTooltip', vars: { troopEum } }, { key: KEY });
}
export const hideArmyInfoTooltip = () => hideTooltip(KEY);
export function register(){}
