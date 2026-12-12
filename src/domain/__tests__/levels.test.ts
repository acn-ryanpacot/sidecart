import { levelProgress } from '../levels';

// PHP thresholds in centavos: ₱0, ₱1,250, ₱3,750, ₱7,500, ₱15,000, ₱25,000.
const PHP = [0, 125_000, 375_000, 750_000, 1_500_000, 2_500_000];

describe('levelProgress', () => {
  it('starts at level 1 with nothing saved', () => {
    expect(levelProgress(0, PHP)).toEqual({
      level: 1,
      nextLevel: 2,
      toNextMinor: 125_000,
      progressBps: 0,
    });
  });

  it('treats a negative peak as zero', () => {
    expect(levelProgress(-5000, PHP).toNextMinor).toBe(125_000);
  });

  it('matches the dashboard mockup: ₱1,686.40 is level 2, 17% to Pathfinder', () => {
    expect(levelProgress(168_640, PHP)).toEqual({
      level: 2,
      nextLevel: 3,
      toNextMinor: 206_360,
      progressBps: 1745,
    });
  });

  it('reaches a level exactly at its threshold', () => {
    expect(levelProgress(124_999, PHP).level).toBe(1);
    expect(levelProgress(125_000, PHP)).toMatchObject({ level: 2, progressBps: 0 });
  });

  it('has no next level at the top', () => {
    expect(levelProgress(2_500_000, PHP)).toEqual({
      level: 6,
      nextLevel: null,
      toNextMinor: 0,
      progressBps: 10_000,
    });
    expect(levelProgress(9_000_000, PHP).level).toBe(6);
  });

  it('rejects thresholds that do not start at 0', () => {
    expect(() => levelProgress(0, [])).toThrow();
    expect(() => levelProgress(0, [100, 200])).toThrow();
  });
});
