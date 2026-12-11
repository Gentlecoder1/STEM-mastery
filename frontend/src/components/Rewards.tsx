import { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';

import { FlameIcon } from './glyphs';
import { colors, fonts, lightColors } from '../theme';
import { useThemedStyles } from '../themeContext';
import type { Badge, Rewards } from '../lib/rewards';

/** Level, XP bar and streak in one card: the learner's "game status" at a glance. */
export function RewardsCard({ rewards, streak }: { rewards: Rewards; streak: number }) {
  const styles = useThemedStyles(createStyles);
  const fill = useRef(new Animated.Value(0)).current;
  const pct = Math.round((rewards.levelXp / rewards.levelSize) * 100);
  useEffect(() => {
    Animated.timing(fill, {
      toValue: pct,
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [fill, pct]);

  return (
    <View style={styles.card} accessibilityLabel={`Level ${rewards.level}, ${rewards.levelTitle}, ${rewards.xp} XP, ${streak} day streak`}>
      <View style={styles.levelBadge}>
        <Text style={styles.levelNumber}>{rewards.level}</Text>
        <Text style={styles.levelLabel}>LEVEL</Text>
      </View>
      <View style={styles.copy}>
        <View style={styles.row}>
          <Text style={styles.title}>{rewards.levelTitle}</Text>
          <View style={styles.streak}>
            <FlameIcon size={15} color={lightColors.orange} />
            <Text style={styles.streakText}>{streak}</Text>
          </View>
        </View>
        <View style={styles.track}>
          <Animated.View
            style={[styles.fill, { width: fill.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }]}
          />
        </View>
        <Text style={styles.meta}>
          {rewards.xp} XP · {rewards.levelSize - rewards.levelXp} XP to level {rewards.level + 1} · {rewards.earnedCount} {rewards.earnedCount === 1 ? "badge" : "badges"}
        </Text>
      </View>
    </View>
  );
}

export function BadgeGrid({ badges, compact = false }: { badges: readonly Badge[]; compact?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const shown = compact ? badges.slice(0, 5) : badges;
  return (
    <View style={styles.badgeGrid}>
      {shown.map((badge) => (
        <View
          key={badge.id}
          style={[styles.badge, compact && styles.badgeCompact, !badge.earned && styles.badgeLocked]}
          accessibilityLabel={`${badge.title}: ${badge.description}${badge.earned ? ', earned' : ', not yet earned'}`}
        >
          <Text style={[styles.badgeEmoji, !badge.earned && styles.badgeEmojiLocked]}>{badge.emoji}</Text>
          <Text style={styles.badgeTitle} numberOfLines={1}>{badge.title}</Text>
          {compact ? null : <Text style={styles.badgeDescription}>{badge.description}</Text>}
        </View>
      ))}
    </View>
  );
}

const CONFETTI_COLORS = ['#FF5C8A', '#FFD84D', '#2979FF', '#00A887', '#9A54E8', '#FF9F1C'];

/** A short burst of falling confetti for celebrations; purely decorative. */
export function Confetti({ pieces = 36 }: { pieces?: number }) {
  const { width, height } = Dimensions.get('window');
  const progress = useRef(new Animated.Value(0)).current;
  const items = useMemo(
    () =>
      Array.from({ length: pieces }, (_, index) => ({
        left: ((index * 37) % 100) / 100 * width,
        drift: ((index % 7) - 3) * 18,
        size: 7 + (index % 4) * 3,
        delay: (index % 9) / 9,
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        round: index % 3 === 0,
      })),
    [pieces, width],
  );
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 2600,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [progress]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {items.map((item, index) => (
        <Animated.View
          key={index}
          style={{
            position: 'absolute',
            top: -20,
            left: item.left,
            width: item.size,
            height: item.round ? item.size : item.size * 1.6,
            borderRadius: item.round ? item.size : 2,
            backgroundColor: item.color,
            opacity: progress.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-40 * item.delay, height * (0.55 + item.delay * 0.4)],
                }),
              },
              { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, item.drift] }) },
              { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${(index % 2 ? 1 : -1) * 540}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

export type JourneyStop = {
  id: string;
  title: string;
  subtitle: string;
  state: 'done' | 'active' | 'next' | 'upcoming';
};

/** Topics drawn as stops along a winding trail, so a subject feels like a journey. */
export function JourneyPath({
  stops,
  accent,
  onPress,
  renderPressable,
}: {
  stops: readonly JourneyStop[];
  accent: string;
  onPress: (id: string) => void;
  renderPressable: (props: { id: string; onPress: () => void; children: React.ReactNode; style: object }) => React.ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.journey}>
      {stops.map((stop, index) => {
        const offset = [0, 1, 2, 1][index % 4];
        const done = stop.state === 'done';
        const active = stop.state === 'active' || stop.state === 'next';
        return (
          <View key={stop.id} style={styles.stopRow}>
            {index > 0 ? <View style={[styles.connector, { marginLeft: 36 + offset * 34 }, done && { backgroundColor: accent }]} /> : null}
            {renderPressable({
              id: stop.id,
              onPress: () => onPress(stop.id),
              style: [styles.stop, { marginLeft: offset * 34 }],
              children: (
                <>
                  <View
                    style={[
                      styles.node,
                      { borderColor: accent },
                      done && { backgroundColor: accent },
                      active && styles.nodeActive,
                      active && { borderColor: accent, shadowColor: accent },
                    ]}
                  >
                    <Text style={[styles.nodeText, { color: done ? lightColors.surface : accent }]}>
                      {done ? '✓' : index + 1}
                    </Text>
                  </View>
                  <View style={styles.stopCopy}>
                    <Text style={[styles.stopTitle, stop.state === 'upcoming' && styles.stopTitleMuted]} numberOfLines={2}>
                      {stop.title}
                    </Text>
                    <Text style={[styles.stopSubtitle, active && { color: accent }]}>{stop.subtitle}</Text>
                  </View>
                </>
              ),
            })}
          </View>
        );
      })}
    </View>
  );
}

const createStyles = () => StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 20,
    backgroundColor: lightColors.inkDeep,
  },
  levelBadge: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: lightColors.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelNumber: { fontFamily: fonts.extrabold, fontSize: 24, lineHeight: 26, color: lightColors.inkDeep },
  levelLabel: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.6, color: lightColors.inkDeep },
  copy: { flex: 1, gap: 7 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.extrabold, fontSize: 17, color: lightColors.surface },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    height: 26,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  streakText: { fontFamily: fonts.extrabold, fontSize: 13, color: lightColors.surface },
  track: { height: 9, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999, backgroundColor: lightColors.yellow },
  meta: { fontFamily: fonts.medium, fontSize: 11, color: lightColors.onPrimaryMuted },

  badgeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: {
    width: '30.5%',
    minHeight: 104,
    padding: 10,
    gap: 4,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  badgeCompact: { width: 62, minHeight: 0, padding: 6, borderRadius: 14 },
  badgeLocked: { backgroundColor: colors.canvas, borderStyle: 'dashed' },
  badgeEmoji: { fontSize: 26, lineHeight: 32 },
  badgeEmojiLocked: { opacity: 0.25 },
  badgeTitle: { fontFamily: fonts.bold, fontSize: 11, color: colors.ink, textAlign: 'center' },
  badgeDescription: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 13, color: colors.slate, textAlign: 'center' },

  journey: { paddingVertical: 4 },
  stopRow: {},
  connector: { width: 4, height: 22, borderRadius: 2, backgroundColor: colors.border },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 8 },
  node: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeActive: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 4,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  nodeText: { fontFamily: fonts.extrabold, fontSize: 18 },
  stopCopy: { flex: 1, gap: 2 },
  stopTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.ink },
  stopTitleMuted: { color: colors.slate },
  stopSubtitle: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate },
});
