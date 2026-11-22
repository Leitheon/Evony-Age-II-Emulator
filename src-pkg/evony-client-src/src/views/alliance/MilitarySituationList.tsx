// MilitarySituationList.as: the alliance members' battles, ten a page, and one battle's report (PublicReportDetail).
import { useMemo, useState, useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { alertWin } from '../../ui/windows/alert';
import { msg } from '../../data/client';
import { send, useNet, useOuter, useLayoutColumns, OK } from '../../shims/allianceUtil';
import { usePageRefresh } from './common';

const MS = 'view.module.alliance.oldAlliance.militarySituationList.MilitarySituationList';

// setType: the "Type" column's labelFunction
function setType(row: any){
  if (row?.attack == null) return ' ';
  let s = row.attack ? msg('攻击') : msg('防御');
  const name = String(row.eventName ?? '');
  if (name.indexOf('colonization') !== -1 || name.indexOf('Suppression') !== -1) s = msg('殖民');
  return s;
}

const useMilitarySituationList: UseHook = (api, params) => {
  const [warDataP, setWar] = useState<any[]>([]);
  const [totalPage, setTotal] = useState(0);
  const [curPage, setCur] = useState(1);
  const [viewstackSelectIndex, setIndex] = useState(0);
  const [curRepoet, setReport] = useState<any>(null);

  const refresh = (page = curPage) => { setIndex(0); send('alliance.getMilitarySituationList', { pageNo: page, pageSize: 10 }); };
  usePageRefresh(params, () => refresh());
  useNet({ 'alliance.getMilitarySituationList': r => { if (r.ok === OK){ setTotal(r.totalPage ?? 0); setWar(r.situations ?? []); } else alertWin(r.errorMsg ?? ''); } });

  // the labelFunction column, drawn from a field of the row
  const cols = useLayoutColumns(MS, 'inboxDG');
  const columns = useMemo(() => cols.map(c => (c.labelFunction ? { ...c, dataField: '$type' } : c)), [cols]);
  useEffect(() => { if (columns.length) api.set('inboxDG', { columns }); }, [columns]);
  const rows = useMemo(() => warDataP.map(r => ({ ...r, $type: setType(r) })), [warDataP]);

  const showPage = (d: number) => { const p = curPage + d; if (p >= 1 && p <= totalPage){ setCur(p); refresh(p); } };
  return {
    vars: {
      warDataP: rows, totalPage, curPage, viewstackSelectIndex, curRepoet, lookUpStr: msg('查看'),
      showWarDetail: (row: any) => { setIndex(1); setReport(row); },
    },
    on: {
      ___MilitarySituationList_Button1_click: () => showPage(-1),
      ___MilitarySituationList_Button2_click: () => showPage(1),
      ___MilitarySituationList_Button3_click: () => setIndex(0),
    },
  };
};
// "View" (the grid is disabled in the layout, which in Flex stops only its row selection, not its renderers' buttons)
const useMilitarySituationRow: UseHook = (api, params) => {
  const outer = useOuter();
  return { on: { ___MilitarySituationList_inlineComponent1_CheckOutButton1_click: () => outer.showWarDetail?.(params?.data) } };
};

export function register(){
  viewCode.set(MS, useMilitarySituationList);
  viewCode.set(MS + '_inlineComponent1', useMilitarySituationRow);
}
