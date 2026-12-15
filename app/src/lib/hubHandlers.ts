import type { HubApplyResult, HubCommand, HubHandlerMap } from '@fuwa/core/hub';
import { isDay } from './days';
import { S, addLine, setText, removeLine, restoreLine } from './store.svelte';
import type { Line } from './types';

function row(id: string): Line | undefined {
  return S.lines.find((l) => l.id === id);
}

function lineMod(id: string): number | null {
  const l = row(id);
  return l ? (l.mod ?? null) : null;
}

function conflict(cmd: HubCommand): boolean {
  const want = cmd.base?.mod;
  if (want === undefined) return false;
  const got = cmd.eid ? lineMod(cmd.eid) : null;
  return got !== null && got !== want;
}

function textField(cmd: HubCommand): string {
  const t = cmd.fields?.text;
  return typeof t === 'string' ? t : '';
}

function dayField(cmd: HubCommand, fallback: string): string {
  const d = cmd.fields?.day;
  return typeof d === 'string' && isDay(d) ? d : fallback;
}

export function noteHubHandlers(today: () => string): HubHandlerMap {
  return {
    line: {
      add: (cmd): HubApplyResult => {
        if (conflict(cmd)) return { ok: false, conflict: true, err: 'conflict' };
        const day = dayField(cmd, today());
        const eid = cmd.eid!;
        const existing = row(eid);
        if (existing && !existing.gone) return { ok: true, eid };
        if (existing?.gone) {
          restoreLine(existing);
          const t = textField(cmd);
          if (t) setText(eid, t);
          return { ok: true, eid };
        }
        addLine(day, { id: eid, text: textField(cmd) });
        return { ok: true, eid };
      },
      edit: (cmd): HubApplyResult => {
        if (conflict(cmd)) return { ok: false, conflict: true, err: 'conflict' };
        const id = cmd.eid!;
        const l = row(id);
        if (!l || l.gone) return { ok: false, err: 'missing line' };
        setText(id, textField(cmd));
        return { ok: true, eid: id };
      },
      remove: (cmd): HubApplyResult => {
        if (conflict(cmd)) return { ok: false, conflict: true, err: 'conflict' };
        const id = cmd.eid!;
        const l = row(id);
        if (!l || l.gone) return { ok: true, eid: id };
        removeLine(id);
        return { ok: true, eid: id };
      },
      restore: (cmd): HubApplyResult => {
        const id = cmd.eid!;
        const existing = row(id);
        if (existing && !existing.gone) return { ok: true, eid: id };
        if (!existing) return { ok: false, err: 'missing line' };
        restoreLine(existing);
        return { ok: true, eid: id };
      },
    },
  };
}