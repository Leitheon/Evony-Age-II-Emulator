// PublicReportCanvas.as: one kind of report as a list, ten to a page (select, mark as read, delete selected or
// all, "don't receive return reports"), and a report opened from it (PublicReportDetail) with "Location" (the
// world map at the place it happened) and "Back". PublicReportDetail.as reads the report's XML and shows the page
// for its kind (battle, scout, trade...). ReportStyleLabel.as: the title coloured by kind and read state.
import { useEffect, useMemo, useRef, useState } from 'react';
import { viewCode, custom, FlexView, type UseHook } from '../../ui/flex/FlexView';
import { loadLayout, warReportLayouts } from '../../ui/flex/layouts';
import { useSelect } from '../../state/store';
import { game } from '../../state/game';
import { closeAll, tallWin } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import C from '../../data/constants.json';
import type { ReportBean } from '../../net/protocol';
import { reportList, ContextVar } from './InfoWin';
import { decodeXml } from './xml';
import { reportOf, localReportUrl } from '../../ui/ReportPage';
import { clickSlot } from './flexKit';

const OC = (C as any).ObjConstants, MC = (C as any).MailConstants, TC = (C as any).TextColorConstants;
const PAGE_SIZE = 10;

let showDetailRef: ((b: any) => void) | null = null;

const usePublicReportCanvas: UseHook = (api) => {
  const req = useSelect(reportList, s => s);
  const v = api.vars;
  const st = useRef({ type: OC.REPORT_TYPE_ARMY as number, isSelectAll: false });
  const returnReport = useSelect(game, s => !!(s.player as any)?.returnReport);

  const getReportListFromServer = (page: number) => {
    const type = st.current.type;
    cmd('report.receiveReportList', { pageNo: page, pageSize: PAGE_SIZE, reportType: type }).then(r => {
      if (st.current.type !== type) return;
      // onGetPublicReport
      if (r.ok === OK){
        st.current.isSelectAll = false;
        const rows = (r.reports ?? []).map(x => ({ ...x, selected: false }));
        api.setVars({ curPage: r.pageNo ?? page, totalPage: r.totalPage ?? 0, reportBeanArray: rows });
      } else api.setVars({ reportBeanArray: [] });
    });
  };
  // refresh(type)
  useEffect(() => {
    if (!req.seq) return;
    st.current.type = req.type;
    const army = req.type === OC.REPORT_TYPE_ARMY || req.type === OC.REPORT_TYPE_SCOUT;
    api.setVars({ reportBeanArray: null, curPage: 0, viewstackSelectIndex: 0, startPosVisible: army, targetPosName: msg(army ? '目的地' : '发生地') });
    getReportListFromServer(0);
  }, [req.seq]);
  // the From column shows only for battle and scout reports
  const columns = useColumns('view.module.info.PublicReportCanvas', 'dataGrid', v.startPosVisible ? null : '_PublicReportCanvas_DataGridColumn3');
  useEffect(() => { if (columns) api.set('dataGrid', { columns }); }, [columns]);

  const rows = (): any[] => v.reportBeanArray ?? [];
  const selectedIds = () => rows().filter(r => r.selected).map(r => r.id).join(',');
  const changeAllCheckBox = (sel: boolean) => { for (const r of rows()) r.selected = sel; st.current.isSelectAll = sel; api.setVars({ reportBeanArray: rows().slice() }); };
  const reload = (r: { ok: number; errorMsg?: string }) => {
    if (r.ok === OK){ changeAllCheckBox(false); api.setVars({ curPage: 1 }); getReportListFromServer(1); }
    else alertWin(r.errorMsg ?? '');
  };
  // showDetail(bean): the report opens and is marked read (onMarkAsRead shows what the server sends back)
  showDetailRef = (b: any) => {
    api.setVars({ viewstackSelectIndex: 1 });
    cmd('report.markAsRead', { reportId: b.id }).then(r => { if (r.ok === OK) api.setVars({ curRepoet: r.report }); else alertWin(r.errorMsg ?? ''); });
  };
  useEffect(() => () => { showDetailRef = null; tallWin.set({ extra: 0 }); }, []);
  // (the list keeps the window's own size; a report opened from it may make it taller)
  useEffect(() => { if (v.viewstackSelectIndex !== 1) tallWin.set({ extra: 0 }); }, [v.viewstackSelectIndex]);
  const showPage = (d: number) => { const p = (v.curPage ?? 1) + d; if (p >= 1 && p <= (v.totalPage ?? 0)){ api.setVars({ curPage: p }); getReportListFromServer(p); } };
  return {
    vars: {
      curPage: v.curPage ?? 1, totalPage: v.totalPage ?? 0, viewstackSelectIndex: v.viewstackSelectIndex ?? 0, startPosVisible: !!v.startPosVisible,
      targetPosName: v.targetPosName ?? msg('目的地'), reportBeanArray: v.reportBeanArray ?? [], curRepoet: v.curRepoet ?? null,
      Context: { getInstance: () => ({ ...ContextVar.getInstance(), getPlayerBean: () => ({ returnReport }), facebookUser: false }) },
      showDetail: (b: any) => showDetailRef?.(b),
    },
    on: {
      ___PublicReportCanvas_Button1_click: () => showPage(-1),
      ___PublicReportCanvas_Button2_click: () => showPage(1),
      // onMarkAsReadSelected -> onMarkSelectedResponse
      __markAsReadBtn_click: () => {
        const ids = selectedIds(); if (!ids) return;
        cmd('report.readOverReport', { reportIds: ids }).then(r => {
          if (r.ok === OK){ for (const x of rows()) if (x.selected){ x.selected = false; x.isRead = MC.IS_READ; } api.setVars({ reportBeanArray: rows().slice() }); }
          else alertWin(r.errorMsg ?? '');
        });
      },
      __selectAllBtn_click: () => changeAllCheckBox(!st.current.isSelectAll),
      __deleteBtn_click: () => { const ids = selectedIds(); if (ids) cmd('report.deleteReport', { idStr: ids }).then(reload); },
      ___PublicReportCanvas_Button6_click: () => alertWin(msg('删除所有确认'), yes => { if (yes) cmd('report.deleteAllReports', { reportType: st.current.type }).then(reload); }),
      // setReturnReport: the server is told, then the player bean's flag flips
      ___PublicReportCanvas_CheckBox1_change: (e) => {
        const want = !!e.value;
        cmd('common.setReturnReport', { returnReport: want }).then(r => {
          if (r.ok === OK) game.set(s => ({ player: s.player ? ({ ...s.player, returnReport: !(s.player as any).returnReport } as any) : s.player }));
          else { alertWin(r.errorMsg ?? ''); api.set('_PublicReportCanvas_CheckBox1', { selected: returnReport }); }
        });
      },
      ___PublicReportCanvas_Button7_click: () => {},   // Share Report (Facebook)
      // gotoPoint(): the world map at the report's place ("Name(x,y)")
      ___PublicReportCanvas_Button8_click: () => {
        const t = String(v.curRepoet?.targetPos ?? ''), xy = t.substring(t.indexOf('(') + 1, t.indexOf(')')).split(',');
        closeAll();
        import('../world/mapState').then(m => m.showMapAt(Number(xy[0]), Number(xy[1])));
      },
      ___PublicReportCanvas_Button9_click: () => { api.setVars({ viewstackSelectIndex: 0 }); getReportListFromServer(v.curPage ?? 1); },
    },
  };
};

// A DataGrid's columns from the layout, without one (a column whose visible binding is false: the renderer draws
// every column).
function useColumns(layout: string, gridId: string, hide: string | null){
  const [all, setAll] = useState<any[] | null>(null);
  useEffect(() => {
    let live = true;
    loadLayout(layout).then(l => {
      const find = (n: any): any => (n?.id === gridId ? n : (n?.children ?? []).map(find).find(Boolean));
      const g = find(l?.root);
      if (live && g) setAll(g.props?.columns ?? []);
    });
    return () => { live = false; };
  }, []);
  return useMemo(() => (all ? (hide ? all.filter(c => c.$id !== hide) : all) : null), [all, hide]);
}

// The list's check box: data.selected
const useReportCheck: UseHook = (api, params) => {
  const d = params?.data;
  useEffect(() => { api.set('chkBox', { selected: !!d?.selected }); }, [d, d?.selected]);
  return { on: { __chkBox_click: () => { if (d) d.selected = !d.selected; } } };
};

// ReportStyleLabel.set myReport: the colour of a report's title
export function reportStyleName(r: ReportBean | null | undefined){
  if (!r) return 'commonNormalColor';
  const read = r.isRead === 1;
  const pick = (a: string, b: string) => (read ? TC[a] : TC[b]);
  switch (r.type){
    case OC.REPORT_TYPE_SCOUT: return r.back ? pick('COMMON_USUAL_COLOR', 'COMMON_USUAL_COLOR_NOT_READ') : pick('COMMON_WORNING_COLOR', 'COMMON_WORNING_COLOR_NOT_READ');
    case OC.REPORT_TYPE_TRADE:
    case OC.REPORT_TYPE_OTHER: return r.isRead === MC.IS_READ ? 'commonNormalColor' : r.isRead === MC.NOT_READ ? pick('COMMON_USUAL_COLOR', 'COMMON_USUAL_COLOR_NOT_READ') : 'commonNormalColor';
    case OC.REPORT_TYPE_ARMY:
      switch (r.armyType){
        case OC.ARMY_MISSION_TRANS: case OC.ARMY_MISSION_SEND: return r.back ? pick('COMMON_USUAL_COLOR', 'COMMON_USUAL_COLOR_NOT_READ') : pick('COMMON_GOOD_COLOR', 'COMMON_GOOD_COLOR_NOT_READ');
        case OC.ARMY_MISSION_CONSTRUCT: return pick('COMMON_GOOD_COLOR', 'COMMON_GOOD_COLOR_NOT_READ');
        case OC.ARMY_MISSION_OCCUPY: return r.back ? pick('COMMON_USUAL_COLOR', 'COMMON_USUAL_COLOR_NOT_READ') : pick('COMMON_WORNING_COLOR', 'COMMON_WORNING_COLOR_NOT_READ');
        case OC.ARMY_DECLARED_WAR: return pick('COMMON_WORNING_COLOR', 'COMMON_WORNING_COLOR_NOT_READ');
        default: return pick('COMMON_USUAL_COLOR', 'COMMON_USUAL_COLOR_NOT_READ');
      }
    default: return 'commonNormalColor';
  }
}
const useReportTitle: UseHook = (_api, params) => ({ vars: { myStyleName: reportStyleName(params?.data) } });

// ---------- PublicReportDetail ----------
// refresh(xml, bean): the report's kind picks the page; a report link ("reportUrl=") shows under it.
const usePublicReportDetail: UseHook = (api, params) => {
  const bean: any = params?.reportBean ?? null;
  const miliS: any = params?.militaryS ?? null;
  const content: string = bean ? bean.content ?? '' : miliS?.xml_data ?? '';
  const src: any = bean ?? miliS;
  useEffect(() => {
    if (!src) return;
    const doc = decodeXml(content);
    const data = doc?.reportData;
    if (!doc || data === undefined || data === null || typeof data !== 'object'){ api.set('viewstack1', { selectedChild: 'testVs' }); return; }
    let strUrl = '';
    const i = content.indexOf('reportUrl=');
    if (i > 0){ const a = i + 11, b = content.indexOf('"', a + 1); strUrl = content.substring(a, b); }
    let page = 'testVs';
    const start = src.startPos, target = src.targetPos;
    if (data.tradeReport){ api.set('tradeReportVs', { xmlObj: data.tradeReport }); page = 'tradeReportVs'; }
    else if (data.uprisingReport){ api.set('uprisingReportVs', { xmlArgs: [data.uprisingReport, target] }); page = 'uprisingReportVs'; }
    else if (data.heroEscapeReport){ api.set('heroEscapeReportVs', { xmlArgs: [data.heroEscapeReport, target] }); page = 'heroEscapeReportVs'; }
    else if (data.troopDieReport){ api.set('troopDieReportVs', { xmlArgs: [data.troopDieReport, target] }); page = 'troopDieReportVs'; }
    else if (data.battleReport){ api.set('battleReportVs', { xmlArgs: [data.battleReport, start, target] }); page = 'battleReportVs'; }
    else if (data.troopMovement){ api.set('troopMovementVs', { xmlArgs: [data.troopMovement, start, target] }); page = 'troopMovementVs'; }
    else if (data.scoutReport){ api.set('scoutReportVs', { xmlArgs: [data.scoutReport, start, target] }); page = 'scoutReportVs'; }
    else if (data.robReport){ api.set('robReportVs', { xmlArgs: [data.robReport, start, target] }); page = 'robReportVs'; }
    else if (data.declaredWarReport){ api.set('declareWarReportVs', { target: bean?.targetPos, start: bean?.startPos, xmlObj: data.declaredWarReport }); page = 'declareWarReportVs'; strUrl = ''; }
    else if (data.policyReport || data.heroFleeReport){ api.set('policyReportVs', { xmlObj: data.policyReport }); page = 'policyReportVs'; strUrl = ''; }
    else if (Object.prototype.hasOwnProperty.call(data, 'TroopMoveList')){ api.set('troopMoveListVs', { xmlArgs: [data.TroopMoveList, bean?.targetPos] }); page = 'troopMoveListVs'; strUrl = ''; }
    else if (data.uprisingWarReport){ api.set('uprisingWarReportVS', { xmlArgs: [data.uprisingWarReport, start, target] }); page = 'uprisingWarReportVS'; strUrl = ''; }
    else if (data.ImpositionReport){ api.set('impositionReportVS', { xmlArgs: [data.ImpositionReport] }); page = 'impositionReportVS'; strUrl = ''; }
    else if (data.ColonyAbadonReport){ api.set('abandonmentReportVS', { xmlArgs: [data.ColonyAbadonReport] }); page = 'abandonmentReportVS'; strUrl = ''; }
    else if (data.sowDiscordReport){ api.set('sowDiscordReportVS', { xmlArgs: [data.sowDiscordReport] }); page = 'sowDiscordReportVS'; strUrl = ''; }
    api.setVars({ strUrl });
    api.set('viewstack1', { selectedChild: page });
  }, [src, content]);
  // (Flex scrolled a report that's longer than the window)
  // (WarReport.swf, a battle report link's page: Flex's default, a scroll bar only when the report needs one)
  useEffect(() => { api.set('viewstack1', { verticalScrollPolicy: warReportLayouts() ? 'auto' : 'on', horizontalScrollPolicy: 'off' }); }, []);
  // Taller than the original (Fox): a report opened in the Reports window asks for the height it needs to show
  // whole (AllWindows grows as far as the browser window allows; past that it scrolls as before). Measured at the
  // window's own size, then again as its parts and pictures come in.
  useEffect(() => {
    if (!bean || !src) return;
    tallWin.set({ extra: 0 });
    let live = true;
    const timers = [60, 300, 800, 2000].map((ms, i) => setTimeout(() => {
      if (!live) return;
      const over = reportOverflow();
      if (over === null) return;
      if (i === 0) tallWin.set({ extra: Math.max(0, over) });
      else if (over > 0) tallWin.set(s => ({ extra: s.extra + over }));
    }, ms));
    return () => { live = false; timers.forEach(clearTimeout); };
  }, [src, content]);
  return { vars: { bean, miliS: miliS ?? {}, strUrl: api.vars.strUrl ?? '' },
    // (not in the original, which only showed the link: it opens the report on this server's report page, which needs
    // no Flash, in a new tab)
    on: { __ReportUrl_click: () => { const r = reportOf(api.vars.strUrl ?? ''); if (r) window.open(localReportUrl(r), '_blank'); } } };
};

// How much taller the open report is than the place it scrolls in (null: no report on screen). The place is the
// detail's viewstack1, next to its report link (ReportUrl).
// A battle report needs to show down to the end of its summary (Fox: the troops killed, prestige, honor,
// experience, loyalty, treasure and the conquest lines; what the army plundered and carries home may scroll): the
// box holding "Fight lasted N rounds" and the lines under it. Other reports show whole.
function reportOverflow(): number | null {
  const url = [...document.querySelectorAll<HTMLElement>('[data-v=ReportUrl]')].find(e => e.offsetParent !== null);
  let root: HTMLElement | null = url ?? null;
  while (root && !root.querySelector(':scope > [data-v=viewstack1]')) root = root.parentElement;
  const sc = root?.querySelector<HTMLElement>(':scope > [data-v=viewstack1]');
  if (!url || !sc) return null;
  // (the report link's bar lies over the foot of the scrolling part, as in the original)
  const top = sc.getBoundingClientRect().top, seen = Math.min(sc.clientHeight, url.getBoundingClientRect().top - 2 - top);
  const summary = [...sc.querySelectorAll<HTMLElement>('[data-v=_BattleReportDetail_Label10]')].find(e => e.offsetParent !== null)?.parentElement;
  if (summary) return Math.ceil(summary.getBoundingClientRect().bottom - top + sc.scrollTop + 6 - seen);
  return Math.ceil(sc.scrollHeight - seen);
}

export function register(){
  // The report link sits at the foot of the detail (21 from the bottom of its 387), so that it stays there when the
  // Reports window grows (its layout puts it 346 from the top).
  loadLayout('view.module.info.PublicReportDetail').then(l => {
    for (const n of l?.root?.children ?? []) if ((n as any).styles?.top === '346'){ const st = { ...(n as any).styles }; delete st.top; st.bottom = '21'; (n as any).styles = st; }
    // the report link opens the report (usePublicReportDetail)
    const link = (n: any): any => (n?.id === 'ReportUrl' ? n : (n?.children ?? []).map(link).find(Boolean));
    const u = link(l?.root);
    if (u){ u.events = { ...u.events, click: '__ReportUrl_click' }; u.props = { ...u.props, toolTip: 'Open this report in a new tab (no Flash needed)', useHandCursor: true, buttonMode: true }; }
  });
  viewCode.set('view.module.info.PublicReportCanvas', usePublicReportCanvas);
  viewCode.set('view.module.info.PublicReportCanvas_inlineComponent1', useReportCheck);
  viewCode.set('view.module.info.PublicReportCanvas_inlineComponent2', useReportTitle);
  viewCode.set('view.module.info.PublicReportCanvas_inlineComponent5', (_api, params) => ({
    slots: { _PublicReportCanvas_inlineComponent5_CheckOutButton1: clickSlot('_PublicReportCanvas_inlineComponent5_CheckOutButton1', () => showDetailRef?.(params?.data)) },
  }));
  viewCode.set('view.module.info.PublicReportDetail', usePublicReportDetail);
  // PublicReportDetail's layout names its report pages by their short class names (the extractor didn't resolve
  // them): draw each as the view.module.info.reports class it is.
  for (const k of ['TradeReportDetail', 'UprisingReportDetail', 'HeroEscapeReportDetail', 'TroopDieReportDetail', 'BattleReportDetail', 'ScoutReportDetail', 'TroopMovementDetail', 'RobReportDetail',
    'DeclareWarReportDetail', 'PolicyReportDetail', 'TroopMoveList', 'UprisingWarReport', 'ImpositionReport', 'AbandonmentReport', 'SowDiscordReportDetail'])
    if (!custom.has(k)) custom.set(k, ({ node, style, props }) => <FlexView type={'view.module.info.reports.' + k} node={node} style={style} params={props} />);
}
