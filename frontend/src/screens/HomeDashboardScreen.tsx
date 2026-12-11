import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BottomNav from '../components/BottomNav';
import { navigateToTab } from '../navigation/tabs';
import { ArrowRightIcon } from '../components/icons';
import { AtomIcon, FlameIcon, FlaskIcon, SearchIcon, SigmaIcon } from '../components/glyphs';
import { colors, fonts, shadow, type SubjectId } from '../theme';
import { useThemedStyles } from '../themeContext';
import { useProfile } from '../profileContext';
import { useDisplayName } from '../displayName';
import { useProgress } from '../progressContext';
import { useOffline } from '../offlineContext';
import { useConnectivity } from '../connectivityContext';
import { useCatalog } from '../catalogContext';
import type { RootScreenProps } from '../navigation/types';
import { GradientFill, shade } from '../components/Gradient';
import { useRewards } from '../useRewards';
import { tipOfTheDay } from '../lib/rewards';
import { usePreferences } from '../preferencesContext';
import { classProgress, firstLessonForClass, studyBatch, MAX_CONCEPTS_PER_SESSION } from '../lib/learningPath';
import { toCurriculumLevel } from '../types/catalog';

const SUBJECT_ART: Record<string, string> = { mathematics: '📐', physics: '🚀', chemistry: '🧪' };

const HERO_GLYPHS = [
  { text: 'π', top: 18, right: 120, size: 26, rotate: '-12deg' },
  { text: '⚛', top: 70, right: 18, size: 30, rotate: '10deg' },
  { text: 'H₂O', top: 128, right: 96, size: 15, rotate: '-6deg' },
  { text: '✦', top: 22, right: 54, size: 14, rotate: '0deg' },
  { text: 'E=mc²', top: 168, right: 22, size: 13, rotate: '8deg' },
  { text: '√x', top: 196, right: 150, size: 17, rotate: '-10deg' },
] as const;

const SUBJECT_ICONS = {
  mathematics: SigmaIcon,
  physics: AtomIcon,
  chemistry: FlaskIcon,
};

export default function HomeDashboardScreen({ navigation }: RootScreenProps<'Home'>) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  const { profile } = useProfile();
  const displayName = useDisplayName();
  const { subjects, getConcept } = useCatalog();
  const { lastConcept, isConceptCompleted, getRecommendedConceptId } = useProgress();
  const offline = useOffline();
  const { isOnline } = useConnectivity();
  const catalog = useCatalog();
  const { classLevel, subjects: chosenSubjects } = usePreferences();
  const level = toCurriculumLevel(classLevel);
  const subjectOrder = useMemo(() => {
    const ids = subjects.map((subject) => String(subject.id));
    const chosen = chosenSubjects.map(String).filter((id) => ids.includes(id));
    return [...chosen, ...ids.filter((id) => !chosen.includes(id))];
  }, [subjects, chosenSubjects]);
  const pathRules = useMemo(() => ({
    isCompleted: isConceptCompleted,
    canStudy: (id: string) => !isConceptCompleted(id) && (isOnline || offline.isDownloaded(id)),
  }), [isConceptCompleted, isOnline, offline]);
  // Start from the student's own class (SS1, SS2 or SS3), not from the first lesson in the catalog.
  const recommendedId = firstLessonForClass(catalog, subjectOrder, level, pathRules) ?? getRecommendedConceptId();
  const resume = lastConcept && !isConceptCompleted(lastConcept.id) &&
      (isOnline || offline.isDownloaded(lastConcept.id)) ? lastConcept : undefined;
  const suggested = recommendedId && (isOnline || offline.isDownloaded(recommendedId)) &&
      !isConceptCompleted(recommendedId) ? getConcept(recommendedId) : undefined;
  const studyTarget = resume ?? suggested;
  const [searchQuery, setSearchQuery] = useState('');
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning ☀️';
    if (hour < 18) return 'Good afternoon 👋';
    return 'Good evening 🌙';
  }, []);
  const openKnowledgeMap = () => navigation.navigate('KnowledgeMap');
  const rewards = useRewards();
  const tip = useMemo(() => tipOfTheDay(), []);
  const studySubject = studyTarget ? getConcept(studyTarget.id)?.subjectIds[0] : undefined;
  const studySubjectInfo = subjects.find((subject) => subject.id === studySubject);
  const studyAccent = studySubjectInfo?.accent ?? colors.primary;
  const upNext = useMemo(
    () => (studyTarget ? studyBatch(catalog, studyTarget.id, pathRules, MAX_CONCEPTS_PER_SESSION) : []),
    [catalog, studyTarget, pathRules],
  );
  const firstName = (displayName || 'Learner').split(' ')[0];
  const streak = profile?.streak ?? 0;
  const xpPct = Math.round((rewards.levelXp / rewards.levelSize) * 100);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Hero: greeting, level and progress on a bright gradient */}
        <View style={[styles.hero, { paddingTop: insets.top + 14 }]}>
          <GradientFill colors={['#4F46E5', '#7C3AED', '#DB2777']} />
          {HERO_GLYPHS.map((glyph) => (
            <Text
              key={glyph.text}
              style={[styles.heroGlyph, { top: insets.top + glyph.top, right: glyph.right, fontSize: glyph.size, transform: [{ rotate: glyph.rotate }] }]}
            >
              {glyph.text}
            </Text>
          ))}
          <View style={styles.greetingRow}>
            <View style={styles.greetingCopy}>
              <Text style={styles.eyebrow}>{greeting}</Text>
              <Text style={styles.name}>Hi, {firstName}!</Text>
              <Text style={styles.heroLine}>Ready to level up your {level} brain? 🧠</Text>
            </View>
            <Pressable
              style={styles.avatar}
              onPress={() => navigation.navigate('Profile')}
              accessibilityRole="button"
              accessibilityLabel={`Open your profile, level ${rewards.level}`}
            >
              <Text style={styles.avatarInitial}>{firstName.charAt(0).toUpperCase()}</Text>
            </Pressable>
          </View>

          <View style={styles.statsGlass} accessibilityLabel={`Level ${rewards.level}, ${rewards.levelTitle}, ${rewards.xp} XP, ${streak} day streak, ${rewards.earnedCount} badges`}>
            <View style={styles.levelBubble}>
              <Text style={styles.levelBubbleNumber}>{rewards.level}</Text>
              <Text style={styles.levelBubbleLabel}>LEVEL</Text>
            </View>
            <View style={styles.statsCopy}>
              <View style={styles.statsTop}>
                <Text style={styles.levelTitle}>{rewards.levelTitle}</Text>
                <Text style={styles.xpText}>{rewards.xp} XP</Text>
              </View>
              <View style={styles.xpTrack}>
                <View style={[styles.xpFill, { width: `${Math.max(xpPct, 4)}%` }]} />
              </View>
              <Text style={styles.xpMeta}>{rewards.levelSize - rewards.levelXp} XP to level {rewards.level + 1}</Text>
            </View>
          </View>
          <View style={styles.pillRow}>
            <View style={styles.statPill}>
              <FlameIcon size={15} color="#FFB020" />
              <Text style={styles.statPillText}>{streak}-day streak</Text>
            </View>
            <View style={styles.statPill}>
              <Text style={styles.statPillEmoji}>🏅</Text>
              <Text style={styles.statPillText}>{rewards.earnedCount} {rewards.earnedCount === 1 ? 'badge' : 'badges'}</Text>
            </View>
            <View style={styles.statPill}>
              <Text style={styles.statPillEmoji}>🎓</Text>
              <Text style={styles.statPillText}>{level}</Text>
            </View>
          </View>
        </View>

        <View style={styles.content}>
          {/* Today's mission */}
          {studyTarget ? (
            <View style={styles.missionCard}>
              <GradientFill colors={[shade(studyAccent, 0.12), studyAccent, shade(studyAccent, -0.35)]} />
              <Text style={styles.missionArt}>{SUBJECT_ART[studySubject ?? ''] ?? '✨'}</Text>
              <View style={styles.missionTag}>
                <Text style={styles.missionTagText}>{resume ? '⏯  PICK UP WHERE YOU STOPPED' : "🎯  TODAY'S MISSION"}</Text>
              </View>
              <Text style={styles.missionSubject}>{studySubjectInfo?.name ?? 'STEM'} · {level}</Text>
              <Text style={styles.missionTitle} numberOfLines={2}>{studyTarget.title}</Text>
              <View style={styles.missionSteps}>
                {upNext.map((id, index) => (
                  <View key={id} style={styles.missionStep}>
                    <View style={[styles.missionDot, index === 0 && styles.missionDotActive]}>
                      <Text style={[styles.missionDotText, index === 0 && { color: shade(studyAccent, -0.2) }]}>{index + 1}</Text>
                    </View>
                    {index < upNext.length - 1 ? <View style={styles.missionLine} /> : null}
                  </View>
                ))}
                <Text style={styles.missionFlag}>🏁</Text>
              </View>
              <View style={styles.missionFooter}>
                <Pressable
                  accessibilityRole="button"
                  style={styles.missionButton}
                  onPress={() => navigation.navigate('ConceptDetails', { conceptId: studyTarget.id })}
                >
                  <Text style={[styles.missionButtonText, { color: shade(studyAccent, -0.25) }]}>{resume ? 'Continue' : "Let's go"}</Text>
                  <ArrowRightIcon size={18} color={shade(studyAccent, -0.25)} />
                </Pressable>
                <View style={styles.missionReward}>
                  <Text style={styles.missionRewardText}>⚡ +{upNext.length * 25} XP</Text>
                </View>
              </View>
              <Text style={styles.missionMeta}>
                {upNext.length} linked {upNext.length === 1 ? 'lesson' : 'lessons'}, then one quick check
              </Text>
            </View>
          ) : (
            <View style={styles.missionCard}>
              <GradientFill colors={['#10B981', '#059669', '#047857']} />
              <Text style={styles.missionArt}>🏆</Text>
              <Text style={styles.missionSubject}>ALL CAUGHT UP</Text>
              <Text style={styles.missionTitle}>Every open lesson is mastered 🎉</Text>
              <Text style={styles.missionMeta}>Explore the Knowledge Map or try a topic quiz.</Text>
            </View>
          )}

          {/* Subjects */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>📚 Your {level} subjects</Text>
            <Pressable onPress={() => navigation.navigate('Subjects')} hitSlop={8}>
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          </View>
          <View style={styles.subjectGrid}>
            {subjectOrder.map((subjectId) => {
              const subject = subjects.find((item) => String(item.id) === subjectId);
              if (!subject) return null;
              const Icon = SUBJECT_ICONS[subjectId as keyof typeof SUBJECT_ICONS] ?? AtomIcon;
              const { done, total } = classProgress(catalog, subjectId, level, isConceptCompleted);
              const pct = total ? Math.round((done / total) * 100) : 0;
              return (
                <Pressable
                  key={subjectId}
                  style={styles.subjectCard}
                  onPress={() => navigation.navigate('SubjectDashboard', { subjectId: subject.id as SubjectId })}
                  accessibilityRole="button"
                  accessibilityLabel={`${subject.name}: ${done} of ${total} ${level} lessons mastered`}
                >
                  <View style={styles.subjectIcon}>
                    <GradientFill colors={[shade(subject.accent, 0.2), shade(subject.accent, -0.2)]} />
                    <View><Icon size={22} color="#FFFFFF" strokeWidth={1.4} /></View>
                  </View>
                  <Text style={styles.subjectName} numberOfLines={1}>{subject.name}</Text>
                  <Text style={styles.subjectPct}>{pct}%</Text>
                  <View style={[styles.subjectTrack, { backgroundColor: subject.soft }]}>
                    <View style={[styles.subjectFill, { width: `${Math.max(pct, 5)}%`, backgroundColor: subject.accent }]} />
                  </View>
                  <Text style={styles.subjectMeta}>{done} of {total} lessons</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Did you know? */}
          <View style={styles.tipCard}>
            <GradientFill colors={['#FFF7D6', '#FFE3C2']} />
            <View style={styles.tipBulb}><Text style={styles.tipEmoji}>💡</Text></View>
            <View style={styles.tipCopy}>
              <Text style={styles.tipLabel}>DID YOU KNOW?</Text>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          </View>

          {/* Search */}
          <View style={styles.searchField}>
            <SearchIcon size={18} color={colors.primary} />
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search any topic, e.g. moles, vectors…"
              placeholderTextColor={colors.slate}
              returnKeyType="search"
              accessibilityLabel="Search curriculum concepts"
              onSubmitEditing={() => navigation.navigate('Search', { query: searchQuery.trim() })}
            />
            <Pressable
              style={styles.searchGo}
              onPress={() => navigation.navigate('Search', { query: searchQuery.trim() })}
              accessibilityRole="button"
              accessibilityLabel="Search concepts"
            >
              <ArrowRightIcon size={16} color="#FFFFFF" />
            </Pressable>
          </View>

          {/* Knowledge Map */}
          <Pressable
            style={styles.mapCard}
            onPress={() => openKnowledgeMap()}
            accessibilityRole="button"
            accessibilityLabel="Open the Knowledge Map"
          >
            <GradientFill colors={['#111A44', '#26206B', '#3B1F7A']} />
            <View style={styles.mapDecor}>
              <View style={styles.mapLineOne} />
              <View style={styles.mapLineTwo} />
              <View style={styles.mapLineThree} />
              <View style={styles.mapNodeCenter} />
              <View style={styles.mapNodeOne} />
              <View style={styles.mapNodeTwo} />
              <View style={styles.mapNodeThree} />
            </View>
            <Text style={styles.mapEyebrow}>🕸  YOUR CURRICULUM, CONNECTED</Text>
            <Text style={styles.mapTitle}>Knowledge Map</Text>
            <Text style={styles.mapDescription}>
              See how Maths, Physics and Chemistry link up, and find your next place to learn.
            </Text>
            <View style={styles.mapAction}>
              <Text style={styles.mapActionText}>Explore the map</Text>
              <ArrowRightIcon size={16} color="#16204A" />
            </View>
          </Pressable>
        </View>
      </ScrollView>
      <BottomNav active="Home" onSelect={navigateToTab(navigation, 'Home')} />
    </View>
  );
}

const WHITE_70 = 'rgba(255,255,255,0.72)';
const GLASS = 'rgba(255,255,255,0.16)';

const createStyles = () => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: 18, gap: 18, marginTop: -26 },

  hero: { paddingHorizontal: 20, paddingBottom: 46, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden', gap: 16 },
  heroGlyph: { position: 'absolute', color: 'rgba(255,255,255,0.18)', fontFamily: fonts.extrabold },
  greetingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greetingCopy: { flex: 1, gap: 2 },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 14, color: WHITE_70 },
  name: { fontFamily: fonts.extrabold, fontSize: 32, lineHeight: 38, color: '#FFFFFF' },
  heroLine: { fontFamily: fonts.medium, fontSize: 13, color: 'rgba(255,255,255,0.9)' },
  avatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFD84D', borderWidth: 3, borderColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontFamily: fonts.extrabold, fontSize: 26, color: '#3B1F7A' },

  statsGlass: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 22, backgroundColor: GLASS, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  levelBubble: { width: 62, height: 62, borderRadius: 20, backgroundColor: '#FFD84D', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-4deg' }] },
  levelBubbleNumber: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 28, color: '#16204A' },
  levelBubbleLabel: { fontFamily: fonts.extrabold, fontSize: 9, letterSpacing: 1, color: '#16204A' },
  statsCopy: { flex: 1, gap: 7 },
  statsTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  levelTitle: { fontFamily: fonts.extrabold, fontSize: 19, color: '#FFFFFF' },
  xpText: { fontFamily: fonts.extrabold, fontSize: 14, color: '#FFD84D' },
  xpTrack: { height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  xpFill: { height: 10, borderRadius: 5, backgroundColor: '#FFD84D' },
  xpMeta: { fontFamily: fonts.medium, fontSize: 11, color: WHITE_70 },
  pillRow: { flexDirection: 'row', gap: 8 },
  statPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: GLASS },
  statPillEmoji: { fontSize: 13 },
  statPillText: { fontFamily: fonts.bold, fontSize: 12, color: '#FFFFFF' },

  missionCard: { padding: 20, borderRadius: 28, overflow: 'hidden', gap: 8, ...shadow.card },
  missionArt: { position: 'absolute', right: -6, top: -4, fontSize: 92, opacity: 0.28, transform: [{ rotate: '12deg' }] },
  missionTag: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.22)' },
  missionTagText: { fontFamily: fonts.extrabold, fontSize: 10, letterSpacing: 0.7, color: '#FFFFFF' },
  missionSubject: { marginTop: 4, fontFamily: fonts.bold, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  missionTitle: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 31, color: '#FFFFFF', maxWidth: '88%' },
  missionSteps: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  missionStep: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  missionDot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'rgba(255,255,255,0.75)', backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  missionDotActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF', transform: [{ scale: 1.12 }] },
  missionDotText: { fontFamily: fonts.extrabold, fontSize: 13, color: '#FFFFFF' },
  missionLine: { flex: 1, height: 3, marginHorizontal: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.4)' },
  missionFlag: { width: 30, textAlign: 'center', fontSize: 22 },
  missionFooter: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  missionButton: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 22, height: 50, borderRadius: 25, backgroundColor: '#FFFFFF', ...shadow.frame },
  missionButtonText: { fontFamily: fonts.extrabold, fontSize: 16 },
  missionReward: { paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: '#FFD84D', justifyContent: 'center' },
  missionRewardText: { fontFamily: fonts.extrabold, fontSize: 13, color: '#16204A' },
  missionMeta: { fontFamily: fonts.medium, fontSize: 12, color: 'rgba(255,255,255,0.88)' },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: -6 },
  sectionTitle: { fontFamily: fonts.extrabold, fontSize: 19, color: colors.ink },
  seeAll: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  subjectGrid: { flexDirection: 'row', gap: 10 },
  subjectCard: { flex: 1, minWidth: 0, padding: 12, borderRadius: 22, gap: 5, backgroundColor: colors.surface, ...shadow.frame },
  subjectIcon: { width: 44, height: 44, borderRadius: 15, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  subjectName: { fontFamily: fonts.extrabold, fontSize: 13, color: colors.ink },
  subjectPct: { fontFamily: fonts.extrabold, fontSize: 22, color: colors.ink },
  subjectTrack: { height: 7, borderRadius: 4, overflow: 'hidden' },
  subjectFill: { height: 7, borderRadius: 4 },
  subjectMeta: { fontFamily: fonts.semibold, fontSize: 10, color: colors.slate },

  tipCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, overflow: 'hidden' },
  tipBulb: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  tipEmoji: { fontSize: 26 },
  tipCopy: { flex: 1, gap: 4 },
  tipLabel: { fontFamily: fonts.extrabold, fontSize: 11, letterSpacing: 0.8, color: '#D9480F' },
  tipText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: '#3A2A12' },

  searchField: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 8, borderRadius: 28, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primarySoft },
  searchInput: { flex: 1, paddingVertical: 0, fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  searchGo: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },

  mapCard: { minHeight: 220, overflow: 'hidden', padding: 20, borderRadius: 28, ...shadow.frame },
  mapDecor: { position: 'absolute', width: 160, height: 140, right: 0, top: 14 },
  mapLineOne: { position: 'absolute', width: 64, height: 2, right: 40, top: 46, backgroundColor: '#7C83D6', transform: [{ rotate: '29deg' }] },
  mapLineTwo: { position: 'absolute', width: 58, height: 2, right: 42, top: 76, backgroundColor: '#7C83D6', transform: [{ rotate: '-31deg' }] },
  mapLineThree: { position: 'absolute', width: 60, height: 2, right: 86, top: 64, backgroundColor: '#7C83D6', transform: [{ rotate: '8deg' }] },
  mapNodeCenter: { position: 'absolute', width: 24, height: 24, right: 66, top: 52, borderRadius: 12, backgroundColor: '#FFD84D', borderWidth: 4, borderColor: '#3B3F8F' },
  mapNodeOne: { position: 'absolute', width: 16, height: 16, right: 26, top: 24, borderRadius: 8, backgroundColor: '#8FB8FF', borderWidth: 3, borderColor: '#3B3F8F' },
  mapNodeTwo: { position: 'absolute', width: 16, height: 16, right: 24, top: 92, borderRadius: 8, backgroundColor: '#5EEAD4', borderWidth: 3, borderColor: '#3B3F8F' },
  mapNodeThree: { position: 'absolute', width: 14, height: 14, right: 130, top: 70, borderRadius: 7, backgroundColor: '#F9A8D4', borderWidth: 3, borderColor: '#3B3F8F' },
  mapEyebrow: { fontFamily: fonts.extrabold, fontSize: 10, letterSpacing: 0.9, color: '#FFD84D' },
  mapTitle: { marginTop: 44, fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 31, color: '#FFFFFF' },
  mapDescription: { maxWidth: 290, marginTop: 6, fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: '#D5DBF3' },
  mapAction: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, paddingHorizontal: 16, height: 42, borderRadius: 21, backgroundColor: '#FFD84D' },
  mapActionText: { fontFamily: fonts.extrabold, fontSize: 13, color: '#16204A' },
});
