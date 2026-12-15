import { describe, it, expect } from 'vitest';
import {
  inferOnboarded,
  mayPersistState,
  needsOnboarding,
  noteAppPeers,
  shouldAutoMarkNews,
  shouldBlockSeeding
} from '$lib/onboarding';
import type { SyncPeer } from '$lib/native';

const peer = (id: string, extra: Partial<SyncPeer> = {}): SyncPeer => ({
  id,
  name: id,
  last: 0,
  version: '0.4.1',
  format: 2,
  apk: false,
  ...extra
});

describe('onboarding', () => {
  it('needs onboarding until the flag is set', () => {
    expect(needsOnboarding({ onboarded: false })).toBe(true);
    expect(needsOnboarding({ onboarded: true })).toBe(false);
  });

  it('treats existing notes as onboarded upgrades', () => {
    expect(inferOnboarded({})).toBe(false);
    expect(inferOnboarded({ onboarded: true })).toBe(true);
    expect(
      inferOnboarded({
        lines: [{ id: 'abcd1234', day: '2026-01-01', o: 1, x: 'hi', m: [], ed: 1 }]
      })
    ).toBe(true);
    expect(
      inferOnboarded({
        lines: [{ id: 'abcd1234', day: '2026-01-01', o: 1, x: '', m: [], ed: 1, gone: true }]
      })
    ).toBe(false);
  });

  it('does not persist or seed news before onboarding finishes', () => {
    expect(mayPersistState(false)).toBe(false);
    expect(mayPersistState(true)).toBe(true);
    expect(shouldAutoMarkNews({ onboarded: false, news: '', lines: [] })).toBe(false);
    expect(shouldAutoMarkNews({ onboarded: true, news: '', lines: [] })).toBe(true);
    expect(shouldBlockSeeding(false, true)).toBe(true);
    expect(shouldBlockSeeding(true, true)).toBe(false);
    expect(shouldBlockSeeding(false, false)).toBe(false);
  });

  it('only lists Fuwa Note peers for first-run sync', () => {
    const me = { version: '0.4.1', format: 2, app_id: 'fuwa-note' };
    const note = peer('n1', { app_id: 'fuwa-note', name: 'Phone' });
    const focus = peer('f1', { app_id: 'fuwa-focus', name: 'Focus PC' });
    expect(noteAppPeers([note, focus], me).map((p) => p.id)).toEqual(['n1']);
  });
});