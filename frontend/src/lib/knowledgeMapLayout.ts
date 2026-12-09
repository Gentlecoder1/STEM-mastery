import type { ReadingProgress } from './offlineStore';
import {
  QUIZ_PASS_RATIO,
  type KnowledgeMapEdge,
  type KnowledgeMapNode,
  type KnowledgeMapResponse,
} from '../types/catalog';

export type RelationFilter = 'both' | 'prerequisites' | 'related';
export type FocusViewMode = 'focus' | 'path' | 'list';
export type NodeProgressState =
  | 'mastered'
  | 'in_progress'
  | 'not_started'
  | 'locked'
  | 'ontology_only';

export type NodeProgressSummary = {
  state: NodeProgressState;
  percent: number;
  unmetPrereqCount: number;
};

export type NeighborhoodBuckets = {
  focus: KnowledgeMapNode | undefined;
  prereqHop1: KnowledgeMapNode[];
  prereqHop2: KnowledgeMapNode[];
  unlockHop1: KnowledgeMapNode[];
  unlockHop2: KnowledgeMapNode[];
  related: KnowledgeMapNode[];
};

export type PathStep = {
  node: KnowledgeMapNode;
  role: 'prerequisite' | 'focus' | 'unlock';
  hop: number;
  progress: NodeProgressSummary;
};

export type OverflowGroup = 'prereq' | 'unlock' | 'related';

export type PositionedNode = {
  kind: 'node' | 'overflow';
  id: string;
  node?: KnowledgeMapNode;
  role: 'prereq' | 'focus' | 'unlock' | 'related';
  hop: number;
  x: number;
  y: number;
  width: number;
  height: number;
  overflowCount?: number;
  overflowGroup?: OverflowGroup;
  overflowNodes?: KnowledgeMapNode[];
  progress?: NodeProgressSummary;
};

export type LayoutEdge = {
  id: string;
  sourceId: string;
  targetId: string;
  type: 'PREREQUISITE_OF' | 'RELATED_TO';
  d: string;
  arrowPoints?: string;
};

export type FocusCanvasLayout = {
  width: number;
  height: number;
  nodes: PositionedNode[];
  edges: LayoutEdge[];
};

const MAX_PER_DIRECT_ROW = 4;
const MAX_PER_HOP2_ROW = 4;
const MAX_VISIBLE_RELATED = 4;
const MASTERY_PASS_PERCENT = Math.round(QUIZ_PASS_RATIO * 100);

function uniqueById(nodes: Array<KnowledgeMapNode | undefined>): KnowledgeMapNode[] {
  const seen = new Map<string, KnowledgeMapNode>();
  for (const node of nodes) {
    if (node && !seen.has(node.id)) {
      seen.set(node.id, node);
    }
  }
  return [...seen.values()];
}

/** Partition a KnowledgeMapResponse into hop-1/hop-2 prerequisites, unlocks, and related nodes. */
export function extractNeighborhood(
  map: KnowledgeMapResponse | null | undefined,
  focusId: string | null | undefined,
): NeighborhoodBuckets {
  if (!map || !focusId) {
    return {
      focus: undefined,
      prereqHop1: [],
      prereqHop2: [],
      unlockHop1: [],
      unlockHop2: [],
      related: [],
    };
  }

  const nodeById = new Map(map.nodes.map((node) => [node.id, node]));
  const focus = nodeById.get(focusId);

  const prereqHop1 = uniqueById(
    map.edges
      .filter((edge) => edge.type === 'PREREQUISITE_OF' && edge.target === focusId)
      .map((edge) => nodeById.get(edge.source)),
  ).filter((node) => node.id !== focusId);

  const unlockHop1 = uniqueById(
    map.edges
      .filter((edge) => edge.type === 'PREREQUISITE_OF' && edge.source === focusId)
      .map((edge) => nodeById.get(edge.target)),
  ).filter((node) => node.id !== focusId);

  const hop1PrereqIds = new Set(prereqHop1.map((n) => n.id));
  const hop1UnlockIds = new Set(unlockHop1.map((n) => n.id));
  const assigned = new Set<string>([focusId, ...hop1PrereqIds, ...hop1UnlockIds]);

  const prereqHop2 = uniqueById(
    map.edges
      .filter(
        (edge) =>
          edge.type === 'PREREQUISITE_OF'
          && hop1PrereqIds.has(edge.target)
          && !assigned.has(edge.source),
      )
      .map((edge) => nodeById.get(edge.source)),
  );
  prereqHop2.forEach((n) => assigned.add(n.id));

  const unlockHop2 = uniqueById(
    map.edges
      .filter(
        (edge) =>
          edge.type === 'PREREQUISITE_OF'
          && hop1UnlockIds.has(edge.source)
          && !assigned.has(edge.target),
      )
      .map((edge) => nodeById.get(edge.target)),
  );
  unlockHop2.forEach((n) => assigned.add(n.id));

  const related = uniqueById(
    map.edges
      .filter(
        (edge) =>
          edge.type === 'RELATED_TO'
          && (edge.source === focusId || edge.target === focusId),
      )
      .map((edge) => nodeById.get(edge.source === focusId ? edge.target : edge.source)),
  ).filter((node) => node.id !== focusId);

  return { focus, prereqHop1, prereqHop2, unlockHop1, unlockHop2, related };
}

/** Build a lookup from each node id to its incoming prerequisite node ids in the map. */
export function buildPrereqIndex(
  edges: readonly KnowledgeMapEdge[],
): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.type !== 'PREREQUISITE_OF') continue;
    const list = index.get(edge.target);
    if (list) {
      if (!list.includes(edge.source)) list.push(edge.source);
    } else {
      index.set(edge.target, [edge.source]);
    }
  }
  return index;
}

export type ProgressLookup = {
  completedIds: ReadonlySet<string>;
  conceptMastery: Readonly<Record<string, number>>;
  getReading: (conceptId: string) => ReadingProgress;
};

function isMastered(id: string, lookup: ProgressLookup): boolean {
  return lookup.completedIds.has(id) || (lookup.conceptMastery[id] ?? 0) >= MASTERY_PASS_PERCENT;
}

/** Derive visual mastery/lock state for a KnowledgeMapNode. */
export function getNodeProgress(
  node: KnowledgeMapNode,
  lookup: ProgressLookup,
  prereqIndex: ReadonlyMap<string, string[]>,
  nodeById: ReadonlyMap<string, KnowledgeMapNode>,
): NodeProgressSummary {
  if (node.type === 'ontology_only') {
    return { state: 'ontology_only', percent: 0, unmetPrereqCount: 0 };
  }

  const directMastery = lookup.conceptMastery[node.id] ?? 0;
  const completed = lookup.completedIds.has(node.id);
  const reading = lookup.getReading(node.id);
  const prereqs = prereqIndex.get(node.id) ?? [];
  const unmetPrereqCount = prereqs.filter((prereqId) => {
    const prereqNode = nodeById.get(prereqId);
    if (prereqNode && prereqNode.type === 'ontology_only') return false;
    return !isMastered(prereqId, lookup);
  }).length;

  if (completed || directMastery >= MASTERY_PASS_PERCENT) {
    const percent = Math.min(100, Math.max(completed ? 100 : 0, Math.round(directMastery)));
    return { state: 'mastered', percent, unmetPrereqCount };
  }

  if (reading.lessonCompleted || reading.progressPercent > 0) {
    const percent = reading.lessonCompleted
      ? 80
      : Math.min(95, Math.max(10, Math.round(reading.progressPercent)));
    return { state: 'in_progress', percent, unmetPrereqCount };
  }

  if (unmetPrereqCount > 0) {
    return { state: 'locked', percent: 0, unmetPrereqCount };
  }

  return { state: 'not_started', percent: 0, unmetPrereqCount: 0 };
}

/** Build an ordered vertical learning path ("what do I need before X?"). */
export function buildLearningPathSteps(
  map: KnowledgeMapResponse | null | undefined,
  focusId: string | null | undefined,
  lookup: ProgressLookup,
): PathStep[] {
  const buckets = extractNeighborhood(map, focusId);
  if (!map || !buckets.focus) return [];

  const nodeById = new Map(map.nodes.map((n) => [n.id, n]));
  const prereqIndex = buildPrereqIndex(map.edges);
  const steps: PathStep[] = [];

  for (const node of buckets.prereqHop2) {
    steps.push({
      node,
      role: 'prerequisite',
      hop: -2,
      progress: getNodeProgress(node, lookup, prereqIndex, nodeById),
    });
  }
  for (const node of buckets.prereqHop1) {
    steps.push({
      node,
      role: 'prerequisite',
      hop: -1,
      progress: getNodeProgress(node, lookup, prereqIndex, nodeById),
    });
  }
  steps.push({
    node: buckets.focus,
    role: 'focus',
    hop: 0,
    progress: getNodeProgress(buckets.focus, lookup, prereqIndex, nodeById),
  });
  for (const node of buckets.unlockHop1) {
    steps.push({
      node,
      role: 'unlock',
      hop: 1,
      progress: getNodeProgress(node, lookup, prereqIndex, nodeById),
    });
  }
  for (const node of buckets.unlockHop2) {
    steps.push({
      node,
      role: 'unlock',
      hop: 2,
      progress: getNodeProgress(node, lookup, prereqIndex, nodeById),
    });
  }
  return steps;
}

type RowItem =
  | { kind: 'node'; node: KnowledgeMapNode }
  | { kind: 'overflow'; overflowCount: number; overflowNodes: KnowledgeMapNode[] };

function capRowItems(nodes: KnowledgeMapNode[], maxVisible: number): RowItem[] {
  if (nodes.length <= maxVisible) {
    return nodes.map((node) => ({ kind: 'node', node }));
  }
  const keepCount = Math.max(1, maxVisible - 1);
  const visible = nodes.slice(0, keepCount);
  const hidden = nodes.slice(keepCount);
  return [
    ...visible.map((node) => ({ kind: 'node' as const, node })),
    { kind: 'overflow' as const, overflowCount: hidden.length, overflowNodes: hidden },
  ];
}

function layoutHorizontalRow(
  items: RowItem[],
  y: number,
  canvasWidth: number,
  height: number,
  role: 'prereq' | 'unlock' | 'related',
  hop: number,
  overflowGroup: OverflowGroup,
  progressById: ReadonlyMap<string, NodeProgressSummary>,
): PositionedNode[] {
  if (items.length === 0) return [];
  const paddingX = 8;
  const gap = 8;
  const usableWidth = Math.max(200, canvasWidth - paddingX * 2);
  const maxItemWidth = items.length === 1 ? 184 : items.length === 2 ? 148 : 112;
  const itemWidth = Math.min(
    maxItemWidth,
    Math.floor((usableWidth - gap * (items.length - 1)) / items.length),
  );
  const totalWidth = itemWidth * items.length + gap * (items.length - 1);
  const startX = Math.round((canvasWidth - totalWidth) / 2);

  return items.map((item, idx) => {
    const x = startX + idx * (itemWidth + gap);
    if (item.kind === 'overflow') {
      return {
        kind: 'overflow',
        id: `overflow:${overflowGroup}:${hop}`,
        role,
        hop,
        x,
        y,
        width: itemWidth,
        height,
        overflowCount: item.overflowCount,
        overflowGroup,
        overflowNodes: item.overflowNodes,
      };
    }
    return {
      kind: 'node',
      id: item.node.id,
      node: item.node,
      role,
      hop,
      x,
      y,
      width: itemWidth,
      height,
      progress: progressById.get(item.node.id),
    };
  });
}

function makeVerticalArrowPath(
  source: PositionedNode,
  target: PositionedNode,
  edgeType: 'PREREQUISITE_OF' | 'RELATED_TO',
): LayoutEdge {
  const x1 = source.x + source.width / 2;
  const y1 = source.y + source.height;
  const x2 = target.x + target.width / 2;
  const y2Raw = target.y;
  const arrowHeight = 6;
  const arrowHalf = 4.5;
  const y2 = edgeType === 'PREREQUISITE_OF' ? y2Raw - arrowHeight + 1 : y2Raw;
  const midY = (y1 + y2) / 2;
  const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  const tipY = y2Raw;
  const baseY = tipY - arrowHeight;
  const arrowPoints =
    edgeType === 'PREREQUISITE_OF'
      ? `${x2.toFixed(1)},${tipY.toFixed(1)} ${(x2 - arrowHalf).toFixed(1)},${baseY.toFixed(1)} ${(x2 + arrowHalf).toFixed(1)},${baseY.toFixed(1)}`
      : undefined;

  return {
    id: `${edgeType}:${source.id}->${target.id}`,
    sourceId: source.id,
    targetId: target.id,
    type: edgeType,
    d,
    arrowPoints,
  };
}

function makeLateralDashedPath(
  focus: PositionedNode,
  satellite: PositionedNode,
): LayoutEdge {
  const focusCenterX = focus.x + focus.width / 2;
  const focusCenterY = focus.y + focus.height / 2;
  const satCenterX = satellite.x + satellite.width / 2;
  const satCenterY = satellite.y + satellite.height / 2;

  const isSideFlank = Math.abs(satCenterY - focusCenterY) < focus.height * 0.65;
  if (isSideFlank) {
    const onLeft = satCenterX < focusCenterX;
    const x1 = onLeft ? focus.x : focus.x + focus.width;
    const y1 = focusCenterY;
    const x2 = onLeft ? satellite.x + satellite.width : satellite.x;
    const y2 = satCenterY;
    const midX = (x1 + x2) / 2;
    return {
      id: `RELATED_TO:${focus.id}-${satellite.id}`,
      sourceId: focus.id,
      targetId: satellite.id,
      type: 'RELATED_TO',
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${midX.toFixed(1)} ${y1.toFixed(1)}, ${midX.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    };
  }

  const above = satCenterY < focusCenterY;
  const x1 = focusCenterX;
  const y1 = above ? focus.y : focus.y + focus.height;
  const x2 = satCenterX;
  const y2 = above ? satellite.y + satellite.height : satellite.y;
  const midY = (y1 + y2) / 2;
  return {
    id: `RELATED_TO:${focus.id}-${satellite.id}`,
    sourceId: focus.id,
    targetId: satellite.id,
    type: 'RELATED_TO',
    d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
  };
}

/**
 * Compute deterministic layered focus+context coordinates and SVG connector paths.
 * Prerequisites flow top-down into the focus card, unlocks flow down from it,
 * and related concepts sit beside (and/or in a satellite strip) with dashed lines.
 */
export function computeFocusCanvasLayout(
  map: KnowledgeMapResponse | null | undefined,
  focusId: string | null | undefined,
  canvasWidth: number,
  filter: RelationFilter,
  depth: 1 | 2,
  lookup: ProgressLookup,
): FocusCanvasLayout {
  const buckets = extractNeighborhood(map, focusId);
  if (!map || !buckets.focus || !focusId) {
    return { width: canvasWidth, height: 180, nodes: [], edges: [] };
  }

  const nodeById = new Map(map.nodes.map((node) => [node.id, node]));
  const prereqIndex = buildPrereqIndex(map.edges);
  const progressById = new Map<string, NodeProgressSummary>();
  for (const node of map.nodes) {
    progressById.set(node.id, getNodeProgress(node, lookup, prereqIndex, nodeById));
  }

  const showPrereqs = filter === 'both' || filter === 'prerequisites';
  const showRelated = filter === 'both' || filter === 'related';

  const prereqHop1Items =
    showPrereqs && buckets.prereqHop1.length > 0
      ? capRowItems(buckets.prereqHop1, MAX_PER_DIRECT_ROW)
      : [];
  const visiblePrereqHop1Ids = new Set(
    prereqHop1Items
      .filter((item): item is { kind: 'node'; node: KnowledgeMapNode } => item.kind === 'node')
      .map((item) => item.node.id),
  );
  const connectedPrereqHop2 = buckets.prereqHop2.filter((node) =>
    map.edges.some(
      (edge) =>
        edge.type === 'PREREQUISITE_OF'
        && edge.source === node.id
        && visiblePrereqHop1Ids.has(edge.target),
    ),
  );
  const prereqHop2Items =
    showPrereqs && depth >= 2 && connectedPrereqHop2.length > 0
      ? capRowItems(connectedPrereqHop2, MAX_PER_HOP2_ROW)
      : [];

  const unlockHop1Items =
    showPrereqs && buckets.unlockHop1.length > 0
      ? capRowItems(buckets.unlockHop1, MAX_PER_DIRECT_ROW)
      : [];
  const visibleUnlockHop1Ids = new Set(
    unlockHop1Items
      .filter((item): item is { kind: 'node'; node: KnowledgeMapNode } => item.kind === 'node')
      .map((item) => item.node.id),
  );
  const connectedUnlockHop2 = buckets.unlockHop2.filter((node) =>
    map.edges.some(
      (edge) =>
        edge.type === 'PREREQUISITE_OF'
        && edge.target === node.id
        && visibleUnlockHop1Ids.has(edge.source),
    ),
  );
  const unlockHop2Items =
    showPrereqs && depth >= 2 && connectedUnlockHop2.length > 0
      ? capRowItems(connectedUnlockHop2, MAX_PER_HOP2_ROW)
      : [];
  const relatedItems =
    showRelated && buckets.related.length > 0
      ? capRowItems(buckets.related, MAX_VISIBLE_RELATED)
      : [];

  const nodes: PositionedNode[] = [];
  const rowGap = 36;
  const nodeHeight = 52;
  const hop2Height = 46;
  let cursorY = 12;

  if (prereqHop2Items.length > 0) {
    nodes.push(
      ...layoutHorizontalRow(
        prereqHop2Items,
        cursorY,
        canvasWidth,
        hop2Height,
        'prereq',
        -2,
        'prereq',
        progressById,
      ),
    );
    cursorY += hop2Height + rowGap;
  }

  if (prereqHop1Items.length > 0) {
    nodes.push(
      ...layoutHorizontalRow(
        prereqHop1Items,
        cursorY,
        canvasWidth,
        nodeHeight,
        'prereq',
        -1,
        'prereq',
        progressById,
      ),
    );
    cursorY += nodeHeight + rowGap;
  }

  // Focus band: optionally place up to 2 related chips flanking the focus card on wider phones.
  const canFlank = showRelated && relatedItems.length > 0 && canvasWidth >= 332;
  const flankCount = canFlank ? Math.min(2, relatedItems.length) : 0;
  const focusHeight = 82;
  const focusWidth = canFlank
    ? Math.min(180, Math.round(canvasWidth * 0.48))
    : Math.min(232, Math.round(canvasWidth * 0.68));
  const focusX = Math.round((canvasWidth - focusWidth) / 2);
  const focusY = cursorY;

  const focusNode: PositionedNode = {
    kind: 'node',
    id: buckets.focus.id,
    node: buckets.focus,
    role: 'focus',
    hop: 0,
    x: focusX,
    y: focusY,
    width: focusWidth,
    height: focusHeight,
    progress: progressById.get(buckets.focus.id),
  };
  nodes.push(focusNode);

  const sideChipHeight = 48;
  const sideChipY = focusY + Math.round((focusHeight - sideChipHeight) / 2);
  const sideGap = 10;

  if (flankCount >= 1) {
    const leftItem = relatedItems[0];
    const leftWidth = Math.max(64, focusX - sideGap - 6);
    const leftX = Math.max(6, focusX - sideGap - leftWidth);
    nodes.push(
      leftItem.kind === 'overflow'
        ? {
            kind: 'overflow',
            id: 'overflow:related:flank-left',
            role: 'related',
            hop: 0,
            x: leftX,
            y: sideChipY,
            width: leftWidth,
            height: sideChipHeight,
            overflowCount: leftItem.overflowCount,
            overflowGroup: 'related',
            overflowNodes: leftItem.overflowNodes,
          }
        : {
            kind: 'node',
            id: leftItem.node.id,
            node: leftItem.node,
            role: 'related',
            hop: 0,
            x: leftX,
            y: sideChipY,
            width: leftWidth,
            height: sideChipHeight,
            progress: progressById.get(leftItem.node.id),
          },
    );
  }

  if (flankCount >= 2) {
    const rightItem = relatedItems[1];
    const rightX = focusX + focusWidth + sideGap;
    const rightWidth = Math.max(64, canvasWidth - rightX - 6);
    nodes.push(
      rightItem.kind === 'overflow'
        ? {
            kind: 'overflow',
            id: 'overflow:related:flank-right',
            role: 'related',
            hop: 0,
            x: rightX,
            y: sideChipY,
            width: rightWidth,
            height: sideChipHeight,
            overflowCount: rightItem.overflowCount,
            overflowGroup: 'related',
            overflowNodes: rightItem.overflowNodes,
          }
        : {
            kind: 'node',
            id: rightItem.node.id,
            node: rightItem.node,
            role: 'related',
            hop: 0,
            x: rightX,
            y: sideChipY,
            width: rightWidth,
            height: sideChipHeight,
            progress: progressById.get(rightItem.node.id),
          },
    );
  }

  cursorY += focusHeight;

  const remainingRelated = relatedItems.slice(flankCount);
  if (remainingRelated.length > 0) {
    cursorY += 24;
    const relHeight = 46;
    nodes.push(
      ...layoutHorizontalRow(
        remainingRelated,
        cursorY,
        canvasWidth,
        relHeight,
        'related',
        0,
        'related',
        progressById,
      ),
    );
    cursorY += relHeight;
  }

  if (unlockHop1Items.length > 0) {
    cursorY += rowGap;
    nodes.push(
      ...layoutHorizontalRow(
        unlockHop1Items,
        cursorY,
        canvasWidth,
        nodeHeight,
        'unlock',
        1,
        'unlock',
        progressById,
      ),
    );
    cursorY += nodeHeight;
  }

  if (unlockHop2Items.length > 0) {
    cursorY += rowGap;
    nodes.push(
      ...layoutHorizontalRow(
        unlockHop2Items,
        cursorY,
        canvasWidth,
        hop2Height,
        'unlock',
        2,
        'unlock',
        progressById,
      ),
    );
    cursorY += hop2Height;
  }

  const totalHeight = cursorY + 14;
  const placedById = new Map<string, PositionedNode>();
  for (const placed of nodes) {
    if (placed.kind === 'node') {
      placedById.set(placed.id, placed);
    }
  }

  const edges: LayoutEdge[] = [];
  const edgeKeys = new Set<string>();

  if (showPrereqs) {
    for (const edge of map.edges) {
      if (edge.type !== 'PREREQUISITE_OF') continue;
      const src = placedById.get(edge.source);
      const dst = placedById.get(edge.target);
      if (!src || !dst) continue;
      if (src.y >= dst.y) continue;
      const key = `P:${src.id}->${dst.id}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push(makeVerticalArrowPath(src, dst, 'PREREQUISITE_OF'));
    }

    // Connect overflow pills vertically to the focus card so users see they belong to that tier.
    for (const placed of nodes) {
      if (placed.kind !== 'overflow') continue;
      if (placed.overflowGroup === 'prereq') {
        edges.push(makeVerticalArrowPath(placed, focusNode, 'PREREQUISITE_OF'));
      } else if (placed.overflowGroup === 'unlock') {
        edges.push(makeVerticalArrowPath(focusNode, placed, 'PREREQUISITE_OF'));
      }
    }
  }

  if (showRelated) {
    for (const placed of nodes) {
      if (placed.role === 'related') {
        edges.push(makeLateralDashedPath(focusNode, placed));
      }
    }
  }

  return { width: canvasWidth, height: totalHeight, nodes, edges };
}
