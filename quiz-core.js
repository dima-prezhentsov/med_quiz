export function shuffled(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function createAttempt(test) {
  return {
    test,
    questions: shuffled(test.questions).map(question => ({
      ...question,
      options: shuffled(question.options),
    })),
    answers: new Map(),
    index: 0,
  };
}

export function setAnswer(attempt, question, optionId, checked) {
  if (question.type === 'single') {
    attempt.answers.set(question.id, new Set([optionId]));
    return;
  }

  const selected = new Set(attempt.answers.get(question.id));
  if (checked) {
    selected.add(optionId);
  } else {
    selected.delete(optionId);
  }

  if (selected.size > 0) {
    attempt.answers.set(question.id, selected);
  } else {
    attempt.answers.delete(question.id);
  }
}

export function evaluateQuestion(question, selected = new Set()) {
  const expected = new Set(question.correctOptionIds);
  const hits = [...selected].filter(id => expected.has(id)).length;

  if (selected.size === 0) return 'skipped';
  if (hits === expected.size && hits === selected.size) return 'correct';
  if (hits > 0) return 'partial';
  return 'incorrect';
}

export function evaluateAttempt(attempt) {
  const counts = { correct: 0, partial: 0, incorrect: 0, skipped: 0 };
  const reviews = attempt.questions.map(question => {
    const selected = attempt.answers.get(question.id) ?? new Set();
    const status = evaluateQuestion(question, selected);
    counts[status]++;
    return { question, selected, status };
  });

  return {
    counts,
    reviews,
    percentage: Math.round(counts.correct / reviews.length * 100),
  };
}
