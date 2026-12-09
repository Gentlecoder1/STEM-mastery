"""Server-side quiz checking and submission.

The client never receives answer keys; it submits a response and the backend
grades it (``/check``) and, on completion, grades the full topic quiz and
persists the topic result to Supabase.
"""

from __future__ import annotations

import logging

import httpx
from fastapi import APIRouter, HTTPException, status

from app.api.deps import LearnerStateDep, RepositoryDep
from app.core.auth import CurrentUserDep
from app.models.assessment import (
    CheckRequest,
    CheckResponse,
    ConceptQuizSubmitRequest,
    ConceptQuizSubmitResponse,
    TopicQuizSubmitRequest,
    TopicQuizSubmitResponse,
)
from app.repositories.learner_state import SupabaseNotConfiguredError
from app.services import grading

logger = logging.getLogger("stem_mastery")

router = APIRouter(tags=["assessment"])


@router.post("/concepts/{concept_id}/quiz/check", response_model=CheckResponse)
async def check_question(
    concept_id: str,
    request: CheckRequest,
    repo: RepositoryDep,
    user: CurrentUserDep,
) -> CheckResponse:
    question = (await repo.list_question_answers(concept_id)).get(request.questionId)
    if question is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")

    response = request.selectedOption if request.selectedOption is not None else request.response
    correct = grading.grade_response(question, response)
    correct_option = grading.resolve_correct_option(question) if grading.is_multiple_choice(question) else None
    concept = await repo.get_concept(concept_id) if correct is False else None
    return CheckResponse(
        questionId=request.questionId,
        conceptId=concept_id,
        correct=correct,
        correctOptionId=correct_option,
        explanation=(
            "Written responses are marked using the reference answer."
            if correct is not None and not grading.is_multiple_choice(question) else None
        ),
        prerequisites=concept.get("prerequisites", []) if concept else [],
        relatedConcepts=concept.get("related", []) if concept else [],
    )


@router.post(
    "/concepts/{concept_id}/quiz/submit",
    response_model=ConceptQuizSubmitResponse,
)
async def submit_concept_quiz(
    concept_id: str,
    request: ConceptQuizSubmitRequest,
    repo: RepositoryDep,
    learner_state: LearnerStateDep,
    user: CurrentUserDep,
) -> ConceptQuizSubmitResponse:
    answers = await repo.list_question_answers(concept_id)
    if not answers:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No quiz questions are available for this concept.",
        )

    responses = {item.questionId: item.response for item in request.responses}
    results = [
        grading.grade_response(question, responses.get(question_id))
        for question_id, question in answers.items()
    ]
    summary = grading.summarise(results)
    total = int(summary["total"])
    if total == 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This concept has no marked answers.",
        )
    correct = int(summary["correct"])
    score_pct = int(summary["scorePct"])
    passed = score_pct >= grading.CONCEPT_PASS_SCORE_PCT
    concept = await repo.get_concept(concept_id)
    if concept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Concept not found.")

    question_results = [
        {"questionId": question_id, "conceptId": concept_id, "correct": result}
        for (question_id, _), result in zip(answers.items(), results, strict=True)
        if result is not None
    ]
    try:
        await learner_state.record_concept_assessment(
            user.user_id, concept_id, score_pct, passed, question_results
        )
        if passed:
            await learner_state.mark_concepts_completed(user.user_id, [concept_id])
    except SupabaseNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Progress store is not configured.",
        ) from exc
    except httpx.HTTPError as exc:
        logger.exception("Failed to persist concept assessment for user %s", user.user_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not persist concept assessment.",
        ) from exc

    return ConceptQuizSubmitResponse(
        conceptId=concept_id,
        correct=correct,
        total=total,
        scorePct=score_pct,
        passed=passed,
        questionResults=question_results,
        prerequisites=concept.get("prerequisites", []),
        relatedConcepts=concept.get("related", []),
    )


@router.post("/topics/{topic_id}/quiz/submit", response_model=TopicQuizSubmitResponse)
async def submit_topic_quiz(
    topic_id: str,
    request: TopicQuizSubmitRequest,
    repo: RepositoryDep,
    learner_state: LearnerStateDep,
    user: CurrentUserDep,
) -> TopicQuizSubmitResponse:
    answers = await repo.list_topic_question_answers(topic_id)
    if answers is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found.")
    if not answers:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No quiz questions are available for this topic.",
        )

    responses = {item.questionId: item.response for item in request.responses}
    if request.sampled:
        if (
            not 5 <= len(responses) <= 10
            or len(request.responses) != len(responses)
            or not responses.keys() <= answers.keys()
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Submit answers to 5–10 distinct questions from this topic.",
            )
        answers = {question_id: answers[question_id] for question_id in responses}
    results = [
        grading.grade_response(question, responses.get(question_id))
        for question_id, question in answers.items()
    ]
    summary = grading.summarise(results)
    total = int(summary["total"])
    if request.sampled and total < 5:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="At least five answers must be gradable.",
        )
    score_pct = int(summary["scorePct"]) if total else 0
    correct = int(summary["correct"])
    passed = total > 0 and correct / total >= grading.QUIZ_PASS_RATIO

    try:
        await learner_state.upsert_topic_assessment(user.user_id, topic_id, score_pct, passed)
    except SupabaseNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Progress store is not configured.",
        ) from exc
    except httpx.HTTPError as exc:
        logger.exception("Failed to persist topic quiz result for user %s", user.user_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not persist progress.",
        ) from exc

    missed: dict[str, int] = {}
    for question, correct_answer in zip(answers.values(), results, strict=True):
        concept_id = question.get("conceptId")
        if concept_id and correct_answer is False:
            missed[concept_id] = missed.get(concept_id, 0) + 1

    return TopicQuizSubmitResponse(
        topicId=topic_id,
        reviewConceptIds=sorted(missed, key=lambda concept_id: -missed[concept_id]),
        correct=correct,
        total=total,
        scorePct=score_pct,
        passed=passed,
    )
