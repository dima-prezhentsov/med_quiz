import { createAttempt, setAnswer, evaluateAttempt } from './quiz-core.js';

const app = document.querySelector('#app');
const headerContext = document.querySelector('#header-context');
const dialog = document.querySelector('#confirm-dialog');

let tests = [];
let attempt = null;
let result = null;
let view = 'catalog';
let reviewFilter = 'all';

const statusLabels = {
  correct: 'Верно',
  partial: 'Частично верно',
  incorrect: 'Неверно',
  skipped: 'Пропущен',
};

function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function plural(number, forms) {
  const remainder = number % 100;
  const last = number % 10;
  if (remainder >= 11 && remainder <= 19) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

function questionCount(number) {
  return `${number} ${plural(number, ['вопрос', 'вопроса', 'вопросов'])}`;
}

function show(markup, focusId) {
  app.innerHTML = markup;
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

async function loadJSON(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`Не удалось загрузить ${path} (HTTP ${response.status})`);
  return response.json();
}

function validateBank(bank) {
  if (!bank.title || !Array.isArray(bank.questions) || !bank.questions.length) {
    throw new Error('В банке отсутствует название или вопросы');
  }

  const questionIds = new Set();
  for (const question of bank.questions) {
    const options = question.options;
    const correct = question.correctOptionIds;
    if (question.id == null || questionIds.has(question.id) || !question.question ||
        !['single', 'multiple'].includes(question.type) ||
        !Array.isArray(options) || !options.length ||
        !Array.isArray(correct) || !correct.length ||
        (question.type === 'single' && correct.length !== 1)) {
      throw new Error('Некорректный вопрос в банке');
    }

    const optionIds = new Set(options.map(option => option.id));
    if (optionIds.size !== options.length ||
        options.some(option => typeof option.id !== 'string' || !option.text) ||
        new Set(correct).size !== correct.length ||
        correct.some(id => !optionIds.has(id))) {
      throw new Error('Некорректные варианты ответа в банке');
    }

    questionIds.add(question.id);
  }
}

async function loadTests() {
  try {
    const catalog = await loadJSON('./tests.json');
    if (!Array.isArray(catalog)) throw new Error('Некорректный каталог тестов');

    const loaded = await Promise.allSettled(catalog.map(async entry => {
      const bank = await loadJSON(entry.bank);
      validateBank(bank);
      return { ...entry, title: bank.title, questions: bank.questions };
    }));

    tests = loaded.flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
    const failed = loaded.length - tests.length;
    renderCatalog({ failed });
  } catch (error) {
    console.error(error);
    show(`
      <section class="error-state">
        <h1>Не удалось загрузить тесты</h1>
        <p>Проверьте подключение и попробуйте ещё раз.</p>
        <button class="button button-primary" data-action="reload">Повторить</button>
      </section>
    `);
  }
}

function renderCatalog({ failed = 0 } = {}) {
  view = 'catalog';
  attempt = null;
  result = null;
  headerContext.textContent = 'Библиотека тестов';
  const total = tests.reduce((sum, test) => sum + test.questions.length, 0);

  show(`
    <section class="catalog-intro view-enter">
      <div>
        <p class="eyebrow">Подготовка к тестам</p>
        <h1 class="catalog-title" id="catalog-title" tabindex="-1">Медицинские тесты</h1>
        <p>Выберите тему, пройдите тест и разберите ошибки.</p>
      </div>
      <div class="library-stat">
        <strong>${total}</strong>
        <span>${plural(total, ['вопрос в библиотеке', 'вопроса в библиотеке', 'вопросов в библиотеке'])}</span>
      </div>
    </section>
    <section aria-labelledby="available-heading">
      <div class="section-heading">
        <h2 id="available-heading">Доступные тесты</h2>
        <span>${tests.length} ${plural(tests.length, ['тест', 'теста', 'тестов'])}</span>
      </div>
      <div class="test-list">
        ${tests.map((test, index) => {
          const multiple = test.questions.filter(question => question.type === 'multiple').length;
          return `
            <article class="test-card view-enter">
              <div>
                <span class="eyebrow">${html(test.category || 'Медицина')}</span>
                <h3>${html(test.title)}</h3>
                ${test.description ? `<p>${html(test.description)}</p>` : ''}
                <div class="test-meta">
                  <span><strong>${questionCount(test.questions.length)}</strong></span>
                  <span>${multiple ? 'Один или несколько ответов' : 'Один ответ'}</span>
                </div>
                <button class="button button-primary" data-action="start" data-test="${index}">Начать тест <span class="arrow" aria-hidden="true">→</span></button>
              </div>
              <div class="test-art" aria-hidden="true">
                <div class="art-grid">${'<i></i>'.repeat(12)}</div>
                <div class="art-cross"></div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
      ${tests.length === 0 ? '<p class="empty-review">Пока нет доступных тестов.</p>' : ''}
      ${failed ? `<p class="empty-review">Не удалось загрузить ${failed} ${plural(failed, ['тест', 'теста', 'тестов'])}. <button class="back-link" data-action="reload">Повторить</button></p>` : ''}
    </section>
  `, 'catalog-title');
}

function startTest(test) {
  attempt = createAttempt(test);
  result = null;
  view = 'quiz';
  renderQuestion();
}

function renderQuestion() {
  const { questions, index, answers, test } = attempt;
  const question = questions[index];
  const selected = answers.get(question.id) ?? new Set();
  const total = questions.length;
  const isMultiple = question.type === 'multiple';
  headerContext.textContent = 'Прохождение теста';

  show(`
    <div class="quiz-top">
      <h1>${html(test.title)}</h1>
      <button class="back-link" data-action="leave"><span aria-hidden="true">←</span> Все тесты</button>
      <div class="progress-region">
        <div class="progress-label">
          <span>Прогресс</span>
          <strong id="answer-progress" aria-live="polite"></strong>
        </div>
        <div class="progress-track" id="progress-track" role="progressbar" aria-label="Количество отвеченных вопросов" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="0">
          <div class="progress-fill" id="progress-fill"></div>
        </div>
      </div>
    </div>
    <div class="quiz-layout">
      <section class="question-card view-enter">
        <div class="question-meta">
          <span class="question-index">Вопрос ${index + 1} из ${total}</span>
          <span class="question-type">${isMultiple ? 'Несколько ответов' : 'Один ответ'}</span>
        </div>
        <h2 id="question-title" tabindex="-1">${html(question.question)}</h2>
        <p class="option-hint" id="option-hint">${isMultiple ? 'Выберите все подходящие варианты.' : 'Выберите один вариант ответа.'}</p>
        ${question.optionsComplete === false ? '<p class="incomplete-note">На исходном скриншоте видны не все варианты ответа.</p>' : ''}
        <fieldset class="answer-options" aria-labelledby="question-title" aria-describedby="option-hint">
          ${question.options.map((option, position) => `
            <label class="option">
              <input type="${isMultiple ? 'checkbox' : 'radio'}" name="answer" value="${html(option.id)}" ${selected.has(option.id) ? 'checked' : ''}>
              <span class="option-letter" aria-hidden="true">${String.fromCharCode(65 + position)}</span>
              <span class="option-text">${html(option.text)}</span>
            </label>
          `).join('')}
        </fieldset>
        <div class="quiz-actions">
          <button class="button button-outline" data-action="previous" ${index === 0 ? 'disabled' : ''}><span class="arrow" aria-hidden="true">←</span> Назад</button>
          ${index === total - 1
            ? '<button class="button button-primary" data-action="finish">Завершить тест <span class="arrow" aria-hidden="true">✓</span></button>'
            : '<button class="button button-primary" data-action="next">Следующий вопрос <span class="arrow" aria-hidden="true">→</span></button>'}
        </div>
      </section>
      <aside class="navigator" aria-label="Навигация по вопросам">
        <h2>Вопросы</h2>
        <p id="navigator-progress"></p>
        <div class="question-grid">
          ${questions.map((item, position) => `
            <button type="button" class="jump-button" data-action="jump" data-index="${position}" ${position === index ? 'aria-current="step"' : ''}>
              ${position + 1}
            </button>
          `).join('')}
        </div>
        <div class="legend">
          <span><i></i> Есть ответ</span>
          <span><i class="legend-empty"></i> Без ответа</span>
        </div>
        <button class="button button-outline" data-action="finish">Завершить тест</button>
      </aside>
    </div>
  `, 'question-title');

  updateProgress();
}

function updateProgress() {
  const { questions, answers, index } = attempt;
  const answered = answers.size;
  const total = questions.length;
  document.querySelector('#answer-progress').textContent = `${answered} из ${total}`;
  document.querySelector('#navigator-progress').textContent = `Отвечено ${answered} из ${total}`;
  document.querySelector('#progress-track').setAttribute('aria-valuenow', answered);
  document.querySelector('#progress-fill').style.width = `${answered / total * 100}%`;

  document.querySelectorAll('.jump-button').forEach(button => {
    const position = Number(button.dataset.index);
    const hasAnswer = answers.has(questions[position].id);
    button.classList.toggle('answered', hasAnswer);
    button.classList.toggle('current', position === index);
    button.setAttribute('aria-label', `Вопрос ${position + 1}, ${hasAnswer ? 'есть ответ' : 'без ответа'}`);
  });
}

function goToQuestion(index) {
  if (index >= 0 && index < attempt.questions.length) {
    attempt.index = index;
    renderQuestion();
  }
}

function askConfirmation({ title, message, action }) {
  document.querySelector('#confirm-title').textContent = title;
  document.querySelector('#confirm-message').textContent = message;
  document.querySelector('#confirm-action').textContent = action;
  dialog.returnValue = 'cancel';
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
    dialog.showModal();
  });
}

async function leaveTest() {
  if (view === 'quiz' && attempt.answers.size > 0) {
    const confirmed = await askConfirmation({
      title: 'Выйти из теста?',
      message: 'Ответы текущей попытки будут сброшены.',
      action: 'Выйти',
    });
    if (!confirmed) return;
  }
  renderCatalog();
}

async function finishTest() {
  const unanswered = attempt.questions.length - attempt.answers.size;
  if (unanswered > 0) {
    const confirmed = await askConfirmation({
      title: 'Завершить тест?',
      message: `Без ответа осталось ${questionCount(unanswered)}. Они будут оценены в 0 баллов.`,
      action: 'Завершить',
    });
    if (!confirmed) return;
  }

  result = evaluateAttempt(attempt);
  reviewFilter = 'all';
  view = 'results';
  renderResults();
}

function renderResults() {
  const { counts, percentage } = result;
  const total = attempt.questions.length;
  headerContext.textContent = 'Результаты';

  show(`
    <button class="back-link" data-action="leave"><span aria-hidden="true">←</span> Все тесты</button>
    <div class="results-header view-enter">
      <div>
        <h1 class="results-title" id="results-title" tabindex="-1">Результат теста</h1>
        <p>${html(attempt.test.title)}</p>
      </div>
    </div>
    <section class="result-hero view-enter" aria-label="Итог прохождения">
      <div class="score-ring" style="--score: ${percentage}">
        <div class="score-inner">
          <strong>${percentage}%</strong>
          <span>правильных ответов</span>
        </div>
      </div>
      <div>
        <h2>${counts.correct} из ${total} баллов</h2>
        <p>Один балл за каждый полностью правильный ответ. Просмотрите все варианты и повторите тест, чтобы закрепить материал.</p>
        <div class="result-actions">
          <button class="button button-lime" data-action="restart">Пройти ещё раз <span aria-hidden="true">↻</span></button>
          <button class="button button-outline" data-action="leave">К списку тестов</button>
        </div>
      </div>
    </section>
    <div class="result-stats" aria-label="Статистика ответов">
      ${[
        ['correct', 'Верных'],
        ['partial', 'Частично верных'],
        ['incorrect', 'Неверных'],
        ['skipped', 'Пропущенных'],
      ].map(([status, label]) => `
        <div class="result-stat ${status}"><strong>${counts[status]}</strong><span>${label}</span></div>
      `).join('')}
    </div>
    <section aria-labelledby="review-heading">
      <div class="review-heading">
        <h2 id="review-heading">Разбор ответов</h2>
        <div class="filter-buttons" aria-label="Фильтр вопросов">
          <button class="active" data-action="filter" data-filter="all" aria-pressed="true">Все (${total})</button>
          <button data-action="filter" data-filter="errors" aria-pressed="false">Ошибки (${total - counts.correct})</button>
        </div>
      </div>
      <div class="review-list" id="review-list"></div>
    </section>
  `, 'results-title');

  renderReview();
}

function renderReview() {
  const entries = result.reviews.map((item, index) => ({ ...item, index }));
  const visible = reviewFilter === 'errors' ? entries.filter(item => item.status !== 'correct') : entries;

  document.querySelectorAll('[data-action="filter"]').forEach(button => {
    const active = button.dataset.filter === reviewFilter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active);
  });

  document.querySelector('#review-list').innerHTML = visible.length ? visible.map(({ question, selected, status, index }) => `
    <details class="review-card" ${status !== 'correct' ? 'open' : ''}>
      <summary>
        <span class="review-no">${index + 1}.</span>
        <span class="review-question">${html(question.question)}</span>
        <span class="status ${status}">${statusLabels[status]}</span>
      </summary>
      <div class="review-body">
        ${question.options.map(option => {
          const correct = question.correctOptionIds.includes(option.id);
          const chosen = selected.has(option.id);
          const state = correct ? 'correct-answer' : chosen ? 'wrong-answer' : '';
          let label = '';
          if (correct && chosen) label = 'Ваш ответ · верно';
          else if (correct) label = 'Правильный ответ';
          else if (chosen) label = 'Ваш ответ · неверно';

          return `
            <div class="review-option ${state}">
              <span class="mark" aria-hidden="true">${correct ? '✓' : chosen ? '×' : '–'}</span>
              <span>${html(option.text)}</span>
              ${label ? `<small>${label}</small>` : ''}
            </div>
          `;
        }).join('')}
        ${question.optionsComplete === false ? '<p class="incomplete-note">На исходном скриншоте видны не все варианты ответа.</p>' : ''}
      </div>
    </details>
  `).join('') : '<p class="empty-review">Все ответы правильные!</p>';
}

app.addEventListener('change', event => {
  const input = event.target;
  if (view !== 'quiz' || input.name !== 'answer') return;
  const question = attempt.questions[attempt.index];
  setAnswer(attempt, question, input.value, input.checked);
  updateProgress();
});

app.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;

  switch (button.dataset.action) {
    case 'start': startTest(tests[Number(button.dataset.test)]); break;
    case 'previous': goToQuestion(attempt.index - 1); break;
    case 'next': goToQuestion(attempt.index + 1); break;
    case 'jump': goToQuestion(Number(button.dataset.index)); break;
    case 'finish': finishTest(); break;
    case 'leave': leaveTest(); break;
    case 'restart': startTest(attempt.test); break;
    case 'filter':
      reviewFilter = button.dataset.filter;
      renderReview();
      break;
    case 'reload': loadTests(); break;
  }
});

document.querySelector('#home-button').addEventListener('click', leaveTest);

loadTests();
