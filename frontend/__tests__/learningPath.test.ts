import {
  dependentsOf,
  findAvailableConcept,
  isUnlocked,
  nextOnGraph,
  studyBatch,
  type GraphCatalog,
} from '../src/lib/learningPath';
import type { CatalogTopic, Concept } from '../src/types/catalog';

type Spec = {
  topic?: string;
  subject?: string;
  prerequisites?: string[];
  related?: string[];
  hasLesson?: boolean;
};

function makeConcept(id: string, spec: Spec = {}): Concept {
  return {
    id,
    topicIds: [spec.topic ?? 'topic-1'],
    subjectIds: [spec.subject ?? 'physics'],
    title: id,
    definition: '',
    whyItMatters: '',
    prerequisites: spec.prerequisites ?? [],
    related: spec.related ?? [],
    prerequisiteIds: spec.prerequisites ?? [],
    relatedConceptIds: spec.related ?? [],
    hasLesson: spec.hasLesson ?? true,
    tint: 'blue',
    soft: 'blue',
  };
}

function makeCatalog(specs: Record<string, Spec>, topics: CatalogTopic[]): GraphCatalog {
  const concepts = Object.entries(specs).map(([id, spec]) => makeConcept(id, spec));
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  return {
    concepts,
    topics,
    getConcept: (id) => byId.get(id),
    getTopicConceptIds: (topicId) => concepts.filter((c) => c.topicIds[0] === topicId).map((c) => c.id),
  };
}

const TOPICS: CatalogTopic[] = [
  { id: 'topic-1', name: 'Motion', subjectId: 'physics', level: 'SS2' },
  { id: 'topic-2', name: 'Waves', subjectId: 'physics', level: 'SS2' },
  { id: 'maths-1', name: 'Quadratics', subjectId: 'mathematics', level: 'SS2' },
  { id: 'old-1', name: 'SS1 basics', subjectId: 'physics', level: 'SS1' },
];

const open = { canStudy: () => true, isCompleted: () => false };

describe('nextOnGraph', () => {
  it('follows prerequisite links before teaching order', () => {
    const catalog = makeCatalog({
      a: {},
      b: {},
      c: { prerequisites: ['a'] },
    }, TOPICS);
    expect(nextOnGraph(catalog, 'a', open)?.conceptId).toBe('c');
  });

  it('crosses into another subject when the graph links there', () => {
    const catalog = makeCatalog({
      q: { topic: 'maths-1', subject: 'mathematics' },
      p: { prerequisites: ['q'] },
    }, TOPICS);
    expect(nextOnGraph(catalog, 'q', open)).toMatchObject({ conceptId: 'p', link: 'cross-subject', fromId: 'q' });
  });

  it('uses related-to links when no lesson builds directly on the current one', () => {
    const catalog = makeCatalog({
      a: { related: ['w'] },
      w: { topic: 'topic-2', related: ['a'] },
    }, TOPICS);
    expect(nextOnGraph(catalog, 'a', open)).toMatchObject({ conceptId: 'w', link: 'related' });
  });

  it('skips lessons whose same-class prerequisites are not yet mastered', () => {
    const catalog = makeCatalog({
      a: {},
      x: {},
      c: { prerequisites: ['a', 'x'] },
      d: {},
    }, TOPICS);
    expect(nextOnGraph(catalog, 'a', open)?.conceptId).toBe('x');
  });

  it('does not block on prerequisites from an earlier class', () => {
    const catalog = makeCatalog({
      old: { topic: 'old-1' },
      a: {},
      c: { prerequisites: ['a', 'old'] },
    }, TOPICS);
    expect(isUnlocked(catalog, 'c', () => false, new Set(['a']))).toBe(true);
  });

  it('falls back to the next topic of the same subject and class', () => {
    const catalog = makeCatalog({ a: {}, w: { topic: 'topic-2' } }, TOPICS);
    expect(nextOnGraph(catalog, 'a', open)).toMatchObject({ conceptId: 'w', link: 'curriculum' });
  });
});

describe('studyBatch', () => {
  it('groups five lessons along the graph', () => {
    const catalog = makeCatalog({ c1: {}, c2: {}, c3: {}, c4: {}, c5: {}, c6: {}, c7: {} }, TOPICS);
    expect(studyBatch(catalog, 'c1', open)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
  });

  it('skips unavailable lessons and lessons without content', () => {
    const catalog = makeCatalog({ c1: {}, c2: {}, c3: {}, c4: { hasLesson: false }, c5: {} }, TOPICS);
    const rules = { canStudy: (id: string) => id !== 'c2' && id !== 'c5', isCompleted: () => false };
    expect(studyBatch(catalog, 'c1', rules)).toEqual(['c1', 'c3']);
  });

  it('indexes outgoing prerequisite links', () => {
    const catalog = makeCatalog({ a: {}, b: { prerequisites: ['a'] }, c: { prerequisites: ['a'] } }, TOPICS);
    expect(dependentsOf(catalog.concepts, 'a')).toEqual(['b', 'c']);
  });
});

describe('findAvailableConcept', () => {
  it('prefers an unassessed concept in the same subject', () => {
    const concepts = [
      makeConcept('other-subject', { subject: 'chemistry' }),
      makeConcept('same-subject'),
      makeConcept('already-assessed'),
    ];
    expect(findAvailableConcept(concepts, ['already-assessed'], ['physics'], () => true)?.id)
      .toBe('same-subject');
  });

  it('falls back to another subject when no matching concept is available', () => {
    const concepts = [makeConcept('other-subject', { subject: 'chemistry' })];
    expect(findAvailableConcept(concepts, [], ['physics'], () => true)?.id).toBe('other-subject');
  });
});

describe('class-aware home helpers', () => {
  const { classProgress, firstLessonForClass } = require('../src/lib/learningPath');
  const topics = [
    { id: 't1', name: 'T1', subjectId: 'physics', level: 'SS1' },
    { id: 't2', name: 'T2', subjectId: 'physics', level: 'SS2' },
    { id: 't3', name: 'T3', subjectId: 'chemistry', level: 'SS2' },
  ];
  const mk = (id: string, topicId: string, subjectId: string, prerequisiteIds: string[] = []) =>
    ({ id, title: id, topicIds: [topicId], subjectIds: [subjectId], prerequisiteIds, relatedConceptIds: [] });
  const concepts = [mk('a', 't1', 'physics'), mk('b', 't2', 'physics', ['a']), mk('c', 't2', 'physics', ['b']), mk('d', 't3', 'chemistry')];
  const byTopic: Record<string, string[]> = { t1: ['a'], t2: ['b', 'c'], t3: ['d'] };
  const catalog = {
    concepts, topics,
    getConcept: (id: string) => concepts.find((c) => c.id === id),
    getTopicConceptIds: (id: string) => byTopic[id] ?? [],
  };

  it('recommends the first open lesson in the student class, skipping earlier classes', () => {
    const done = new Set<string>();
    const rules = { isCompleted: (id: string) => done.has(id), canStudy: (id: string) => !done.has(id) };
    expect(firstLessonForClass(catalog, ['physics'], 'SS2', rules)).toBe('b');
    done.add('b');
    expect(firstLessonForClass(catalog, ['physics'], 'SS2', rules)).toBe('c');
    done.add('c');
    expect(firstLessonForClass(catalog, ['physics', 'chemistry'], 'SS2', rules)).toBe('d');
  });

  it('counts mastered lessons per subject and class', () => {
    expect(classProgress(catalog, 'physics', 'SS2', (id: string) => id === 'b')).toEqual({ done: 1, total: 2 });
  });
});
