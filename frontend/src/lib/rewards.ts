/**
 * Game layer: XP, levels and badges, derived only from progress the app already stores
 * (mastered lessons, passed topic quizzes and the daily streak). Nothing new is saved, so
 * rewards work offline and always agree with the learner's real progress.
 */

export const XP_PER_MASTERED_LESSON = 25;
export const XP_PER_TOPIC_QUIZ = 50;
export const XP_PER_STREAK_DAY = 5;
export const XP_PER_LEVEL = 150;

export const LEVEL_TITLES = [
  'Explorer',
  'Thinker',
  'Problem Solver',
  'Investigator',
  'Scientist',
  'Innovator',
  'STEM Star',
] as const;

export type Badge = {
  id: string;
  emoji: string;
  title: string;
  description: string;
  earned: boolean;
};

export type RewardsInput = {
  masteredIds: readonly string[];
  /** Subject of each mastered lesson. */
  subjectOf: (conceptId: string) => string | undefined;
  /** Class (SS1, SS2, SS3) of each mastered lesson. */
  levelOf: (conceptId: string) => string | undefined;
  topicQuizzesPassed: number;
  streak: number;
};

export type Rewards = {
  xp: number;
  level: number;
  levelTitle: string;
  /** XP gained inside the current level, and the size of a level. */
  levelXp: number;
  levelSize: number;
  badges: Badge[];
  earnedCount: number;
};

export function computeRewards(input: RewardsInput): Rewards {
  const mastered = input.masteredIds.length;
  const subjects = new Set(input.masteredIds.map(input.subjectOf).filter(Boolean));
  const classes = new Set(input.masteredIds.map(input.levelOf).filter(Boolean));
  const xp =
    mastered * XP_PER_MASTERED_LESSON
    + input.topicQuizzesPassed * XP_PER_TOPIC_QUIZ
    + Math.max(0, input.streak) * XP_PER_STREAK_DAY;
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const badges: Badge[] = [
    { id: 'first-steps', emoji: '🚀', title: 'First Steps', description: 'Master your first lesson', earned: mastered >= 1 },
    { id: 'high-five', emoji: '🖐️', title: 'High Five', description: 'Master 5 lessons', earned: mastered >= 5 },
    { id: 'bridge-builder', emoji: '🌉', title: 'Bridge Builder', description: 'Master lessons in 2 subjects', earned: subjects.size >= 2 },
    { id: 'all-rounder', emoji: '🧪', title: 'All-Rounder', description: 'Master lessons in Maths, Physics and Chemistry', earned: subjects.size >= 3 },
    { id: 'on-fire', emoji: '🔥', title: 'On Fire', description: 'Keep a 3-day streak', earned: input.streak >= 3 },
    { id: 'unstoppable', emoji: '⚡', title: 'Unstoppable', description: 'Keep a 7-day streak', earned: input.streak >= 7 },
    { id: 'topic-champion', emoji: '🏆', title: 'Topic Champion', description: 'Pass a topic quiz', earned: input.topicQuizzesPassed >= 1 },
    { id: 'time-traveller', emoji: '🧭', title: 'Time Traveller', description: 'Master lessons from 2 different classes', earned: classes.size >= 2 },
    { id: 'half-century', emoji: '🌟', title: 'Half Century', description: 'Master 50 lessons', earned: mastered >= 50 },
  ];
  return {
    xp,
    level,
    levelTitle: LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)],
    levelXp: xp % XP_PER_LEVEL,
    levelSize: XP_PER_LEVEL,
    badges,
    earnedCount: badges.filter((badge) => badge.earned).length,
  };
}

/** Badges earned by going from `before` to `after` (for the celebration screen). */
export function newlyEarned(before: Rewards, after: Rewards): Badge[] {
  const had = new Set(before.badges.filter((badge) => badge.earned).map((badge) => badge.id));
  return after.badges.filter((badge) => badge.earned && !had.has(badge.id));
}

/** A short daily tip that ties science to everyday Nigerian life; changes once a day. */
export const DAILY_TIPS = [
  'Kainji Dam turns the gravitational potential energy of the Niger into electricity for millions of homes.',
  'When a danfo brakes suddenly, your body keeps moving forward: that is Newton’s first law (inertia).',
  'Palm oil is a fat made of esters; boil it with caustic soda and you get soap. That is saponification.',
  'The angle you kick a football at decides how far it goes. 45 degrees gives the longest range.',
  'Iodised salt in every Nigerian kitchen protects against goitre. Chemistry keeps us healthy.',
  'NigeriaSat-2 photographs our farmland from space to help predict harvests and floods.',
  'Compound interest is a geometric progression: money in a bank grows by the same ratio each year.',
  'A pressure pot cooks beans faster because higher pressure raises the boiling point of water.',
  'Lightning over Lagos is a giant electric discharge through ionised air.',
  'Galvanised roofing sheets have a zinc coat that corrodes first, so the iron underneath does not rust.',
];

export function tipOfTheDay(date: Date = new Date()): string {
  const day = Math.floor(date.getTime() / 86_400_000);
  return DAILY_TIPS[day % DAILY_TIPS.length];
}
