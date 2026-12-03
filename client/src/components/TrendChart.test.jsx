import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import TrendChart, { groupByDay, valueScale } from './TrendChart.jsx';

const reading = (id, date, slot, value) => ({ id, date, slot, value });
const ITEMS = [
  reading(1, '2026-12-03', 'lunch', 120),
  reading(2, '2026-12-03', 'morning', 112),
  reading(3, '2026-12-03', 'breakfast', 111),
  reading(4, '2026-12-01', 'dinner', 190),
];

describe('groupByDay', () => {
  it('returns one entry per day, oldest first, with readings in slot order', () => {
    const days = groupByDay(ITEMS);
    expect(days.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-03']);
    expect(days[1].rows.map((r) => r.slot)).toEqual(['morning', 'breakfast', 'lunch']);
    expect(days[1]).toMatchObject({ day: 3, low: 111, high: 120, avg: 114 });
  });
});

describe('valueScale', () => {
  it('always contains the 70–180 band', () => {
    expect(valueScale(111, 120)).toEqual({ lo: 40, hi: 240, ticks: [50, 100, 150, 200] });
  });

  it('grows to fit unusual readings', () => {
    expect(valueScale(40, 600)).toEqual({ lo: 20, hi: 620, ticks: [100, 200, 300, 400, 500, 600] });
  });
});

describe('TrendChart', () => {
  it('shows the empty state without readings', () => {
    render(<TrendChart items={[]} to="2026-12-03" />);
    expect(screen.getByText('No readings this month yet.')).toBeTruthy();
  });

  it('summarises the month to date and marks each logged day', () => {
    render(<TrendChart items={ITEMS} to="2026-12-03" />);
    const group = screen.getByRole('group');
    expect(group.getAttribute('aria-label')).toContain(
      'December 2026. 2 of 3 days logged, average 133 mg/dl, 75% of readings in range'
    );
    expect(group.querySelectorAll('.tp-avg')).toHaveLength(2);
    expect(group.querySelector('text.tp-on').textContent).toBe('3');
    expect(group.querySelectorAll('.tp-ln.tp-gap')).toHaveLength(1);
  });

  it('reads out each day with the arrow keys', () => {
    render(<TrendChart items={ITEMS} to="2026-12-03" />);
    const group = screen.getByRole('group');
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    expect(group.querySelector('.ttip').textContent).toContain('Morning (fasting)112');
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    expect(group.querySelector('.ttip').textContent).toContain('After dinner190');
    fireEvent.keyDown(group, { key: 'Escape' });
    expect(group.querySelector('.ttip')).toBeNull();
  });
});
