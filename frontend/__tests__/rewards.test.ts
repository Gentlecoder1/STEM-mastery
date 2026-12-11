import { computeRewards, newlyEarned, tipOfTheDay, DAILY_TIPS } from '../src/lib/rewards';

const subj: Record<string, string> = { a: 'maths', b: 'physics', c: 'chemistry', d: 'maths', e: 'maths' };
const lvl: Record<string, string> = { a: 'SS1', b: 'SS1', c: 'SS2', d: 'SS1', e: 'SS1' };
const base = { subjectOf: (id: string) => subj[id], levelOf: (id: string) => lvl[id], topicQuizzesPassed: 0, streak: 0 };

describe('rewards', () => {
  it('starts at level 1 with nothing earned', () => {
    const r = computeRewards({ ...base, masteredIds: [] });
    expect(r.xp).toBe(0);
    expect(r.level).toBe(1);
    expect(r.earnedCount).toBe(0);
  });

  it('adds XP for lessons, topic quizzes and streak days and levels up every 150 XP', () => {
    const r = computeRewards({ ...base, masteredIds: ['a', 'b', 'c', 'd', 'e'], topicQuizzesPassed: 1, streak: 3 });
    expect(r.xp).toBe(5 * 25 + 50 + 15);
    expect(r.level).toBe(2);
    expect(r.levelXp).toBe(190 - 150);
    const earned = r.badges.filter((b) => b.earned).map((b) => b.id);
    expect(earned).toEqual(expect.arrayContaining(['first-steps', 'high-five', 'bridge-builder', 'all-rounder', 'on-fire', 'topic-champion', 'time-traveller']));
    expect(earned).not.toContain('unstoppable');
  });

  it('reports only the badges a session newly unlocked', () => {
    const before = computeRewards({ ...base, masteredIds: ['a'] });
    const after = computeRewards({ ...base, masteredIds: ['a', 'b'] });
    expect(newlyEarned(before, after).map((b) => b.id)).toEqual(['bridge-builder']);
  });

  it('gives a tip for every day', () => {
    expect(DAILY_TIPS).toContain(tipOfTheDay(new Date(2026, 11, 10)));
  });
});
