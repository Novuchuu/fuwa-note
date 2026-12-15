import { describe, expect, it } from 'vitest';
import { newerVersion, newestElsewhere, olderElsewhere } from '$lib/syncRun.svelte';
import type { SyncPeer } from '$lib/native';

const peer = (id: string, version: string, extra: Partial<SyncPeer> = {}): SyncPeer => ({
  id,
  name: id,
  last: 0,
  version,
  format: 1,
  apk: false,
  app_id: 'fuwa-note',
  ...extra
});
const me = { version: '0.2.0', format: 1, app_id: 'fuwa-note' };

describe('versions across devices (the same as Fuwa Focus)', () => {
  it('compares versions as numbers', () => {
    expect(newerVersion('0.10.0', '0.9.3')).toBe(true);
    expect(newerVersion('0.2.0', '0.2.0')).toBe(false);
  });

  it('finds the newest version anywhere, and the PC that can send it', () => {
    const peers = [peer('Desk-PC', '0.3.0', { apk: true }), peer('Pixel', '0.2.0', { best_v: '0.3.1', best_by: 'Laptop' })];
    const o = newestElsewhere(peers, me)!;
    expect(o.version).toBe('0.3.1');
    expect(o.by).toBe('Laptop');
    expect(o.from).toBeNull();
    const o2 = newestElsewhere([peer('Desk-PC', '0.3.0', { apk: true })], me)!;
    expect(o2.from?.id).toBe('Desk-PC');
    expect(o2.must).toBe(false);
    expect(newestElsewhere([peer('Desk-PC', '0.3.0', { format: 2 })], me)!.must).toBe(true);
    expect(newestElsewhere([peer('Desk-PC', '0.2.0')], me)).toBeNull();
  });

  it('finds the oldest device that is behind', () => {
    expect(olderElsewhere([peer('A', '0.1.0'), peer('B', '0.1.5'), peer('C', '0.2.0')], me)?.id).toBe('A');
    expect(olderElsewhere([peer('C', '0.2.0')], me)).toBeNull();
  });
});
