const API_URL = "https://opentdb.com";
const REQUEST_TIMEOUT = 10000; // 10 seconds
const QUESTION_TIME = 15; // seconds per question
const BEST_KEY = "quiz-best-result";
const HISTORY_KEY = "quiz-history";
const HISTORY_LIMIT = 5;

const apiStatus = document.getElementById("apiStatus");
const message = document.getElementById("message");

const setupScreen = document.getElementById("setupScreen");
const quizScreen = document.getElementById("quizScreen");
const resultScreen = document.getElementById("resultScreen");

const setupForm = document.getElementById("setupForm");
const categorySelect = document.getElementById("categorySelect");
const difficultySelect = document.getElementById("difficultySelect");
const amountSelect = document.getElementById("amountSelect");
const startBtn = document.getElementById("startBtn");
const bestScore = document.getElementById("bestScore");

const counter = document.getElementById("counter");
const scoreEl = document.getElementById("score");
const timerEl = document.getElementById("timer");
const progressBar = document.getElementById("progressBar");
const questionMeta = document.getElementById("questionMeta");
const questionText = document.getElementById("questionText");
const answersList = document.getElementById("answers");
const feedback = document.getElementById("feedback");
const nextBtn = document.getElementById("nextBtn");

const resultEmoji = document.getElementById("resultEmoji");
const resultScore = document.getElementById("resultScore");
const resultText = document.getElementById("resultText");
const resultBest = document.getElementById("resultBest");
const restartBtn = document.getElementById("restartBtn");
const historyBox = document.getElementById("historyBox");
const historyList = document.getElementById("historyList");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const reviewBox = document.getElementById("reviewBox");
const reviewList = document.getElementById("reviewList");

let questions = [];
let current = 0;
let score = 0;
let locked = false;
let timeLeft = QUESTION_TIME;
let timerId = null;
let mistakes = [];

/* ---------- helpers ---------- */

function showMessage(text) {
  message.textContent = text;
}

function setStatus(online) {
  apiStatus.textContent = online ? "API connected" : "API unavailable";
  apiStatus.classList.toggle("is-offline", !online);
}

function showScreen(screen) {
  [setupScreen, quizScreen, resultScreen].forEach((item) => {
    item.hidden = item !== screen;
  });
}

function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    return text;
  }
}

function shuffle(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// fetch with a timeout, so the page never waits forever
async function fetchJson(url) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }
    return await response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

/* ---------- best result (localStorage) ---------- */

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY));
  } catch (error) {
    return null;
  }
}

function saveBest(result) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(result));
  } catch (error) {
    // storage is not available, the quiz still works
  }
}

function bestText(best) {
  if (!best) return "";
  return "Best result: " + best.score + " / " + best.total + " (" + best.percent + "%)";
}

function showBest() {
  bestScore.textContent = bestText(loadBest());
  renderHistory();
}

/* ---------- categories ---------- */
/* ---------- history and review ---------- */

function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY));
    return Array.isArray(list) ? list : [];
  } catch (error) {
    return [];
  }
}

function addHistory(entry) {
  const list = [entry, ...loadHistory()].slice(0, HISTORY_LIMIT);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch (error) {
    // storage is not available, the quiz still works
  }
}

function renderHistory() {
  const list = loadHistory();
  historyBox.hidden = list.length === 0;
  historyList.textContent = "";
  list.forEach((entry) => {
    const li = document.createElement("li");
    li.textContent = entry.date + ": " + entry.score + " / " + entry.total + " (" + entry.percent + "%)";
    historyList.appendChild(li);
  });
}

function renderReview() {
  reviewBox.hidden = mistakes.length === 0;
  reviewList.textContent = "";
  mistakes.forEach((item) => {
    const li = document.createElement("li");
    const question = document.createElement("strong");
    question.textContent = item.text;
    const detail = document.createElement("span");
    detail.textContent = "Your answer: " + (item.yours === null ? "no answer (time is up)" : item.yours) + ". Correct: " + item.correct;
    li.appendChild(question);
    li.appendChild(detail);
    reviewList.appendChild(li);
  });
}

function clearHistory() {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch (error) {
    // nothing to clear
  }
  renderHistory();
}


async function loadCategories() {
  try {
    const data = await fetchJson(API_URL + "/api_category.php");
    data.trivia_categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.name;
      categorySelect.appendChild(option);
    });
    setStatus(true);
  } catch (error) {
    setStatus(false);
    showMessage("Could not load categories. You can still start with any category.");
  }
}

/* ---------- questions ---------- */

function buildUrl() {
  const params = new URLSearchParams({
    amount: amountSelect.value,
    encode: "url3986",
  });
  if (categorySelect.value) params.set("category", categorySelect.value);
  if (difficultySelect.value) params.set("difficulty", difficultySelect.value);
  return API_URL + "/api.php?" + params.toString();
}

async function getQuestions() {
  const data = await fetchJson(buildUrl());

  if (data.response_code === 1) {
    throw new Error("Not enough questions for these settings. Try another category or fewer questions.");
  }
  if (data.response_code === 5) {
    throw new Error("Too many requests. Please wait 5 seconds and try again.");
  }
  if (data.response_code !== 0 || !data.results.length) {
    throw new Error("The API returned an error. Please try again.");
  }

  return data.results.map((item) => {
    const correct = decode(item.correct_answer);
    const wrong = item.incorrect_answers.map(decode);
    return {
      category: decode(item.category),
      difficulty: decode(item.difficulty),
      text: decode(item.question),
      correct: correct,
      answers: shuffle([correct, ...wrong]),
    };
  });
}

async function startQuiz(event) {
  event.preventDefault();
  showMessage("Loading questions…");
  startBtn.disabled = true;

  try {
    questions = await getQuestions();
    setStatus(true);
    showMessage("");
    current = 0;
    score = 0;
    showScreen(quizScreen);
    mistakes = [];
    showQuestion();
  } catch (error) {
    if (error.name === "AbortError") {
      setStatus(false);
      showMessage("The server is not responding. Please try again later.");
    } else if (error instanceof TypeError || /^HTTP/.test(error.message)) {
      setStatus(false);
      showMessage("Network error. Check your internet connection and try again.");
    } else {
      showMessage(error.message);
    }
  } finally {
    startBtn.disabled = false;
  }
}

/* ---------- quiz ---------- */

function startTimer() {
  stopTimer();
  timeLeft = QUESTION_TIME;
  renderTimer();
  timerId = setInterval(() => {
    timeLeft -= 1;
    renderTimer();
    if (timeLeft <= 0) {
      handleAnswer(null);
    }
  }, 1000);
}

function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

function renderTimer() {
  timerEl.textContent = timeLeft;
  timerEl.classList.toggle("is-low", timeLeft <= 5);
}

function showQuestion() {
  const item = questions[current];
  locked = false;

  counter.textContent = "Question " + (current + 1) + " / " + questions.length;
  scoreEl.textContent = "Score: " + score;
  progressBar.style.width = (current / questions.length) * 100 + "%";
  questionMeta.textContent = item.category + " · " + item.difficulty;
  questionText.textContent = item.text;
  feedback.textContent = "";
  feedback.className = "feedback";
  nextBtn.hidden = true;

  answersList.textContent = "";
  item.answers.forEach((answer, index) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = answer;
    button.dataset.index = index + 1;
    button.addEventListener("click", () => handleAnswer(answer));
    li.appendChild(button);
    answersList.appendChild(li);
  });

  startTimer();
}

function handleAnswer(answer) {
  if (locked) return;
  locked = true;
  stopTimer();

  const item = questions[current];
  const isCorrect = answer === item.correct;
  if (!isCorrect) {
    mistakes.push({ text: item.text, yours: answer, correct: item.correct });
  }

  answersList.querySelectorAll("button").forEach((button) => {
    button.disabled = true;
    if (button.textContent === item.correct) {
      button.classList.add("correct");
    } else if (button.textContent === answer) {
      button.classList.add("wrong");
    }
  });

  if (isCorrect) {
    score += 1;
    scoreEl.textContent = "Score: " + score;
    feedback.textContent = "Correct!";
    feedback.classList.add("ok");
  } else if (answer === null) {
    feedback.textContent = "Time is up! Correct answer: " + item.correct;
    feedback.classList.add("bad");
  } else {
    feedback.textContent = "Wrong. Correct answer: " + item.correct;
    feedback.classList.add("bad");
  }

  nextBtn.textContent = current === questions.length - 1 ? "See results" : "Next question";
  nextBtn.hidden = false;
  nextBtn.focus();
}

function nextQuestion() {
  if (current === questions.length - 1) {
    finishQuiz();
    return;
  }
  current += 1;
  showQuestion();
}

/* ---------- result ---------- */

function finishQuiz() {
  stopTimer();
  progressBar.style.width = "100%";

  const total = questions.length;
  const percent = Math.round((score / total) * 100);

  resultScore.textContent = score + " / " + total;
  if (percent >= 80) {
    resultEmoji.textContent = "🏆";
    resultText.textContent = "Excellent! " + percent + "% correct.";
  } else if (percent >= 50) {
    resultEmoji.textContent = "👍";
    resultText.textContent = "Good job! " + percent + "% correct.";
  } else {
    resultEmoji.textContent = "📚";
    resultText.textContent = "Keep practicing! " + percent + "% correct.";
  }

  const best = loadBest();
  if (!best || percent > best.percent) {
    saveBest({ score: score, total: total, percent: percent });
    resultBest.textContent = "New best result!";
  } else {
    resultBest.textContent = bestText(best);
  }

  showScreen(resultScreen);
  addHistory({ score: score, total: total, percent: percent, date: new Date().toLocaleDateString("en-GB") });
  renderReview();
}

function restart() {
  showMessage("");
  showBest();
  showScreen(setupScreen);
}

/* ---------- events ---------- */

setupForm.addEventListener("submit", startQuiz);
nextBtn.addEventListener("click", nextQuestion);
restartBtn.addEventListener("click", restart);
clearHistoryBtn.addEventListener("click", clearHistory);

// keys 1-4 choose an answer
document.addEventListener("keydown", (event) => {
  if (quizScreen.hidden || locked) return;
  const button = answersList.querySelector('button[data-index="' + event.key + '"]');
  if (button) button.click();
});

window.addEventListener("offline", () => setStatus(false));
window.addEventListener("online", () => setStatus(true));

showBest();
loadCategories();
