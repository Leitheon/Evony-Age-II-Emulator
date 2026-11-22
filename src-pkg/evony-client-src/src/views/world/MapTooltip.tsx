// WorldMapToolTip: the box beside the pointer over a map tile (name and level, what it adds or the lord, prestige and
// alliance of a city, and how far it is from the current city). WorldMap added it as a popup, above everything.
import { useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { FlexView, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { msg } from '../../data/client';
import { mapTooltip } from './MapScene';
import C from '../../data/constants.json';

const F = (C as any).FieldConstants as Record<string, number>;

// WorldMapToolTip.setTile
const useTip: UseHook = () => {
  const tile = useSelect(mapTooltip, s => s.tile), dist = useSelect(mapTooltip, s => s.dist);
  if (!tile) return { vars: {} };
  const position = `(${tile.getAddress().x},${tile.getAddress().y})`;
  let fieldName = '', fieldDesc = '', selectedIndex = 0;
  if (tile.fieldType === F.TYPE_CASTLE){ fieldName = tile.getFieldName(); selectedIndex = 1; }
  else if (tile.fieldType === F.TYPE_NPC){
    fieldName = tile.getPowerLevel() < 4 ? tile.getFieldName() : msg('蛮族等级{0}', tile.getLevel());
    fieldDesc = msg('无主城市可以攻打并占領');
  } else { fieldName = tile.getFieldName() + ' ' + msg('等级（简）') + tile.getLevel(); fieldDesc = tile.getFieldDesc(); }
  return { vars: { tile: { mapCastleBean: tile.mapCastleBean ?? {} }, dist, position, fieldName, fieldDesc, selectedIndex } };
};

export function MapTooltip({ host }: { host: React.RefObject<HTMLDivElement> }){
  const tile = useSelect(mapTooltip, s => s.tile);
  const box = useRef<HTMLDivElement>(null);
  // follows the pointer without re-rendering the tooltip
  useLayoutEffect(() => {
    const place = () => {
      const s = mapTooltip.get(), r = host.current?.getBoundingClientRect(), el = box.current;
      if (el && r) el.style.transform = `translate(${Math.round(r.left + s.x)}px, ${Math.round(r.top + s.y)}px)`;
    };
    place();
    return mapTooltip.subscribe(place);
  }, [tile]);
  if (!tile) return null;
  return createPortal(
    <div ref={box} style={{ position: 'fixed', left: 0, top: 0, width: 270, height: 150, pointerEvents: 'none', zIndex: 3000 }}>
      <FlexView type="view.castle.world.WorldMapToolTip" use={useTip} style={{ position: 'absolute', inset: 0 }} />
    </div>,
    document.body,
  );
}
