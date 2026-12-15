import { startHubInbox, stopHubInbox } from '@fuwa/core/hub';
import { hubWriteToday, onDesktopApp } from '@fuwa/core/native';
import { clock } from './clock.svelte';
import { noteHubHandlers } from './hubHandlers';
import { buildNoteToday, mergePrevToday } from './hubToday';
import { onChange, saveNow } from './store.svelte';

let todayTimer: ReturnType<typeof setTimeout> | null = null;

async function pushToday(): Promise<void> {
  if (!onDesktopApp()) return;
  const day = clock.today;
  const prev = await mergePrevToday(day);
  const body = JSON.stringify(buildNoteToday(day, prev));
  await hubWriteToday('note', body);
}

function scheduleToday(): void {
  if (todayTimer) clearTimeout(todayTimer);
  todayTimer = setTimeout(() => {
    todayTimer = null;
    void pushToday();
  }, 1500);
}

export function startNoteHub(): () => void {
  if (!onDesktopApp()) return () => {};
  const today = () => clock.today;
  startHubInbox({
    app: 'note',
    handlers: noteHubHandlers(today),
    buildToday: () => buildNoteToday(today(), null),
    onApplied: async () => {
      await saveNow();
      await pushToday();
    },
  });
  const stopChange = onChange(scheduleToday);
  void pushToday();
  return () => {
    stopHubInbox();
    stopChange();
    if (todayTimer) clearTimeout(todayTimer);
  };
}