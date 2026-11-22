// The buff icons at the top of the screen:
//   MainFramePlayerBuff  the row: the buff bar, the "can use Truce" icon (no peace buff yet: click for the city's
//                        status window), the beginner icon (until the lord leaves the beginner's stage), and the
//                        Achievement Buffs button
//   PLayerBuffBar        the lord's buffs (buffsData.barBuffs)
//   PlayerBuffUI         one icon (its picture by buff type); hover for PlayerBuffTooltip (what it is and how long it
//                        lasts); Dream Truce and Security Code removal open their windows, the e-mail card the e-mail form
import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { FlexView, viewCode, custom, type UseHook, type CustomProps } from '../../ui/flex/FlexView';
import { useSelect, shallowEq } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { onTick } from '../../state/clock';
import { ImageManager } from '../../shims/factory';
import { msg } from '../../data/client';
import { showTooltip, hideTooltip } from '../ui/tooltip';
import { fireOf } from '../ui/kit';
import { barBuffs } from './buffsData';
import { frames, startFrames } from './framesStore';
import { checkOffice, sizedView, openOther, PB } from './util';
import type { BuffBean } from '../../net/protocol';

const PEACE = [PB.PLAYERPEACE_BUFF, PB.PLAYERPEACECOOLDOWN_BUFF, 'PlayerPeaceUniteServerBuff', 'TruceAgreementBuff'];

// ---------- MainFramePlayerBuff ----------
const useMainFramePlayerBuff: UseHook = () => {
  const buffs = useSelect(game, s => s.buffs);
  useEffect(() => { startFrames(); }, []);
  // addBuffBean / timerHandler: the beginner icon until checkOffice()
  const office = useRef(checkOffice());
  const [, force] = useForce();
  useEffect(() => { if (office.current) return; return onTick(() => { if (checkOffice()){ office.current = true; force(); } }); }, []);
  const beans: BuffBean | null = office.current ? null : { descName: msg('新手提示'), endTime: 0, typeId: 'playerNewBuff' };
  // addpeaceBuffBean / timerHandler_peace: the "can use Truce" icon, until a peace buff comes (then that buff, kept)
  const peace = useRef<BuffBean | null>(null);
  for (const b of buffs) if (PEACE.includes(b.typeId)) peace.current = b;
  const peacebeans: BuffBean = peace.current ?? { descName: msg('可以免战'), endTime: 0, typeId: PB.PLAYERNOPEACE_BUFF };
  return {
    vars: { peacebeans, beans, PLayerBuffConstants: PB },
    on: {
      // onClick: the city's status window
      ___MainFramePlayerBuff_PlayerBuffUI1_click: () => openOther(['showStageChangeWin'], 'view.module.playerInfo.StageChangeWin', ['Normal'], { type: 'Normal' }),
      // onBuffBtnClick: the achievement buffs
      ___MainFramePlayerBuff_Button1_click: () => openOther(['showCj', 'showAchievementBuffs'], 'view.module.rank.cj'),
    },
  };
};
import { useReducer } from 'react';
const useForce = () => useReducer((x: number) => x + 1, 0);

// ---------- PLayerBuffBar ----------
const SPEAKERS: Record<string, number> = { PlayerSpeakerBuf_BPAP_15: 1, PlayerSpeakerBuf_BPAP: 2, PlayerSpeakerBuf_SPAP_15: 3, PlayerSpeakerBuf_SPAP: 4, PlayerSpeakerBuf_GPAP_15: 5, PlayerSpeakerBuf_GPAP: 6 };
const usePLayerBuffBar: UseHook = () => {
  useSelect(game, s => [s.buffs, curCastle(s)?.buffs, s.info?.createrTime], shallowEq);
  useSelect(frames, s => s.buffSeq);
  const list = barBuffs();
  // PlayerBuffUI.buffBean: a Publicity Ambassador buff sets the badge before the lord's own chat lines
  useEffect(() => { for (const b of list) if (SPEAKERS[b.typeId ?? ''] && frames.get().iXcState !== SPEAKERS[b.typeId ?? '']) frames.set({ iXcState: SPEAKERS[b.typeId ?? ''] }); }, [list]);
  return {
    vars: { buffsArray: list },
    slots: {
      _PLayerBuffBar_HorizontalList1: (
        <div data-v="_PLayerBuffBar_HorizontalList1" style={{ display: 'flex', flexDirection: 'row', height: '100%', flexShrink: 0 }}>
          {list.map((b, i) => <BuffIcon key={(b.typeId ?? '') + i} bean={b} style={{ position: 'relative', width: 26, height: 30, flexShrink: 0 }} />)}
        </div>
      ),
    },
  };
};

// ---------- PlayerBuffUI ----------
const IMG: Record<string, string> = {
  [PB.PLAYEREMCARDBUF]: 'images/icon/player/emcardbuff.png',
  PlayerSpeakerBuf_BPAP_15: 'images/icon/player/jt_15.png', PlayerSpeakerBuf_BPAP: 'images/icon/player/jt_infinite.png', PlayerSpeakerBuf_SPAP_15: 'images/icon/player/by_15.png',
  PlayerSpeakerBuf_SPAP: 'images/icon/player/by_infinite.png', PlayerSpeakerBuf_GPAP_15: 'images/icon/player/hj_15.png', PlayerSpeakerBuf_GPAP: 'images/icon/player/hj_infinite.png',
  DreamTruceBuff: 'images/icon/gold24.jpg', CompanionsBuff: 'images/icon/CompanionsBuff.png', StaminaBuff: 'images/icon/StaminaBuff.png', FriendsProtectionBuff: 'images/icon/FriendsProtectionBuff.png',
  ReduceTroopsUpkeepBuff: 'images/icon/cooker.png', doubleBuilding: 'images/icon/doubleBuilding.png', DeclearWarCooldownBuff: 'images/icon/DeclearWarCooldownBuff.png',
  TopeVotesPrivilegeBuf: 'images/icon/topvotes.png', TopVotesUseKeepSilenceBuff: 'images/icon/silence.png', TopVotesUseKeepNoGetTaxBuff: 'images/icon/restrain.png',
  TopVoteUserChangeSupportBuff: 'images/icon/honor.png', TopVoteUseGiveGoleCountBuff: 'images/icon/favor.png', KeepNoGetTaxBuf: 'images/icon/restrain.png',
  KeepSilenceXBuff: 'embed:view.castle.PlayerBuffUI_defaultImg', RemovingSecurityCodeBuff: 'images/icon/Copper24.jpg', HungerBuff: 'images/icon/hungry.png',
  StopTroopsUpkeepBuff: 'images/icon/shop/StopTroopsUpkeep.png', ReduceTroopsUpkeepBuff2: 'images/icon/shop/talismanofthesated2015_bu2.png', ReduceArmyActionBuff: 'images/icon/shop/fleetfeet.png',
  ArmyStaminaBuff: 'images/icon/shop/enduranceoftheimmortas.png', IncAllHeroPropertyBuff: 'images/icon/shop/alchemistsamplifier.png', KillAllPeopleBuff: 'images/icon/shop/opportunistsplague.png',
  IncArmyActionTimeBuff: 'images/icon/shop/lostinthewastes.png', ReduceallheropropertyBuff: 'images/icon/shop/poisonedfeast.png', ForceopenclosegateBuff: 'images/icon/shop/brokengates.png',
  ForceopenclosegateCooldownBuff: 'images/icon/shop/brokengates.png', HauntedCastleBuf: 'images/icon/shop/HalloweenCastle_S.png', HauntedCastleAdvBuf: 'images/icon/shop/HalloweenCastle_S.png',
  ChocolateBunnyBuff: 'images/icon/shop/chocolate.png', UpriseBonusBuff: 'images/icon/shop/UpriseBonusBuff.png', ChocolateBunnyBuff2: 'images/icon/shop/ChocolateBunnyBuff2.png',
  ServerStopTroopsUpkeep: 'images/icon/shop/ServerStopTroopsUpkeep.png', EasterPVPBuff: 'images/icon/shop/pvpbuf.png',
};
// (the buffs the BuffManager has pictures for come first in the client's switch)
const MAPPED = [PB.INCFOODPRODUCE_BUFF, PB.INCIRONPRODUCE_BUFF, PB.INCSTONEPRODUCE_BUFF, PB.INCWOODPRODUCE_BUFF, PB.INCGOLDPRODUCE_BUFF, PB.PLAYERINCARMYATTACH_BUFF, PB.PLAYERINCARMYDEFENCE_BUFF,
  PB.PLAYERPEACE_BUFF, PB.PLAYERNOPEACE_BUFF, PB.PLAYERPEACECOOLDOWN_BUFF, PB.TROOPRELIVE_BUFF, PB.KEEPSILENCE_BUFF, PB.PLAYER_NEW_BUFF, PB.RITUALOFPACTBUF, PB.RITUALOFPACTBUFX, PB.RITUALOFPACTBUFXX,
  PB.RITUALOFPACTDELAYBUF, PB.RITUALOFPACTDELAYBUFX, PB.RITUALOFPACTDELAYBUFXX];
export function buffImg(t: string){
  if (MAPPED.includes(t)) return ImageManager.getBufferMap(t);
  if (t === 'HelpIncreaseProductionBuff') return ImageManager.getBufferMap(PB.INCFOODPRODUCE_BUFF);
  if (t === 'PlayerPeaceUniteServerBuff') return ImageManager.getBufferMap(PB.PLAYERPEACE_BUFF);
  return IMG[t] ?? 'images/icon/DeclearWarCooldownBuff2.png';
}
const usePlayerBuffUI: UseHook = (_api, p) => ({ vars: { imgSrc: p?.buffBean?.typeId !== undefined ? buffImg(p.buffBean.typeId) : null } });

// PlayerBuffTooltip.show: a few buffs show a different text or time
function tipBean(b: BuffBean): BuffBean {
  if (b.typeId === 'TruceAgreementBuff') return { typeId: b.typeId, descName: (b.descName ?? '').split('#')[0], endTime: b.endTime };
  if (b.typeId === 'playerNewBuff') return { ...b, endTime: Number(game.get().info?.createrTime ?? 0) + 7 * 1000 * 3600 * 24 };
  if (b.typeId === 'HungerBuff' || b.typeId === 'ServerStopTroopsUpkeep') return { ...b, endTime: 0 };
  return b;
}
const usePlayerBuffTooltip: UseHook = (_api, p) => ({ vars: { bean: p?.bean ?? {} } });

// One icon with its mouse handling (the client's PlayerBuffUI listens on itself).
function BuffIcon({ bean, style, onClick }: { bean: BuffBean | null; style: CSSProperties; onClick?: () => void }){
  const key = 'playerBuff';
  useEffect(() => () => hideTooltip(key), []);
  if (!bean) return null;
  // clickHandle (and the picture's onClick: the e-mail card)
  const click = () => {
    if (bean.typeId === 'DreamTruceBuff') openOther(['showTruceChangeWin'], 'view.module.playerInfo.TruceChangeWin');
    else if (bean.typeId === 'RemovingSecurityCodeBuff') openOther(['showCancelSecurityCode'], 'view.module.playerInfo.CancelSecurityCode', [0], { type: 0 });
    else if (bean.typeId === PB.PLAYEREMCARDBUF) openOther(['showAddEmail'], 'view.AddEmail');
    onClick?.();
  };
  return (
    <div style={{ ...style, cursor: 'default' }} onClick={e => { e.stopPropagation(); click(); }}
      onMouseEnter={() => showTooltip({ type: 'view.castle.PlayerBuffTooltip', use: usePlayerBuffTooltip, params: { bean: tipBean(bean) } }, { key })}
      onMouseLeave={() => hideTooltip(key)}>
      <FlexView type="view.castle.PlayerBuffUI" use={usePlayerBuffUI} params={{ buffBean: bean }} style={{ position: 'relative', width: 26, height: 26 }} />
    </div>
  );
}
// PlayerBuffUI placed in MainFramePlayerBuff's layout (its click there is the parent's)
function PlayerBuffUIBox(cp: CustomProps){
  const fire = fireOf(cp.node, cp.ctx);
  return <BuffIcon bean={cp.props.buffBean ?? null} style={{ ...cp.style, width: cp.style.width ?? 26 }} onClick={() => fire('click')} />;
}

export function register(){
  // (MainWin places the row by its right edge without a size: it's as wide as what it holds)
  sizedView('view.castle.MainFramePlayerBuff', 520, 36);
  viewCode.set('view.castle.MainFramePlayerBuff', useMainFramePlayerBuff);
  viewCode.set('view.castle.PLayerBuffBar', usePLayerBuffBar);
  viewCode.set('view.castle.PlayerBuffTooltip', usePlayerBuffTooltip);
  custom.set('view.castle.PlayerBuffUI', cp => <PlayerBuffUIBox {...cp} />);
}
