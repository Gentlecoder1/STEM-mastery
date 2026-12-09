import { findAvailableConcept, studyBatch } from '../src/lib/learningPath';
import type { Concept } from '../src/types/catalog';

function makeConcept(id: string, hasLesson = true): Concept {
  return {
    id,
    topicIds: ['topic-1'],
    subjectIds: ['physics'],
    title: id,
    definition: '',
    whyItMatters: '',
    prerequisites: [],
    related: [],
    prerequisiteIds: [],
    relatedConceptIds: [],
    hasLesson,
    tint: 'blue',
    soft: 'blue',
  };
}

function makeCatalog(ids: string[], lessonsWithoutContent: string[] = []) {
  const concepts = new Map(
    ids.map((id) => [id, makeConcept(id, !lessonsWithoutContent.includes(id))]),
  );
  return {
    getConcept: (id: string) => concepts.get(id),
    getTopicConceptIds: () => ids,
  };
}

describe('studyBatch', () => {
  it('groups up to five consecutive concepts with lessons', () => {
    const ids = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];

    expect(studyBatch(makeCatalog(ids), 'c1', 'topic-1', () => true))
      .toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
  });

  it('skips unavailable concepts and uses the available concepts near a topic end', () => {
    const ids = ['c1', 'c2', 'c3', 'c4', 'c5'];
    const canStudy = (id: string) => id !== 'c2' && id !== 'c5';

    expect(studyBatch(makeCatalog(ids, ['c4']), 'c1', 'topic-1', canStudy))
      .toEqual(['c1', 'c3']);
  });
});

describe('findAvailableConcept', () => {
  it('prefers an unassessed concept in the same subject', () => {
    const concepts = [
      { ...makeConcept('other-subject'), subjectIds: ['chemistry'] },
      makeConcept('same-subject'),
      makeConcept('already-assessed'),
    ];

    expect(findAvailableConcept(
      concepts,
      ['already-assessed'],
      ['physics'],
      () => true,
    )?.id).toBe('same-subject');
  });

  it('can select a lesson candidate when the catalog summary omits lesson availability', () => {
    const concepts = [makeConcept('summary-omitted', false)];

    expect(findAvailableConcept(concepts, [], ['physics'], () => true)?.id)
      .toBe('summary-omitted');
  });

  it('falls back to another subject when no matching concept is available', () => {
    const concepts = [{ ...makeConcept('other-subject'), subjectIds: ['chemistry'] }];

    expect(findAvailableConcept(concepts, [], ['physics'], () => true)?.id)
      .toBe('other-subject');
  });
});
