import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon } from '../components/icons';
import { ProgressBar } from '../components/PracticeUI';
import { useCatalog } from '../catalogContext';
import { useOffline } from '../offlineContext';
import { answerHash, coverageFeedback, markOffline, summariseOffline, type OfflineMark } from '../lib/offlineGrading';
import { useConnectivity } from '../connectivityContext';
import { useProgress } from '../progressContext';
import { checkAnswer, submitConceptQuiz, type CheckResult, type ConceptQuizSubmitResult } from '../lib/assessmentApi';
import { findAvailableConcept, nextOnGraph, nextTopicLesson } from '../lib/learningPath';
import { prettyMath } from '../lib/mathText';
import { colors, fonts } from '../theme';
import { useTheme, useThemedStyles } from '../themeContext';
import { type QuizQuestion } from '../types/catalog';
import type { ConceptAssessmentScore, RootScreenProps } from '../navigation/types';
import { BadgeGrid, Confetti } from '../components/Rewards';
import { useRewards } from '../useRewards';
import { newlyEarned, XP_PER_MASTERED_LESSON } from '../lib/rewards';

export default function ConceptQuizScreen({ navigation, route }: RootScreenProps<'ConceptQuiz'>) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  const { statusBarStyle } = useTheme();
  const catalog = useCatalog();
  const { getConcept } = catalog;
  const { refresh: refreshProgress, isConceptCompleted } = useProgress();
  const offline = useOffline();
  const { isOnline } = useConnectivity();
  const { conceptId, returnToConceptId, topicId: routeTopicId } = route.params;
  const concept = getConcept(conceptId);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [checked, setChecked] = useState<CheckResult | null>(null);
  const [result, setResult] = useState<ConceptQuizSubmitResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markedOffline, setMarkedOffline] = useState(false);
  const marks = useRef<Record<string, OfflineMark>>({});

  useEffect(() => {
    let active = true;
    void offline.ensureQuestions(conceptId).then((items) => {
      if (!active) return;
      setQuestions(items ?? []);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [conceptId, offline.ensureQuestions]);

  const question = questions[index];
  const response = question ? responses[question.id] ?? '' : '';
  const isLast = index === questions.length - 1;

  const graphLinks = (ids: readonly string[] | undefined, names: readonly string[] | undefined) =>
    (ids ?? []).map((id, i) => ({ id, name: names?.[i] ?? null }));

  /** Mark one answer on the phone from its hashed key (no network needed). */
  const checkLocally = (item: QuizQuestion, value: string): CheckResult => {
    const mark = markOffline(item, value);
    marks.current[item.id] = mark;
    const key = item.offlineKey?.answerHash;
    const correctOptionId = key
      ? item.options?.find((option) => answerHash(item.id, option.id) === key)?.id ?? null
      : null;
    return {
      questionId: item.id,
      conceptId,
      correct: mark.correct,
      correctOptionId,
      explanation: mark.correct === null
        ? 'This answer could not be graded on this device. It will be sent with your quiz for server grading.'
        : coverageFeedback(mark.coverage),
      prerequisites: [],
      relatedConcepts: [],
    };
  };

  const finishLocally = (payload: { questionId: string; response: string | null }[]) => {
    const all = questions.map((item) => marks.current[item.id] ?? markOffline(item, responses[item.id] ?? null));
    const summary = summariseOffline(questions, all);
    offline.queueQuizAttempt({
      kind: 'concept',
      targetId: conceptId,
      responses: payload,
      offlineScorePct: summary.scorePct,
      offlinePassed: summary.passed,
      markingMs: all.reduce((sum, mark) => sum + mark.ms, 0),
    });
    setMarkedOffline(true);
    setResult({
      conceptId,
      correct: summary.correct,
      total: summary.total,
      scorePct: summary.scorePct,
      passed: summary.passed,
      // Recommendations come from the cached knowledge graph, so they work offline too.
      prerequisites: graphLinks(concept?.prerequisiteIds, concept?.prerequisites),
      relatedConcepts: graphLinks(concept?.relatedConceptIds, concept?.related),
    });
  };

  const advance = async () => {
    if (!question || !response.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!checked) {
        if (!isOnline) {
          setChecked(checkLocally(question, response.trim()));
          return;
        }
        try {
          setChecked(await checkAnswer(conceptId, question.id, response.trim()));
        } catch {
          setChecked(checkLocally(question, response.trim()));
        }
        return;
      }
      if (!isLast) {
        setIndex((current) => current + 1);
        setChecked(null);
        return;
      }
      const payload = questions.map((item) => ({
        questionId: item.id,
        response: responses[item.id]?.trim() || null,
      }));
      if (!isOnline) {
        finishLocally(payload);
        return;
      }
      try {
        const submission = await submitConceptQuiz(conceptId, payload);
        setResult(submission);
        if (submission.scorePct === 100) await refreshProgress();
      } catch {
        finishLocally(payload);
      }
    } finally {
      setBusy(false);
    }
  };

  const topicId = routeTopicId ?? concept?.topicIds[0];
  const assessmentIds = route.params.assessmentIds ?? [conceptId];
  const canContinue = (id: string) =>
    id !== conceptId && !isConceptCompleted(id) && (isOnline || offline.isDownloaded(id));
  const canOpenLesson = (id: string) =>
    !assessmentIds.includes(id)
    && !isConceptCompleted(id)
    && (isOnline || offline.isDownloaded(id));
  const remainingAssessments = assessmentIds.slice(assessmentIds.indexOf(conceptId) + 1);
  const nextAssessment = remainingAssessments[0];
  const continueAssessment = (assessmentResults = route.params.assessmentResults) => {
    if (nextAssessment) navigation.replace('ConceptQuiz', {
      conceptId: nextAssessment, topicId, assessmentIds, returnToConceptId, assessmentResults,
    });
  };
  const order = topicId ? catalog.getTopicConceptIds(topicId) : [];
  const position = order.indexOf(assessmentIds[assessmentIds.length - 1] ?? conceptId);
  const buildSessionResults = (latest: ConceptQuizSubmitResult): ConceptAssessmentScore[] => [
    ...(route.params.assessmentResults ?? []).filter((item) => item.conceptId !== latest.conceptId),
    { conceptId: latest.conceptId, correct: latest.correct, total: latest.total, scorePct: latest.scorePct },
  ];
  const masteredInSession = new Set(
    (result ? buildSessionResults(result) : route.params.assessmentResults ?? [])
      .filter((item) => item.scorePct === 100)
      .map((item) => item.conceptId),
  );
  const sessionMasteredIds = Array.from(masteredInSession);
  const rewardsAfter = useRewards({ add: sessionMasteredIds });
  const rewardsBefore = useRewards({ remove: sessionMasteredIds });
  const earnedBadges = newlyEarned(rewardsBefore, rewardsAfter);
  // Walk the knowledge graph from the last lesson of this session to the next connected lesson.
  const graphNext = nextOnGraph(
    catalog,
    assessmentIds[assessmentIds.length - 1] ?? conceptId,
    {
      canStudy: (id) => canContinue(id) && !assessmentIds.includes(id),
      isCompleted: (id) => isConceptCompleted(id) || masteredInSession.has(id),
    },
    new Set(assessmentIds),
  );
  const next = graphNext ?? nextTopicLesson(catalog, catalog.topics, topicId, canContinue);
  const fallbackFollowing = position < 0 ? undefined : order.slice(position + 1)
    .find(canOpenLesson);
  const fallbackNextTopic = nextTopicLesson(catalog, catalog.topics, topicId, canOpenLesson);
  const fallbackConcept = findAvailableConcept(
    catalog.concepts,
    assessmentIds,
    concept?.subjectIds ?? [],
    canContinue,
  );
  const openConcept = (id: string, contextTopicId?: string) => {
    const target = getConcept(id);
    const targetTopicId = contextTopicId && target?.topicIds.includes(contextTopicId)
      ? contextTopicId
      : target?.topicIds[0];
    navigation.navigate('ConceptLearning', {
      conceptId: id,
      topicId: targetTopicId,
      lessonIds: [id],
      assessmentIds: [id],
    });
  };
  const openRecommendedConcept = async (candidate: { conceptId: string; topicId?: string }) => {
    const target = await catalog.loadConcept(candidate.conceptId);
    const lesson = await offline.ensureLesson(candidate.conceptId);
    if (!lesson?.some((item) => item.contentText.trim())) {
      Alert.alert(
        'Lesson unavailable',
        'This concept does not currently have lesson content. Explore the Knowledge Map to choose another concept.',
      );
      return;
    }
    navigation.replace('ConceptLearning', {
      conceptId: candidate.conceptId,
      topicId: candidate.topicId ?? target?.topicIds[0],
    });
  };

  useEffect(() => {
    // One combined assessment: move straight on to the next lesson's questions.
    if (result && nextAssessment) continueAssessment(buildSessionResults(result));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  if (loading || (result && nextAssessment)) {
    return (
      <View style={[styles.root, styles.centered]}>
        <StatusBar style={statusBarStyle} />
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (questions.length === 0) {
    return (
      <View style={[styles.root, styles.centered]}>
        <StatusBar style={statusBarStyle} />
        <Text style={styles.message}>No assessment questions are cached for this concept.</Text>
        <Pressable style={styles.secondaryButton} onPress={() => nextAssessment ? continueAssessment() : next ? openConcept(next.conceptId, next.topicId) : navigation.goBack()}>
          <Text style={styles.secondaryText}>{nextAssessment ? 'Next assessment' : next ? 'Continue studying' : 'Back to topic'}</Text>
        </Pressable>
      </View>
    );
  }

  if (result) {
    const sessionResults = buildSessionResults(result);
    const failedResults = sessionResults.filter((item) => item.scorePct < 100);
    const mastered = result.scorePct === 100;
    const relatedNext = result.relatedConcepts.find(
      (item) => canContinue(item.id) && getConcept(item.id)?.hasLesson,
    );
    const continuationTarget = next
      ?? (relatedNext ? { conceptId: relatedNext.id } : undefined)
      ?? (fallbackFollowing ? { conceptId: fallbackFollowing, topicId } : undefined)
      ?? fallbackNextTopic
      ?? (fallbackConcept
        ? { conceptId: fallbackConcept.id, topicId: fallbackConcept.topicIds[0] }
        : undefined)
      ?? (returnToConceptId ? { conceptId: returnToConceptId } : undefined);
    const continuationTitle = continuationTarget
      ? getConcept(continuationTarget.conceptId)?.title
      : undefined;

    return (
      <View style={styles.root}>
        <StatusBar style={statusBarStyle} />
        <ScrollView contentContainerStyle={[styles.result, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 24 }]}>
          {!nextAssessment && failedResults.length === 0 ? (
            <View style={styles.celebrate}>
              <Text style={styles.celebrateEmoji}>🎉</Text>
              <Text style={styles.celebrateTitle}>
                {sessionResults.length > 1 ? `All ${sessionResults.length} lessons mastered!` : 'Lesson mastered!'}
              </Text>
              <View style={styles.xpPill}>
                <Text style={styles.xpText}>+{sessionResults.length * XP_PER_MASTERED_LESSON} XP</Text>
              </View>
              <Text style={styles.message}>
                Level {rewardsAfter.level} · {rewardsAfter.levelTitle} · {rewardsAfter.xp} XP in total
              </Text>
              {earnedBadges.length ? (
                <View style={styles.newBadges}>
                  <Text style={styles.newBadgesLabel}>NEW BADGE{earnedBadges.length > 1 ? 'S' : ''} UNLOCKED</Text>
                  <BadgeGrid badges={earnedBadges} />
                </View>
              ) : null}
            </View>
          ) : (
            <CheckCircleIcon size={48} color={mastered ? colors.success : colors.orange} />
          )}
          {nextAssessment ? (
            <>
              <Text style={styles.resultTitle}>Concept check complete</Text>
              <Text style={styles.message}>
                {mastered
                  ? `${concept?.title ?? 'This concept'}: 100%`
                  : `${concept?.title ?? 'This concept'}: ${result.scorePct}%. Finish the remaining checks, then review each concept below 100%.`}
              </Text>
              <Text style={styles.score}>{result.correct} / {result.total}</Text>
              <Text style={styles.message}>graded questions correct</Text>
              <Pressable style={styles.primaryButton} onPress={() => continueAssessment(sessionResults)}>
                <Text style={styles.primaryText}>
                  Next concept assessment: {getConcept(nextAssessment)?.title ?? 'Continue'}
                </Text>
                <ArrowRightIcon size={18} color={colors.onPrimary} />
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.resultTitle}>
                {failedResults.length ? 'Revise the lessons not yet mastered' : 'Your results'}
              </Text>
              <Text style={styles.message}>
                Each lesson is scored on its own. Revise any lesson below 100% and retake its questions.
              </Text>
              <View style={styles.assessmentList}>
                {sessionResults.map((item) => {
                  const assessedConcept = getConcept(item.conceptId);
                  const needsReview = item.scorePct < 100;
                  return (
                    <View key={item.conceptId} style={styles.assessmentCard}>
                      <View style={styles.assessmentHeader}>
                        <Text style={styles.assessmentTitle}>
                          {assessedConcept?.title ?? item.conceptId}
                        </Text>
                        <Text style={[styles.assessmentScore, needsReview && styles.assessmentNeedsReview]}>
                          {item.scorePct}%
                        </Text>
                      </View>
                      <Text style={styles.message}>
                        {item.total > 0
                          ? `${item.correct} / ${item.total} graded questions correct`
                          : 'No answers could be graded'}
                      </Text>
                      {needsReview ? (
                        <Pressable
                          style={styles.reviewButton}
                          onPress={() => openConcept(item.conceptId, topicId)}
                          accessibilityRole="button"
                          accessibilityLabel={`Review ${assessedConcept?.title ?? item.conceptId}`}
                        >
                          <Text style={styles.reviewButtonText}>
                            Review: {assessedConcept?.title ?? 'this concept'}
                          </Text>
                          <ArrowRightIcon size={17} color={colors.primary} />
                        </Pressable>
                      ) : (
                        <Text style={styles.masteredLabel}>Mastered</Text>
                      )}
                    </View>
                  );
                })}
              </View>
              {continuationTarget ? (
                <Pressable
                  style={failedResults.length ? styles.secondaryButton : styles.primaryButton}
                  onPress={() => void openRecommendedConcept(continuationTarget)}
                  accessibilityRole="button"
                >
                  <Text style={failedResults.length ? styles.secondaryText : styles.primaryText}>
                    {failedResults.length ? 'Skip revision for now: ' : 'Continue to next lesson'}
                    {continuationTitle ? `${failedResults.length ? '' : ': '}${continuationTitle}` : ''}
                  </Text>
                  {failedResults.length ? null : <ArrowRightIcon size={18} color={colors.onPrimary} />}
                </Pressable>
              ) : (
                <Pressable
                  style={styles.primaryButton}
                  onPress={() => navigation.navigate('KnowledgeMap')}
                  accessibilityRole="button"
                >
                  <Text style={styles.primaryText}>Explore the Knowledge Map</Text>
                  <ArrowRightIcon size={18} color={colors.onPrimary} />
                </Pressable>
              )}
            </>
          )}
          {markedOffline ? (
            <Text style={styles.offlineNote}>
              Marked on this phone. Your result will be confirmed and saved when you are back online.
            </Text>
          ) : null}
          <Pressable style={styles.secondaryButton} onPress={() => navigation.goBack()}>
            <Text style={styles.secondaryText}>Back to learning</Text>
          </Pressable>
        </ScrollView>
        {!nextAssessment && failedResults.length === 0 ? <Confetti /> : null}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style={statusBarStyle} />
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable onPress={() => navigation.goBack()} accessibilityLabel="Go back">
          <ArrowLeftIcon size={22} color={colors.ink} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>
            {assessmentIds.length > 1
              ? `ASSESSMENT · LESSON ${assessmentIds.indexOf(conceptId) + 1} OF ${assessmentIds.length}`
              : 'CONCEPT CHECK'}
          </Text>
          <Text style={styles.headerTitle}>{concept?.title ?? 'Assessment'}</Text>
        </View>
        <Text style={styles.counter}>{index + 1} / {questions.length}</Text>
      </View>
      <ProgressBar progress={((index + 1) / questions.length) * 100} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={styles.questionType}>{question.type === 'mcq' ? 'MULTIPLE CHOICE' : 'WRITTEN RESPONSE'}</Text>
        <Text style={styles.question}>{prettyMath(question.prompt)}</Text>
        {question.type === 'mcq' ? (
          <View style={styles.options}>
            {question.options?.map((option) => {
              const active = response === option.id;
              const correctOption = checked?.correctOptionId === option.id;
              const wrongSelection = checked?.correct === false && active;
              return (
                <Pressable
                  key={option.id}
                  style={[
                    styles.option,
                    active && !checked && styles.optionActive,
                    correctOption && styles.optionCorrect,
                    wrongSelection && styles.optionWrong,
                  ]}
                  onPress={() => {
                    if (!checked) setResponses((current) => ({ ...current, [question.id]: option.id }));
                  }}
                  disabled={Boolean(checked)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active, disabled: Boolean(checked) }}
                >
                  <Text style={styles.optionLabel}>{option.label}</Text>
                  <Text style={styles.optionText}>{prettyMath(option.text)}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <TextInput
            style={styles.answerInput}
            value={response}
            onChangeText={(value) => {
              if (!checked) setResponses((current) => ({ ...current, [question.id]: value }));
            }}
            placeholder="Write your response"
            placeholderTextColor={colors.slate}
            multiline
            editable={!checked}
            textAlignVertical="top"
          />
        )}
        {checked ? (
          <Text style={[styles.feedback, checked.correct ? styles.correct : styles.incorrect]}>
            {checked.correct === true
              ? 'Correct'
              : checked.correct === false
                ? checked.correctOptionId
                  ? 'Not quite. The correct option is highlighted.'
                  : checked.explanation ?? 'Not quite.'
                : checked.explanation ?? 'This answer could not be graded and was not included in the score.'}
          </Text>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={[styles.primaryButton, (!response.trim() || busy) && styles.disabled]} onPress={() => void advance()} disabled={!response.trim() || busy}>
          {busy ? <ActivityIndicator color={colors.onPrimary} /> : (
            <>
              <Text style={styles.primaryText}>{!checked ? 'Check answer' : isLast ? 'Finish assessment' : 'Next question'}</Text>
              <ArrowRightIcon size={18} color={colors.onPrimary} />
            </>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const createStyles = () => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  celebrate: { alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  celebrateEmoji: { fontSize: 64, lineHeight: 76 },
  celebrateTitle: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 32, color: colors.ink, textAlign: 'center' },
  xpPill: { paddingHorizontal: 18, height: 40, borderRadius: 999, backgroundColor: colors.yellow, justifyContent: 'center' },
  xpText: { fontFamily: fonts.extrabold, fontSize: 18, color: '#16204A' },
  newBadges: { alignSelf: 'stretch', gap: 10, marginTop: 6 },
  newBadgesLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.6, color: colors.primary, textAlign: 'center' },
  centered: { alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 24 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingBottom: 14 },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
  headerTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink },
  counter: { fontFamily: fonts.bold, color: colors.slate },
  content: { padding: 18, gap: 18 },
  questionType: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate },
  question: { fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 29, color: colors.ink },
  options: { gap: 10 },
  option: { minHeight: 54, padding: 15, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 12 },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionCorrect: { borderColor: colors.success, backgroundColor: colors.greenSoft },
  optionWrong: { borderColor: colors.orange, backgroundColor: colors.orangeSoft },
  optionLabel: { fontFamily: fonts.bold, color: colors.primary },
  optionText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: colors.ink },
  answerInput: { minHeight: 120, padding: 15, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  feedback: { fontFamily: fonts.bold, fontSize: 14 },
  correct: { color: colors.success },
  incorrect: { color: colors.orange },
  offlineNote: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.slate, textAlign: 'center' },
  error: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.orange },
  primaryButton: { minHeight: 52, borderRadius: 12, paddingHorizontal: 18, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  primaryText: { fontFamily: fonts.bold, color: colors.onPrimary },
  disabled: { opacity: 0.45 },
  secondaryButton: { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  message: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.slate, textAlign: 'center' },
  result: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, gap: 14 },
  resultTitle: { fontFamily: fonts.extrabold, fontSize: 24, color: colors.ink, textAlign: 'center' },
  score: { fontFamily: fonts.extrabold, fontSize: 38, color: colors.primary },
  assessmentList: { width: '100%', gap: 12 },
  assessmentCard: { width: '100%', padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.surface },
  assessmentHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  assessmentTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  assessmentScore: { fontFamily: fonts.extrabold, fontSize: 18, color: colors.success },
  assessmentNeedsReview: { color: colors.orange },
  masteredLabel: { fontFamily: fonts.bold, fontSize: 13, color: colors.success },
  reviewButton: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.canvas, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reviewButtonText: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
});