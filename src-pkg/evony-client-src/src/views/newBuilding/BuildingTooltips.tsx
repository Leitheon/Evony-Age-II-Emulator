// BuildingSpace's tooltips, for the city scenes: BuildingTooltip (a building's name, level and what's happening to
// it) and SpaceTooltip (an empty plot: "Construction Site" inside the city, "Resource Field" outside), shown at the
// page position the scene gives (it does the delay and the offset) and moved with the mouse.
import { createRoot, type Root } from 'react-dom/client';
import { FlexView } from '../../ui/flex/FlexView';
import { fitRoot, loadSelfSize, selfSize } from '../../shims/buildingsUi';
import { msg } from '../../data/client';
import { BuildingEumDefine } from '../../shims/eum';
import C from '../../data/constants.json';
import type { BuildingBean } from '../../net/protocol';

const BC = (C as any).BuildingConstants;
let layer: HTMLDivElement | null = null, root: Root | null = null;
let shown: { type: string; vars: Record<string, any> } | null = null, at = { x: 0, y: 0 };

function paint(){
  if (!layer){
    layer = document.createElement('div');
    Object.assign(layer.style, { position: 'fixed', left: '0', top: '0', width: '0', height: '0', zIndex: '99999', pointerEvents: 'none' });
    document.body.appendChild(layer); root = createRoot(layer);
  }
  const type = shown?.type;
  root!.render(shown ? <div id="bld-tip" style={{ position: 'fixed', left: at.x, top: at.y, pointerEvents: 'none' }}><FlexView type={shown.type} vars={shown.vars} style={{ position: 'relative' }} /></div> : null);
  // (a tooltip Canvas is as wide as what it shows, and as high as its constructor says)
  if (type){ loadSelfSize(type); for (const ms of [30, 200]) setTimeout(() => fitRoot(document.getElementById('bld-tip'), { height: selfSize(type)?.height }), ms); }
}

// BuildingTooltip.set buildingBean / onBuildingStatusChange
function buildingVars(b: BuildingBean){
  const s = b.status;
  const buildingStatus = s === BC.STATUS_UPGRADING ? msg('升级中') : s === BC.STATUS_DESTRUCTING ? msg('拆除中') : s === BC.STATUS_WAITING ? msg('等待中') : '';
  return { bean: b, buildingName: BuildingEumDefine.getName(b.typeId ?? 0), buildingLevel: msg('等级（简）') + (b.level ?? 0), buildingStatus };
}
export function showBuildingTooltip(bean: BuildingBean, x: number, y: number){
  shown = { type: 'view.castle.building.BuildingTooltip', vars: buildingVars(bean) }; at = { x, y }; paint();
}
export function showSpaceTooltip(_positionId: number, isInner: boolean, x: number, y: number){
  shown = { type: 'view.castle.building.SpaceTooltip', vars: { isInner } }; at = { x, y }; paint();
}
export function moveBuildingTooltip(x: number, y: number){
  if (!shown) return; at = { x, y };
  const e = document.getElementById('bld-tip'); if (e){ e.style.left = x + 'px'; e.style.top = y + 'px'; } else paint();
}
export function hideBuildingTooltips(){ if (!shown) return; shown = null; paint(); }

export function register(){}
