// immediateNotice/NoticeWin.as: the Newsboard ("Rumors"): the server's broadcast messages, newest first.
// immediateNotice/DayMessageRss.as: the tips of the day, the first four items of the news feed the launch page
// names (config2.xml NewsRSS), as links; it stays hidden when there is no feed or it can't be read.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { windows } from '../../ui/windows/allWindows';
import { cmd } from '../../net/cmd';
import { patchSlot } from '../info/flexKit';

const useNoticeWin: UseHook = (api) => {
  const { event, seq } = useSelect(windows, s => s);
  // refresh(): getAllTVMsg, shown newest first
  useEffect(() => {
    if (event !== 'NoticeWin.open') return;
    let live = true;
    cmd('mail.getAllTVMsg', {}).then(r => { if (live && r.ok) api.setVars({ listDP: (r.tvBeans ?? []).slice().reverse() }); });
    return () => { live = false; };
  }, [event, seq]);
  return { vars: { listDP: api.vars.listDP ?? [] } };
};

// GameConfig.newsRSS (config2.xml)
let feed: Promise<string> | null = null;
const newsRss = () => (feed ??= fetch(new URL('/config2.xml', location.href)).then(r => (r.ok ? r.text() : '')).then(t => {
  const d = new DOMParser().parseFromString(t, 'text/xml');
  return d.getElementsByTagName('NewsRSS')[0]?.textContent?.trim() ?? '';
}).catch(() => ''));

const NEWS_COUNT = 4;
const useDayMessageRss: UseHook = (api) => {
  const texts: string[] = api.vars.texts ?? [];
  // init(): hidden until the feed is read (loadDayMsg -> loadDayMsgHandle; loadFailure -> onExit)
  useEffect(() => {
    api.set('#self', { visible: false });
    let live = true;
    newsRss().then(url => (url ? fetch(url).then(r => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))) : Promise.reject(new Error('no feed'))))
      .then(xml => {
        if (!live) return;
        const doc = new DOMParser().parseFromString(xml, 'text/xml');
        const channel = Array.from(doc.documentElement?.children ?? []).find(e => e.localName === 'channel');
        const items = Array.from(channel?.children ?? []).filter(e => e.localName === 'item');
        const child = (e: Element, n: string) => Array.from(e.children).find(c => c.localName === n)?.textContent ?? '';
        // setLabelText
        const out = items.slice(0, NEWS_COUNT).map((it, i) => `${i + 1}.<a href='${child(it, 'link')}' target='_blank'>${child(it, 'title')}</a>`);
        api.set('#self', { visible: true });
        api.setVars({ texts: out });
      })
      .catch(() => { /* onExit() */ });
    return () => { live = false; };
  }, []);
  return {
    on: { ___DayMessageRss_Button1_click: () => { /* onExit() */ } },
    slots: { canvas: patchSlot('canvas', n => { const m = /^label(\d)$/.exec(n.props?.name ?? ''); return m && texts[Number(m[1]) - 1] !== undefined ? { ...n, props: { ...n.props, htmlText: texts[Number(m[1]) - 1] } } : n; }) },
  };
};

export function register(){
  viewCode.set('view.module.immediateNotice.NoticeWin', useNoticeWin);
  viewCode.set('view.module.immediateNotice.DayMessageRss', useDayMessageRss);
}
