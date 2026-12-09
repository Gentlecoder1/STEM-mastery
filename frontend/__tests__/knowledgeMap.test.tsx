import { Modal, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { CatalogProvider } from '../src/catalogContext';
import { OfflineProvider } from '../src/offlineContext';
import KnowledgeMapScreen from '../src/screens/KnowledgeMapScreen';
import {
  buildLearningPathSteps,
  computeFocusCanvasLayout,
  extractNeighborhood,
  type ProgressLookup,
} from '../src/lib/knowledgeMapLayout';
import * as catalogApi from '../src/lib/catalogApi';
import type { RootScreenProps } from '../src/navigation/types';
import type { KnowledgeMapNode, KnowledgeMapResponse } from '../src/types/catalog';

function makeNode(id: string, name: string, overrides: Partial<KnowledgeMapNode> = {}): KnowledgeMapNode {
  return {
    id,
    name,
    type: 'concept',
    subjectIds: ['math'],
    topicIds: ['topic-algebra'],
    conceptOrder: 1,
    contentPreview: `Preview for ${name}`,
    hasLesson: true,
    hasAssessment: true,
    prerequisiteCount: null,
    dependentCount: null,
    ...overrides,
  };
}

const emptyReading = (conceptId: string) => ({
  conceptId,
  lessonId: null,
  progressPercent: 0,
  lastSection: null,
  lessonCompleted: false,
  quizPending: false,
  completedOffline: false,
  startedAt: null,
  lastOpenedAt: null,
  updatedAt: null,
});

const defaultLookup: ProgressLookup = {
  completedIds: new Set(['c-pre2']),
  conceptMastery: {},
  getReading: (id) =>
    id === 'c-focus'
      ? { ...emptyReading(id), progressPercent: 45 }
      : emptyReading(id),
};

const sampleConceptMap: KnowledgeMapResponse = {
  mode: 'concept',
  focusId: 'c-focus',
  subjectId: 'math',
  topicId: 'topic-algebra',
  mappingStatus: 'ready',
  mappingMessage: null,
  depth: 2,
  truncated: false,
  nodes: [
    makeNode('c-pre2', 'Arithmetic Foundations'),
    makeNode('c-pre1', 'Variables & Expressions'),
    makeNode('c-focus', 'Linear Equations'),
    makeNode('c-unlock1', 'Systems of Equations'),
    makeNode('c-unlock2', 'Matrix Elimination'),
    makeNode('c-rel1', 'Graphing Lines'),
    makeNode('c-rel2', 'Slope Intercept'),
  ],
  edges: [
    { source: 'c-pre2', target: 'c-pre1', type: 'PREREQUISITE_OF' },
    { source: 'c-pre1', target: 'c-focus', type: 'PREREQUISITE_OF' },
    { source: 'c-focus', target: 'c-unlock1', type: 'PREREQUISITE_OF' },
    { source: 'c-unlock1', target: 'c-unlock2', type: 'PREREQUISITE_OF' },
    { source: 'c-focus', target: 'c-rel1', type: 'RELATED_TO' },
    { source: 'c-rel2', target: 'c-focus', type: 'RELATED_TO' },
  ],
};

describe('knowledgeMapLayout', () => {
  it('partitions hop-1, hop-2 prerequisites, unlocks, and related nodes', () => {
    const buckets = extractNeighborhood(sampleConceptMap, 'c-focus');
    expect(buckets.focus?.id).toBe('c-focus');
    expect(buckets.prereqHop1.map((n) => n.id)).toEqual(['c-pre1']);
    expect(buckets.prereqHop2.map((n) => n.id)).toEqual(['c-pre2']);
    expect(buckets.unlockHop1.map((n) => n.id)).toEqual(['c-unlock1']);
    expect(buckets.unlockHop2.map((n) => n.id)).toEqual(['c-unlock2']);
    expect(buckets.related.map((n) => n.id)).toEqual(['c-rel1', 'c-rel2']);
  });

  it('orders vertical learning path steps and derives progress states', () => {
    const steps = buildLearningPathSteps(sampleConceptMap, 'c-focus', defaultLookup);
    expect(steps.map((s) => `${s.role}:${s.hop}:${s.node.id}:${s.progress.state}`)).toEqual([
      'prerequisite:-2:c-pre2:mastered',
      'prerequisite:-1:c-pre1:not_started',
      'focus:0:c-focus:in_progress',
      'unlock:1:c-unlock1:locked',
      'unlock:2:c-unlock2:locked',
    ]);
  });

  it('computes layered positions, arrowheads for prerequisites, and dashed lines without arrows for related', () => {
    const layout = computeFocusCanvasLayout(
      sampleConceptMap,
      'c-focus',
      360,
      'both',
      2,
      defaultLookup,
    );

    const byId = new Map(layout.nodes.map((n) => [n.id, n]));
    expect(byId.get('c-pre2')!.y).toBeLessThan(byId.get('c-pre1')!.y);
    expect(byId.get('c-pre1')!.y).toBeLessThan(byId.get('c-focus')!.y);
    expect(byId.get('c-focus')!.y).toBeLessThan(byId.get('c-unlock1')!.y);
    expect(byId.get('c-unlock1')!.y).toBeLessThan(byId.get('c-unlock2')!.y);

    // Every interactive node meets >= 44px touch target
    for (const node of layout.nodes) {
      expect(node.width).toBeGreaterThanOrEqual(44);
      expect(node.height).toBeGreaterThanOrEqual(44);
    }

    const prereqEdges = layout.edges.filter((e) => e.type === 'PREREQUISITE_OF');
    const relatedEdges = layout.edges.filter((e) => e.type === 'RELATED_TO');
    expect(prereqEdges.length).toBe(4);
    expect(prereqEdges.every((e) => Boolean(e.arrowPoints))).toBe(true);
    expect(relatedEdges.length).toBe(2);
    expect(relatedEdges.every((e) => !e.arrowPoints)).toBe(true);
  });

  it('caps large neighbor rows into an overflow node and respects relation filters', () => {
    const crowdedMap: KnowledgeMapResponse = {
      ...sampleConceptMap,
      nodes: [
        makeNode('c-focus', 'Linear Equations'),
        ...Array.from({ length: 6 }, (_, i) => makeNode(`p-${i}`, `Prereq ${i}`)),
        ...Array.from({ length: 5 }, (_, i) => makeNode(`r-${i}`, `Related ${i}`)),
      ],
      edges: [
        ...Array.from({ length: 6 }, (_, i) => ({
          source: `p-${i}`,
          target: 'c-focus',
          type: 'PREREQUISITE_OF' as const,
        })),
        ...Array.from({ length: 5 }, (_, i) => ({
          source: 'c-focus',
          target: `r-${i}`,
          type: 'RELATED_TO' as const,
        })),
      ],
    };

    const layoutBoth = computeFocusCanvasLayout(crowdedMap, 'c-focus', 360, 'both', 1, defaultLookup);
    const prereqOverflow = layoutBoth.nodes.find(
      (n) => n.kind === 'overflow' && n.overflowGroup === 'prereq',
    );
    expect(prereqOverflow?.overflowCount).toBe(3);

    const layoutPrereqOnly = computeFocusCanvasLayout(
      crowdedMap,
      'c-focus',
      360,
      'prerequisites',
      1,
      defaultLookup,
    );
    expect(layoutPrereqOnly.nodes.some((n) => n.role === 'related')).toBe(false);
  });
});

describe('KnowledgeMapScreen integration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders focus+context view, supports depth toggle, Path/List tabs, overflow sheet, and breadcrumbs', async () => {
    const rootResponse: KnowledgeMapResponse = {
      mode: 'overview',
      focusId: null,
      subjectId: null,
      topicId: null,
      mappingStatus: 'ready',
      mappingMessage: null,
      depth: 1,
      truncated: false,
      nodes: [makeNode('c-focus', 'Linear Equations'), makeNode('c-unlock1', 'Systems of Equations')],
      edges: [],
    };
    const crowdedFocus: KnowledgeMapResponse = {
      ...sampleConceptMap,
      nodes: [
        ...sampleConceptMap.nodes,
        makeNode('c-p2', 'Fractions'),
        makeNode('c-p3', 'Decimals'),
        makeNode('c-p4', 'Exponents'),
        makeNode('c-p5', 'Order of Operations'),
      ],
      edges: [
        ...sampleConceptMap.edges,
        { source: 'c-p2', target: 'c-focus', type: 'PREREQUISITE_OF' },
        { source: 'c-p3', target: 'c-focus', type: 'PREREQUISITE_OF' },
        { source: 'c-p4', target: 'c-focus', type: 'PREREQUISITE_OF' },
        { source: 'c-p5', target: 'c-focus', type: 'PREREQUISITE_OF' },
      ],
    };
    const nextConceptMap: KnowledgeMapResponse = {
      mode: 'concept',
      focusId: 'c-unlock1',
      subjectId: 'math',
      topicId: 'topic-algebra',
      mappingStatus: 'ready',
      mappingMessage: null,
      depth: 1,
      truncated: false,
      nodes: [makeNode('c-focus', 'Linear Equations'), makeNode('c-unlock1', 'Systems of Equations')],
      edges: [{ source: 'c-focus', target: 'c-unlock1', type: 'PREREQUISITE_OF' }],
    };

    jest.spyOn(catalogApi, 'fetchKnowledgeMapRoot').mockResolvedValue(rootResponse);
    const conceptSpy = jest
      .spyOn(catalogApi, 'fetchConceptKnowledgeMap')
      .mockImplementation(async (id) =>
        id === 'c-unlock1' ? nextConceptMap : crowdedFocus,
      );

    const navigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    } as unknown as RootScreenProps<'KnowledgeMap'>['navigation'];
    const route = {
      key: 'km-1',
      name: 'KnowledgeMap',
      params: { conceptId: 'c-focus', topicId: 'topic-algebra' },
    } as RootScreenProps<'KnowledgeMap'>['route'];

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CatalogProvider>
          <OfflineProvider>
            <KnowledgeMapScreen navigation={navigation} route={route} />
          </OfflineProvider>
        </CatalogProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    // Focus card & overflow pill present
    expect(renderer.root.findByProps({ testID: 'graph-focus-node-c-focus' })).toBeTruthy();
    const overflowBtn = renderer.root.findByProps({ testID: 'graph-overflow-prereq' });
    expect(overflowBtn).toBeTruthy();

    // Tap "+2 more" overflow node -> opens BottomSheetDrawer
    act(() => {
      overflowBtn.props.onPress();
    });
    const openOverflowModal = renderer.root
      .findAllByType(Modal)
      .find((m) => m.props.visible === true);
    expect(openOverflowModal).toBeTruthy();

    // Close overflow drawer
    act(() => {
      const closePressable = openOverflowModal!
        .findAllByProps({ accessibilityLabel: 'Close' })
        .find((node) => typeof node.props.onPress === 'function');
      closePressable!.props.onPress();
    });
    expect(
      renderer.root.findAllByType(Modal).some((m) => m.props.visible === true),
    ).toBe(false);

    // Long-press a neighbor node -> opens Preview BottomSheetDrawer
    act(() => {
      renderer.root.findByProps({ testID: 'graph-node-prereq-c-pre1' }).props.onLongPress();
    });
    const openPreviewModal = renderer.root
      .findAllByType(Modal)
      .find((m) => m.props.visible === true);
    expect(openPreviewModal).toBeTruthy();
    act(() => {
      const closePreview = openPreviewModal!
        .findAllByProps({ accessibilityLabel: 'Close' })
        .find((node) => typeof node.props.onPress === 'function');
      closePreview!.props.onPress();
    });

    // Toggle depth from 1 hop -> 2 hops
    await act(async () => {
      renderer.root
        .findByProps({ accessibilityLabel: 'Showing 1 level. Tap to switch.' })
        .props.onPress();
      await Promise.resolve();
    });
    expect(conceptSpy).toHaveBeenCalledWith(
      'c-focus',
      expect.objectContaining({ depth: 2 }),
    );

    // Tap unlock node to re-center on Systems of Equations and push breadcrumb
    await act(async () => {
      renderer.root.findByProps({ testID: 'graph-node-unlock-c-unlock1' }).props.onPress();
      await Promise.resolve();
    });
    expect(renderer.root.findByProps({ testID: 'graph-focus-node-c-unlock1' })).toBeTruthy();
    const crumb = renderer.root.findByProps({ accessibilityLabel: 'Return to Linear Equations' });
    expect(crumb).toBeTruthy();

    // Switch to Path view and List view
    const tabs = renderer.root
      .findAllByProps({ accessibilityRole: 'tab' })
      .filter((node) => typeof node.props.onPress === 'function');

    act(() => {
      tabs.find((t) => t.findByType(Text).props.children === 'Path')!.props.onPress();
    });
    expect(
      renderer.root.findAllByType(Text).some((t) => t.props.children === 'What to learn before & after'),
    ).toBe(true);

    act(() => {
      tabs.find((t) => t.findByType(Text).props.children === 'List')!.props.onPress();
    });
    expect(
      renderer.root.findAllByType(Text).some((t) => t.props.children === 'Unlocks next'),
    ).toBe(true);

    act(() => renderer.unmount());
  });
});
