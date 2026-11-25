import { describe, it, expect } from 'vitest';
import { dayOf, isDay, longDay, shortDay, monthOf, untilMidnight } from '$lib/days';

describe('days', () => {
  it('names days the local way', () => {
    expect(dayOf(new Date(2026, 10, 25, 23, 59).getTime())).toBe('2026-11-25');
    expect(dayOf(new Date(2026, 10, 26, 0, 0).getTime())).toBe('2026-11-26');
    expect(longDay('2026-11-25')).toBe('Wednesday, 25 November');
    expect(shortDay('2026-11-24')).toBe('Tue 24');
    expect(monthOf('2026-10-28', '2026-11-25')).toBe('October');
    expect(monthOf('2025-12-01', '2026-11-25')).toBe('December 2025');
  });

  it('checks day names', () => {
    expect(isDay('2026-11-25')).toBe(true);
    for (const bad of ['2026-11-5', 'today', '', 5, '2026-13-99x']) expect(isDay(bad)).toBe(false);
  });

  it('knows how long until midnight', () => {
    const t = new Date(2026, 10, 25, 23, 59, 0).getTime();
    expect(untilMidnight(t)).toBe(61_000);
  });
});
