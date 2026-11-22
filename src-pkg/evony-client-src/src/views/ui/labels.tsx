// The client's Label subclasses that format a value themselves: countdowns (RemainTimeLabel and kin), dates
// (TimeLabel), and the tutorial's GuideArrow (the tutorial isn't run by this client yet, so it draws nothing).
import type { CSSProperties } from 'react';
import { custom } from '../../ui/flex/FlexView';
import { useCountdownRef, two } from '../../state/clock';
import { msg } from '../../data/client';
import { game } from '../../state/game';

// RemainTimeLabel.secondToString
export function secondToString(sec: number){
  if (sec >= 315360000) return '--';
  sec = Math.floor(sec); let s = '';
  const h = Math.floor(sec / 3600); if (h > 0) s += h + msg('时') + ' ';
  const m = Math.floor(sec / 60) % 60; if (s.length > 0 || m > 0) s += m + msg('分') + ' ';
  const x = sec % 60; return s + (x < 10 ? '0' : '') + x + msg('秒');
}
// BuildingInfoRemainTimeLabel.secondToString: hours counted past a day, and a full stop
export function buildingSecondToString(sec: number){
  sec = Math.floor(sec); let s = '';
  const d = Math.floor(sec / 86400), h = Math.floor(sec / 3600) % 24;
  if (h > 0 || (h === 0 && d !== 0)) s += d * 24 + h + msg('时') + ' ';
  const m = Math.floor(sec / 60) % 60; if (s.length > 0 || m > 0) s += m + msg('分') + ' ';
  const x = sec % 60; s += (x < 10 ? '0' : '') + x + msg('秒');
  return s + (msg('中文版') === 'true' ? '。' : '.');
}
// TimeLabel.getDateStr: the server time shown in the player's clock, "MM/DD hh:mm:ss"
const local = (ms: number) => new Date(ms + game.get().timeDiff);
export function getDateStr(ms: number){ const d = local(ms); return `${two(d.getMonth() + 1)}/${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function buildingDateStr(ms: number){
  const d = local(ms);
  let s = msg('在以下时间完成') + ' ' + `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  if (msg('中文版') === 'true') s += ` ${d.getDate()}/${two(d.getMonth() + 1)}/${d.getFullYear()}。`;
  else s += ` on ${two(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}. `;
  return s;
}

const labelStyle = (style: CSSProperties): CSSProperties => ({ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...style });

function Countdown({ end, style, fmt, empty }: { end: number; style: CSSProperties; fmt: (s: number) => string; empty: string }){
  const ref = useCountdownRef(end > 0 ? end : undefined, s => (s > 0 ? fmt(s) : empty));   // when it runs out: "- -" (RemainTimeLabel) or nothing (BuildingInfoRemainTimeLabel)
  return <div style={labelStyle(style)}><span ref={ref}>{end > 0 ? '' : empty}</span></div>;
}

export function register(){
  custom.set('view.ui.RemainTimeLabel', ({ props, style }) => <Countdown end={Number(props.remainTime) || 0} style={style} fmt={secondToString} empty="- -" />);
  custom.set('view.ui.BuildingInfoRemainTimeLabel', ({ props, style }) => <Countdown end={Number(props.remainTime) || 0} style={style} fmt={buildingSecondToString} empty="" />);
  custom.set('view.ui.TimeLabel', ({ props, style }) => <div style={labelStyle(style)}>{props.time ? getDateStr(Number(props.time)) : '- -'}</div>);
  custom.set('view.ui.BuildingInfoTimeLabel', ({ props, style }) => <div style={labelStyle(style)}>{props.time ? buildingDateStr(Number(props.time)) : ''}</div>);
  custom.set('view.module.guide.GuideArrow', () => null);
}
