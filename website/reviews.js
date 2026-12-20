const averageElement = document.querySelector('[data-rating-average]');
const countElement = document.querySelector('[data-rating-count]');
const positiveElement = document.querySelector('[data-rating-positive]');
const negativeElement = document.querySelector('[data-rating-negative]');
const summaryStars = [...document.querySelectorAll('.rating-stars svg')];
const reviewList = document.querySelector('[data-review-list]');
const authStatus = document.querySelector('[data-auth-status]');
const telegramWidget = document.querySelector('[data-telegram-widget]');
const reviewEditor = document.querySelector('[data-review-editor]');
const setupNote = document.querySelector('[data-review-setup]');
const usernameElement = document.querySelector('[data-review-user]');
const reviewForm = document.querySelector('[data-review-form]');
const commentElement = reviewForm.elements.comment;
const submitButton = document.querySelector('[data-submit-review]');
const deleteButton = document.querySelector('[data-delete-review]');
const errorElement = document.querySelector('[data-review-error]');
const ratingButtons = [...document.querySelectorAll('[data-rating-choice]')];

let selectedRating = 0;
let account = null;
let reviewsConfigured = false;
let refreshPending = false;

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Не получилось связаться с сайтом.');
  return data;
}

function pluralReviews(value) {
  const count = Math.abs(Number(value) || 0);
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 19) return 'оценок';
  if (last === 1) return 'оценка';
  if (last >= 2 && last <= 4) return 'оценки';
  return 'оценок';
}

function makeStar() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z');
  svg.append(path);
  return svg;
}

function formatDate(seconds) {
  const date = new Date(Number(seconds) * 1000);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function renderSummary(summary = {}) {
  const total = Number(summary.total) || 0;
  const average = Number(summary.average) || 0;
  averageElement.textContent = total ? average.toFixed(1) : '—';
  countElement.textContent = String(total);
  countElement.parentElement.lastChild.textContent = ' ' + pluralReviews(total);
  positiveElement.textContent = String(Number(summary.positive) || 0);
  negativeElement.textContent = String(Number(summary.negative) || 0);
  summaryStars.forEach((star, index) => {
    star.classList.toggle('filled', total > 0 && index < Math.round(average));
  });
}

function renderReviews(reviews) {
  reviewList.replaceChildren();
  if (!reviews.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-reviews';
    empty.textContent = 'Пока нет отзывов. Будь первым, кто оценит плеер.';
    reviewList.append(empty);
    return;
  }
  for (const review of reviews) {
    const card = document.createElement('article');
    card.className = 'review-card';

    const heading = document.createElement('div');
    heading.className = 'review-card-top';
    const avatar = document.createElement('span');
    avatar.className = 'review-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = (review.display_name || '?').trim().slice(0, 1).toLocaleUpperCase('ru-RU');

    const author = document.createElement('div');
    author.className = 'review-author';
    const name = document.createElement('strong');
    name.textContent = review.display_name || 'Пользователь Telegram';
    const date = document.createElement('time');
    date.textContent = formatDate(review.updated_at);
    if (Number.isFinite(Number(review.updated_at))) {
      date.dateTime = new Date(Number(review.updated_at) * 1000).toISOString();
    }
    author.append(name, date);

    const rating = document.createElement('span');
    rating.className = 'review-score';
    rating.append(makeStar(), document.createTextNode(String(review.rating)));
    heading.append(avatar, author, rating);
    card.append(heading);

    if (review.comment) {
      const comment = document.createElement('p');
      comment.textContent = review.comment;
      card.append(comment);
    }
    reviewList.append(card);
  }
}

async function refreshReviews() {
  if (!reviewsConfigured || refreshPending) return;
  refreshPending = true;
  try {
    const data = await api('/api/reviews');
    renderSummary(data.summary);
    renderReviews(Array.isArray(data.reviews) ? data.reviews : []);
  } catch {
    if (!reviewList.children.length) reviewList.textContent = 'Не удалось загрузить отзывы.';
  } finally {
    refreshPending = false;
  }
}

function setSelectedRating(value) {
  selectedRating = Number(value) || 0;
  for (const button of ratingButtons) {
    const rating = Number(button.dataset.ratingChoice);
    button.classList.toggle('selected', rating <= selectedRating);
    button.setAttribute('aria-pressed', String(rating === selectedRating));
  }
  submitButton.disabled = selectedRating < 1;
}

function setError(message = '') {
  errorElement.textContent = message;
  errorElement.hidden = !message;
}

function showAccount(data) {
  account = data?.user || null;
  telegramWidget.replaceChildren();
  setupNote.hidden = true;
  if (!account) {
    reviewEditor.hidden = true;
    authStatus.hidden = false;
    authStatus.textContent = 'Войди через Telegram, чтобы поставить оценку или написать отзыв.';
    return;
  }

  authStatus.hidden = true;
  reviewEditor.hidden = false;
  usernameElement.textContent = account.name;
  if (data.review) {
    setSelectedRating(data.review.rating);
    commentElement.value = data.review.comment || '';
    submitButton.textContent = 'Обновить отзыв';
    deleteButton.hidden = false;
  } else {
    setSelectedRating(0);
    commentElement.value = '';
    submitButton.textContent = 'Опубликовать';
    deleteButton.hidden = true;
  }
  setError();
}

async function loadAccount() {
  try {
    showAccount(await api('/api/me'));
  } catch (error) {
    authStatus.hidden = false;
    authStatus.textContent = error.message;
  }
}

async function telegramLogin(user) {
  authStatus.hidden = false;
  authStatus.textContent = 'Проверяем Telegram-аккаунт…';
  try {
    await api('/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ user }),
    });
    await loadAccount();
  } catch (error) {
    authStatus.textContent = error.message;
  }
}

window.onTelegramAuth = telegramLogin;

function addTelegramWidget(username) {
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://telegram.org/js/telegram-widget.js?22';
  script.dataset.telegramLogin = username;
  script.dataset.size = 'medium';
  script.dataset.userpic = 'false';
  script.dataset.onauth = 'onTelegramAuth(user)';
  telegramWidget.replaceChildren(script);
}

for (const button of ratingButtons) {
  button.addEventListener('click', () => setSelectedRating(button.dataset.ratingChoice));
}

reviewForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!account || selectedRating < 1) return;
  setError();
  submitButton.disabled = true;
  try {
    await api('/api/reviews', {
      method: 'POST',
      body: JSON.stringify({ rating: selectedRating, comment: commentElement.value }),
    });
    await Promise.all([refreshReviews(), loadAccount()]);
  } catch (error) {
    setError(error.message);
  } finally {
    submitButton.disabled = selectedRating < 1;
  }
});

deleteButton.addEventListener('click', async () => {
  setError();
  deleteButton.disabled = true;
  try {
    await api('/api/reviews', { method: 'DELETE' });
    await Promise.all([refreshReviews(), loadAccount()]);
  } catch (error) {
    setError(error.message);
  } finally {
    deleteButton.disabled = false;
  }
});

document.querySelector('[data-logout]').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', { method: 'POST' });
    showAccount({ user: null, review: null });
  } catch (error) {
    setError(error.message);
  }
});

async function initializeReviews() {
  if (location.protocol === 'file:') {
    authStatus.hidden = true;
    setupNote.hidden = false;
    setupNote.textContent = 'Отзывы появятся после публикации сайта и настройки Telegram-входа.';
    reviewList.textContent = 'В локальном предпросмотре лента отзывов не подключена.';
    return;
  }
  try {
    const config = await api('/api/config');
    reviewsConfigured = Boolean(config.reviewsReady);
    if (reviewsConfigured) {
      await refreshReviews();
      window.setInterval(refreshReviews, 10_000);
    } else {
      reviewList.textContent = 'Отзывы пока не подключены.';
    }

    if (config.telegramLoginReady) {
      addTelegramWidget(config.botUsername);
      await loadAccount();
    } else {
      authStatus.hidden = true;
      setupNote.hidden = false;
      setupNote.textContent = 'Telegram-вход появится после настройки на сайте. Телефон и почта не запрашиваются.';
    }
  } catch {
    authStatus.hidden = true;
    setupNote.hidden = false;
    setupNote.textContent = 'Отзывы появятся после настройки Telegram-входа и подключения базы.';
    reviewList.textContent = 'Не удалось подключиться к ленте отзывов.';
  }
}

void initializeReviews();
