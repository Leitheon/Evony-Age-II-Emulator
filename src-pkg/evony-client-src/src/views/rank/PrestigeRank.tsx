// PrestigeRank.as: the Hall of Fame (a popup with its own title bar): the first 100 lords to reach a prestige or a
// title, the first 100 alliances to reach a prestige, and the first 100 to complete a set of starred equipment.
import { useEffect, useRef, useState } from 'react';
import { FlexView, type UseHook } from '../../ui/flex/FlexView';
import { addPopup } from '../../ui/windows/popups';
import { msg } from '../../data/client';
import { send, useNet } from '../../shims/allianceUtil';

const PR = 'view.module.rank.PrestigeRank', W = 819, H = 505;

// PrestigeRank.show(): modal, 150 left and 30 up of the centre on a wide screen; init() adds the WinTitle
export function showPrestigeRank(){
  const wide = window.innerWidth - W > 0;
  addPopup(close => (
    <div style={{ position: 'relative', width: W, height: H }}>
      <FlexView type={PR} use={usePrestigeRank} onClose={close} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H }} />
      <FlexView type="view.ui.WinTitle" use={winTitle('Hall of Fame', close)} style={{ position: 'absolute', left: 0, top: 0, width: W, height: 169 }} />
    </div>
  ), { modal: true, key: PR, ...(wide ? { x: (window.innerWidth - W) / 2 - 150, y: (window.innerHeight - H) / 2 - 30 } : {}) });
}
// view.ui.WinTitle as these popups set it up: the title, and onClose
export const winTitle = (title: string, onClose: () => void): UseHook => () => ({ vars: { title: msg(title) }, on: { ___WinTitle_Button1_click: () => onClose() } });

const CELEB = ['celeb.findPlayerByPrestige', 'celeb.findPlayerByTitle', 'celeb.findAllianceByPrestige', 'celeb.findPlayerByStar'];

const usePrestigeRank: UseHook = (api) => {
  const [curSelectRankIndex, setIndex] = useState(0);
  const [strArg, setStrArg] = useState('');
  const [questTypeArray, setList] = useState<any[]>([]);
  const cur = useRef(0);

  // init() -> refresh()
  useEffect(() => { api.set('questTypeTBB', { selectedIndex: 0 }); setStrArg(s => (s === '' ? '10,000' : s)); send('celeb.findPlayerByPrestige', { prestige: '10000' }); }, []);

  // onRank
  const onRank = (r: any) => setList(cur.current === 2 ? r.allianceBean ?? [] : r.playerBean ?? []);
  useNet(Object.fromEntries(CELEB.map(c => [c, onRank])));

  // GetList: the button's own label is what's asked for
  const getList = (e: any) => {
    const label = String((e.native?.currentTarget as HTMLElement | undefined)?.textContent ?? '');
    setStrArg(label);
    const arg = label.replace(',', '').replace(',', '').replace(',', '');
    if (curSelectRankIndex === 0) send('celeb.findPlayerByPrestige', { prestige: arg });
    else if (curSelectRankIndex === 1) send('celeb.findPlayerByTitle', { title: arg });
    else if (curSelectRankIndex === 2) send('celeb.findAllianceByPrestige', { prestige: arg });
  };
  const onChangeStarRank = (n: number) => { setStrArg(String(n)); send('celeb.findPlayerByStar', { starlv: n }); };
  const on: Record<string, (e: any) => void> = {
    // onChangeRank
    __questTypeTBB_itemClick: e => {
      const i = e.index ?? 0;
      if (i === 0){ setStrArg('10,000'); send('celeb.findPlayerByPrestige', { prestige: '10000' }); }
      else if (i === 1){ setStrArg('Baron'); send('celeb.findPlayerByTitle', { title: 'Baron' }); }
      else if (i === 2){ setStrArg('1,000,000'); send('celeb.findAllianceByPrestige', { prestige: '1000000' }); }
      else if (i === 3){ setStrArg('5'); send('celeb.findPlayerByStar', { starlv: 5 }); }
      setIndex(i); cur.current = i;
    },
  };
  for (let i = 1; i <= 24; i++) on[`___PrestigeRank_Button${i}_click`] = getList;
  [5, 8, 9, 10, 11, 12, 13, 14, 15].forEach((n, k) => { on[`___PrestigeRank_Button${25 + k}_click`] = () => onChangeStarRank(n); });
  return { vars: { curSelectRankIndex, strArg, questTypeArray }, on };
};

export function register(){}
