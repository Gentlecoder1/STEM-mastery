import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BottomNav from '../components/BottomNav';
import MasteryRing from '../components/MasteryRing';
import { AtomIcon, CheckIcon, FlaskIcon, SigmaIcon } from '../components/icons';
import { CalendarIcon, FlameIcon, MedalIcon } from '../components/glyphs';
import { Pill, SectionHeading } from '../components/PracticeUI';
import { colors, fonts, lightColors, shadow, type ColorToken } from '../theme';
import { useTheme, useThemedStyles } from '../themeContext';
import { navigateToTab } from '../navigation/tabs';
import type { RootScreenProps } from '../navigation/types';
import { getSubjects } from '../theme';
import { useProfile } from '../profileContext';
import { useProgress } from '../progressContext';
import { useDisplayName } from '../displayName';
import { useRewards } from '../useRewards';
import { BadgeGrid } from '../components/Rewards';

  const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export default function ProgressScreen({ navigation }: RootScreenProps<'Progress'>) {
  const insets = useSafeAreaInsets();
  const { statusBarStyle } = useTheme();
  const styles = useThemedStyles(createStyles);
  const name = useDisplayName();
  const { profile } = useProfile();
  const { completedConcepts, getSubjectMastery } = useProgress();
  const subjectsMeta = getSubjects();

  const completedCount = completedConcepts.length;
  const streak = profile?.streak ?? 0;
  const rewards = useRewards();
  const xp = rewards.xp;

  const METRICS_REAL = [
    { value: String(completedCount), label: 'Lessons', tint: 'blue' as ColorToken },
    { value: String(xp), label: 'XP', tint: 'success' as ColorToken },
    { value: String(streak), label: 'Streak', tint: 'primary' as ColorToken },
  ];

  const MASTERY_REAL = subjectsMeta.map((s) => {
    const pct = getSubjectMastery(s.id);
    const Icon = s.id === 'mathematics' ? SigmaIcon : s.id === 'physics' ? AtomIcon : FlaskIcon;
    return {
      name: s.name,
      Icon,
      tint: s.accent as ColorToken,
      delta: pct === 0 ? '0% mastered' : `${pct}% mastered`,
      percent: pct,
    };
  });

  const MILESTONES_REAL: Array<{ title: string; subtitle: string; bg: ColorToken; Icon: any; tint: ColorToken }> = [];
  if (completedCount > 0) {
    MILESTONES_REAL.push({
      title: 'First lesson',
      subtitle: 'Started your journey',
      bg: 'yellowSoft',
      Icon: MedalIcon,
      tint: 'orange',
    });
  }
  if (streak >= 4) {
    MILESTONES_REAL.push({
      title: 'Week warrior',
      subtitle: `${streak} day streak`,
      bg: 'primarySoft',
      Icon: FlameIcon,
      tint: 'primary',
    });
  }
  if (MILESTONES_REAL.length === 0) {
    MILESTONES_REAL.push({
      title: 'Get started',
      subtitle: 'Complete your first concept',
      bg: 'blueSoft',
      Icon: MedalIcon,
      tint: 'blue',
    });
  }

  return (
    <View style={styles.root}>
      <StatusBar style={statusBarStyle} />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Your progress</Text>
          <Text style={styles.subtitle}>Keep building mastery{name ? `, ${name}` : ''}</Text>
        </View>
        <Pressable style={styles.headerAction} accessibilityLabel="Progress calendar">
          <CalendarIcon size={20} color={colors.ink} />
        </Pressable>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 14 },
        ]}
      >
        <View style={styles.streakCard}>
          <Text style={styles.streakEyebrow}>THIS WEEK</Text>
          <View style={styles.streakRow}>
          <Text style={styles.streakTitle}>{streak === 0 ? 'No streak yet' : `${streak}-day streak 🔥`}</Text>
          <Pill bg={colors.yellow} tint={lightColors.inkDeep} size={11}>
            {xp} XP
          </Pill>
          </View>
          <View style={styles.daysRow}>
            {DAYS.map((day, index) => {
              const done = index < Math.min(streak, DAYS.length);
              return (
                <View key={index} style={styles.dayWrap}>
                  <View style={[styles.dayDot, !done && styles.dayDotPending]}>
                    {done ? (
                      <CheckIcon size={14} color={lightColors.surface} strokeWidth={2} />
                    ) : (
                      <Text style={styles.dayLetter}>{day}</Text>
                    )}
                  </View>
                  <Text style={styles.dayLabel}>{day}</Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.streakCaption}>Level {rewards.level} · {rewards.levelTitle} · {rewards.levelSize - rewards.levelXp} XP to the next level</Text>
          <Text style={styles.streakCaption}>{streak === 0 ? 'Complete a concept to start your streak' : streak < 4 ? 'Keep going to build your streak' : 'One more day to beat last week'}</Text>
        </View>

        <View style={styles.metricsCard}>
            {METRICS_REAL.map(({ value, label, tint }, index) => (
            <View key={label} style={styles.metricsRow}>
              {index > 0 ? <View style={styles.metricDivider} /> : null}
              <View style={styles.metric}>
                <Text style={[styles.metricValue, { color: colors[tint] }]}>{value}</Text>
                <Text style={styles.metricLabel}>{label}</Text>
              </View>
            </View>
          ))}
        </View>

        <SectionHeading title="Subject mastery" action="Details" onAction={() => navigation.navigate('TopicProgress')} />
        <View style={styles.masteryList}>
          {MASTERY_REAL.map(({ name: mname, Icon, tint, delta, percent }) => (
            <Pressable
              key={mname}
              style={styles.masteryRow}
              onPress={() => navigation.navigate('TopicProgress')}
              accessibilityRole="button"
            >
              <View style={styles.masteryIcon}>
                <Icon size={19} color={colors[tint]} />
              </View>
              <View style={styles.masteryCopy}>
                <Text style={styles.masteryName}>{mname}</Text>
                <Text style={[styles.masteryDelta, { color: colors.success }]}>{delta}</Text>
              </View>
              <MasteryRing percent={percent} color={colors[tint]} size={46} />
            </Pressable>
          ))}
        </View>

        <SectionHeading title="Recent milestones" />
        <View style={styles.milestoneRow}>
          {MILESTONES_REAL.map(({ title, subtitle, bg, Icon, tint }) => (
            <View key={title} style={[styles.milestoneCard, { backgroundColor: colors[bg] }]}>
              <View style={styles.milestoneIcon}>
                <Icon size={24} color={colors[tint]} />
              </View>
              <Text style={styles.milestoneTitle}>{title}</Text>
              <Text style={styles.milestoneSubtitle}>{subtitle}</Text>
            </View>
          ))}
        </View>

        <SectionHeading title={`Badges · ${rewards.earnedCount} of ${rewards.badges.length}`} action="All" onAction={() => navigation.navigate('Profile')} />
        <BadgeGrid badges={rewards.badges} compact />
      </ScrollView>

      <BottomNav active="Progress" onSelect={navigateToTab(navigation, 'Progress')} />
    </View>
  );
}

const createStyles = () => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: 18, gap: 13 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  headerCopy: { flex: 1, gap: 2 },
  title: { fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 25, color: colors.ink },
  subtitle: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.slate },
  headerAction: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  streakCard: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: lightColors.inkDeep,
    gap: 12,
    ...shadow.frame,
  },
  streakEyebrow: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 1.2,
    color: lightColors.lavender,
  },
  streakRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  streakTitle: { fontFamily: fonts.regular, fontSize: 19, lineHeight: 23, color: lightColors.surface },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayWrap: { alignItems: 'center', gap: 5 },
  dayDot: {
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: colors.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayDotPending: { backgroundColor: 'rgba(255,255,255,0.09)' },
  dayLetter: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 13,
    color: lightColors.slate,
  },
  dayLabel: {
    fontFamily: fonts.medium,
    fontSize: 9,
    lineHeight: 11,
    color: '#D9DEF3',
  },
  streakCaption: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: '#D9DEF3',
    textAlign: 'center',
  },

  metricsCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 18,
    paddingVertical: 14,
    ...shadow.frame,
  },
  metricsRow: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  metricDivider: {
    width: 1,
    height: 38,
    backgroundColor: colors.border,
  },
  metric: { flex: 1, alignItems: 'center', gap: 3 },
  metricValue: { fontFamily: fonts.extrabold, fontSize: 17, lineHeight: 20 },
  metricLabel: { fontFamily: fonts.regular, fontSize: 10, lineHeight: 12, color: colors.slate },

  masteryList: { gap: 8 },
  masteryRow: {
    minHeight: 62,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  masteryIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  masteryCopy: { flex: 1, gap: 2 },
  masteryName: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 16, color: colors.ink },
  masteryDelta: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 13 },

  milestoneRow: { flexDirection: 'row', gap: 10 },
  milestoneCard: {
    flex: 1,
    padding: 13,
    borderRadius: 18,
    gap: 6,
    ...shadow.frame,
  },
  milestoneIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  milestoneTitle: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 16, color: colors.ink },
  milestoneSubtitle: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 13, color: colors.slate },
});
