// AllianceTypeUi.as: the alliance level badge beside the lord's name on the main screen (an Image bound to
// playerInfo.levelId: onLevelChange picks ImageManager.getAllianceLevelMap(level), or nothing).
import { custom, renderNode } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game } from '../../state/game';
import { ImageManager } from '../../shims/factory';
import C from '../../data/constants.json';

const AC = (C as any).AllianceConstants;
const LEVELS = [AC.TOP_POWER_FOR_ALLIANCE, AC.TOP2_POWER_FOR_ALLIANCE, AC.MIDDLE_POWER_FOR_ALLIANCE, AC.MIDDLE2_POWER_FOR_ALLIANCE, AC.LAST_POWER_FOR_ALLIANCE];

function AllianceTypeUi({ p }: { p: any }){
  const level = useSelect(game, s => s.info?.levelId);
  const source = LEVELS.includes(level) ? ImageManager.getAllianceLevelMap(level as number) : null;
  return <>{renderNode({ ...p.node, type: 'mx.controls.Image', props: { ...p.props, source } }, 'absolute', p.ctx, p.style, true)}</>;
}
export function register(){
  custom.set('view.module.playerInfo.AllianceTypeUi', p => <AllianceTypeUi p={p} />);
}
