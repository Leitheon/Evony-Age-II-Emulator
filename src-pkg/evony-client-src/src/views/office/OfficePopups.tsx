// The Town Hall's windows: Tax Rate (AdjustmentCess), Comfort (PacifyPeopleView), Levy (CollectionMaterialsView),
// Rename City (ModifyCastleNameView), Abandon City (GiveupCastle) and a valley (CurFieldView).
import { useEffect, useRef, useState } from 'react';
import { viewCode, useFlexCtx, type UseHook } from '../../ui/flex/FlexView';
import { useSelect } from '../../state/store';
import { game, curCastle, castleById } from '../../state/game';
import { alertWin } from '../../ui/windows/alert';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { cmd, OK } from '../../net/cmd';
import { sha1 } from '../../net/socket';
import { msg } from '../../data/client';
import { CityLogoEumDefine } from '../../shims/eum';
import { popupAt } from '../../shims/buildingsUi';
import { securityCodeWin } from '../../shims/buildingsFund';
import C from '../../data/constants.json';
import type { CastleBean, FieldBean } from '../../net/protocol';

const K = C as any;
// the city as it is now (the window holds the bean it was opened with, as the Flash client did, but its values move)
const useCastle = (c: CastleBean) => useSelect(game, s => castleById(c.id ?? 0, s) ?? c);

// ---------- AdjustmentCess: the tax rate ----------
export function showAdjustmentCess(castle: CastleBean){
  const use: UseHook = (api) => {
    const c = useCastle(castle);
    const close = () => api.close?.();
    const v = api.get('valueControl').value;
    const value = v === undefined ? c.resource?.texRate ?? 0 : Number(v);
    useEffect(() => { api.set('valueControl', { value: c.resource?.texRate ?? 0 }); }, []);
    // modifyResponse
    const submit = () => {
      cmd('interior.modifyTaxRate', { castleId: c.id, tax: value }).then(r => {
        if (r.ok === OK) alertWin(msg('成功修改税率'));
        else if (r.ok === -200) securityCodeWin(16, r.errorMsg);
        else alertWin(r.errorMsg ?? '');
      });
      close();
    };
    return {
      vars: { curCastle: c },
      on: { __submitBtn_click: submit, __closeBtn_click: close, ___AdjustmentCess_Button3_click: close, 'valueControl.change': () => {} },
    };
  };
  popupAt('view.module.office.AdjustmentCess', use, { w: 440, h: 240 });
}

// ---------- PacifyPeopleView: Comfort ----------
export function showPacifyPeople(castle: CastleBean){
  const use: UseHook = (api) => {
    const c = useCastle(castle);
    const close = () => api.close?.();
    const comData = [{ label: msg('赈灾'), data: 1 }, { label: msg('祈福'), data: 2 }, { label: msg('祭天'), data: 3 }, { label: msg('增丁'), data: 4 }];
    const [type, setType] = useState(1);
    // comChange
    useEffect(() => {
      const info = game.get().info, cur = curCastle();
      const max = c.resource?.maxPopulation ?? 0;
      const relief = () => Math.trunc(Math.min((info?.prestige ?? 0) / 10 * (info?.castleCount ?? 0) * (cur?.usePACIFY_SUCCOUR_OR_PACIFY_PRAY ?? 0), 10000000));
      let label = '', text = '';
      if (type === 1){ label = msg('赈灾'); text = 'Disaster Relief costs Food ' + relief() + '. ' + msg('提升民心5减少民怨15'); }
      if (type === 2){ label = msg('祈福'); text = 'praying costs Food ' + relief() + '. ' + msg('提升民心25减少民怨5'); }
      if (type === 3){ label = msg('祭天'); text = msg('祭天消耗粮食{0}和黄金{1}', max, Math.ceil(max * 0.1)) + ' ' + msg('避免1次天灾有机会增加1次天赐'); }
      if (type === 4){ label = msg('增丁'); text = msg('增丁消耗粮食') + ' ' + max * 0.5 + '. ' + msg('增加人口') + ' ' + Math.floor(max * 0.05) + '. ' + msg('不超过人口上限'); }
      api.set('submitBtn', { label }); api.set('introduction', { text });
    }, [type, c.resource?.maxPopulation]);
    const submit = () => {
      cmd('interior.pacifyPeople', { castleId: c.id, typeId: type }).then(r => alertWin(r.ok === OK ? msg('成功安抚百姓') : r.errorMsg ?? ''));
      close();
    };
    return {
      vars: { curCastle: c, comData },
      on: { __actionCom_change: e => setType(e.item?.data ?? 1), __submitBtn_click: submit, __closeBtn_click: close, ___PacifyPeopleView_Button3_click: close },
    };
  };
  popupAt('view.module.office.PacifyPeopleView', use, { w: 440, h: 214 });
}

// ---------- CollectionMaterialsView: Levy ----------
export function showCollectionMaterials(castle: CastleBean){
  const use: UseHook = (api) => {
    const c = useCastle(castle);
    const close = () => api.close?.();
    const comData = [{ label: msg('黄金'), data: 1 }, { label: msg('粮食'), data: 2 }, { label: msg('木材'), data: 3 }, { label: msg('石料'), data: 4 }, { label: msg('铁矿'), data: 5 }];
    const [type, setType] = useState(1);
    const pop = c.resource?.curPopulation ?? 0;
    // comChange
    useEffect(() => {
      const t = [null, ['可征收黄金', 0.1], ['可征收粮食', 1], ['可征收木材', 1], ['可征收石料', 0.5], ['可征收铁矿', 0.4]][type] as [string, number];
      api.set('description', { text: msg(t[0]) + ' ' + Math.trunc(pop * t[1]) + '.' });
    }, [type, pop]);
    const submit = () => {
      cmd('interior.taxation', { castleId: c.id, typeId: type }).then(r => alertWin(r.ok === OK ? msg('成功征收物资') : r.errorMsg ?? ''));
      close();
    };
    return {
      vars: { curCastle: c, comData },
      on: { __typeCom_change: e => setType(e.item?.data ?? 1), __submitBtn_click: submit, __closeBtn_click: close, ___CollectionMaterialsView_Button3_click: close },
    };
  };
  popupAt('view.module.office.CollectionMaterialsView', use, { w: 440, h: 204 });
}

// ---------- ModifyCastleNameView: Rename City (name and city icon) ----------
export function showModifyCastleName(castle: CastleBean){
  const use: UseHook = (api) => {
    const c = useCastle(castle);
    const close = () => api.close?.();
    const faces = CityLogoEumDefine.getCityLogoArray();
    const idx = useRef(Math.max(0, faces.indexOf(curCastle()?.logUrl ?? '')));
    const [face, setFace] = useState<string>(faces[idx.current]);
    useEffect(() => { api.set('newName', { text: '' }); }, []);
    useEffect(() => { api.set('logo', { source: face }); }, [face]);
    // changeFace
    const change = (d: number) => { let i = idx.current + d; if (i < 0) i = faces.length - 1; else if (i >= faces.length) i = 0; idx.current = i; setFace(faces[i]); };
    // InputTextControl.textChange: no quotes or backslashes
    const onText = (e: any) => { const s = String(e.value ?? ''), i = s.search(/["'\\]/); if (i >= 0) api.set('newName', { text: s.slice(0, i) }); };
    const submit = () => {
      const name = String(api.get('newName').text ?? '');
      if (name === '') return alertWin(msg('城市名不能为空'));
      if (name.length > 10) return alertWin(msg('城市名不能超过10个字符'));
      // (the bad-word list is the server's here: BadWordCollection loads it from the web site)
      cmd('city.modifyCastleName', { castleId: c.id, name, logUrl: face }).then(r => {
        if (r.ok === OK) alertWin(msg('成功修改城市名'));
        else alertWin(r.errorMsg ?? '');
      });
      close();
    };
    return {
      vars: { curCastle: c },
      on: {
        __newName_change: onText, ___ModifyCastleNameView_Button1_click: () => change(-1), ___ModifyCastleNameView_Button2_click: () => change(1),
        __submitBtn_click: submit, __closeBtn_click: close, ___ModifyCastleNameView_Button5_click: close,
      },
    };
  };
  popupAt('view.module.office.ModifyCastleNameView', use, { w: 440, h: 230 });
}

// ---------- GiveupCastle: Abandon City (with the password) ----------
export function showGiveupCastle(_cur: CastleBean, castleId: number, castleName: string){
  const use: UseHook = (api) => {
    const close = () => api.close?.();
    useEffect(() => { api.set('passwordText', { text: '', displayAsPassword: true }); }, []);
    const giveUp = () => {
      if (castleId === curCastle()?.id) return alertWin(msg('不能废弃当前城'));
      const pwd = String(api.get('passwordText').text ?? '');
      if (pwd !== ''){
        cmd('city.giveupCastle', { castleId, password: sha1(pwd) }).then(r => {
          if (r.ok === OK) alertWin(msg('成功放弃城池'));
          else if (r.ok === -200) securityCodeWin(2, r.errorMsg);
          else alertWin(r.errorMsg ?? '');
        });
      } else alertWin(msg('密码不能为空'));
      close();
    };
    return { vars: { castleName }, on: { __giveUpBtn_click: giveUp, __closeBtn_click: close, ___GiveupCastle_Button3_click: close } };
  };
  popupAt('view.module.office.GiveupCastle', use, { w: 440, h: 254, centre: true });
}

// ---------- CurFieldView: a valley: the troops there, Abandon, Dispatch ----------
export function showCurFieldView(field: FieldBean, coo: { x: number; y: number }, coordinate: string){
  const use: UseHook = (api) => {
    const close = () => api.close?.();
    const live = useSelect(game, s => (curCastle(s)?.fields ?? []).find(f => f.id === field.id) ?? field);
    const castle = curCastle();
    const hasTrainingField = (castle?.buildings ?? []).some(b => b.typeId === K.BuildingConstants.TYPE_TRAINNING_FEILD);
    const [armyArr, setArmies] = useState<any[]>(field.armys ?? []);
    // missionSend: the march window, to send troops there
    const send = () => { switchToFuncWindow('NewArmy.open', { x: coo.x, y: coo.y, missionType: K.ObjConstants.ARMY_MISSION_SEND }); close(); };
    const giveUp = () => cmd('field.giveUpField', { fieldId: field.id }).then(r => {
      if (r.ok === OK){ alertWin(msg('成功放弃野地')); close(); }
      else alertWin(r.errorMsg ?? '');
    });
    const recallHandle = (armyId: number) => cmd('army.callBackArmy', { castleId: curCastle()!.id, armyId }).then(r => {
      if (r.ok === OK){ alertWin(msg('军队成功召回')); setArmies(live.armys ?? []); }
      else alertWin(r.errorMsg ?? '');
    });
    // the Dispatch button (view.castle.world.ButtonWithIcon): its inner button
    const useSent: UseHook = (_a, p) => ({ vars: { myName: p?.myLabel, enabled: p?.enabled !== false, myPath: p?.myPath }, on: { 'myButton.click': () => { if (p?.enabled !== false) send(); } } });
    return {
      vars: { fieldBean: live, fieldL: coordinate, armyArr, isCanSend: true, hasTrainingField, hasTrainingFieldTooltip: hasTrainingField ? null : msg('请先建造校场'), goBackStr: msg('召回'), recallHandle },
      uses: { sentBtn: useSent },
      on: { __giveUpBtn_click: giveUp, __sentBtn_click: send, ___CurFieldView_Button2_click: close },
    };
  };
  popupAt('view.module.office.CurFieldView', use, { w: 440, h: 315, centre: true, key: 'CurFieldView' });
}
// the Recall button of an army's row
const useCurFieldAction: UseHook = (_api, params) => {
  const parent = useFlexCtx() as any;
  return { on: { ___CurFieldView_inlineComponent1_CheckOutButton1_click: () => parent?.vars?.recallHandle?.(params?.data?.armyId) } };
};

export function register(){
  viewCode.set('view.module.office.CurFieldView_inlineComponent1', useCurFieldAction);
}
