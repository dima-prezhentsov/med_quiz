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
    questions: shuffled(test.questions).map(question => {
      const versions = [question, ...(question.variants ?? [])];
      const version = versions[Math.floor(Math.random() * versions.length)];
      return {
        ...version,
        id: question.id,
        options: shuffled(version.options),
      };
    }),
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

function matchingAnswerId(matchId, optionId) {
  return JSON.stringify([matchId, optionId]);
}

export function selectedMatchOptions(question, selected, matchId) {
  return new Set(question.options
    .filter(option => selected.has(matchingAnswerId(matchId, option.id)))
    .map(option => option.id));
}

export function setMatchingAnswer(attempt, question, matchId, optionId, checked) {
  const selected = new Set(attempt.answers.get(question.id));

  if (question.matchingMode === 'one_to_one') {
    for (const option of question.options) {
      selected.delete(matchingAnswerId(matchId, option.id));
    }
    if (optionId) selected.add(matchingAnswerId(matchId, optionId));
  } else {
    const id = matchingAnswerId(matchId, optionId);
    if (checked) selected.add(id);
    else selected.delete(id);
  }

  if (selected.size > 0) attempt.answers.set(question.id, selected);
  else attempt.answers.delete(question.id);
}

export function evaluateQuestion(question, selected = new Set()) {
  const expected = new Set(question.type === 'matching'
    ? question.matches.flatMap(item => item.correctOptionIds.map(id => matchingAnswerId(item.id, id)))
    : question.correctOptionIds);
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
