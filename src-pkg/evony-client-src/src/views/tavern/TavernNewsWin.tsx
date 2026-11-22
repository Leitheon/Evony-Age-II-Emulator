// TavernNewsWin.as: Hearsay at the Inn: historic heroes heard of (refreshed every 15 minutes), more for 100 gold,
// a search by name for 1000 gold, a hero's history, the innkeeper's details (10 cents), and the hunting quest.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { curCastle } from '../../state/game';
import { windows } from '../../ui/windows/allWindows';
import { cmd, OK } from '../../net/cmd';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { functionWindow } from '../../shims/military';
import type { SimpleNpcHeroBean } from '../../net/protocol';

export const EVENT_SHOW = 'TavernNewsWin.open';
const cid = () => curCastle()!.id;

const useTavernNewsWin: UseHook = (api) => {
  const { event, seq } = useSelect(windows, s => s);
  const v = api.vars;
  const onHeroList = (r: any) => { if (r.ok === OK) api.setVars({ heroArray: r.simpleNpcHeros ?? [] }); else alertWin(r.errorMsg ?? ''); };
  const onFilter = (r: any) => { if (r.ok === OK) api.setVars({ heroFilterArray: r.simpleNpcHeros ?? [] }); else alertWin(r.errorMsg ?? ''); };
  const refresh = () => cmd('npchero.getNpcHerosList', { castleId: cid() }).then(onHeroList);
  // refresh() when shown, and the heroListTimer (every 15 minutes while it's open)
  useEffect(() => { if (event === EVENT_SHOW) refresh(); }, [seq]);
  useEffect(() => { const t = setInterval(refresh, 900000); return () => clearInterval(t); }, []);
  const curHero: SimpleNpcHeroBean | null = v.curHero ?? null;
  // onChangeHero: a hero picked in either list
  const pick = (h: SimpleNpcHeroBean) => {
    if (!h) return;
    api.setVars({ curHeroDetail: h, curHero: h });
    api.set('viewstack1', { selectedChild: 'detail2' });
    api.set('queryDetailBtn', { enabled: true }); api.set('acceptTask', { enabled: true });
  };
  const search = () => {
    const text = String(api.get('heroFilter').text ?? '');
    if (text === '') return alertWin(msg('输入不能为空'), null);
    cmd('npchero.getNpcHerosListByFilter', { filter: text, castleId: cid() }).then(onFilter);
  };
  return {
    vars: { heroArray: v.heroArray ?? [], heroFilterArray: v.heroFilterArray ?? [], curHeroDetail: v.curHeroDetail ?? {} },
    on: {
      __heroDg_itemClick: e => pick(e.item), __searchList_itemClick: e => pick(e.item),
      ___TavernNewsWin_Button1_click: () => alertWin(msg('搜索指定名将消息要给1000黄金的小费，您确定吗？'), yes => { if (yes) search(); }, 'Ok', 'Cancel'),
      ___TavernNewsWin_Button2_click: () => alertWin(msg('打听更多传闻要给100黄金的小费，您确定吗？'), yes => {
        if (yes) cmd('npchero.getNpcHerosListByMoney', { castleId: cid() }).then(onHeroList);
      }, 'Ok', 'Cancel'),
      // queryDetail: the innkeeper's details (and the hero's latest whereabouts once bought)
      __queryDetailBtn_click: () => {
        if (!curHero) return;
        const sure = (yes: boolean) => {
          if (!yes) return;
          cmd('npchero.getNpcHeroInfroByID', { npcid: curHero.npcid, castleId: cid() }).then((r: any) => {
            // onHeroDetail
            if (r.ok !== OK) return alertWin(r.errorMsg ?? '');
            api.setVars({ curHeroDetail: (r.simpleNpcHeros ?? [])[0] ?? {} });
            api.set('viewstack1', { selectedChild: 'detail2' });
            refresh();
            if (String(api.get('heroFilter').text ?? '') !== '') cmd('npchero.getNpcHerosListByFilter', { filter: String(api.get('heroFilter').text), castleId: cid() }).then(onFilter);
          });
        };
        if (String(curHero.introduce2 ?? '').indexOf('According to') === 0)
          alertWin('You have already bought the details of ' + curHero.name + '.  Do you want to get his latest co-ordinate by spending 10 cents again?', sure, 'Yes', 'No');
        else alertWin(msg('详细询问要给10 cents的小费，您确定吗？'), sure, 'Ok', 'Cancel');
      },
      // award(): the hunting quest (onAcceptQuest shows the server's answer)
      __acceptTask_click: () => { if (curHero) cmd('quest.accept', { ncpid: curHero.npcid, castleid: cid() }).then((r: any) => alertWin(r.errorMsg ?? '')); },
      // showInstructions
      __Instruct_click: () => api.set('viewstack1', { selectedChild: 'base' }),
      __HeroInfo_click: () => { if (v.curHeroDetail) api.set('viewstack1', { selectedChild: 'detail2' }); },
    },
  };
};

export function register(){
  viewCode.set('view.module.tavern.TavernNewsWin', useTavernNewsWin);
  functionWindow('view.module.tavern.TavernNewsWin', () => msg('市井传闻'));
}
