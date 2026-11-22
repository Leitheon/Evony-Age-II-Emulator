// MainFrame: the city (TownView), outside the city (CityView) and the world map (Map), drawn with PixiJS.
import { custom } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { ui } from '../../state/ui';
import { WorldView } from '../world/WorldView';

export function register(){
  custom.set('view.castle.MainFrame', ({ style }) => <MainFrameView style={style} />);
}
function MainFrameView({ style }: { style: React.CSSProperties }){
  const view = useSelect(ui, s => s.view);
  return <div data-v="mainFrame" style={{ ...style, position: 'absolute', inset: 0, transform: undefined, overflow: 'hidden', background: '#2f4a1c' }}><WorldView view={view} /></div>;
}
