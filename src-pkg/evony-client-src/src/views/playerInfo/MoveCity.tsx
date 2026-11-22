// The teleport windows UseGoodWin opens:
//  MoveCityWin.as: City Teleporter (consume.move.1), to a random flat in a chosen state (common.zoneInfo).
//  DesignatedMoveCityWin.as: Adv City Teleporter (player.more.castle.1.a / player.move.castle.1.b), to x, y.
//  DesignatedMoveCityWin2.as: War Teleporter (player.more.castle.1.c), onto a barbarian city at x, y.
import { useEffect, useState } from 'react';
import { type UseHook } from '../../ui/flex/FlexView';
import { bus } from '../../state/store';
import { game } from '../../state/game';
import { alertWin } from '../../ui/windows/alert';
import { cmd, OK } from '../../net/cmd';
import { msg } from '../../data/client';
import { ItemEumDefine } from '../../shims/eum';
import { playerPopup, closePopup } from '../../shims/playerFlex';
import { castleId } from '../../shims/playerUtil';

const mapSizeX = () => game.get().player?.mapSizeX ?? 800;
// moveCityResponse
const moved = (r: { ok: number; errorMsg?: string }) => {
  if (r.ok === OK){ bus.emit('castleMove'); alertWin(msg('迁城成功')); }
  else alertWin(r.errorMsg ?? '');
};

// MoveCityWin.show()
export function showMoveCityWin(){
  playerPopup('view.module.playerInfo.MoveCityWin', (api) => {
    const [cityData, setCityData] = useState<Array<{ label: string; data: any }>>([]);
    const [curZone, setCurZone] = useState<any>(null);
    // setArrayName
    const setArrayName = (z: any) => {
      setCurZone(z);
      if (!z) return;
      api.set('hostNum', { text: String(z.playerCount ?? '') }); api.set('cityNum', { text: String(z.castleCount ?? '') }); api.set('crowd', { text: (z.rate ?? '') + '%' });
    };
    // randomName: one of the first sixteen entries, the "random" description shown
    const randomName = (list: Array<{ label: string; data: any }>) => {
      api.set('choiseVS', { selectedChild: 'discript_random' });
      setArrayName(list[Math.trunc(Math.random() * 16)]?.data ?? null);
    };
    // refresh(): the states
    useEffect(() => {
      cmd('common.zoneInfo', {}).then((r: any) => {
        const list = [{ label: msg('随机'), data: null }, ...((r.zones ?? []) as any[]).map(z => ({ label: z.name, data: z }))];
        setCityData(list); randomName(list);
      });
    }, []);
    return {
      vars: { cityData },
      on: {
        // selectName
        __zoneSelectCB_change: e => {
          const it = cityData[e.index ?? 0];
          if (it?.data){ setArrayName(it.data); api.set('choiseVS', { selectedChild: 'discript_users' }); } else randomName(cityData);
        },
        // changeZone
        ___MoveCityWin_Button1_click: () => { cmd('city.moveCastle', { castleId: castleId(), zoneId: curZone?.id }).then(moved); api.close?.(); },
        ___MoveCityWin_Button2_click: () => api.close?.(),
      },
    };
  }, { modal: false, mine: true });
}

// DesignatedMoveCityWin.show(e, flag): 0 Adv City Teleporter (city.advMoveCastle), 1 city.uniteAdvMoveCastle
export function showDesignatedMoveCityWin(flag: number){
  closePopup('view.module.playerInfo.DesignatedMoveCityWin');
  playerPopup('view.module.playerInfo.DesignatedMoveCityWin', (api) => ({
    vars: { itemEum: ItemEumDefine.getItemEum('player.more.castle.1.a') ?? {} },
    on: {
      ___DesignatedMoveCityWin_Button1_click: () => {
        const x = String(api.get('inputX').text ?? ''), y = String(api.get('inputY').text ?? '');
        if (x === '' || y === ''){ alertWin(msg('请输入坐标')); return; }
        const targetId = (Math.trunc(Number(y)) || 0) * mapSizeX() + (Math.trunc(Number(x)) || 0);
        cmd(flag === 0 ? 'city.advMoveCastle' : 'city.uniteAdvMoveCastle', { castleId: castleId(), targetId }).then(moved);
        api.close?.();
      },
      ___DesignatedMoveCityWin_Button2_click: () => api.close?.(),
    },
  }), { modal: false });
}
// DesignatedMoveCityWin2.show(e): War Teleporter (city.WarMoveCastle)
export function showDesignatedMoveCityWin2(){
  closePopup('view.module.playerInfo.DesignatedMoveCityWin2');
  playerPopup('view.module.playerInfo.DesignatedMoveCityWin2', (api) => ({
    vars: { itemEum: ItemEumDefine.getItemEum('player.more.castle.1.c') ?? {} },
    on: {
      ___DesignatedMoveCityWin2_Button1_click: () => {
        const x = String(api.get('inputX').text ?? ''), y = String(api.get('inputY').text ?? '');
        if (x === '' || y === ''){ alertWin(msg('请输入坐标')); return; }
        cmd('city.WarMoveCastle', { castleId: castleId(), targetId: (Math.trunc(Number(y)) || 0) * mapSizeX() + (Math.trunc(Number(x)) || 0) }).then(moved);
        api.close?.();
      },
      ___DesignatedMoveCityWin2_Button2_click: () => api.close?.(),
    },
  }), { modal: false });
}
