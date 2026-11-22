// The login panel (view.LoginPanel), with LoginPanel.as's behaviour: log in or register with an account name and
// password (sent as SHA-1, as the Flash client does), remember the name and password when ticked (the Flash
// client used a SharedObject; this uses the browser's storage), Enter in either field logs in.
// On an official server (the live branch: config2.xml says Live), the password goes as typed when config2.xml's
// LoginPt is true, as EvonyClient.loginOrRegister did when the official site started it with pt=1.
import { useEffect } from 'react';
import { appBackground } from './flex/skin';
import { FlexView, type FlexApi, type UseHook } from './flex/FlexView';
import { net, sha1 } from '../net/socket';
import { setPlayer } from '../state/game';
import { ItemEumDefine } from '../shims/eum';
import { msg } from '../data/client';
import { alertWin } from './windows/alert';
import { Popups } from './windows/popups';

const KEY = 'evony.login';
const saved = (): { user?: string; pass?: string; saveUser?: boolean; savePass?: boolean } => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (v: object) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

// config2.xml's Live and LoginPt (the local server leaves them out)
let flags: Promise<{ live: boolean; pt: boolean }> | null = null;
const launchFlags = () => flags ??= fetch(new URL('/config2.xml', location.href)).then(r => (r.ok ? r.text() : '')).then(t => {
  const doc = new DOMParser().parseFromString(t, 'text/xml'), v = (k: string) => doc.getElementsByTagName(k)[0]?.textContent ?? '';
  return { live: v('Live') === 'true', pt: v('LoginPt') === 'true' };
}).catch(() => ({ live: false, pt: false }));

async function connectAnd<T>(f: () => Promise<T>): Promise<T> {
  if (!net.open) await net.connect();
  return f();
}

// On an official server, which form of the password it takes: as typed (LoginPt, NA62's) or SHA-1 (the Flash client
// started without pt=1; CC2, an older server, refused the password as typed: Fox, Nov 17 2026). The one that worked
// is kept for this address (each server's copy of the live client has its own port, so its own).
const PT_KEY = 'evony.loginPt';
const keptPt = (): boolean | null => { try { const v = localStorage.getItem(PT_KEY); return v === 'true' ? true : v === 'false' ? false : null; } catch { return null; } };
const keepPt = (v: boolean) => { try { localStorage.setItem(PT_KEY, String(v)); } catch {} };
// A refused login: the official server doesn't answer another on the same connection (the Flash client never tried:
// it sent the player to the home page), so the next try starts a new one.
const WRONG_PASSWORD = -2;

export async function login(user: string, pass: string){
  const { live, pt } = await launchFlags();
  const tryWith = (asTyped: boolean) => connectAnd(() => net.call('login', { user, pwd: asTyped ? pass : sha1(pass) }, 'server.LoginResponse'));
  const first = live ? keptPt() ?? pt : pt;
  let r = await tryWith(first), used = first;
  // On an official server, "Incorrect account or password." with one form: once more with the other, on a new connection.
  if (live && r.ok === WRONG_PASSWORD){ net.close(); used = !first; r = await tryWith(used); }
  if (r.ok === 1 && r.player){
    if (live) keepPt(used);
    setPlayer(r.player);
    // Items the server knows and this client doesn't (as the Flash client asks at the start, MainFrame.onItemDefXml).
    net.call('common.getItemDefXml', {}).then((d: { itemXml?: string }) => { if (d?.itemXml) ItemEumDefine.addPacketItem(d.itemXml); }).catch(() => {});
    return null;
  }
  net.close();
  return r.errorMsg || msg('登录失败') || 'Login failed.';
}

const useLogin: UseHook = (api: FlexApi) => {
  useEffect(() => {
    const s = saved();
    api.set('#self', { visible: true });   // (its "visible" binding is the debug flag; the panel itself always shows)
    api.setVars({ default_userName: s.saveUser ? s.user ?? '' : '', default_password: s.savePass ? s.pass ?? '' : '', saveUserSelected: s.saveUser ?? true, savePassSelected: !!s.savePass, default_ip: '' });
  }, []);
  const doLogin = async () => {
    const user = String(api.get('user_txt').text ?? api.vars.default_userName ?? '').trim();
    const pass = String(api.get('pass_txt').text ?? api.vars.default_password ?? '');
    if (!user){ alertWin(msg('请输入用户名') || 'Enter your account name.'); return; }
    const saveUser = api.get('save_UserName').selected ?? api.vars.saveUserSelected, savePass = api.get('save_password').selected ?? api.vars.savePassSelected;
    save({ user: saveUser ? user : '', pass: savePass ? pass : '', saveUser, savePass });
    try { const err = await login(user, pass); if (err) alertWin(err); }
    catch (e: any){ alertWin(e.message); }
  };
  const doRegister = async () => {
    const user = String(api.get('regiserName').text ?? '').trim(), p1 = String(api.get('regiserpass').text ?? ''), p2 = String(api.get('regiserRepass').text ?? '');
    if (!user){ alertWin(msg('请输入用户名') || 'Enter an account name.'); return; }
    if (p1 !== p2){ alertWin(msg('两次输入的密码不一致') || 'The passwords do not match.'); return; }
    // (on an official server: "password=password" with LoginPt, as the Flash client; otherwise it wanted SHA-1=MD5,
    // which this client doesn't make, so the account is made on the official site)
    const { live, pt } = await launchFlags();
    if (live && !pt){ alertWin('Create the account on the official site, then log in here.'); return; }
    try {
      const r = await connectAnd(() => net.call('register', { user, pwd: live ? `${p1}=${p1}` : sha1(p1) }, 'server.RegisterResponse'));
      if (r.ok !== 1){ alertWin(r.errorMsg || 'Registration failed.'); return; }
      const err = await login(user, p1); if (err) alertWin(err);
    } catch (e: any){ alertWin(e.message); }
  };
  const tab = (i: number) => { api.set('myViewstack', { selectedIndex: i }); api.set('loginTabBtn', { selected: i === 0 }); api.set('registerTabBtn', { selected: i === 1 }); };
  return {
    vars: { GameConfig: { instance: { debugMode: false } } },
    on: {
      ___LoginPanel_Button3_click: doLogin, __user_txt_enter: doLogin, __pass_txt_enter: doLogin,
      __regiserSubmit_click: doRegister, __regiserRepass_enter: doRegister,
      __loginTabBtn_click: () => tab(0), __registerTabBtn_click: () => tab(1),
      ___LoginPanel_Button5_click: () => tab(1),   // "Try" (a guest account): register instead
      ___LoginPanel_LinkButton1_click: () => launchFlags().then(f => alertWin(f.live ? 'Reset your password on the official site.'
        : 'This is your own server: if you forgot a password, delete the account from data/world.json or make a new one.')),
    },
  };
};

export function Login(){
  return (
    <div style={{ position: 'fixed', inset: 0, background: appBackground(), overflow: 'hidden' }}>
      <FlexView type="view.LoginPanel" use={useLogin} style={{ position: 'absolute', left: '50%', top: '50%', width: 1200, height: 700, transform: 'translate(-50%,-50%)' }} />
      {/* (the message boxes: a refused login's "Incorrect account or password." had nowhere to show) */}
      <Popups />
    </div>
  );
}
