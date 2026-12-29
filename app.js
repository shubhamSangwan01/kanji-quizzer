"use strict";

// ---------- Kana data: [char, romaji] ----------
const HIRAGANA = "あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa をwo んn がga ぎgi ぐgu げge ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo";
const KATAKANA = "アa イi ウu エe オo カka キki クku ケke コko サsa シshi スsu セse ソso タta チchi ツtsu テte トto ナna ニni ヌnu ネne ノno ハha ヒhi フfu ヘhe ホho マma ミmi ムmu メme モmo ヤya ユyu ヨyo ラra リri ルru レre ロro ワwa ヲwo ンn ガga ギgi グgu ゲge ゴgo ザza ジji ズzu ゼze ゾzo ダda ヂji ヅzu デde ドdo バba ビbi ブbu ベbe ボbo パpa ピpi プpu ペpe ポpo";

function kanaCards(str) {
  return str.split(" ").map(pair => {
    const m = pair.match(/^(.)(.+)$/u);
    return { char: m[1], meaning: m[2], reading: m[2] };
  });
}

// ---------- State ----------
let kanjiData = null;
let selectedSet = "n5";
let queue = [], current = null, sessionTotal = 0, answered = 0, correct = 0,
    streak = 0, missed = [], locked = false;

const $ = id => document.getElementById(id);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const SETS = [
  { id: "hiragana", label: "Hiragana", note: "71 kana incl. dakuten" },
  { id: "katakana", label: "Katakana", note: "71 kana incl. dakuten" },
  { id: "n5", label: "JLPT N5", note: "kanji" },
  { id: "n4", label: "JLPT N4", note: "kanji" },
  { id: "n3", label: "JLPT N3", note: "kanji" },
  { id: "n2", label: "JLPT N2", note: "kanji" },
  { id: "n1", label: "JLPT N1", note: "kanji" },
];

function progress() {
  try { return JSON.parse(localStorage.getItem("kq-progress") || "{}"); }
  catch { return {}; }
}
function saveProgress(p) { localStorage.setItem("kq-progress", JSON.stringify(p)); }

async function loadKanji() {
  if (!kanjiData) kanjiData = await (await fetch("data/kanji.json")).json();
  return kanjiData;
}

function kanjiCards(level, includeLower) {
  return kanjiData
    .filter(k => includeLower ? k.jlpt >= level : k.jlpt === level)
    .map(k => ({
      char: k.k,
      meaning: k.m.join(", "),
      reading: [...k.kun, ...k.on].join("・") || "—",
      hint: `${k.strokes} strokes · N${k.jlpt}`,
    }));
}

async function buildDeck() {
  const includeLower = $("includeLower").checked;
  if (selectedSet === "hiragana") return kanaCards(HIRAGANA);
  if (selectedSet === "katakana") return kanaCards(KATAKANA);
  await loadKanji();
  return kanjiCards(Number(selectedSet.slice(1)), includeLower);
}

// ---------- Setup UI ----------
function renderSets() {
  const p = progress();
  $("sets").innerHTML = "";
  for (const s of SETS) {
    const b = document.createElement("button");
    b.className = "setBtn" + (s.id === selectedSet ? " selected" : "");
    const seen = p[s.id] ? ` · ${p[s.id].correct}/${p[s.id].seen} lifetime` : "";
    b.innerHTML = `${s.label}<small>${s.note}${seen}</small>`;
    b.onclick = () => { selectedSet = s.id; renderSets(); };
    $("sets").appendChild(b);
  }
}

function show(id) {
  for (const s of ["setup", "quiz", "done"]) $(s).hidden = s !== id;
}

// ---------- Quiz ----------
async function start() {
  const promptType = $("promptType").value, answerType = $("answerType").value;
  if (promptType === answerType) {
    $("setupNote").textContent = "Show and Answer must be different.";
    return;
  }
  $("setupNote").textContent = "Loading…";
  const deck = await buildDeck();
  if (deck.length < 9) { $("setupNote").textContent = "Set too small."; return; }
  queue = shuffle([...deck]);
  sessionTotal = queue.length;
  answered = correct = streak = 0; missed = [];
  $("statSet").textContent = SETS.find(s => s.id === selectedSet).label;
  show("quiz");
  next(deck);
}

let deckRef = null;
function next(deck) {
  if (deck) deckRef = deck;
  if (!queue.length) return finish();
  current = queue.pop();
  locked = false;
  const promptType = $("promptType").value, answerType = $("answerType").value;

  const pt = $("promptText");
  pt.textContent = current[promptType];
  pt.className = current[promptType].length > 3 ? "small" : "";
  $("promptHint").textContent = "";

  // 8 distractors with distinct answer text
  const seen = new Set([current[answerType]]);
  const distractors = [];
  for (const c of shuffle([...deckRef])) {
    if (distractors.length === 8) break;
    if (!seen.has(c[answerType])) { seen.add(c[answerType]); distractors.push(c); }
  }
  const choices = shuffle([current, ...distractors]);
  const grid = $("grid");
  grid.innerHTML = "";
  choices.forEach((c, i) => {
    const b = document.createElement("button");
    b.className = "choice";
    b.textContent = c[answerType];
    b.onclick = () => answer(b, c);
    grid.appendChild(b);
  });
  updateStats();
}

function updateStats() {
  $("statCount").textContent = `${answered} / ${sessionTotal}`;
  $("statScore").textContent = answered ? `${Math.round(100 * correct / answered)}%` : "";
  $("statStreak").textContent = streak > 1 ? `🔥 ${streak}` : "";
  $("progressFill").style.width = (100 * answered / sessionTotal) + "%";
}

function answer(btn, choice) {
  if (locked) return;
  const answerType = $("answerType").value;
  const isCorrect = choice === current;
  const p = progress();
  p[selectedSet] = p[selectedSet] || { seen: 0, correct: 0 };
  p[selectedSet].seen++; if (isCorrect) p[selectedSet].correct++;
  saveProgress(p);

  if (isCorrect) {
    locked = true;
    btn.classList.add("correct");
    correct++; streak++; answered++;
    $("promptHint").textContent =
      `${current.char} — ${current.meaning} · ${current.reading}`;
    updateStats();
    setTimeout(() => next(), 650);
  } else {
    btn.classList.add("wrong");
    btn.disabled = true;
    streak = 0;
    if (!missed.includes(current)) {
      missed.push(current);
      if ($("requeue").checked) {
        // re-ask later: insert into remaining queue at a random spot
        queue.splice(Math.floor(Math.random() * queue.length), 0, current);
        sessionTotal++;
      }
    }
    // reveal correct after a wrong pick, then require tapping it
    for (const b of $("grid").children)
      if (b.textContent === current[answerType]) b.classList.add("correct");
    $("promptHint").textContent =
      `${current.char} — ${current.meaning} · ${current.reading}  (tap the highlighted answer)`;
    answered++;
    updateStats();
    locked = "reveal"; // next correct tap advances without double-counting
    for (const b of $("grid").children) {
      const orig = b.onclick;
      b.onclick = () => {
        if (b.textContent === current[answerType]) { locked = true; next(); }
        else if (!b.disabled) { b.classList.add("wrong"); b.disabled = true; }
      };
    }
  }
}

function finish() {
  show("done");
  const pct = sessionTotal ? Math.round(100 * (sessionTotal - missed.length) / sessionTotal) : 0;
  $("doneSummary").textContent =
    `${sessionTotal} cards · ${missed.length} missed at least once · first-try accuracy ≈ ${pct}%`;
  $("missedList").innerHTML = missed.length
    ? "<h2>Missed</h2>" + missed.map(c =>
        `<div class="missed"><b>${c.char}</b>${c.meaning} · ${c.reading}</div>`).join("")
    : "<p>Perfect session — nothing missed.</p>";
  renderSets();
}

document.addEventListener("keydown", e => {
  if ($("quiz").hidden) return;
  const n = Number(e.key);
  if (n >= 1 && n <= 9) $("grid").children[n - 1]?.click();
});

$("startBtn").onclick = start;
$("againBtn").onclick = start;
$("homeBtn").onclick = () => { renderSets(); show("setup"); };
$("quitBtn").onclick = () => { renderSets(); show("setup"); };
$("resetBtn").onclick = () => { localStorage.removeItem("kq-progress"); renderSets(); };
renderSets();
