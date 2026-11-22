// The client's Label subclasses whose setters format a value: ColorLabel and CastleColorLabel (a number with
// thousands separators; CastleColorLabel also picks its colour style), FieldPositionLabel ("(x,y)" of a field id),
// TargetPositionLabel (an army's start or target, "name(x,y)"), TimeStay (the time since a moment, "1D 2H 3M 04S").
import { custom, type CustomProps } from '../../ui/flex/FlexView';
import { labelOf } from './kit';
import { Coordinate } from '../../shims/factory';
import { game } from '../../state/game';

// NumberFormatter with useThousandsSeparator: 1234567 -> "1,234,567"
export function thousands(n: number){
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return '';
  return (v < 0 ? '-' : '') + Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
// FieldPositionLabel.fieldId
export function fieldPosition(fieldId: number){
  const c = new Coordinate(Number(fieldId));
  return c.x < 0 || c.y < 0 || Number(fieldId) < 0 ? '(- -)' : `(${c.x},${c.y})`;
}
// TargetPositionLabel.fieldOb
export function targetPosition(army: any, type?: string){
  if (!army) return '';
  const start = type === 'start';
  const id = Number(start ? army.startFieldId : army.targetFieldId);
  const name = (start ? army.startPosName : army.targetPosName) ?? '--';
  const c = new Coordinate(id);
  return c.x < 0 || c.y < 0 || id < 0 ? `${name}(- -)` : `${name}(${c.x},${c.y})`;
}
// TimeStay.secondToString
export function stayToString(sec: number){
  let s = '';
  const d = Math.trunc(sec / 86400);
  if (d > 10) return s + 'more than 10 days';
  if (d > 0) s += d + 'D ';
  const h = Math.trunc(sec / 3600) % 24; if (s.length > 0 || h > 0) s += h + 'H ';
  const m = Math.trunc(sec / 60) % 60; if (s.length > 0 || m > 0) s += m + 'M ';
  const x = Math.trunc(sec % 60); if (x < 10) s += '0';
  return s + x + 'S';
}
// TimeStay.timeReach: the time since a server moment (ms)
export function timeStay(ms: number){
  const sec = (Date.now() - Number(ms) - game.get().timeDiff) / 1000;
  return sec > 0 ? stayToString(sec) : '0';
}

const has = (p: Record<string, any>, k: string) => p[k] !== undefined && p[k] !== null;

function ColorLabel({ cp }: { cp: CustomProps }){
  const p = cp.props;
  return <>{labelOf(cp, has(p, 'myText') ? thousands(p.myText) : p.text)}</>;
}
function CastleColorLabel({ cp }: { cp: CustomProps }){
  const p = cp.props;
  if (!has(p, 'myText')) return <>{labelOf(cp, p.text)}</>;
  const v = Math.floor(Number(p.myText));
  const style = v > 0 ? (Number(p._type) === 1 ? 'tabContent2' : 'tabContent1') : 'tabContent3';
  return <>{labelOf(cp, thousands(v), { styleName: style }, style)}</>;
}

export function register(){
  custom.set('view.ui.ColorLabel', cp => <ColorLabel cp={cp} />);
  custom.set('view.castleInfo.CastleColorLabel', cp => <CastleColorLabel cp={cp} />);
  custom.set('view.ui.FieldPositionLabel', cp => <>{labelOf(cp, has(cp.props, 'fieldId') ? fieldPosition(cp.props.fieldId) : cp.props.text)}</>);
  custom.set('view.ui.TargetPositionLabel', cp => <>{labelOf(cp, has(cp.props, 'fieldOb') ? targetPosition(cp.props.fieldOb, cp.props.type) : cp.props.text)}</>);
  custom.set('view.ui.TimeStay', cp => <>{labelOf(cp, has(cp.props, 'timeReach') ? timeStay(cp.props.timeReach) : cp.props.text)}</>);
}
