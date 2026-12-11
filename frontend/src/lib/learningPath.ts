import { topicLevel, type CatalogTopic, type Concept, type CurriculumLevel } from '../types/catalog';

/** A study session covers this many lessons, then one combined assessment on all of them. */
export const MAX_CONCEPTS_PER_SESSION = 5;

type PathCatalog = {
  getConcept: (id: string) => Concept | undefined;
  getTopicConceptIds: (topicId: string) => string[];
};

/** The full catalog, needed to walk the prerequisite graph across topics, subjects and classes. */
export type GraphCatalog = PathCatalog & {
  concepts: readonly Concept[];
  topics: readonly CatalogTopic[];
};

export type PathRules = {
  /** The lesson is not yet mastered and can be opened now (online, or downloaded). */
  canStudy: (id: string) => boolean;
  /** The lesson has already been mastered. */
  isCompleted: (id: string) => boolean;
};

/** How the next lesson is connected to the one just studied. */
export type StepLink =
  | 'same-topic'
  | 'same-subject'
  | 'cross-subject'
  | 'next-class'
  | 'related'
  | 'curriculum';

export type NextStep = {
  conceptId: string;
  topicId?: string;
  link: StepLink;
  /** The lesson it was reached from, through a prerequisite or related-to link. */
  fromId?: string;
};

const LEVEL_RANK: Record<CurriculumLevel, number> = { SS1: 1, SS2: 2, SS3: 3 };

const dependentsCache = new WeakMap<readonly Concept[], Map<string, string[]>>();

/** Lessons that list `id` as something to learn first, i.e. the outgoing PREREQUISITE_OF links. */
export function dependentsOf(concepts: readonly Concept[], id: string): string[] {
  let index = dependentsCache.get(concepts);
  if (!index) {
    index = new Map();
    for (const concept of concepts) {
      for (const prerequisiteId of concept.prerequisiteIds) {
        const list = index.get(prerequisiteId) ?? [];
        list.push(concept.id);
        index.set(prerequisiteId, list);
      }
    }
    dependentsCache.set(concepts, index);
  }
  return index.get(id) ?? [];
}

export function conceptTopic(catalog: GraphCatalog, id: string): CatalogTopic | undefined {
  const topicId = catalog.getConcept(id)?.topicIds[0];
  return catalog.topics.find((topic) => topic.id === topicId);
}

export function conceptLevel(catalog: GraphCatalog, id: string): CurriculumLevel {
  const topic = conceptTopic(catalog, id);
  return topic ? topicLevel(topic) : 'SS1';
}

/**
 * A lesson is unlocked when every prerequisite from the same or a later class is mastered
 * (or already in this session). Prerequisites from an earlier class are assumed known, so an
 * SS2 student is not sent back through all of SS1 before every lesson.
 */
export function isUnlocked(
  catalog: GraphCatalog,
  id: string,
  isCompleted: (id: string) => boolean,
  inSession: ReadonlySet<string> = new Set(),
): boolean {
  const concept = catalog.getConcept(id);
  if (!concept) return false;
  const level = LEVEL_RANK[conceptLevel(catalog, id)];
  return concept.prerequisiteIds.every(
    (prerequisiteId) =>
      isCompleted(prerequisiteId)
      || inSession.has(prerequisiteId)
      || !catalog.getConcept(prerequisiteId)
      || LEVEL_RANK[conceptLevel(catalog, prerequisiteId)] < level,
  );
}

function classify(catalog: GraphCatalog, fromId: string, toId: string): StepLink {
  const from = catalog.getConcept(fromId);
  const to = catalog.getConcept(toId);
  if (!from || !to) return 'curriculum';
  if (from.topicIds[0] === to.topicIds[0]) return 'same-topic';
  const sameSubject = from.subjectIds[0] === to.subjectIds[0];
  if (LEVEL_RANK[conceptLevel(catalog, toId)] > LEVEL_RANK[conceptLevel(catalog, fromId)]) {
    return 'next-class';
  }
  return sameSubject ? 'same-subject' : 'cross-subject';
}

const LINK_PRIORITY: Record<StepLink, number> = {
  'same-topic': 0,
  'same-subject': 1,
  'cross-subject': 2,
  'next-class': 3,
  related: 4,
  curriculum: 5,
};

/**
 * The next lesson after `fromId`, walking the knowledge graph node to node.
 *
 * 1. Lessons that build directly on `fromId` (its outgoing PREREQUISITE_OF links) and are
 *    unlocked, preferring the same topic, then the same subject and class, then a linked lesson
 *    in another subject, then the next class.
 * 2. Otherwise a lesson joined to `fromId` by a RELATED_TO link (a shared idea, often in
 *    another subject), when it is unlocked.
 * 3. Otherwise the next unlocked lesson in the topic's teaching order.
 * 4. Otherwise the first unlocked lesson of the next topic in the same subject and class.
 */
export function nextOnGraph(
  catalog: GraphCatalog,
  fromId: string,
  rules: PathRules,
  inSession: ReadonlySet<string> = new Set(),
): NextStep | undefined {
  const usable = (id: string) =>
    id !== fromId
    && !inSession.has(id)
    && rules.canStudy(id)
    && Boolean(catalog.getConcept(id)?.hasLesson)
    && isUnlocked(catalog, id, rules.isCompleted, new Set([...inSession, fromId]));

  const topicOrder = (id: string) => {
    const topic = conceptTopic(catalog, id);
    const topicIndex = topic ? catalog.topics.indexOf(topic) : Number.MAX_SAFE_INTEGER;
    const position = topic ? catalog.getTopicConceptIds(topic.id).indexOf(id) : 0;
    return topicIndex * 1000 + position;
  };

  const linked = dependentsOf(catalog.concepts, fromId)
    .filter(usable)
    .map((id) => ({ id, link: classify(catalog, fromId, id) }))
    .sort((a, b) => LINK_PRIORITY[a.link] - LINK_PRIORITY[b.link] || topicOrder(a.id) - topicOrder(b.id));
  if (linked[0]) {
    return {
      conceptId: linked[0].id,
      topicId: catalog.getConcept(linked[0].id)?.topicIds[0],
      link: linked[0].link,
      fromId,
    };
  }

  const related = (catalog.getConcept(fromId)?.relatedConceptIds ?? [])
    .filter(usable)
    .sort((a, b) => topicOrder(a) - topicOrder(b));
  if (related[0]) {
    return {
      conceptId: related[0],
      topicId: catalog.getConcept(related[0])?.topicIds[0],
      link: 'related',
      fromId,
    };
  }

  const topic = conceptTopic(catalog, fromId);
  if (!topic) return undefined;
  const order = catalog.getTopicConceptIds(topic.id);
  const following = order.slice(order.indexOf(fromId) + 1).find(usable);
  if (following) return { conceptId: following, topicId: topic.id, link: 'same-topic' };

  const sameShelf = catalog.topics.filter(
    (item) => item.subjectId === topic.subjectId && topicLevel(item) === topicLevel(topic),
  );
  for (const nextTopic of sameShelf.slice(sameShelf.indexOf(topic) + 1)) {
    const conceptId = catalog.getTopicConceptIds(nextTopic.id).find(usable);
    if (conceptId) return { conceptId, topicId: nextTopic.id, link: 'curriculum' };
  }
  return undefined;
}

/** The lessons for one session: the chosen lesson, then the next ones along the graph. */
export function studyBatch(
  catalog: GraphCatalog,
  conceptId: string,
  rules: PathRules,
  size: number = MAX_CONCEPTS_PER_SESSION,
): string[] {
  const batch = [conceptId];
  while (batch.length < size) {
    const step = nextOnGraph(catalog, batch[batch.length - 1], rules, new Set(batch));
    if (!step) break;
    batch.push(step.conceptId);
  }
  return batch;
}

export function findAvailableConcept(
  concepts: readonly Concept[],
  excludedIds: readonly string[],
  preferredSubjectIds: readonly string[],
  canStudy: (id: string) => boolean,
): Concept | undefined {
  const excluded = new Set(excludedIds);
  const available = concepts.filter(
    (concept) => !excluded.has(concept.id) && canStudy(concept.id),
  );
  return available.find((concept) =>
    concept.subjectIds.some((subjectId) => preferredSubjectIds.includes(subjectId)),
  ) ?? available[0];
}

export function nextTopicLesson(
  catalog: PathCatalog,
  topics: readonly CatalogTopic[],
  topicId: string | undefined,
  canStudy: (id: string) => boolean,
): { conceptId: string; topicId: string } | undefined {
  const current = topics.find((topic) => topic.id === topicId);
  if (!current) return undefined;
  const sameSubject = topics.filter((topic) => topic.subjectId === current.subjectId);
  for (const topic of sameSubject.slice(sameSubject.indexOf(current) + 1)) {
    const conceptId = catalog.getTopicConceptIds(topic.id)
      .find((id) => canStudy(id));
    if (conceptId) return { conceptId, topicId: topic.id };
  }
  return undefined;
}

/** Lessons of one subject in one class, in curriculum (topic) order. */
export function classLessonIds(catalog: GraphCatalog, subjectId: string, level: CurriculumLevel): string[] {
  return catalog.topics
    .filter((topic) => topic.subjectId === subjectId && topicLevel(topic) === level)
    .flatMap((topic) => catalog.getTopicConceptIds(topic.id));
}

/** How many lessons of a subject the student has mastered in their class. */
export function classProgress(
  catalog: GraphCatalog,
  subjectId: string,
  level: CurriculumLevel,
  isCompleted: (id: string) => boolean,
): { done: number; total: number } {
  const ids = classLessonIds(catalog, subjectId, level);
  return { done: ids.filter(isCompleted).length, total: ids.length };
}

/** The first lesson in the student's class that is not yet mastered and is unlocked. */
export function firstLessonForClass(
  catalog: GraphCatalog,
  subjectIds: readonly string[],
  level: CurriculumLevel,
  rules: PathRules,
): string | undefined {
  for (const subjectId of subjectIds) {
    const id = classLessonIds(catalog, subjectId, level).find(
      (lessonId) => rules.canStudy(lessonId) && isUnlocked(catalog, lessonId, rules.isCompleted),
    );
    if (id) return id;
  }
  return undefined;
}
