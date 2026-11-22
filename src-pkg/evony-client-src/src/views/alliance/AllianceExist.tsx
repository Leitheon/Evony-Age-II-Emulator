// AllianceExist.as: the alliance's own page (Alliance Info): name, founder, members, rank and prestige, the
// introduction and the notice, and the friendly, neutral and hostile alliances.
import { useEffect, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { send, useNet, OK } from '../../shims/allianceUtil';
import { usePageRefresh } from './common';

const useAllianceExist: UseHook = (api, params) => {
  const [lists, setLists] = useState<{ friendly: any[]; middle: any[]; enemy: any[] }>({ friendly: [], middle: [], enemy: [] });
  const [indexAllianceInfoBean, setBean] = useState<any>(null);

  usePageRefresh(params, () => send('alliance.isHasAlliance'));
  // onHasAlliance (a failure, ok < 0, takes AllianceWin back to BeginAlliance: AllianceWin listens for that)
  useNet({ 'alliance.isHasAlliance': r => {
    if (r.ok !== OK) return;
    setLists({ friendly: r.friendlyList ?? [], middle: r.middleList ?? [], enemy: r.enemyList ?? [] });
    setBean(r.indexAllianceInfoBean ?? null);
  } });
  // (the top grid's dataProvider is the bean itself: a list of that one bean in Flex)
  useEffect(() => { api.set('_AllianceExist_DataGrid4', { dataProvider: indexAllianceInfoBean ? [indexAllianceInfoBean] : [] }); }, [indexAllianceInfoBean]);

  return {
    vars: { friendlyListArray: lists.friendly, middleListArray: lists.middle, enemyListArray: lists.enemy, indexAllianceInfoBean },
    on: {
      // TogBarClickHandler
      __togButton_itemClick: e => api.set('viewstack1', { selectedChild: ['friendList_view', 'middleList_view', 'enemyList_view'][e.index ?? 0] }),
    },
  };
};

export function register(){ viewCode.set('view.module.alliance.oldAlliance.AllianceExist', useAllianceExist); }
