// The Pixi stage behind the windows: MainFrame (frame.ts) draws the city, outside the city or the world map into it.
import { useEffect, useRef } from 'react';
import type { MainView } from '../../state/ui';
import { mainFrame } from './frame';
import { MapTooltip } from './MapTooltip';

export function WorldView({ view }: { view: MainView }){
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => { mainFrame.attach(host.current!); return () => mainFrame.detach(); }, []);
  useEffect(() => { mainFrame.show(view); }, [view]);
  return (
    <div ref={host} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {view === 'map' && <MapTooltip host={host} />}
    </div>
  );
}
