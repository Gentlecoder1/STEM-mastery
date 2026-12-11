import { useMemo } from 'react';

import { useCatalog } from './catalogContext';
import { useProfile } from './profileContext';
import { useProgress } from './progressContext';
import { conceptLevel } from './lib/learningPath';
import { computeRewards, type Rewards } from './lib/rewards';

/** XP, level and badges for the signed-in learner, recomputed whenever progress changes. */
export function useRewards(adjust: { add?: readonly string[]; remove?: readonly string[] } = {}): Rewards {
  const catalog = useCatalog();
  const { completedConcepts, topicAssessments } = useProgress();
  const { profile } = useProfile();
  return useMemo(
    () =>
      computeRewards({
        masteredIds: Array.from(new Set([...completedConcepts, ...(adjust.add ?? [])]))
          .filter((id) => !(adjust.remove ?? []).includes(id)),
        subjectOf: (id) => catalog.getConcept(id)?.subjectIds[0],
        levelOf: (id) => (catalog.getConcept(id) ? conceptLevel(catalog, id) : undefined),
        topicQuizzesPassed: Object.values(topicAssessments).filter((item) => item.passed).length,
        streak: profile?.streak ?? 0,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [completedConcepts, topicAssessments, profile?.streak, catalog.concepts, catalog.topics,
      (adjust.add ?? []).join(','), (adjust.remove ?? []).join(',')],
  );
}
