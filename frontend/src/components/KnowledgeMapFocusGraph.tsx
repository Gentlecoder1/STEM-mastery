import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Line, Path, Polygon } from 'react-native-svg';

import BottomSheetDrawer from './BottomSheetDrawer';
import MasteryRing from './MasteryRing';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  LockIcon,
} from './icons';
import {
  buildLearningPathSteps,
  buildPrereqIndex,
  computeFocusCanvasLayout,
  extractNeighborhood,
  getNodeProgress,
  type FocusViewMode,
  type NodeProgressState,
  type NodeProgressSummary,
  type OverflowGroup,
  type PositionedNode,
  type ProgressLookup,
  type RelationFilter,
} from '../lib/knowledgeMapLayout';
import { colors, fonts, shadow } from '../theme';
import { useThemedStyles } from '../themeContext';
import type { KnowledgeMapNode, KnowledgeMapResponse } from '../types/catalog';

export type BreadcrumbItem = {
  id: string;
  name: string;
};

type KnowledgeMapFocusGraphProps = {
  conceptMap: KnowledgeMapResponse;
  activeConceptId: string;
  canvasWidth: number;
  depth: 1 | 2;
  breadcrumbs: BreadcrumbItem[];
  progressLookup: ProgressLookup;
  detailLoading: boolean;
  onChangeDepth: (depth: 1 | 2) => void;
  onSelectBreadcrumb: (index: number) => void;
  onSelectRootMap: () => void;
  onFocusConcept: (node: KnowledgeMapNode) => void;
  onOpenLesson: (conceptId: string, returnToConceptId?: string) => void;
};

function shortLabel(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

function statusLabel(progress?: NodeProgressSummary): string {
  if (!progress) return 'Ready';
  switch (progress.state) {
    case 'mastered':
      return 'Mastered';
    case 'in_progress':
      return `In progress · ${progress.percent}%`;
    case 'locked':
      return progress.unmetPrereqCount === 1
        ? '1 prerequisite left'
        : `${progress.unmetPrereqCount} prerequisites left`;
    case 'ontology_only':
      return 'Foundation concept';
    default:
      return 'Ready to learn';
  }
}

function stateAccent(state: NodeProgressState | undefined): string {
  switch (state) {
    case 'mastered':
      return colors.success;
    case 'in_progress':
      return colors.teal;
    case 'locked':
      return colors.slate;
    case 'ontology_only':
      return colors.orange;
    default:
      return colors.primary;
  }
}

export default function KnowledgeMapFocusGraph({
  conceptMap,
  activeConceptId,
  canvasWidth,
  depth,
  breadcrumbs,
  progressLookup,
  detailLoading,
  onChangeDepth,
  onSelectBreadcrumb,
  onSelectRootMap,
  onFocusConcept,
  onOpenLesson,
}: KnowledgeMapFocusGraphProps) {
  const styles = useThemedStyles(createStyles);
  const [viewMode, setViewMode] = useState<FocusViewMode>('focus');
  const [filter, setFilter] = useState<RelationFilter>('both');
  const [previewNode, setPreviewNode] = useState<KnowledgeMapNode | null>(null);
  const [overflowSheet, setOverflowSheet] = useState<{
    title: string;
    description: string;
    nodes: KnowledgeMapNode[];
  } | null>(null);

  const transitionAnim = useRef(new Animated.Value(1)).current;
  const lastFocusTap = useRef(0);

  useEffect(() => {
    transitionAnim.setValue(0.86);
    Animated.timing(transitionAnim, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [activeConceptId, transitionAnim]);

  const buckets = useMemo(
    () => extractNeighborhood(conceptMap, activeConceptId),
    [activeConceptId, conceptMap],
  );

  const nodeById = useMemo(
    () => new Map(conceptMap.nodes.map((node) => [node.id, node])),
    [conceptMap.nodes],
  );
  const prereqIndex = useMemo(
    () => buildPrereqIndex(conceptMap.edges),
    [conceptMap.edges],
  );

  const layout = useMemo(
    () =>
      computeFocusCanvasLayout(
        conceptMap,
        activeConceptId,
        canvasWidth,
        filter,
        depth,
        progressLookup,
      ),
    [activeConceptId, canvasWidth, conceptMap, depth, filter, progressLookup],
  );

  const pathSteps = useMemo(
    () => buildLearningPathSteps(conceptMap, activeConceptId, progressLookup),
    [activeConceptId, conceptMap, progressLookup],
  );

  const focusNode = buckets.focus;

  const allPrereqs = useMemo(
    () => [...buckets.prereqHop1, ...buckets.prereqHop2],
    [buckets.prereqHop1, buckets.prereqHop2],
  );
  const allUnlocks = useMemo(
    () => [...buckets.unlockHop1, ...buckets.unlockHop2],
    [buckets.unlockHop1, buckets.unlockHop2],
  );

  const openOverflow = (group: OverflowGroup, nodes: KnowledgeMapNode[]) => {
    const title =
      group === 'prereq'
        ? 'All prerequisites'
        : group === 'unlock'
          ? 'All unlocked concepts'
          : 'All related concepts';
    const description =
      group === 'prereq'
        ? 'Foundations that prepare you for this concept.'
        : group === 'unlock'
          ? 'Next topics you unlock after mastering this concept.'
          : 'Connected ideas in the STEM network.';
    setOverflowSheet({ title, description, nodes });
  };

  const handlePositionedPress = (item: PositionedNode) => {
    if (item.kind === 'overflow') {
      const group = item.overflowGroup ?? 'related';
      const fallbackNodes =
        group === 'prereq' ? allPrereqs : group === 'unlock' ? allUnlocks : buckets.related;
      openOverflow(group, item.overflowNodes ?? fallbackNodes);
      return;
    }
    const target = item.node;
    if (!target) return;

    if (item.role === 'focus') {
      const now = Date.now();
      if (now - lastFocusTap.current < 340) {
        onOpenLesson(target.id);
        lastFocusTap.current = 0;
      } else {
        lastFocusTap.current = now;
      }
      return;
    }

    if (target.type === 'ontology_only') {
      setPreviewNode(target);
      return;
    }

    onFocusConcept(target);
  };

  const previewProgress = previewNode
    ? getNodeProgress(previewNode, progressLookup, prereqIndex, nodeById)
    : undefined;

  return (
    <View style={styles.container}>
      {/* Breadcrumb trail for stepping back across visited nodes */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.breadcrumbRow}
      >
        <Pressable
          style={styles.breadcrumbChip}
          onPress={onSelectRootMap}
          accessibilityRole="button"
          accessibilityLabel="Back to Knowledge Map overview"
        >
          <Text style={styles.breadcrumbText}>Map</Text>
        </Pressable>
        {breadcrumbs.map((crumb, index) => (
          <View key={`${crumb.id}:${index}`} style={styles.breadcrumbSegment}>
            <Text style={styles.breadcrumbSep}>›</Text>
            <Pressable
              style={styles.breadcrumbChip}
              onPress={() => onSelectBreadcrumb(index)}
              accessibilityRole="button"
              accessibilityLabel={`Return to ${crumb.name}`}
            >
              <Text style={styles.breadcrumbText}>{shortLabel(crumb.name, 16)}</Text>
            </Pressable>
          </View>
        ))}
        <View style={styles.breadcrumbSegment}>
          <Text style={styles.breadcrumbSep}>›</Text>
          <View style={styles.breadcrumbCurrent}>
            <Text style={styles.breadcrumbCurrentText}>
              {shortLabel(focusNode?.name ?? activeConceptId, 18)}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* View Mode Switcher: Focus Graph / Path Stepper / Accessible List */}
      <View style={styles.viewModeBar} accessibilityRole="tablist">
        {(
          [
            { key: 'focus', label: 'Focus' },
            { key: 'path', label: 'Path' },
            { key: 'list', label: 'List' },
          ] as const
        ).map((tab) => {
          const active = viewMode === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={[styles.viewModeTab, active && styles.viewModeTabActive]}
              onPress={() => setViewMode(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.viewModeText, active && styles.viewModeTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {viewMode === 'focus' ? (
        <View style={styles.focusCardShell}>
          {/* Filter + Hop Depth controls */}
          <View style={styles.controlsRow}>
            <View style={styles.filterGroup}>
              {(
                [
                  { key: 'both', label: 'Both' },
                  { key: 'prerequisites', label: 'Prereqs' },
                  { key: 'related', label: 'Related' },
                ] as const
              ).map((opt) => {
                const selected = filter === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    style={[styles.filterPill, selected && styles.filterPillActive]}
                    onPress={() => setFilter(opt.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.filterPillText, selected && styles.filterPillTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              style={[styles.depthToggle, depth === 2 && styles.depthToggleActive]}
              onPress={() => onChangeDepth(depth === 1 ? 2 : 1)}
              accessibilityRole="button"
              accessibilityLabel={`Showing ${depth} ${depth === 1 ? 'level' : 'levels'}. Tap to switch.`}
            >
              <Text style={[styles.depthToggleText, depth === 2 && styles.depthToggleTextActive]}>
                {depth === 1 ? '1 hop' : '2 hops'}
              </Text>
            </Pressable>
          </View>

          {/* Visual Focus + Context Node-Link Diagram */}
          <Animated.View
            style={[
              styles.canvasWrap,
              {
                width: layout.width,
                height: layout.height,
                opacity: transitionAnim,
                transform: [{ scale: transitionAnim }],
              },
            ]}
          >
            <Svg width={layout.width} height={layout.height} style={StyleSheet.absoluteFill}>
              {layout.edges.map((edge) => {
                const isPrereq = edge.type === 'PREREQUISITE_OF';
                return (
                  <Path
                    key={edge.id}
                    d={edge.d}
                    stroke={isPrereq ? colors.primary : colors.teal}
                    strokeWidth={isPrereq ? 2 : 1.5}
                    strokeDasharray={isPrereq ? undefined : '5 4'}
                    fill="none"
                    opacity={isPrereq ? 0.85 : 0.78}
                  />
                );
              })}
              {layout.edges.map((edge) =>
                edge.arrowPoints ? (
                  <Polygon
                    key={`arrow:${edge.id}`}
                    points={edge.arrowPoints}
                    fill={colors.primary}
                    opacity={0.9}
                  />
                ) : null,
              )}
            </Svg>

            {layout.nodes.map((item) => {
              if (item.kind === 'overflow') {
                return (
                  <Pressable
                    key={item.id}
                    testID={`graph-overflow-${item.overflowGroup ?? 'related'}`}
                    style={[
                      styles.overflowNode,
                      {
                        left: item.x,
                        top: item.y,
                        width: item.width,
                        height: item.height,
                      },
                    ]}
                    onPress={() => handlePositionedPress(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Show ${item.overflowCount} more ${item.overflowGroup ?? 'related'} concepts`}
                  >
                    <Text style={styles.overflowNodeText}>+{item.overflowCount} more</Text>
                  </Pressable>
                );
              }

              const node = item.node;
              if (!node) return null;

              if (item.role === 'focus') {
                const masteredOrActive =
                  item.progress?.state === 'mastered' || item.progress?.state === 'in_progress';
                return (
                  <Pressable
                    key={item.id}
                    testID={`graph-focus-node-${node.id}`}
                    style={[
                      styles.focusNodeCard,
                      {
                        left: item.x,
                        top: item.y,
                        width: item.width,
                        height: item.height,
                      },
                    ]}
                    onPress={() => handlePositionedPress(item)}
                    onLongPress={() => setPreviewNode(node)}
                    accessibilityRole="button"
                    accessibilityLabel={`Focused concept ${node.name}. Double tap or use Open to study.`}
                  >
                    <View style={styles.focusNodeHeader}>
                      <Text style={styles.focusNodeEyebrow}>
                        {statusLabel(item.progress).toUpperCase()}
                      </Text>
                      {masteredOrActive && item.progress ? (
                        <MasteryRing
                          percent={item.progress.percent}
                          color={
                            item.progress.state === 'mastered' ? colors.success : colors.teal
                          }
                          size={26}
                          labelColor={colors.onPrimary}
                        />
                      ) : null}
                    </View>
                    <Text numberOfLines={2} style={styles.focusNodeTitle}>
                      {node.name}
                    </Text>
                    <Pressable
                      style={styles.focusOpenPill}
                      onPress={() => onOpenLesson(node.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Open lesson for ${node.name}`}
                    >
                      <Text style={styles.focusOpenText}>Open</Text>
                      <ArrowRightIcon size={11} color={colors.onPrimary} />
                    </Pressable>
                  </Pressable>
                );
              }

              const state = item.progress?.state;
              const isLocked = state === 'locked';
              const isMastered = state === 'mastered';
              const isInProgress = state === 'in_progress';
              const isRelated = item.role === 'related';
              const isOntology = node.type === 'ontology_only';

              return (
                <Pressable
                  key={item.id}
                  testID={`graph-node-${item.role}-${node.id}`}
                  style={[
                    styles.neighborNode,
                    isRelated && styles.relatedSatelliteNode,
                    isMastered && styles.neighborMastered,
                    isInProgress && styles.neighborInProgress,
                    isLocked && styles.neighborLocked,
                    isOntology && styles.neighborOntology,
                    {
                      left: item.x,
                      top: item.y,
                      width: item.width,
                      height: item.height,
                    },
                  ]}
                  onPress={() => handlePositionedPress(item)}
                  onLongPress={() => setPreviewNode(node)}
                  accessibilityRole="button"
                  accessibilityLabel={`${node.name}, ${item.role === 'prereq' ? 'prerequisite' : item.role === 'unlock' ? 'unlocks' : 'related'}, ${statusLabel(item.progress)}`}
                >
                  <View style={styles.neighborTopRow}>
                    <Text style={[styles.neighborRoleTag, { color: stateAccent(state) }]}>
                      {item.role === 'prereq'
                        ? item.hop === -2
                          ? 'H2'
                          : 'PRE'
                        : item.role === 'unlock'
                          ? item.hop === 2
                            ? 'H2'
                            : 'NEXT'
                          : 'REL'}
                    </Text>
                    {isMastered ? (
                      <View style={styles.stateDotMastered}>
                        <CheckIcon size={9} color={colors.onPrimary} />
                      </View>
                    ) : isLocked ? (
                      <LockIcon size={10} color={colors.slate} />
                    ) : isInProgress ? (
                      <View style={styles.stateDotProgress} />
                    ) : null}
                  </View>
                  <Text
                    numberOfLines={2}
                    style={[styles.neighborTitle, isLocked && styles.neighborTitleLocked]}
                  >
                    {shortLabel(node.name, item.width < 88 ? 14 : 22)}
                  </Text>
                </Pressable>
              );
            })}
          </Animated.View>

          {/* Compact non-color-only legend + gesture hint */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <Svg width={22} height={10}>
                <Line
                  x1={0}
                  y1={5}
                  x2={15}
                  y2={5}
                  stroke={colors.primary}
                  strokeWidth={2}
                />
                <Polygon points="21,5 14,1.5 14,8.5" fill={colors.primary} />
              </Svg>
              <Text style={styles.legendText}>Prerequisite of</Text>
            </View>
            <View style={styles.legendItem}>
              <Svg width={20} height={10}>
                <Line
                  x1={0}
                  y1={5}
                  x2={20}
                  y2={5}
                  stroke={colors.teal}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              </Svg>
              <Text style={styles.legendText}>Related</Text>
            </View>
            <Text style={styles.legendHint}>Tap to center · Hold for preview</Text>
          </View>

          {detailLoading ? (
            <Text style={styles.refreshingHint}>Updating neighborhood…</Text>
          ) : null}
        </View>
      ) : null}

      {viewMode === 'path' ? (
        <View style={styles.pathContainer}>
          <Text style={styles.sectionEyebrow}>LEARNING SEQUENCE</Text>
          <Text style={styles.sectionTitle}>What to learn before &amp; after</Text>
          {pathSteps.map((step, index) => {
            const isFocus = step.role === 'focus';
            const isLocked = step.progress.state === 'locked';
            const isMastered = step.progress.state === 'mastered';
            const isOntology = step.node.type === 'ontology_only';
            return (
              <View key={`${step.role}:${step.node.id}`} style={styles.pathRow}>
                <View style={styles.pathRail}>
                  {index > 0 ? <View style={styles.pathLineTop} /> : <View style={styles.pathSpacer} />}
                  <View
                    style={[
                      styles.pathMarker,
                      isFocus && styles.pathMarkerFocus,
                      isMastered && styles.pathMarkerMastered,
                      isLocked && styles.pathMarkerLocked,
                    ]}
                  >
                    {isMastered ? (
                      <CheckCircleIcon size={15} color={colors.onPrimary} />
                    ) : isLocked ? (
                      <LockIcon size={13} color={colors.slate} />
                    ) : step.progress.state === 'in_progress' ? (
                      <ClockIcon size={13} color={colors.teal} />
                    ) : (
                      <Text style={[styles.pathStepNum, isFocus && styles.pathStepNumFocus]}>
                        {index + 1}
                      </Text>
                    )}
                  </View>
                  {index < pathSteps.length - 1 ? (
                    <View style={styles.pathLineBottom} />
                  ) : (
                    <View style={styles.pathSpacer} />
                  )}
                </View>

                <Pressable
                  style={[
                    styles.pathCard,
                    isFocus && styles.pathCardFocus,
                    isLocked && styles.neighborLocked,
                  ]}
                  onPress={() => {
                    if (isFocus) {
                      onOpenLesson(step.node.id);
                    } else if (!isOntology) {
                      onFocusConcept(step.node);
                    } else {
                      setPreviewNode(step.node);
                    }
                  }}
                  onLongPress={() => setPreviewNode(step.node)}
                  accessibilityRole="button"
                  accessibilityLabel={`${step.role}: ${step.node.name}, ${statusLabel(step.progress)}`}
                >
                  <View style={styles.pathCardCopy}>
                    <Text style={[styles.pathRoleLabel, isFocus && styles.pathRoleLabelFocus]}>
                      {step.role === 'prerequisite'
                        ? step.hop === -2
                          ? 'EARLIER FOUNDATION'
                          : 'PREREQUISITE'
                        : step.role === 'focus'
                          ? 'CURRENT FOCUS'
                          : step.hop === 2
                            ? 'LATER UNLOCK'
                            : 'UNLOCKS NEXT'}
                    </Text>
                    <Text style={[styles.pathCardTitle, isFocus && styles.pathCardTitleFocus]}>
                      {step.node.name}
                    </Text>
                    <Text style={[styles.pathCardMeta, isFocus && styles.pathCardMetaFocus]}>
                      {statusLabel(step.progress)}
                    </Text>
                  </View>
                  <ArrowRightIcon
                    size={16}
                    color={isFocus ? colors.onPrimary : colors.primary}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}

      {viewMode === 'list' ? (
        <View style={styles.listContainer}>
          <RelationListSection
            title="Prerequisites"
            subtitle="Foundations to master first"
            emptyText={
              conceptMap.mappingStatus === 'ready'
                ? 'No mapped prerequisites for this concept.'
                : 'Prerequisite links are still being verified.'
            }
            nodes={allPrereqs}
            prereqIndex={prereqIndex}
            nodeById={nodeById}
            progressLookup={progressLookup}
            onPressNode={(node) =>
              node.type === 'ontology_only' ? setPreviewNode(node) : onFocusConcept(node)
            }
            onLongPressNode={setPreviewNode}
          />
          <RelationListSection
            title="Unlocks next"
            subtitle="Concepts that build directly on this idea"
            emptyText="No downstream concepts mapped at this depth yet."
            nodes={allUnlocks}
            prereqIndex={prereqIndex}
            nodeById={nodeById}
            progressLookup={progressLookup}
            onPressNode={(node) =>
              node.type === 'ontology_only' ? setPreviewNode(node) : onFocusConcept(node)
            }
            onLongPressNode={setPreviewNode}
          />
          <RelationListSection
            title="Related ideas"
            subtitle="Symmetric cross-links in the STEM graph"
            emptyText="No related concepts mapped yet."
            nodes={buckets.related}
            prereqIndex={prereqIndex}
            nodeById={nodeById}
            progressLookup={progressLookup}
            onPressNode={(node) =>
              node.type === 'ontology_only' ? setPreviewNode(node) : onFocusConcept(node)
            }
            onLongPressNode={setPreviewNode}
          />
        </View>
      ) : null}

      {/* Long-press / ontology Preview Bottom Sheet */}
      <BottomSheetDrawer
        visible={previewNode !== null}
        title={previewNode?.name ?? ''}
        description={statusLabel(previewProgress)}
        items={[]}
        onClose={() => setPreviewNode(null)}
      >
        {previewNode ? (
          <View style={styles.sheetBody}>
            <Text style={styles.sheetSummary}>
              {previewNode.contentPreview?.trim()
                || (previewNode.type === 'ontology_only'
                  ? 'This foundation topic comes from the STEM ontology and does not have an in-app lesson yet.'
                  : 'Tap below to re-center the Knowledge Map on this concept or jump straight into its lesson.')}
            </Text>
            <View style={styles.sheetStats}>
              <View style={styles.sheetStatPill}>
                <Text style={styles.sheetStatVal}>{previewNode.prerequisiteCount ?? '—'}</Text>
                <Text style={styles.sheetStatLbl}>prerequisites</Text>
              </View>
              <View style={styles.sheetStatPill}>
                <Text style={styles.sheetStatVal}>{previewNode.dependentCount ?? '—'}</Text>
                <Text style={styles.sheetStatLbl}>unlocks</Text>
              </View>
              <View style={styles.sheetStatPill}>
                <Text style={styles.sheetStatVal}>
                  {previewNode.hasLesson ? 'Yes' : 'Soon'}
                </Text>
                <Text style={styles.sheetStatLbl}>lesson</Text>
              </View>
            </View>
            {previewNode.type === 'concept' ? (
              <View style={styles.sheetActions}>
                {previewNode.id !== activeConceptId ? (
                  <Pressable
                    style={styles.sheetSecondaryBtn}
                    onPress={() => {
                      const target = previewNode;
                      setPreviewNode(null);
                      onFocusConcept(target);
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={styles.sheetSecondaryText}>Center on map</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  style={styles.sheetPrimaryBtn}
                  onPress={() => {
                    const targetId = previewNode.id;
                    setPreviewNode(null);
                    onOpenLesson(targetId, targetId === activeConceptId ? undefined : activeConceptId);
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.sheetPrimaryText}>Open lesson</Text>
                  <ArrowRightIcon size={15} color={colors.onPrimary} />
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
      </BottomSheetDrawer>

      {/* Overflow "+N more" Neighbor Drawer */}
      <BottomSheetDrawer
        visible={overflowSheet !== null}
        title={overflowSheet?.title ?? ''}
        description={overflowSheet?.description ?? ''}
        items={[]}
        onClose={() => setOverflowSheet(null)}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.overflowList}>
          {(overflowSheet?.nodes ?? []).map((node) => {
            const prog = getNodeProgress(node, progressLookup, prereqIndex, nodeById);
            return (
              <Pressable
                key={node.id}
                style={styles.overflowRow}
                onPress={() => {
                  setOverflowSheet(null);
                  if (node.type === 'ontology_only') {
                    setPreviewNode(node);
                  } else {
                    onFocusConcept(node);
                  }
                }}
                accessibilityRole="button"
              >
                <View style={styles.overflowRowCopy}>
                  <Text style={styles.overflowRowTitle}>{node.name}</Text>
                  <Text style={styles.overflowRowMeta}>{statusLabel(prog)}</Text>
                </View>
                <ArrowRightIcon size={16} color={colors.primary} />
              </Pressable>
            );
          })}
        </ScrollView>
      </BottomSheetDrawer>
    </View>
  );
}

function RelationListSection({
  title,
  subtitle,
  emptyText,
  nodes,
  prereqIndex,
  nodeById,
  progressLookup,
  onPressNode,
  onLongPressNode,
}: {
  title: string;
  subtitle: string;
  emptyText: string;
  nodes: KnowledgeMapNode[];
  prereqIndex: ReadonlyMap<string, string[]>;
  nodeById: ReadonlyMap<string, KnowledgeMapNode>;
  progressLookup: ProgressLookup;
  onPressNode: (node: KnowledgeMapNode) => void;
  onLongPressNode: (node: KnowledgeMapNode) => void;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.listSection}>
      <View style={styles.listHeader}>
        <View>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={styles.listSubtitle}>{subtitle}</Text>
        </View>
        <Text style={styles.listCount}>{nodes.length}</Text>
      </View>
      {nodes.length === 0 ? (
        <Text style={styles.listEmpty}>{emptyText}</Text>
      ) : (
        nodes.map((node) => {
          const prog = getNodeProgress(node, progressLookup, prereqIndex, nodeById);
          return (
            <Pressable
              key={node.id}
              style={[styles.listCard, prog.state === 'locked' && styles.neighborLocked]}
              onPress={() => onPressNode(node)}
              onLongPress={() => onLongPressNode(node)}
              accessibilityRole="button"
              accessibilityLabel={`${node.name}, ${statusLabel(prog)}`}
            >
              <View style={[styles.listAccentBar, { backgroundColor: stateAccent(prog.state) }]} />
              <View style={styles.listCardCopy}>
                <Text style={styles.listCardTitle}>{node.name}</Text>
                <Text style={styles.listCardMeta}>{statusLabel(prog)}</Text>
              </View>
              <ArrowRightIcon size={16} color={colors.primary} />
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const createStyles = () => StyleSheet.create({
  container: { gap: 12 },
  breadcrumbRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  breadcrumbSegment: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  breadcrumbSep: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate },
  breadcrumbChip: {
    minHeight: 30, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  breadcrumbText: { fontFamily: fonts.semibold, fontSize: 10, color: colors.ink },
  breadcrumbCurrent: {
    minHeight: 30, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: colors.primarySoft, justifyContent: 'center',
  },
  breadcrumbCurrentText: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
  viewModeBar: {
    flexDirection: 'row', padding: 4, borderRadius: 14,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 4,
  },
  viewModeTab: {
    flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 10,
  },
  viewModeTabActive: { backgroundColor: colors.primary },
  viewModeText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate },
  viewModeTextActive: { color: colors.onPrimary },
  focusCardShell: {
    padding: 12, borderRadius: 22, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, gap: 10, ...shadow.card,
  },
  controlsRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  filterGroup: { flexDirection: 'row', gap: 6 },
  filterPill: {
    minHeight: 32, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.canvas, justifyContent: 'center',
  },
  filterPillActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  filterPillText: { fontFamily: fonts.semibold, fontSize: 10, color: colors.slate },
  filterPillTextActive: { color: colors.primary },
  depthToggle: {
    minHeight: 32, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.canvas, justifyContent: 'center',
  },
  depthToggleActive: { backgroundColor: colors.inkDeep, borderColor: colors.inkDeep },
  depthToggleText: { fontFamily: fonts.bold, fontSize: 10, color: colors.ink },
  depthToggleTextActive: { color: colors.onPrimary },
  canvasWrap: { position: 'relative', alignSelf: 'center' },
  focusNodeCard: {
    position: 'absolute', paddingHorizontal: 11, paddingVertical: 8, borderRadius: 18,
    backgroundColor: colors.inkDeep, borderWidth: 2, borderColor: colors.primary,
    justifyContent: 'space-between', ...shadow.frame,
  },
  focusNodeHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4,
  },
  focusNodeEyebrow: {
    flex: 1, fontFamily: fonts.bold, fontSize: 7.5, letterSpacing: 0.7, color: colors.teal,
  },
  focusNodeTitle: {
    fontFamily: fonts.extrabold, fontSize: 12, lineHeight: 15, color: colors.onPrimary,
  },
  focusOpenPill: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.primary,
  },
  focusOpenText: { fontFamily: fonts.bold, fontSize: 9, color: colors.onPrimary },
  neighborNode: {
    position: 'absolute', paddingHorizontal: 7, paddingVertical: 6, borderRadius: 14,
    borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.canvas,
    justifyContent: 'space-between',
  },
  relatedSatelliteNode: {
    borderStyle: 'dashed', borderColor: colors.teal, backgroundColor: colors.greenSoft,
  },
  neighborMastered: { borderColor: colors.success },
  neighborInProgress: { borderColor: colors.teal },
  neighborLocked: { opacity: 0.62 },
  neighborOntology: { borderStyle: 'dashed', borderColor: colors.orange },
  neighborTopRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3,
  },
  neighborRoleTag: { fontFamily: fonts.bold, fontSize: 7.5, letterSpacing: 0.5 },
  stateDotMastered: {
    width: 14, height: 14, borderRadius: 7, backgroundColor: colors.success,
    alignItems: 'center', justifyContent: 'center',
  },
  stateDotProgress: {
    width: 8, height: 8, borderRadius: 4, backgroundColor: colors.teal,
  },
  neighborTitle: {
    fontFamily: fonts.semibold, fontSize: 9.5, lineHeight: 12, color: colors.ink,
  },
  neighborTitleLocked: { color: colors.slate },
  overflowNode: {
    position: 'absolute', borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed',
    borderColor: colors.primary, backgroundColor: colors.primarySoft,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6,
  },
  overflowNodeText: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
  legendRow: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10,
    paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendText: { fontFamily: fonts.medium, fontSize: 9.5, color: colors.slate },
  legendHint: { fontFamily: fonts.regular, fontSize: 9, color: colors.slate, marginLeft: 'auto' },
  refreshingHint: { fontFamily: fonts.medium, fontSize: 10, color: colors.slate, textAlign: 'center' },
  pathContainer: { gap: 10 },
  sectionEyebrow: { fontFamily: fonts.bold, fontSize: 8, letterSpacing: 0.9, color: colors.primary },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  pathRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  pathRail: { width: 28, alignItems: 'center' },
  pathSpacer: { flex: 1 },
  pathLineTop: { flex: 1, width: 2, backgroundColor: colors.border },
  pathLineBottom: { flex: 1, width: 2, backgroundColor: colors.border },
  pathMarker: {
    width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.primary,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
  },
  pathMarkerFocus: { backgroundColor: colors.primary, borderColor: colors.primary },
  pathMarkerMastered: { backgroundColor: colors.success, borderColor: colors.success },
  pathMarkerLocked: { borderColor: colors.border, backgroundColor: colors.canvas },
  pathStepNum: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
  pathStepNumFocus: { color: colors.onPrimary },
  pathCard: {
    flex: 1, minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surface, marginVertical: 4,
  },
  pathCardFocus: { backgroundColor: colors.inkDeep, borderColor: colors.primary },
  pathCardCopy: { flex: 1, gap: 2 },
  pathRoleLabel: { fontFamily: fonts.bold, fontSize: 7.5, letterSpacing: 0.7, color: colors.primary },
  pathRoleLabelFocus: { color: colors.teal },
  pathCardTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  pathCardTitleFocus: { color: colors.onPrimary },
  pathCardMeta: { fontFamily: fonts.regular, fontSize: 10, color: colors.slate },
  pathCardMetaFocus: { color: colors.onPrimaryMuted },
  listContainer: { gap: 14 },
  listSection: { gap: 8 },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  listSubtitle: { fontFamily: fonts.regular, fontSize: 10, color: colors.slate },
  listCount: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate },
  listEmpty: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate },
  listCard: {
    minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 15,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  listAccentBar: { width: 5, height: 30, borderRadius: 3 },
  listCardCopy: { flex: 1, gap: 2 },
  listCardTitle: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.ink },
  listCardMeta: { fontFamily: fonts.regular, fontSize: 10, color: colors.slate },
  sheetBody: { paddingTop: 14, gap: 14 },
  sheetSummary: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.ink },
  sheetStats: { flexDirection: 'row', gap: 8 },
  sheetStatPill: {
    flex: 1, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 14,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center',
  },
  sheetStatVal: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  sheetStatLbl: { fontFamily: fonts.medium, fontSize: 10, color: colors.slate },
  sheetActions: { flexDirection: 'row', gap: 10 },
  sheetSecondaryBtn: {
    flex: 1, minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
  },
  sheetSecondaryText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  sheetPrimaryBtn: {
    flex: 1.2, minHeight: 46, borderRadius: 14, backgroundColor: colors.primary,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  sheetPrimaryText: { fontFamily: fonts.bold, fontSize: 13, color: colors.onPrimary },
  overflowList: { gap: 8, paddingTop: 14, paddingBottom: 8 },
  overflowRow: {
    minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  overflowRowCopy: { flex: 1, gap: 2 },
  overflowRowTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  overflowRowMeta: { fontFamily: fonts.regular, fontSize: 10, color: colors.slate },
});
