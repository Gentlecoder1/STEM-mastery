import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BottomNav from '../components/BottomNav';
import ComingSoonModal from '../components/ComingSoonModal';
import { ProgressBar } from '../components/PracticeUI';
import {
  SearchIcon,
  MedalIcon,
  AtomIcon,
  SigmaIcon,
  FlaskIcon,
  CalendarIcon,
} from '../components/glyphs';
import { colors, fonts, lightColors, shadow } from '../theme';
import type { ColorToken, SubjectId } from '../theme';
import type { RootScreenProps } from '../navigation/types';
import type { IconProps } from '../components/icons';
import { navigateToTab } from '../navigation/tabs';
import { useThemedStyles, useTheme } from '../themeContext';
import { useDisplayName } from '../displayName';
import { useProgress } from '../progressContext';
import { usePreferences } from '../preferencesContext';
import { useCatalog } from '../catalogContext';
import { isApiConfigured } from '../lib/api';
import { toCurriculumLevel, topicLevel } from '../types/catalog';

type IconComponent = (props: IconProps) => React.JSX.Element;

type SubjectConfig = {
  id: SubjectId;
  name: string;
  Icon: IconComponent;
  tint: ColorToken;
  badge: ColorToken;
  card: ColorToken;
  border: ColorToken;
  borderWidth: number;
  action?: string;
};

type Subject = SubjectConfig & {
  detail: string;
  mastery: number;
};

const SUBJECTS: readonly SubjectConfig[] = [
  {
    id: 'physics',
    name: 'Physics',
    Icon: AtomIcon,
    tint: 'blue',
    badge: 'blueSoft',
    card: 'surface',
    border: 'border',
    borderWidth: 1,
  },
  {
    id: 'mathematics',
    name: 'Mathematics',
    Icon: SigmaIcon,
    tint: 'green',
    badge: 'greenSoft',
    card: 'surface',
    border: 'border',
    borderWidth: 1,
  },
  {
    id: 'chemistry',
    name: 'Chemistry',
    Icon: FlaskIcon,
    tint: 'violet',
    badge: 'violetSoft',
    card: 'surface',
    border: 'border',
    borderWidth: 1,
  },
];

type SubjectCardProps = {
  subject: Subject;
  onPress: () => void;
};

function SubjectCard({ subject, onPress }: SubjectCardProps) {
  const styles = useThemedStyles(createStyles);
  const { Icon } = subject;
  const active = Boolean(subject.action);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open ${subject.name}`}
      style={[
        styles.card,
        {
          backgroundColor: colors[subject.card],
          borderColor: colors[subject.border],
          borderWidth: subject.borderWidth,
        },
      ]}
    >
      <View style={[styles.badge, { backgroundColor: colors[subject.badge] }]}>
        <Icon size={25} color={colors[subject.tint]} />
      </View>

      <View style={styles.details}>
        <View style={styles.titleRow}>
          <Text style={styles.cardName}>{subject.name}</Text>
          {active && subject.action ? (
            <View style={styles.actionPill}>
              <Text style={[styles.actionLabel, { color: colors[subject.tint] }]}>
                {subject.action}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.detail}>{subject.detail}</Text>

        <View style={styles.masteryRow}>
          <ProgressBar progress={subject.mastery} fill={colors[subject.tint]} style={styles.masteryBar} />
          <Text style={[styles.masteryValue, { color: colors[subject.tint] }]}>
            {subject.mastery}%
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function SubjectsScreen({ navigation }: RootScreenProps<'Subjects'>) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  const { statusBarStyle } = useTheme();
  const name = useDisplayName();
  const { getSubjectMastery, completedConcepts } = useProgress();
  const { topics, status, error, refresh, getTopicsForSubject, getTopicConceptIds } = useCatalog();
  const { classLevel } = usePreferences();
  const [blockedSubject, setBlockedSubject] = useState<string | null>(null);
  const curriculumAvailable = topics.length > 0;

  const openSubject = (subjectId: SubjectId, subjectName: string) => {
    if (curriculumAvailable) {
      navigation.navigate('SubjectDashboard', { subjectId });
      return;
    }
    if (status === 'error') {
      Alert.alert(
        'Curriculum service unavailable',
        error ?? 'The curriculum could not be loaded. Please try again.',
        [
          { text: 'Retry', onPress: () => { void refresh(); } },
          { text: 'Dismiss', style: 'cancel' },
        ],
      );
      return;
    }
    if (status === 'loading') {
      Alert.alert('Loading curriculum', 'Please wait while the curriculum is loading.');
      return;
    }
    if (!isApiConfigured) {
      Alert.alert(
        'Curriculum unavailable',
        'The app API URL is not configured. Set EXPO_PUBLIC_API_URL and restart Expo.',
      );
      return;
    }
    setBlockedSubject(subjectName);
  };

  return (
    <View style={styles.root}>
      <StatusBar style={statusBarStyle} />
      <View style={styles.body}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle}>Subjects</Text>
            <Text style={styles.headerSubtitle}>{classLevel} • Your learning library</Text>
          </View>
          <Pressable
            style={styles.headerAction}
            onPress={() => navigation.navigate('Search')}
            accessibilityRole="button"
            accessibilityLabel="Search subjects"
          >
            <SearchIcon size={20} color={colors.primary} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 16 }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.summary}>
            <View style={styles.summaryIcon}>
              <MedalIcon size={26} color={lightColors.inkDeep} />
            </View>
            <View style={styles.summaryCopy}>
              <Text style={styles.summaryTitle}>Ready to learn{name ? `, ${name}` : ''}!</Text>
              <Text style={styles.summaryText}>Start a lesson to build your first streak.</Text>
            </View>
          </View>

          {SUBJECTS.map((s) => {
            const studentLevel = toCurriculumLevel(classLevel);
            const subjectTopics = getTopicsForSubject(s.id).filter(
              (topic) => topicLevel(topic) === studentLevel,
            );
            const started = subjectTopics.filter((topic) =>
              getTopicConceptIds(topic.id).some((conceptId) => completedConcepts.includes(conceptId)),
            ).length;
            const detail = curriculumAvailable
              ? `${started} of ${subjectTopics.length} ${studentLevel} ${
                  subjectTopics.length === 1 ? 'topic' : 'topics'
                } started`
              : status === 'error'
                ? 'Curriculum service unavailable'
                : status === 'loading'
                  ? 'Loading curriculum'
                  : isApiConfigured
                    ? 'Curriculum coming soon'
                    : 'Curriculum API not configured';
            return (
              <SubjectCard
                key={s.name}
                subject={{ ...s, mastery: getSubjectMastery(s.id), detail }}
                onPress={() => openSubject(s.id, s.name)}
              />
            );
          })}

          <Pressable
            style={styles.challenge}
            onPress={() => navigation.navigate('Challenge')}
            accessibilityRole="button"
          >
            <CalendarIcon size={24} color={colors.orange} />
            <View style={styles.challengeCopy}>
              <Text style={styles.challengeTitle}>Friday STEM challenge</Text>
              <Text style={styles.challengeText}>Test yourself with 10 random questions</Text>
            </View>
            <View style={styles.challengePill}>
              <Text style={styles.challengeLabel}>TRY NOW</Text>
            </View>
          </Pressable>
        </ScrollView>
      </View>

      <BottomNav active="Subjects" onSelect={navigateToTab(navigation, 'Subjects')} />

      <ComingSoonModal
        visible={blockedSubject !== null}
        onClose={() => setBlockedSubject(null)}
        message={`${blockedSubject ?? 'This subject'} lessons are coming soon. We are still connecting this subject's curriculum.`}
      />
    </View>
  );
}

const createStyles = () => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  body: {
    flex: 1,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 14,
    paddingHorizontal: 18,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontFamily: fonts.regular,
    fontSize: 22,
    lineHeight: 25,
    color: colors.ink,
  },
  headerSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.slate,
  },
  headerAction: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },

  scroll: {
    paddingHorizontal: 18,
    gap: 14,
  },

  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.primarySoft,
    ...shadow.frame,
  },
  summaryIcon: {
    width: 48,
    height: 48,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.yellow,
  },
  summaryCopy: {
    flex: 1,
    gap: 3,
  },
  summaryTitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 16,
    color: colors.ink,
  },
  summaryText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 15,
    color: colors.slate,
  },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 24,
    ...shadow.frame,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: {
    flex: 1,
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardName: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 16,
    color: colors.ink,
  },
  actionPill: {
    height: 24,
    paddingHorizontal: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  actionLabel: {
    fontFamily: fonts.regular,
    fontSize: 10,
    lineHeight: 12,
  },
  detail: {
    fontFamily: fonts.medium,
    fontSize: 10,
    lineHeight: 13,
    color: colors.slate,
  },
  masteryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  masteryBar: {
    flex: 1,
  },
  masteryValue: {
    fontFamily: fonts.regular,
    fontSize: 10,
    lineHeight: 13,
  },

  challenge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  challengeCopy: {
    flex: 1,
    gap: 3,
  },
  challengeTitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 16,
    color: colors.ink,
  },
  challengeText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 15,
    color: colors.slate,
  },
  challengePill: {
    height: 24,
    paddingHorizontal: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.orangeSoft,
  },
  challengeLabel: {
    fontFamily: fonts.regular,
    fontSize: 10,
    lineHeight: 12,
    color: colors.orange,
  },
});