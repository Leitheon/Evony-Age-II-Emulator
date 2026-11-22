// ChatFrame.as: the channel buttons beside the chat (Whispers, Alliance, World, Beginners). The chat itself (the
// lines, sending, the name menu) is in chatStore.ts, which MainWin's chat box and text line read.
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { useSelect, bus } from '../../state/store';
import { game } from '../../state/game';
import { chatStore, chatFrame, initChat, chatDebug } from './chatStore';
import { startFrames } from './framesStore';
import { useLaunchConfig } from './util';

const useChatFrame: UseHook = (api) => {
  useLaunchConfig();
  // creationComplete -> init
  useEffect(() => { startFrames(); initChat(); }, []);
  const tabs = useSelect(chatStore, s => s.tabEnabled);
  useEffect(() => { for (const [id, enabled] of Object.entries(tabs)) api.set(id, { enabled }); }, [tabs]);
  return {
    on: {
      __privateContainUI_click: () => chatFrame.tab('privateContainUI'),
      __allianceContainUI_click: () => chatFrame.tab('allianceContainUI'),
      __worldContainUI_click: () => chatFrame.tab('worldContainUI'),
      __beginerContainUI_click: () => chatFrame.tab('beginerContainUI'),
    },
  };
};

export function register(){
  viewCode.set('view.ChatFrame', useChatFrame);
  // (the chat starts with the game screen, so no line is missed while its view is still loading)
  if (game.get().player){ startFrames(); initChat(); }
  else { const off = bus.on('login', () => { off(); startFrames(); initChat(); }); }
}
// (for checking in the browser console: window.__frames)
import { frames } from './framesStore';
if (import.meta.env.DEV) (window as any).__frames = { chatStore, chatFrame, frames, chatDebug };
