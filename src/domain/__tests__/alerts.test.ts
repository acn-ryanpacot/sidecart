import { evaluateAlerts, normalizeThresholds } from '../alerts';

const T = [7500, 9000, 10000];

describe('evaluateAlerts', () => {
  it('fires each threshold once', () => {
    const a = evaluateAlerts(8000, 0, T);
    expect(a.newlyCrossed).toEqual([7500]);
    const b = evaluateAlerts(8500, a.firedMask, T);
    expect(b.newlyCrossed).toEqual([]);
  });

  it('fires several at once when jumping', () => {
    expect(evaluateAlerts(10500, 0, T)).toEqual({
      newlyCrossed: [7500, 9000, 10000],
      firedMask: 7,
    });
  });

  it('re-arms after dropping below (deleting the item that triggered it)', () => {
    const up = evaluateAlerts(9200, 0, T);
    expect(up.firedMask).toBe(3);
    const down = evaluateAlerts(8000, up.firedMask, T);
    expect(down).toEqual({ newlyCrossed: [], firedMask: 1 });
    const upAgain = evaluateAlerts(9100, down.firedMask, T);
    expect(upAgain.newlyCrossed).toEqual([9000]);
  });

  it('normalizes thresholds', () => {
    expect(normalizeThresholds([9000, 7500, 7500, -1, 0, 1.5])).toEqual([7500, 9000]);
  });
});
