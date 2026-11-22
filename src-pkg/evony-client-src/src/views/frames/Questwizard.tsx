// Questwizard.as: "GOALS" on the left of the city, for the lords the quest guide is on for (Context.need_QuestGuid,
// EvonyClient.checkNeedQuestGuide: every lord when the launch page's AbTestFlag is "false", else lords whose id ends
// in 5 with the tens digit 5 or more): the recommended quest's title (GuideData) as a link to the quests window.
// It follows the quest lists the server sends (to anyone asking: the quests window too) and asks for them again
// when a building is finished (Context.onBuildComplate -> GetQuestList).
import { useEffect } from 'react';
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
import { createStore, useSelect, bus } from '../../state/store';
import { game, curCastle } from '../../state/game';
import { net } from '../../net/socket';
import { cmd, OK } from '../../net/cmd';
import { data } from '../../data/client';
import { switchToFuncWindow } from '../../ui/windows/allWindows';
import { launchConfig, loadLaunchConfig, sizedView } from './util';
import type { QuestBean, QuestTypeBean } from '../../net/protocol';

// What MainWin's binding `wizadrd.visible = Context.getInstance().need_QuestGuid` reads: questGuide.get().need.
export const questGuide = createStore<{ need: boolean; html: string }>({ need: false, html: '' });

// GuideData: quest id -> its title and, once done, its "over" title
let guide: Record<string, { title: string; otitle: string }> | null = null;
function guideOf(id?: number){
  if (!guide){
    guide = {};
    for (const el of Array.from(data().guide?.children ?? [])) guide[el.getAttribute('id') ?? ''] = { title: el.getAttribute('title') ?? '', otitle: el.getAttribute('otitle') ?? '' };
  }
  return guide[String(id)];
}
export function checkNeedQuestGuide(){
  const cfg = launchConfig(), id = Number(game.get().info?.userId ?? 0);
  return cfg.abTestFlag === 'false' || (id > 0 && id % 10 === 5 && id % 100 >= 50);
}

let bopen = true, started = false;
// GetQuestList: the routine quests' types
export function getQuestList(){
  if (!questGuide.get().need) return;
  bopen = true;
  const c = curCastle(); if (c) cmd('quest.getQuestType', { castleId: c.id, type: 1 }).catch(() => {});
}
function start(){
  if (started) return; started = true;
  loadLaunchConfig();
  const check = () => questGuide.set({ need: checkNeedQuestGuide() });
  check(); setTimeout(check, 1500);
  bus.on('login', check);
  // onQuestType: the recommended type's quests (checkQuestTypeList)
  net.on('quest.getQuestType', (r: any) => {
    if (!questGuide.get().need || r?.ok !== OK) return;
    const types: QuestTypeBean[] = r.types ?? [];
    if (!types.length || types[0].mainId !== 1) return;
    const rec = types.find(t => t.recommend);
    if (rec){ if (bopen){ const c = curCastle(); if (c) cmd('quest.getQuestList', { castleId: c.id, typeId: rec.typeId }).catch(() => {}); } questGuide.set({ need: true }); }
    else questGuide.set({ need: false });
  });
  // onQuestList -> SetSmallPoint: the recommended open quest's title, or a finished one's
  net.on('quest.getQuestList', (r: any) => {
    if (!questGuide.get().need || r?.ok !== OK) return;
    for (const q of (r.quests ?? []) as QuestBean[]){
      const g = guideOf(q.questId); if (!g) continue;
      if (!q.isFinish){ if (q.recommend) questGuide.set({ html: g.title }); }
      else questGuide.set({ html: g.otitle });
    }
  });
  // QuestWin's tabs: only the routine quests' lists count (Questwizard.instance.bopen)
  bus.on('questWin.tab', (i: number) => { bopen = i === 0; });
  // Context.onBuildComplate: a building finished
  bus.on('finishInfo', () => getQuestList());
}

const useQuestwizard: UseHook = (api) => {
  useEffect(() => { start(); }, []);
  const html = useSelect(questGuide, s => s.html);
  useEffect(() => { api.set('QuestInfo', { htmlText: html }); }, [html]);
  return { on: { __QuestInfo_click: () => switchToFuncWindow('QuestWin.open') } };
};

export function register(){
  sizedView('view.questWizard.Questwizard', 250, 200);
  viewCode.set('view.questWizard.Questwizard', useQuestwizard);
}
