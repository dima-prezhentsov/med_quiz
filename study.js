const ratings = {
  unknown: { label: 'Не знаю', mark: '↻' },
  partial: { label: 'Частично', mark: '≈' },
  known: { label: 'Знаю', mark: '✓' },
};

export function validateStudyBank(bank) {
  if (!bank.title || !Array.isArray(bank.blocks) || !Array.isArray(bank.questions) || !bank.questions.length) {
    throw new Error('Некорректный банк карточек');
  }
  const blocks = new Set(bank.blocks.map(block => block.id));
  const ids = new Set();
  for (const card of bank.questions) {
    if (!card.id || ids.has(card.id) || !blocks.has(card.block) || !card.question ||
        !Array.isArray(card.theses) || !card.theses.length ||
        card.theses.some(point => typeof point !== 'string' || !point.trim()) ||
        typeof card.answer !== 'string' || !card.answer.trim()) {
      throw new Error('Некорректная карточка');
    }
    ids.add(card.id);
  }
}

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function readSaved(deck) {
  try {
    const saved = JSON.parse(localStorage.getItem('medquiz:study:' + deck.id) || '{}');
    const ids = new Set(deck.questions.map(card => card.id));
    const progress = Object.fromEntries(Object.entries(saved.progress || {})
      .filter(([id, rating]) => ids.has(id) && Object.hasOwn(ratings, rating)));
    const session = saved.session;
    const validSession = session && Array.isArray(session.queue) && session.queue.length &&
      session.queue.every(item => ids.has(item.id) && typeof item.repeat === 'boolean') &&
      ['all', 'weak', 'exam'].includes(session.mode) && Number.isInteger(session.rated) &&
      Number.isInteger(session.skipped);
    return { progress, session: validSession ? session : null };
  } catch {
    return { progress: {}, session: null };
  }
}

function counts(cards, progress) {
  const result = { known: 0, partial: 0, unknown: 0, unseen: 0 };
  for (const card of cards) result[progress[card.id] || 'unseen']++;
  return result;
}

export function studyStats(deck) {
  return counts(deck.questions, readSaved(deck).progress);
}

export function createStudyMode({ show, html, headerContext, askConfirmation }) {
  let deck;
  let progress;
  let session;
  let revealed = false;
  let storageWarning = false;

  function save() {
    try {
      localStorage.setItem('medquiz:study:' + deck.id, JSON.stringify({ progress, session }));
      storageWarning = false;
    } catch {
      storageWarning = true;
    }
  }

  function progressMarkup(cards = deck.questions) {
    const stats = counts(cards, progress);
    const percentage = Math.round(stats.known / cards.length * 100);
    return `
      <div class="study-progress">
        <div class="progress-label"><span>Уверенно знаю</span><strong>${stats.known} из ${cards.length} · ${percentage}%</strong></div>
        <div class="study-segments" role="progressbar" aria-label="Уверенно знаю" aria-valuenow="${stats.known}" aria-valuemax="${cards.length}">
          ${['known', 'partial', 'unknown', 'unseen'].map(key =>
            `<span class="study-segment ${key}" style="flex: ${stats[key]}"></span>`).join('')}
        </div>
        <div class="study-legend">
          ${['known', 'partial', 'unknown', 'unseen'].map(key =>
            `<span><i class="study-dot ${key}"></i>${ratings[key]?.label || 'Не просмотрено'} <b>${stats[key]}</b></span>`).join('')}
        </div>
      </div>`;
  }

  function warning() {
    return storageWarning ? '<p class="incomplete-note">Браузер не смог сохранить прогресс. Он доступен до закрытия страницы.</p>' : '';
  }

  function open(selectedDeck) {
    deck = selectedDeck;
    ({ progress, session } = readSaved(deck));
    revealed = false;
    storageWarning = false;
    renderOverview();
  }

  function renderOverview(completed = null) {
    headerContext.textContent = 'Карточки';
    const stats = counts(deck.questions, progress);
    const weak = stats.unknown + stats.partial;
    show(`
      <button class="back-link" data-action="leave">← Все материалы</button>
      <div class="study-heading view-enter">
        <p class="eyebrow">Устный коллоквиум</p>
        <h1 class="results-title" id="study-title" tabindex="-1">${html(deck.title)}</h1>
        <p>Ответьте вслух, откройте тезисы и оцените, насколько уверенно знаете материал.</p>
      </div>
      ${completed ? `<div class="study-complete" role="status"><strong>Раунд завершён</strong><span>Оценено ответов: ${completed.rated}${completed.skipped ? ` · Пропущено: ${completed.skipped}` : ''}. Можно закрепить сложные вопросы.</span></div>` : ''}
      <div class="study-overview">
        <section class="study-settings question-card">
          <h2>Подготовка</h2>
          ${session ? '<button class="button button-primary study-resume" data-action="study-resume">Продолжить текущий раунд →</button>' : ''}
          <label for="study-block">Темы</label>
          <select class="matching-select" id="study-block">
            <option value="all">Все блоки · ${deck.questions.length} вопросов</option>
            ${deck.blocks.map(block => `<option value="${html(block.id)}">Блок ${html(block.id)}. ${html(block.title)}</option>`).join('')}
          </select>
          <label for="study-order">Порядок</label>
          <select class="matching-select" id="study-order">
            <option value="ordered">По порядку тем</option>
            <option value="random">Случайный</option>
          </select>
          <button class="button button-primary" data-action="study-start">Начать ${session ? 'новый раунд' : 'учить'} →</button>
          <button class="button button-outline" data-action="study-weak" ${weak ? '' : 'disabled'}>Повторить сложные из всех блоков · ${weak}</button>
          <button class="button button-outline" data-action="study-exam">Пробный коллоквиум · 5 вопросов</button>
          <p class="study-subtle">Сложные вопросы повторяются ещё раз в рамках раунда. В пробном коллоквиуме — пять случайных вопросов из выбранных тем.</p>
          ${warning()}
        </section>
        <section class="question-card study-overview-stats">
          <h2>Мой прогресс</h2>
          ${progressMarkup()}
          <div class="study-block-list">
            ${deck.blocks.map(block => {
              const cards = deck.questions.filter(card => card.block === block.id);
              const stat = counts(cards, progress);
              return `<div class="study-block-row">
                <div><strong>Блок ${html(block.id)}</strong><span>${stat.known}/${cards.length}</span></div>
                <p>${html(block.title)}</p>
                <div class="progress-track"><div class="progress-fill" style="width:${stat.known / cards.length * 100}%"></div></div>
              </div>`;
            }).join('')}
          </div>
          ${deck.references?.length ? `<details class="study-full study-sources"><summary>Источники ответов</summary><div class="study-answer"><ol>
            ${deck.references.map(ref => `<li><a href="${html(ref.url)}" target="_blank" rel="noopener noreferrer">${html(ref.title)}</a></li>`).join('')}
          </ol></div></details>` : ''}
        </section>
      </div>
    `, 'study-title');
  }

  async function start(mode) {
    const block = document.querySelector('#study-block').value;
    const order = document.querySelector('#study-order').value;
    let cards = deck.questions.filter(card => block === 'all' || card.block === block);
    if (mode === 'weak') {
      cards = deck.questions.filter(card => ['unknown', 'partial'].includes(progress[card.id]));
      cards = shuffled(cards).sort((a, b) => Number(progress[a.id] === 'partial') - Number(progress[b.id] === 'partial'));
    } else if (mode === 'exam') {
      cards = shuffled(cards).slice(0, 5);
    } else if (order === 'random') {
      cards = shuffled(cards);
    }
    if (!cards.length) return;
    if (session) {
      const confirmed = await askConfirmation({
        title: 'Начать новый раунд?',
        message: 'Текущий раунд завершится. Оценки всех пройденных карточек сохранятся.',
        action: 'Начать',
      });
      if (!confirmed) return;
    }
    session = { mode, queue: cards.map(card => ({ id: card.id, repeat: false })), rated: 0, skipped: 0 };
    revealed = false;
    save();
    renderCard();
  }

  function fullAnswer(answer) {
    return answer.split(/\n+/).filter(Boolean).map(line =>
      '<p>' + html(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\[(\d+)\]/g, (match, number) => {
          const ref = deck.references?.[Number(number) - 1];
          return ref ? `<a href="${html(ref.url)}" target="_blank" rel="noopener noreferrer">${match}</a>` : match;
        }) + '</p>'
    ).join('');
  }

  function renderCard() {
    if (!session?.queue.length) return renderOverview();
    const item = session.queue[0];
    const card = deck.questions.find(question => question.id === item.id);
    const block = deck.blocks.find(block => block.id === card.block);
    const label = { all: 'Подготовка', weak: 'Повторение', exam: 'Пробный коллоквиум' }[session.mode];
    headerContext.textContent = label;
    show(`
      <div class="quiz-top">
        <h1>${html(deck.title)}</h1>
        <button class="back-link" data-action="study-overview">← К прогрессу</button>
      </div>
      <div class="quiz-layout study-layout">
        <section class="question-card study-question view-enter">
          <div class="question-meta">
            <span class="question-index">Вопрос ${html(card.id)}${item.repeat ? ' · повтор' : ''}</span>
            <span class="question-type">${label}</span>
          </div>
          <p class="study-topic">${html(block.title)}</p>
          <h2 id="study-question" tabindex="-1">${html(card.question)}</h2>
          ${revealed ? `
            <section class="study-theses" aria-label="Краткие тезисы">
              <h3 id="study-answer" tabindex="-1">Опорные тезисы</h3>
              <ul>${card.theses.map(point => `<li>${html(point)}</li>`).join('')}</ul>
            </section>
            <details class="study-full"><summary>Полный ответ</summary><div class="study-answer">${fullAnswer(card.answer)}</div></details>
            <div class="study-rate">
              <h3>Как удалось ответить?</h3>
              <div class="study-ratings">
                ${Object.entries(ratings).map(([key, rating]) => `<button class="button study-rating ${key}" data-action="study-rate" data-rating="${key}"><span aria-hidden="true">${rating.mark}</span> ${rating.label}</button>`).join('')}
              </div>
            </div>
          ` : `
            <div class="study-recall">
              <p>Попробуйте рассказать ответ вслух по памяти.</p>
              <button class="button button-primary" data-action="study-reveal">Показать ответ ↓</button>
            </div>
          `}
          <div class="study-card-footer">
            <span>${progress[card.id] ? 'Последняя оценка: ' + ratings[progress[card.id]].label : 'Ещё не оценён'}</span>
            <button class="back-link" data-action="study-skip">Пропустить →</button>
          </div>
        </section>
        <aside class="navigator study-sidebar">
          <h2>Текущий раунд</h2>
          <div class="study-round-count"><strong>${session.queue.length}</strong><span>осталось карточек</span></div>
          <p>Оценено ответов: ${session.rated}${session.skipped ? ' · Пропущено: ' + session.skipped : ''}</p>
          <hr>
          <h2>Общий прогресс</h2>
          ${progressMarkup()}
          ${warning()}
          <button class="button button-outline" data-action="study-overview">Сохранить и выйти</button>
        </aside>
      </div>
    `, revealed ? 'study-answer' : 'study-question');
  }

  function advance(rating) {
    const item = session.queue.shift();
    if (rating) {
      progress[item.id] = rating;
      session.rated++;
      if (session.mode !== 'exam' && !item.repeat && rating !== 'known') {
        const delay = rating === 'unknown' ? 4 : 9;
        session.queue.splice(Math.min(delay, session.queue.length), 0, { id: item.id, repeat: true });
      }
    } else {
      session.skipped++;
    }
    revealed = false;
    if (!session.queue.length) {
      const completed = session;
      session = null;
      save();
      renderOverview(completed);
    } else {
      save();
      renderCard();
    }
  }

  function handle(button) {
    switch (button.dataset.action) {
      case 'study-start': start('all'); break;
      case 'study-weak': start('weak'); break;
      case 'study-exam': start('exam'); break;
      case 'study-resume': revealed = false; renderCard(); break;
      case 'study-overview': renderOverview(); break;
      case 'study-reveal': revealed = true; renderCard(); break;
      case 'study-rate': if (revealed && Object.hasOwn(ratings, button.dataset.rating)) advance(button.dataset.rating); break;
      case 'study-skip': advance(null); break;
    }
  }

  return { open, handle };
}
