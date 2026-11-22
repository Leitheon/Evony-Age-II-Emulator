// MailWin.as: mail. Inbox, System and Sent boxes (ten to a page; select, mark as read, delete selected), a mail
// opened from them (Reply for inbox mail, Back), and Write (to, subject, message; at most one mail every 5
// seconds). Opening the window (refresh) shows whichever of Inbox and System has more unread mail, or Write when
// another window asked to write to someone (MailWin.writeMailToPlayer).
import { useEffect, useRef } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game } from '../../state/game';
import { windows, switchToFuncWindow } from '../../ui/windows/allWindows';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import C from '../../data/constants.json';
import type { MailBean } from '../../net/protocol';

const MC = (C as any).MailConstants;
const ITEM_COUNT = 10;

// MailWin.writeMailToPlayer(name): open Write with the receiver filled in (NewMailEventData).
let isWrite = false;
export function writeMailToPlayer(name: string){ isWrite = true; switchToFuncWindow('MailWin.open', { targetUsername: name }); }

// The window's state that outlives one showing of it (the AS window was created once).
const keep = { curMailBox: MC.MAIL_RECEIVE as number, iPreTime: 0, strUrl: '' };
const now = () => Math.floor(Date.now() / 1000);

const useMailWin: UseHook = (api) => {
  const counts = useSelect(game, s => s.newMail);
  const { event, seq, data } = useSelect(windows, s => s);
  const v = api.vars;
  const st = useRef({ isSelectAll: false });
  const sysMailCount = counts.system, inboxCount = counts.inbox;

  const show = (child: 'inbox' | 'mailDetail' | 'writeMail') => {
    api.set('viewStach', { selectedChild: child });
    // (the layout starts mailDetail and writeMail hidden; the ViewStack shows the one selected)
    if (child !== 'inbox') api.set(child, { visible: true });
  };
  // the bindings receiveName.text = replyUserName and sendTitle.text = "Re:" + _bean.title (set again whenever
  // their sources change, as Flex did, over what was typed)
  const setReply = (name: string) => { api.setVars({ replyUserName: name }); api.set('receiveName', { text: name ?? '' }); };
  const setBean = (b: any) => { api.setVars({ _bean: b }); api.set('sendTitle', { text: b ? msg('回复') + ':' + b.title : '' }); };
  // readMailFromServer()
  const readMailFromServer = (page: number) => {
    const box = keep.curMailBox;
    api.setVars({ dataP: null, titleStr: msg(box === MC.MAIL_SEND ? '收信人To' : '发信人From') });
    cmd('mail.receiveMailList', { pageNo: page, type: box, pageSize: ITEM_COUNT }).then(r => {
      if (keep.curMailBox !== box) return;
      // onReceiveMail: the Sent box shows who it went to in the "To" column
      if (r.ok !== OK) return;
      const mails = (r.mails ?? []).map(m => ({ ...m, selected: false, sender: box === MC.MAIL_SEND ? m.receiver : m.sender }));
      st.current.isSelectAll = false;
      api.setVars({ dataP: mails, totalPage: r.totalPage ?? 0, curPage: r.pageNo ?? page });
    });
  };
  const reReadMailFromServer = (box: number) => {
    show('inbox');
    keep.curMailBox = box;
    api.setVars({ curPage: 0, totalPage: 0 });
    readMailFromServer(0);
  };
  // refresh(): when the window is shown
  useEffect(() => {
    if (event !== 'MailWin.open') return;
    const ed = data && typeof data === 'object' && 'targetUsername' in data ? data : null;
    if (isWrite){ api.set('buttonBar', { selectedIndex: 3 }); isWrite = false; }
    else { api.setVars({ markShow: true }); api.set('buttonBar', { selectedIndex: inboxCount >= sysMailCount ? 0 : 1 }); }
    keep.curMailBox = MC.MAIL_RECEIVE;
    if (ed){
      setReply(ed.targetUsername);
      show('writeMail');
      setBean(null);
    } else reReadMailFromServer(inboxCount >= sysMailCount ? MC.MAIL_RECEIVE : MC.MAIL_SYSTEM);
  }, [event, seq]);

  const rows = (): any[] => v.dataP ?? [];
  const selectedIds = () => rows().filter(m => m.selected).map(m => m.mailid).join(',');
  const changeAllCheckBox = (sel: boolean) => { for (const m of rows()) m.selected = sel; st.current.isSelectAll = sel; api.setVars({ dataP: rows().slice() }); };
  const showPage = (d: number) => { const p = (v.curPage ?? 1) + d; if (p >= 1 && p <= (v.totalPage ?? 0)){ api.setVars({ curPage: p }); readMailFromServer(p); } };

  // onReadMail: the mail's text (a "CLICK HERE" becomes a link; "HREFhttp..." at the end is that link's address)
  const onReadMail = (r: any) => {
    if (r.ok !== OK){ alertWin(r.errorMsg ?? ''); return; }
    const title = String(r.title ?? '');
    if (title.indexOf('(Link)') !== -1){ window.open(String(r.content ?? ''), '_blank'); return; }
    let content = String(r.content ?? '').replace('CLICK HERE', '<a href="event:here"><font color="#ff0000">CLICK HERE</font></a>');
    content = content.replace('CLICK HERE2', '<a href="event:here"><font color="#ff0000">CLICK HERE</font></a>');
    const i = content.indexOf('HREFhttp');
    if (i !== -1){ keep.strUrl = content.substr(i + 4); content = content.substring(0, i); }
    api.setVars({ mailContent: content });
    setBean({ mailid: r.mailid, title: r.title, content: r.content, receiver: r.receiver, sender: r.sender, receiveTime: r.receiveTime });
  };
  // onSeeAbout(mail): open it (and the server marks it read)
  const onSeeAbout = (m: MailBean) => {
    if (!m) return;
    if (String(m.title ?? '').indexOf('(Link)') !== -1){ cmd('mail.readMail', { mailId: m.mailid }).then(onReadMail); return; }
    const box = keep.curMailBox;
    api.setVars({ mailContent: '' });
    setBean({ mailid: m.mailid, title: m.title, receiver: m.receiver, sender: m.sender, receiveTime: m.receiveTime });
    show('mailDetail');
    if (box === MC.MAIL_RECEIVE){ setReply(m.sender ?? ''); api.setVars({ replyBtnVisible: true }); }
    else if (box === MC.MAIL_SEND){ setReply(m.receiver ?? ''); api.setVars({ replyBtnVisible: false }); }
    else api.setVars({ replyBtnVisible: false });
    cmd('mail.readMail', { mailId: m.mailid }).then(onReadMail);
  };
  // linkHandler: the mail's "CLICK HERE" (an event: link in its text) opens the address the mail ends with
  useEffect(() => {
    const f = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[data-event]') as HTMLElement | null;
      if (!a || !a.closest('[data-v="_MailWin_TextArea1"]')) return;
      e.preventDefault();
      if ((a.dataset.event ?? '').indexOf('here') === -1) return;
      if (keep.strUrl) window.open(keep.strUrl, '_blank');
    };
    document.addEventListener('click', f, true);
    return () => document.removeEventListener('click', f, true);
  }, []);

  return {
    vars: {
      inboxCount, sysMailCount, curPage: v.curPage ?? 1, totalPage: v.totalPage ?? 0, dataP: v.dataP ?? null, titleStr: v.titleStr ?? msg('发信人From'),
      markShow: v.markShow ?? true, replyBtnVisible: !!v.replyBtnVisible, mailContent: v.mailContent ?? '', _bean: v._bean ?? null, replyUserName: v.replyUserName ?? '',
      onSeeAbout,
    },
    on: {
      // clickHandler
      __buttonBar_itemClick: (e) => {
        switch (e.index){
          case 0: api.setVars({ markShow: true }); reReadMailFromServer(MC.MAIL_RECEIVE); break;
          case 1: api.setVars({ markShow: true }); reReadMailFromServer(MC.MAIL_SYSTEM); break;
          case 2: api.setVars({ markShow: false }); reReadMailFromServer(MC.MAIL_SEND); break;
          case 3: setBean(null); setReply(''); show('writeMail'); break;
        }
      },
      ___MailWin_Button1_click: () => showPage(-1),
      ___MailWin_Button2_click: () => showPage(1),
      // onMarkAsReadSelected -> onMarkSelectedResponse
      ___MailWin_Button3_click: () => {
        const ids = selectedIds(); if (!ids) return;
        cmd('mail.readOverMailList', { mailIds: ids }).then(r => {
          if (r.ok === OK){ for (const m of rows()) if (m.selected){ m.isRead = MC.IS_READ; m.selected = false; } api.setVars({ dataP: rows().slice() }); }
          else alertWin(r.errorMsg ?? '');
        });
      },
      ___MailWin_Button4_click: () => changeAllCheckBox(!st.current.isSelectAll),
      // onDelectMailSelected -> onMailDelete
      ___MailWin_Button5_click: () => {
        const ids = selectedIds(); if (!ids) return;
        cmd('mail.deleteMail', { str_mailid: ids }).then(r => { if (r.ok === OK) readMailFromServer(v.curPage ?? 1); else alertWin(r.errorMsg ?? ''); });
      },
      // writeBack(): Reply
      ___MailWin_Button6_click: () => {
        api.set('receiveName', { text: v.replyUserName ?? '' });
        show('writeMail'); api.set('buttonBar', { selectedIndex: 3 });
      },
      // back()
      ___MailWin_Button7_click: () => reReadMailFromServer(keep.curMailBox),
      // sendMail()
      ___MailWin_Button8_click: () => {
        const to = String(api.get('receiveName').text ?? ''), title = String(api.get('sendTitle').text ?? ''), content = String(api.get('sendContent').text ?? '');
        if (title === ''){ alertWin(msg('主题不能为空')); return; }
        if (to === ''){ alertWin(msg('收信人不能为空')); return; }
        if (content === ''){ alertWin(msg('邮件内容不能为空')); return; }
        if (now() - keep.iPreTime < 5){ alertWin('There is a 5 second cooldown on sending messages.'); return; }
        cmd('mail.sendMail', { username: to, title, content }).then(r => {
          if (r.ok === OK){ alertWin(msg('发送成功')); api.set('receiveName', { text: '' }); api.set('sendTitle', { text: '' }); api.set('sendContent', { text: '' }); }
          else alertWin(r.errorMsg ?? '');
        });
        keep.iPreTime = now();
      },
      // textChange(): a subject is at most 24 wide (a Chinese character counts two)
      __sendTitle_change: (e) => {
        const t = String(e.value ?? ''); let n = 0;
        for (let i = 0; i < t.length; i++){ n += /[一-龥]/.test(t[i]) ? 2 : 1; if (n > 24){ api.set('sendTitle', { text: t.substring(0, i) }); break; } }
      },
      // opening a mail from the list (the title and sender columns: onSeeAbout(data))
      'inboxDG.itemClick': (e) => onSeeAbout(e.item),
    },
  };
};

// MailWin.blockPlayer(): block the sender of the open mail (CallPrivaterWin's menu calls it)
export function blockMailSender(mailId: number){
  if (mailId) cmd('friend.isBlockMailPlayer', { mailId }).then(r => { if (r.ok) alertWin(msg('屏蔽成功')); });
}

// The list's check box: data.selected
const useMailCheck: UseHook = (api, params) => {
  const d = params?.data;
  useEffect(() => { api.set('_MailWin_inlineComponent1_CheckBox1', { selected: !!d?.selected }); }, [d, d?.selected]);
  return { on: { ___MailWin_inlineComponent1_CheckBox1_click: () => { if (d) d.selected = !d.selected; } } };
};

export function register(){
  viewCode.set('view.module.mail.MailWin', useMailWin);
  viewCode.set('view.module.mail.MailWin_inlineComponent1', useMailCheck);
  // LabelStyle.set mineLabelStyle: read mail in the normal colour, unread highlighted
  viewCode.set('view.module.mail.MailWin_inlineComponent2', (api, params) => {
    const read = params?.data?.isRead;
    const styleName = read === MC.IS_READ ? 'commonNormalColor' : read === MC.NOT_READ ? 'commonUsualStyleNotRead' : 'tableContent2';
    useEffect(() => { api.set('#self', { styleName, buttonMode: true }); }, [styleName]);
    return {};
  });
  viewCode.set('view.module.mail.MailWin_inlineComponent3', (api) => { useEffect(() => { api.set('#self', { buttonMode: true }); }, []); return {}; });
}
