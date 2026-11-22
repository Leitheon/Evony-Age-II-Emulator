// AllianceEventList.as: the alliance's events, ten a page.
import { useRef, useState } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { send, useNet, OK } from '../../shims/allianceUtil';
import { usePageRefresh } from './common';

const useAllianceEventList: UseHook = (api, params) => {
  const [eventListArray, setEvents] = useState<any[]>([]);
  const [totalPage, setTotal] = useState(0);
  const [curPage, setCur] = useState(1);
  const cur = useRef(1); cur.current = curPage;

  const refresh = (page = cur.current) => send('alliance.getAllianceEventList', { pageNo: page });
  usePageRefresh(params, () => refresh());
  useNet({ 'alliance.getAllianceEventList': r => { if (r.ok === OK){ setEvents(r.events ?? []); setTotal(r.totalPage ?? 0); } } });

  // turnPage
  const turnPage = (d: number) => { const p = curPage + d; if (p >= 1 && p <= totalPage){ setCur(p); refresh(p); } };
  return {
    vars: { eventListArray, totalPage, curPage },
    on: { ___AllianceEventList_Button1_click: () => turnPage(-1), ___AllianceEventList_Button2_click: () => turnPage(1) },
  };
};

export function register(){ viewCode.set('view.module.alliance.oldAlliance.allianceEventList.AllianceEventList', useAllianceEventList); }
