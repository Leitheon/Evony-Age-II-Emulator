// The Forge (view.module.forge): its page has no content of its own in this client version (Forge.refresh only
// calls the base class, and BuildingInfoWin shows no page for it); StoneTooltip is a gem's name and description,
// shown over the gem pictures of EquipStarWin.
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { showTooltip, hideTooltip } from '../ui/tooltip';
import type { ItemEum } from '../../shims/eum';

// StoneTooltip.itemEum = eum; PopUpManager.addPopUp(tips)
export function showStoneTooltip(eum: ItemEum | undefined){ if (eum) showTooltip({ type: 'view.module.forge.StoneTooltip', vars: { _itemEum: eum } }, { key: 'StoneTooltip' }); }
export const hideStoneTooltip = () => hideTooltip('StoneTooltip');

const useForge: UseHook = () => {};

export function register(){
  viewCode.set('view.module.forge.Forge', useForge);
}
