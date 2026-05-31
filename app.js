const STORAGE_KEY = "splatoon-tournament-v4";

function buildBingoLineDefinitions() {
  const lines = [];
  for (let r = 0; r < 5; r++) {
    lines.push({
      type: "row",
      index: r,
      cells: Array.from({ length: 5 }, (_, c) => [r, c]),
    });
  }
  for (let c = 0; c < 5; c++) {
    lines.push({
      type: "col",
      index: c,
      cells: Array.from({ length: 5 }, (_, r) => [r, c]),
    });
  }
  lines.push({
    type: "diag",
    id: "main",
    cells: [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
    ],
  });
  lines.push({
    type: "diag",
    id: "anti",
    cells: [
      [0, 4],
      [1, 3],
      [2, 2],
      [3, 1],
      [4, 0],
    ],
  });
  return lines;
}

const BINGO_LINES = buildBingoLineDefinitions();

const SAMPLE_WEAPONS = [
  "わかばシューター", "スプラシューター", "プロモデラーMG", "N-ZAP85", "プライムシューター",
  ".52ガロン", ".96ガロン", "ジェットスイーパー", "ボールドマーカー", "シャープマーカー",
  "H3リールガン", "L3リールガン", "ボトルガイザー", "スペースシューター", "スプラローラー",
  "カーボンローラー", "ダイナモローラー", "ヴァリアブルローラー", "ワイドローラー", "スプラチャージャー",
  "スプラスコープ", "スクイックリンα", "リッター4K", "4Kスコープ", "14式竹筒銃・甲",
  "ソイチューバー", "R-PEN/5H", "ホットブラスター", "ノヴァブラスター", "クラッシュブラスター",
  "ロングブラスター", "ラピッドブラスター", "Rブラスターエリート", "S-BLAST92", "パブロ",
  "ホクサイ", "フィンセント", "バケットスロッシャー", "ヒッセン", "スクリュースロッシャー",
  "オーバーフロッシャー", "エクスプロッシャー", "モップリン", "バレルスピナー", "スプラスピナー",
  "ハイドラント", "クーゲルシュライバー", "ノーチラス47", "イグザミナー", "スプラマニューバー",
  "スパッタリー", "デュアルスイーパー", "ケルビン525", "クアッドホッパーブラック", "ガエンFF",
  "パラシェルター", "キャンピングシェルター", "スパイガジェット", "24式張替傘・甲", "トライストリンガー",
  "LACT-450", "フルイドV", "ドライブワイパー", "ジムワイパー", "デンタルワイパーミント",
];

const state = loadState();

function defaultState() {
  return {
    cards: [],
    teams: [],
    matches: [],
    championTeamIds: [],
    teamBingoInfo: {},
  };
}

function loadState() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) raw = localStorage.getItem("splatoon-tournament-v3");
    if (!raw) raw = localStorage.getItem("splatoon-tournament-v2");
    if (!raw) raw = localStorage.getItem("splatoon-tournament-v1");
    if (raw) {
      const data = { ...defaultState(), ...JSON.parse(raw) };
      migrateState(data);
      return data;
    }
  } catch (_) {}
  return defaultState();
}

function migrateState(data) {
  if (data.championTeamId && !data.championTeamIds?.length) {
    data.championTeamIds = [data.championTeamId];
  }
  if (!data.championTeamIds) data.championTeamIds = [];
  if (!data.teamBingoInfo) data.teamBingoInfo = {};

  data.matches = (data.matches || []).map((m) => {
    const round = m.round ?? 1;
    return {
      ...m,
      round,
      game1: migrateGameResult(m.game1, data),
      game2: migrateGameResult(m.game2, data),
    };
  });

  data.teams.forEach((team) => {
    if (!team.cardIds) team.cardIds = [];
    initTeamMarkGrids(team);
  });
  try {
    migrateParallelRounds(data);
  } catch (_) {}
}

function pairKey(teamAId, teamBId) {
  return teamAId < teamBId ? `${teamAId}:${teamBId}` : `${teamBId}:${teamAId}`;
}

function computeParallelSchedule(teamIds) {
  const ids = [...teamIds];
  if (ids.length < 2) return [];

  const slots = [...ids];
  if (slots.length % 2 === 1) slots.push(null);

  const n = slots.length;
  const rounds = [];

  for (let r = 0; r < n - 1; r++) {
    const round = [];
    for (let i = 0; i < n / 2; i++) {
      const a = slots[i];
      const b = slots[n - 1 - i];
      if (a && b) round.push([a, b]);
    }
    rounds.push(round);
    const fixed = slots[0];
    const rest = slots.slice(1);
    rest.unshift(rest.pop());
    slots.length = 0;
    slots.push(fixed, ...rest);
  }

  return rounds;
}

function migrateParallelRounds(data) {
  if (!data.matches?.length || !data.teams?.length) return;

  const teamIds = data.teams.map((t) => t.id);
  const weeks = [...new Set(data.matches.map((m) => m.round ?? 1))].sort((a, b) => a - b);

  weeks.forEach((week) => {
    const schedule = computeParallelSchedule(teamIds);
    const pairingRound = new Map();
    schedule.forEach((pairings, idx) => {
      pairings.forEach(([a, b]) => pairingRound.set(pairKey(a, b), idx + 1));
    });

    let fallback = schedule.length + 1;
    const weekMatches = data.matches.filter((m) => (m.round ?? 1) === week);
    weekMatches.forEach((m) => {
      if (!m.parallelRound) {
        m.parallelRound =
          pairingRound.get(pairKey(m.teamAId, m.teamBId)) ?? fallback++;
      }
    });

    sortMatches(weekMatches).forEach((m, i) => {
      if (m.sortOrder == null) m.sortOrder = i;
    });
  });
}

function sortMatches(matches) {
  return [...matches].sort((a, b) => {
    const ra = a.round ?? 1;
    const rb = b.round ?? 1;
    if (ra !== rb) return ra - rb;
    const pa = a.parallelRound ?? 999;
    const pb = b.parallelRound ?? 999;
    if (pa !== pb) return pa - pb;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });
}

function migrateGameResult(game, data) {
  if (!game) return { winnerId: null, marks: [] };
  if (game.marks) return { winnerId: game.winnerId || null, marks: game.marks };

  const marks = [];
  if (game.winnerId && game.weapons?.length) {
    const team = data.teams.find((t) => t.id === game.winnerId);
    if (team) {
      game.weapons.forEach((wName) => {
        const wNorm = normalizeWeapon(wName);
        if (!wNorm) return;
        for (const cardId of team.cardIds) {
          const card = data.cards.find((c) => c.id === cardId);
          if (!card || !team.marks[cardId]) continue;
          let found = false;
          for (let r = 0; r < 5 && !found; r++) {
            for (let c = 0; c < 5; c++) {
              if (normalizeWeapon(card.weapons[r][c]) !== wNorm) continue;
              const key = cellKey(cardId, r, c);
              if (marks.some((m) => cellKey(m.cardId, m.row, m.col) === key)) continue;
              marks.push({ cardId, row: r, col: c });
              found = true;
              break;
            }
          }
          if (found) break;
        }
      });
    }
  }
  return { winnerId: game.winnerId || null, marks };
}

function cellKey(cardId, row, col) {
  return `${cardId}:${row}:${col}`;
}

function parseCellKey(key) {
  const [cardId, row, col] = key.split(":");
  return { cardId, row: +row, col: +col };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid() {
  return crypto.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function normalizeWeapon(name) {
  return name.trim().replace(/\s+/g, "");
}

// --- Tabs ---
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`panel-${btn.dataset.tab}`).classList.add("active");
    renderAll();
  });
});

// --- Card input grid ---
function buildCardInputGrid() {
  const wrap = document.getElementById("card-grid-input");
  wrap.innerHTML = "";
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const input = document.createElement("input");
      input.type = "text";
      input.required = true;
      input.dataset.row = r;
      input.dataset.col = c;
      input.placeholder = `${r + 1}-${c + 1}`;
      wrap.appendChild(input);
    }
  }
}

function getCardGridFromForm() {
  const inputs = document.querySelectorAll("#card-grid-input input");
  const grid = Array.from({ length: 5 }, () => Array(5).fill(""));
  inputs.forEach((inp) => {
    grid[+inp.dataset.row][+inp.dataset.col] = inp.value.trim();
  });
  return grid;
}

function fillSampleWeapons() {
  const pool = [...SAMPLE_WEAPONS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = pool.slice(0, 25);
  const inputs = document.querySelectorAll("#card-grid-input input");
  inputs.forEach((inp, i) => {
    inp.value = picked[i];
  });
}

buildCardInputGrid();

document.getElementById("btn-fill-sample").addEventListener("click", fillSampleWeapons);

document.getElementById("form-bingo-card").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("card-name").value.trim();
  const weapons = getCardGridFromForm();
  if (!name) return;
  state.cards.push({ id: uid(), name, weapons });
  saveState();
  e.target.reset();
  buildCardInputGrid();
  renderAll();
});

// --- Teams ---
function updateTeamCardSelects() {
  const s1 = document.getElementById("team-card1");
  const s2 = document.getElementById("team-card2");
  const opts =
    '<option value="">選択</option>' +
    state.cards.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  s1.innerHTML = opts;
  s2.innerHTML = opts;
}

document.getElementById("form-team").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("team-name").value.trim();
  const player1 = document.getElementById("team-p1").value.trim();
  const player2 = document.getElementById("team-p2").value.trim();
  const card1 = document.getElementById("team-card1").value;
  const card2 = document.getElementById("team-card2").value;

  if (card1 === card2) {
    alert("異なる2枚のビンゴカードを選んでください。");
    return;
  }
  if (!state.cards.find((c) => c.id === card1) || !state.cards.find((c) => c.id === card2)) {
    alert("ビンゴカードを選択してください。");
    return;
  }

  const team = {
    id: uid(),
    name,
    player1,
    player2,
    cardIds: [card1, card2],
    marks: {},
    cellRounds: {},
  };
  initTeamMarkGrids(team);

  state.teams.push(team);
  saveState();
  e.target.reset();
  renderAll();
});

function getMaxRound() {
  if (!state.matches.length) return 0;
  return Math.max(...state.matches.map((m) => m.round ?? 1));
}

function createRoundRobinMatches(weekRound) {
  const teamIds = state.teams.map((t) => t.id);
  const schedule = computeParallelSchedule(teamIds);
  const list = [];
  let sortOrder = 0;

  schedule.forEach((pairings, prIndex) => {
    pairings.forEach(([teamAId, teamBId]) => {
      list.push({
        id: uid(),
        round: weekRound,
        parallelRound: prIndex + 1,
        sortOrder: sortOrder++,
        teamAId,
        teamBId,
        game1: { winnerId: null, marks: [] },
        game2: { winnerId: null, marks: [] },
      });
    });
  });

  return list;
}

document.getElementById("btn-generate-matches").addEventListener("click", () => {
  if (state.teams.length < 2) {
    alert("2チーム以上エントリーしてください。");
    return;
  }
  if (state.matches.length > 0) {
    if (!confirm("1周目を新規作成します。全対戦・結果が消えます。よろしいですか？")) return;
  }
  state.matches = createRoundRobinMatches(1);
  state.championTeamIds = [];
  state.teamBingoInfo = {};
  saveState();
  document.querySelector('[data-tab="matches"]').click();
  renderAll();
});

document.getElementById("btn-add-round").addEventListener("click", () => {
  if (hasAnyBingoTeam()) {
    alert("ビンゴ達成チームが出ています。順位は「ビンゴ状況」で確認してください。");
    return;
  }
  if (state.teams.length < 2) return;
  const next = getMaxRound() + 1;
  if (!confirm(`${next}周目の総当たり対戦を追加します。よろしいですか？`)) return;
  state.matches.push(...createRoundRobinMatches(next));
  saveState();
  document.querySelector('[data-tab="matches"]').click();
  renderAll();
});

// --- Mark weapons on winner's cards ---
function initTeamMarkGrids(team) {
  team.marks = team.marks || {};
  team.cellRounds = team.cellRounds || {};
  team.cardIds.forEach((cardId) => {
    team.marks[cardId] = Array.from({ length: 5 }, () => Array(5).fill(false));
    team.cellRounds[cardId] = Array.from({ length: 5 }, () => Array(5).fill(0));
  });
}

function resetTeamMarks(team) {
  initTeamMarkGrids(team);
}

function roundMarkClass(round) {
  const r = ((round - 1) % 6) + 1;
  return `marked-round-${r}`;
}

function applyMarksFromGame(winnerId, marks, round) {
  const team = state.teams.find((t) => t.id === winnerId);
  if (!team) return;
  marks.forEach(({ cardId, row, col }) => {
    if (!team.cardIds.includes(cardId)) return;
    if (!team.marks[cardId]) return;
    if (row >= 0 && row < 5 && col >= 0 && col < 5) {
      team.marks[cardId][row][col] = true;
      team.cellRounds[cardId][row][col] = round;
    }
  });
}

function rebuildAllMarks() {
  state.teams.forEach(resetTeamMarks);
  state.championTeamIds = [];
  state.teamBingoInfo = {};

  sortMatches(state.matches).forEach((m) => {
    const round = m.round ?? 1;
    if (m.game1?.winnerId && m.game1.marks?.length) {
      applyMarksFromGame(m.game1.winnerId, m.game1.marks, round);
      recordNewBingoAchievements(1, m);
    }
    if (m.game2?.winnerId && m.game2.marks?.length) {
      applyMarksFromGame(m.game2.winnerId, m.game2.marks, round);
      recordNewBingoAchievements(2, m);
    }
  });

  updateBingoStandings();
}

function recordNewBingoAchievements(gameNum, match) {
  state.teams.forEach((team) => {
    if (state.teamBingoInfo[team.id]) return;
    if (checkBingoForTeam(team).bingo) {
      state.teamBingoInfo[team.id] = {
        gameNum,
        round: match.round ?? 1,
        matchId: match.id,
      };
    }
  });
}

function getWinnerCards(winnerId) {
  const team = state.teams.find((t) => t.id === winnerId);
  if (!team) return [];
  return team.cardIds
    .map((id) => state.cards.find((c) => c.id === id))
    .filter(Boolean);
}

function getCompleteLines(marks) {
  if (!marks) return [];
  return BINGO_LINES.filter((line) => line.cells.every(([r, c]) => marks[r][c]));
}

function lineLabel(line) {
  if (line.type === "row") return `横${line.index + 1}`;
  if (line.type === "col") return `縦${line.index + 1}`;
  return line.id === "main" ? "斜め↘" : "斜め↙";
}

function analyzeCardMarks(marks) {
  const completeLines = getCompleteLines(marks);
  return {
    lineCount: completeLines.length,
    cardBingo: completeLines.length >= 2,
    completeLines,
    lineLabels: completeLines.map(lineLabel).join("、") || "なし",
  };
}

function getLineHighlightCells(marks) {
  const set = new Set();
  getCompleteLines(marks).forEach((line) => {
    line.cells.forEach(([r, c]) => set.add(`${r},${c}`));
  });
  return set;
}

function checkBingoForTeam(team) {
  const perCard = team.cardIds.map((cardId) => {
    const marks = team.marks?.[cardId];
    const card = state.cards.find((c) => c.id === cardId);
    const analysis = marks
      ? analyzeCardMarks(marks)
      : { lineCount: 0, cardBingo: false, lineLabels: "なし" };
    return {
      cardId,
      cardName: card?.name ?? "?",
      ...analysis,
    };
  });
  const bingo = perCard.length >= 2 && perCard.every((c) => c.cardBingo);
  return { bingo, perCard };
}

function buildFinalStandings() {
  const entries = state.teams.map((team) => {
    const { bingo, perCard } = checkBingoForTeam(team);
    const info = state.teamBingoInfo[team.id];
    const minLines = perCard.length
      ? Math.min(...perCard.map((c) => c.lineCount))
      : 0;
    const totalLines = perCard.reduce((s, c) => s + c.lineCount, 0);
    return { team, bingo, perCard, info, minLines, totalLines };
  });

  const rank1 = entries.filter((e) => e.info?.gameNum === 1);
  const rank2 = entries.filter((e) => e.info?.gameNum === 2);
  const unranked = entries
    .filter((e) => !e.info)
    .sort((a, b) => {
      if (b.minLines !== a.minLines) return b.minLines - a.minLines;
      return b.totalLines - a.totalLines;
    });

  return { rank1, rank2, unranked, entries };
}

function getBingoRankings() {
  const achieved = state.teams
    .filter((t) => state.teamBingoInfo[t.id])
    .map((t) => ({
      team: t,
      info: state.teamBingoInfo[t.id],
    }));

  const rank1 = achieved.filter((x) => x.info.gameNum === 1);
  const rank2 = achieved.filter((x) => x.info.gameNum === 2);
  return { rank1, rank2, achieved };
}

function updateBingoStandings() {
  const { rank1 } = getBingoRankings();
  state.championTeamIds = rank1.map((x) => x.team.id);
}

function hasAnyBingoTeam() {
  return Object.keys(state.teamBingoInfo).length > 0;
}

// --- Result dialog ---
const dialog = document.getElementById("dialog-result");
let dialogMatch = null;

document.getElementById("btn-dialog-cancel").addEventListener("click", () => dialog.close());

document.getElementById("result-g1-winner").addEventListener("change", () => {
  const winnerId = document.getElementById("result-g1-winner").value;
  const saved =
    winnerId && dialogMatch?.game1?.winnerId === winnerId ? dialogMatch.game1.marks || [] : [];
  renderGameCardPicker(1, winnerId, saved);
});
document.getElementById("result-g2-winner").addEventListener("change", () => {
  const winnerId = document.getElementById("result-g2-winner").value;
  const saved =
    winnerId && dialogMatch?.game2?.winnerId === winnerId ? dialogMatch.game2.marks || [] : [];
  renderGameCardPicker(2, winnerId, saved);
});

document.getElementById("form-result").addEventListener("submit", (e) => {
  e.preventDefault();
  const matchId = document.getElementById("result-match-id").value;
  const match = state.matches.find((m) => m.id === matchId);
  if (!match) return;

  const g1Winner = document.getElementById("result-g1-winner").value || null;
  const g2Winner = document.getElementById("result-g2-winner").value || null;

  match.game1 = { winnerId: g1Winner, marks: g1Winner ? collectMarksFromUI(1) : [] };
  match.game2 = { winnerId: g2Winner, marks: g2Winner ? collectMarksFromUI(2) : [] };

  rebuildAllMarks();
  saveState();
  dialog.close();
  renderAll();
});

function collectMarksFromUI(gameNum) {
  const container = document.getElementById(`result-g${gameNum}-cards`);
  const marks = [];
  const seen = new Set();
  container.querySelectorAll(".result-pick-cell.selected").forEach((cell) => {
    const { cardId, row, col } = parseCellKey(cell.dataset.key);
    const key = cellKey(cardId, row, col);
    if (seen.has(key)) return;
    seen.add(key);
    marks.push({ cardId, row, col });
  });
  return marks;
}

/** 編集中の試合以外の累積マーク（週別〇表示用） */
function getCellRoundsExcludingGame(team, matchId, gameKey) {
  const result = {};
  team.cardIds.forEach((cardId) => {
    result[cardId] = Array.from({ length: 5 }, () => Array(5).fill(0));
  });

  state.matches.forEach((m) => {
    const round = m.round ?? 1;
    const games = [];
    if (m.id !== matchId) {
      games.push(m.game1, m.game2);
    } else {
      if (gameKey === "game1") games.push(m.game2);
      else games.push(m.game1);
    }
    games.forEach((g) => {
      if (g?.winnerId === team.id && g.marks?.length) {
        g.marks.forEach(({ cardId, row, col }) => {
          if (result[cardId]) result[cardId][row][col] = round;
        });
      }
    });
  });

  return result;
}

function renderGameCardPicker(gameNum, winnerId, savedMarks) {
  const gameKey = gameNum === 1 ? "game1" : "game2";
  const container = document.getElementById(`result-g${gameNum}-cards`);
  const hintEl = document.getElementById(`result-g${gameNum}-card-hint`);
  container.innerHTML = "";
  hintEl.textContent = "";

  if (!winnerId) {
    container.innerHTML =
      '<p class="hint" style="margin:0">勝者を選ぶと、登録済みのビンゴカード2枚が表示されます。</p>';
    return;
  }

  const team = state.teams.find((t) => t.id === winnerId);
  const cards = getWinnerCards(winnerId);

  if (!cards.length) {
    container.innerHTML =
      '<p class="hint" style="margin:0">ビンゴカードが見つかりません。エントリーでカードを割り当ててください。</p>';
    return;
  }

  hintEl.textContent = `使用カード: ${cards.map((c) => c.name).join(" · ")}`;

  const selectedKeys = new Set((savedMarks || []).map((m) => cellKey(m.cardId, m.row, m.col)));
  const priorRounds =
    team && dialogMatch ? getCellRoundsExcludingGame(team, dialogMatch.id, gameKey) : {};

  cards.forEach((card) => {
    const wrap = document.createElement("div");
    wrap.className = "result-card-picker";
    wrap.innerHTML = `<h4>${escapeHtml(card.name)}</h4>`;

    const grid = document.createElement("div");
    grid.className = "bingo-grid result-pick-grid";

    const cardPrior = priorRounds[card.id];

    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const key = cellKey(card.id, r, c);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bingo-cell result-pick-cell";
        btn.dataset.key = key;
        btn.textContent = card.weapons[r][c] || "";

        const priorRound = cardPrior?.[r]?.[c] || 0;
        const isSelected = selectedKeys.has(key);

        if (priorRound > 0) {
          btn.classList.add(roundMarkClass(priorRound));
          btn.disabled = true;
          btn.title = `${priorRound}周目に獲得済み`;
        } else {
          if (isSelected) btn.classList.add("selected");
          btn.title = "クリックで獲得ブキに追加";
          btn.addEventListener("click", () => {
            btn.classList.toggle("selected");
          });
        }

        grid.appendChild(btn);
      }
    }

    wrap.appendChild(grid);
    container.appendChild(wrap);
  });
}

function openResultDialog(matchId) {
  const match = state.matches.find((m) => m.id === matchId);
  if (!match) return;
  dialogMatch = match;

  const teamA = state.teams.find((t) => t.id === match.teamAId);
  const teamB = state.teams.find((t) => t.id === match.teamBId);
  const round = match.round ?? 1;

  const pr = match.parallelRound ?? 1;
  document.getElementById("dialog-match-title").textContent =
    `${round}周目 · 同時進行第${pr}試合: ${teamA?.name ?? "?"} vs ${teamB?.name ?? "?"}`;

  document.getElementById("result-match-id").value = matchId;

  const sel1 = document.getElementById("result-g1-winner");
  const sel2 = document.getElementById("result-g2-winner");
  const opts =
    `<option value="">未実施</option>` +
    `<option value="${match.teamAId}">${escapeHtml(teamA?.name)}</option>` +
    `<option value="${match.teamBId}">${escapeHtml(teamB?.name)}</option>`;

  sel1.innerHTML = opts;
  sel2.innerHTML = opts;

  sel1.value = match.game1.winnerId || "";
  sel2.value = match.game2.winnerId || "";

  renderGameCardPicker(1, sel1.value, match.game1.marks || []);
  renderGameCardPicker(2, sel2.value, match.game2.marks || []);

  dialog.showModal();
}

function formatMarksLabel(marks) {
  if (!marks?.length) return "";
  return marks
    .map((m) => {
      const card = state.cards.find((c) => c.id === m.cardId);
      const name = card?.weapons[m.row]?.[m.col] ?? "?";
      return `${card?.name ?? "?"}[${m.row + 1},${m.col + 1}]${name}`;
    })
    .join(" / ");
}

// --- Copy table ---
document.getElementById("btn-copy-table").addEventListener("click", async () => {
  const text = buildCopyText();
  try {
    await navigator.clipboard.writeText(text);
    const el = document.getElementById("copy-status");
    el.textContent = "コピーしました！";
    setTimeout(() => (el.textContent = ""), 2500);
  } catch {
    prompt("以下をコピーしてください:", text);
  }
});

function buildCopyText() {
  const lines = [];
  lines.push("【スプラトゥーン大会 対戦表】");
  lines.push(`作成日時: ${new Date().toLocaleString("ja-JP")}`);
  lines.push("");

  lines.push("■ エントリーチーム");
  state.teams.forEach((t, i) => {
    const cards = t.cardIds.map((id) => state.cards.find((c) => c.id === id)?.name).join(" / ");
    lines.push(`${i + 1}. ${t.name}（${t.player1} & ${t.player2}）カード: ${cards}`);
  });
  lines.push("");

  const { rank1, rank2, unranked } = buildFinalStandings();
  lines.push("■ 最終順位");
  if (rank1.length) {
    lines.push(`1位（第1試合Wビンゴ）: ${rank1.map((e) => e.team.name).join("、")}`);
  }
  if (rank2.length) {
    lines.push(`2位（第2試合Wビンゴ）: ${rank2.map((e) => e.team.name).join("、")}`);
  }
  unranked.forEach((e, i) => {
    const prog = e.perCard.map((c) => `${c.cardName}${c.lineCount}/2ライン`).join(" ");
    lines.push(`${rank1.length || rank2.length ? "—" : i + 1}位外: ${e.team.name}（${prog}）`);
  });
  lines.push("");

  const rounds = [...new Set(state.matches.map((m) => m.round ?? 1))].sort((a, b) => a - b);
  rounds.forEach((round) => {
    lines.push(`■ ${round}周目 対戦一覧（1セット2試合）`);
    const roundMatches = sortMatches(
      state.matches.filter((m) => (m.round ?? 1) === round)
    );
    const parallelRounds = [
      ...new Set(roundMatches.map((m) => m.parallelRound ?? 1)),
    ].sort((a, b) => a - b);

    parallelRounds.forEach((pr) => {
      const block = roundMatches.filter((m) => (m.parallelRound ?? 1) === pr);
      lines.push(`  【同時進行 第${pr}試合】`);
      block.forEach((m, i) => {
        const a = state.teams.find((t) => t.id === m.teamAId);
        const b = state.teams.find((t) => t.id === m.teamBId);
        const g1 = formatGameLine(m.game1, a, b);
        const g2 = formatGameLine(m.game2, a, b);
        const setNote = getMatchSetBingoNote(m);
        lines.push(`  ${i + 1}. ${a?.name} vs ${b?.name}`);
        lines.push(`     第1試合: ${g1}`);
        lines.push(`     第2試合: ${g2}`);
        if (setNote) lines.push(`     ${setNote}`);
      });
    });
    lines.push("");
    lines.push(`■ ${round}周目 総当たりマトリクス`);
    lines.push(buildMatrixText(round));
    lines.push("");
  });

  return lines.join("\n");
}

function getMatchSetBingoNote(match) {
  const notes = [match.teamAId, match.teamBId]
    .map((tid) => {
      const info = state.teamBingoInfo[tid];
      if (!info || info.matchId !== match.id) return null;
      const team = state.teams.find((t) => t.id === tid);
      return { name: team?.name, gameNum: info.gameNum };
    })
    .filter(Boolean);

  if (notes.length !== 2) return "";
  const g1 = notes.find((n) => n.gameNum === 1);
  const g2 = notes.find((n) => n.gameNum === 2);
  if (g1 && g2) {
    return `セット順位: 1位 ${g1.name}（第1試合ビンゴ） / 2位 ${g2.name}（第2試合ビンゴ）`;
  }
  if (notes[0].gameNum === notes[1].gameNum) {
    return `同率（第${notes[0].gameNum}試合ビンゴ）: ${notes.map((n) => n.name).join("、")}`;
  }
  return "";
}

function formatGameLine(game, teamA, teamB) {
  if (!game.winnerId) return "未実施";
  const winner = game.winnerId === teamA?.id ? teamA?.name : teamB?.name;
  const marks = formatMarksLabel(game.marks);
  return `勝者 ${winner}${marks ? ` / 獲得: ${marks}` : ""}`;
}

function findMatchBetween(teamAId, teamBId, round) {
  return state.matches.find(
    (x) =>
      (x.round ?? 1) === round &&
      ((x.teamAId === teamAId && x.teamBId === teamBId) ||
        (x.teamAId === teamBId && x.teamBId === teamAId))
  );
}

function buildMatrixText(round) {
  const teams = state.teams;
  if (!teams.length) return "";

  const header = ["", ...teams.map((t) => t.name)];
  const rows = [header.join("\t")];

  teams.forEach((rowTeam, i) => {
    const cells = [rowTeam.name];
    teams.forEach((colTeam, j) => {
      if (i === j) cells.push("-");
      else if (i > j) cells.push("");
      else {
        const m = findMatchBetween(rowTeam.id, colTeam.id, round);
        cells.push(m ? formatMatchShort(m, rowTeam.id) : "?");
      }
    });
    rows.push(cells.join("\t"));
  });
  return rows.join("\n");
}

function formatMatchShort(match, perspectiveTeamId) {
  const parts = [];
  [match.game1, match.game2].forEach((g, idx) => {
    if (!g.winnerId) {
      parts.push("-");
      return;
    }
    const win =
      g.winnerId === perspectiveTeamId
        ? "勝"
        : g.winnerId
          ? "敗"
          : "-";
    parts.push(win);
  });
  return parts.join("");
}

// --- Render ---
function renderAll() {
  renderCardsList();
  updateTeamCardSelects();
  renderTeamsList();
  renderMatches();
  renderMatrix();
  renderFinalStandings();
  renderBingoStatus();
  document.getElementById("btn-copy-table").disabled = state.matches.length === 0;

  const maxRound = getMaxRound();
  const btnAdd = document.getElementById("btn-add-round");
  btnAdd.disabled = state.matches.length === 0 || hasAnyBingoTeam();
  btnAdd.textContent = hasAnyBingoTeam()
    ? "ビンゴ達成あり"
    : maxRound > 0
      ? `${maxRound + 1}周目の対戦表を追加`
      : "次の週の対戦表を追加";

  const perWeek = state.teams.length >= 2 ? (state.teams.length * (state.teams.length - 1)) / 2 : 0;
  const parallelPerWeek =
    state.teams.length >= 2
      ? state.teams.length % 2 === 0
        ? state.teams.length - 1
        : state.teams.length
      : 0;
  document.getElementById("match-gen-hint").textContent =
    state.matches.length > 0
      ? `${maxRound}周目まで / 全${state.matches.length}試合（1周${perWeek}試合・同時進行${parallelPerWeek}枠・${state.teams.length}チーム）`
      : state.teams.length >= 2
        ? "「1周目の対戦表を作成」を押してください"
        : "2チーム以上で対戦表を作成できます";

  updateRoundFilter();
}

function updateRoundFilter() {
  const sel = document.getElementById("matrix-round-filter");
  if (!sel) return;
  const prev = sel.value;
  const rounds = [...new Set(state.matches.map((m) => m.round ?? 1))].sort((a, b) => a - b);
  sel.innerHTML =
    '<option value="all">全週（一覧のみ）</option>' +
    rounds.map((r) => `<option value="${r}">${r}周目</option>`).join("");
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  else if (rounds.length) sel.value = String(rounds[rounds.length - 1]);
  sel.onchange = () => renderMatrix();
}

function renderCardsList() {
  const el = document.getElementById("cards-list");
  if (!state.cards.length) {
    el.innerHTML = '<p class="empty-state">まだカードがありません</p>';
    return;
  }
  el.innerHTML = state.cards
    .map((card) => {
      const usedBy = state.teams.filter((t) => t.cardIds.includes(card.id)).map((t) => t.name);
      return `
        <div class="bingo-card-preview" data-card-id="${card.id}">
          <h4>${escapeHtml(card.name)}</h4>
          ${renderBingoGridHtml(card.weapons, null, null)}
          <p class="card-meta">使用: ${usedBy.length ? escapeHtml(usedBy.join(", ")) : "未割当"}</p>
          <button type="button" class="btn small secondary btn-delete-card" data-id="${card.id}">削除</button>
        </div>`;
    })
    .join("");

  el.querySelectorAll(".btn-delete-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const inUse = state.teams.some((t) => t.cardIds.includes(id));
      if (inUse) {
        alert("このカードはチームに割り当て済みのため削除できません。");
        return;
      }
      if (!confirm("このカードを削除しますか？")) return;
      state.cards = state.cards.filter((c) => c.id !== id);
      saveState();
      renderAll();
    });
  });
}

function renderTeamsList() {
  const el = document.getElementById("teams-list");
  if (!state.teams.length) {
    el.innerHTML = '<p class="empty-state">エントリーがありません</p>';
    return;
  }
  el.innerHTML = state.teams
    .map((t) => {
      const cardNames = t.cardIds
        .map((id) => state.cards.find((c) => c.id === id)?.name ?? "?")
        .join(" · ");
      const { bingo, perCard } = checkBingoForTeam(t);
      const cardProgress = perCard
        .map((c) => `${escapeHtml(c.cardName)}: ${c.lineCount}/2ライン${c.cardBingo ? "✓" : ""}`)
        .join(" · ");
      const rankInfo = state.teamBingoInfo[t.id];
      return `
        <div class="team-row">
          <div>
            <strong>${escapeHtml(t.name)}</strong>
            <span class="card-meta"> ${escapeHtml(t.player1)} / ${escapeHtml(t.player2)}</span>
            <br><span class="card-meta">カード: ${escapeHtml(cardNames)}</span>
            <br><span class="card-meta">${cardProgress}</span>
            ${bingo ? `<br><span class="bingo-achieved">★ 優勝条件達成（第${rankInfo?.gameNum ?? "?"}試合で達成）</span>` : ""}
          </div>
          <button type="button" class="btn small secondary btn-delete-team" data-id="${t.id}">削除</button>
        </div>`;
    })
    .join("");

  el.querySelectorAll(".btn-delete-team").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!confirm("チームを削除しますか？対戦表の再作成が必要になる場合があります。")) return;
      const id = btn.dataset.id;
      state.teams = state.teams.filter((t) => t.id !== id);
      state.matches = state.matches.filter((m) => m.teamAId !== id && m.teamBId !== id);
      delete state.teamBingoInfo[id];
      saveState();
      rebuildAllMarks();
      renderAll();
    });
  });
}

function renderMatches() {
  const wrap = document.getElementById("matches-table-wrap");
  if (!state.matches.length) {
    wrap.innerHTML = '<p class="empty-state">対戦表がありません。エントリー後に作成してください。</p>';
    return;
  }

  const rounds = [...new Set(state.matches.map((m) => m.round ?? 1))].sort((a, b) => a - b);
  let html = "";

  rounds.forEach((round) => {
    html += `<div class="round-section"><h3>${round}周目</h3>`;
    const roundMatches = sortMatches(
      state.matches.filter((m) => (m.round ?? 1) === round)
    );
    const parallelRounds = [
      ...new Set(roundMatches.map((m) => m.parallelRound ?? 1)),
    ].sort((a, b) => a - b);

    parallelRounds.forEach((pr) => {
      const block = roundMatches.filter((m) => (m.parallelRound ?? 1) === pr);
      html += `<div class="parallel-block"><h4>同時進行 第${pr}試合 <span class="hint">（${block.length}コート）</span></h4>`;
      html += `<table class="matches-table"><thead><tr>
        <th>#</th><th>対戦</th><th>第1試合</th><th>第2試合</th><th></th>
      </tr></thead><tbody>`;

      block.forEach((m, i) => {
        const a = state.teams.find((t) => t.id === m.teamAId);
        const b = state.teams.find((t) => t.id === m.teamBId);
        const setNote = getMatchSetBingoNote(m);
        html += `<tr>
          <td>${i + 1}</td>
          <td><strong>${escapeHtml(a?.name)}</strong> vs <strong>${escapeHtml(b?.name)}</strong>
            ${setNote ? `<br><small class="bingo-achieved">${escapeHtml(setNote)}</small>` : ""}</td>
          <td>${renderGameCell(m.game1, a, b, m, 1)}</td>
          <td>${renderGameCell(m.game2, a, b, m, 2)}</td>
          <td><button type="button" class="btn small primary btn-edit-result" data-id="${m.id}">結果入力</button></td>
        </tr>`;
      });

      html += "</tbody></table></div>";
    });

    html += "</div>";
  });

  wrap.innerHTML = html;

  wrap.querySelectorAll(".btn-edit-result").forEach((btn) => {
    btn.addEventListener("click", () => openResultDialog(btn.dataset.id));
  });
}

function renderGameCell(game, teamA, teamB, match, gameNum) {
  if (!game.winnerId) {
    return '<span class="match-result-badge pending">未実施</span>';
  }
  const winner = game.winnerId === teamA?.id ? teamA : teamB;
  const marks = formatMarksLabel(game.marks);
  const info = state.teamBingoInfo[winner?.id];
  const bingoHere =
    info && match && info.matchId === match.id && info.gameNum === gameNum
      ? '<br><small class="bingo-achieved">★ この試合でビンゴ達成</small>'
      : "";
  return `<span class="match-result-badge done">勝: ${escapeHtml(winner?.name)}</span>
    ${marks ? `<br><small>${escapeHtml(marks)}</small>` : ""}${bingoHere}`;
}

function renderMatrix() {
  const wrap = document.getElementById("matrix-wrap");
  const teams = state.teams;
  if (!teams.length || !state.matches.length) {
    wrap.innerHTML = '<p class="empty-state">マトリクスは対戦表作成後に表示されます</p>';
    return;
  }

  const sel = document.getElementById("matrix-round-filter");
  const roundVal = sel?.value ?? "all";
  const rounds =
    roundVal === "all"
      ? [...new Set(state.matches.map((m) => m.round ?? 1))].sort((a, b) => a - b)
      : [+roundVal];

  let html = "";
  rounds.forEach((round) => {
    html += `<p class="hint" style="margin-top:0"><strong>${round}周目</strong>のマトリクス</p>`;
    html += '<table class="matrix-table"><thead><tr><th></th>';
    teams.forEach((t) => {
      html += `<th>${escapeHtml(t.name)}</th>`;
    });
    html += "</tr></thead><tbody>";

    teams.forEach((rowTeam, i) => {
      html += `<tr><th>${escapeHtml(rowTeam.name)}</th>`;
      teams.forEach((colTeam, j) => {
        if (i === j) {
          html += '<td class="diag">-</td>';
        } else if (i > j) {
          html += "<td></td>";
        } else {
          const m = findMatchBetween(rowTeam.id, colTeam.id, round);
          if (!m) html += "<td>?</td>";
          else {
            const cell = formatMatrixCell(m, rowTeam.id, colTeam.id);
            html += `<td class="${cell.class}">${cell.text}</td>`;
          }
        }
      });
      html += "</tr>";
    });

    html += "</tbody></table>";
  });

  wrap.innerHTML = html;
}

function formatMatrixCell(match, rowId, colId) {
  const games = [match.game1, match.game2];
  const parts = games.map((g) => {
    if (!g.winnerId) return "-";
    if (g.winnerId === rowId) return "勝";
    if (g.winnerId === colId) return "敗";
    return "?";
  });
  const wins = parts.filter((p) => p === "勝").length;
  const cls = wins >= 2 ? "win-a" : wins === 1 ? "" : parts.every((p) => p === "敗") ? "win-b" : "";
  return { text: parts.join(" / "), class: cls };
}

function renderFinalStandings() {
  const wrap = document.getElementById("final-standings-wrap");
  if (!wrap) return;

  if (!state.teams.length) {
    wrap.innerHTML = '<p class="empty-state">チームを登録してください</p>';
    return;
  }

  const { rank1, rank2, unranked } = buildFinalStandings();
  let rankNo = 1;
  let html = `<table class="standings-table"><thead><tr>
    <th>順位</th><th>チーム</th><th>進捗（各カード）</th><th>備考</th>
  </tr></thead><tbody>`;

  const addRows = (list, label, rowClass) => {
    list.forEach((e) => {
      const prog = e.perCard
        .map(
          (c) =>
            `${escapeHtml(c.cardName)}: ${c.lineCount}/2ライン${c.cardBingo ? "✓" : ""}（${escapeHtml(c.lineLabels)}）`
        )
        .join("<br>");
      html += `<tr class="${rowClass}">
        <td>${label}</td>
        <td><strong>${escapeHtml(e.team.name)}</strong></td>
        <td>${prog}</td>
        <td>${e.bingo ? "Wビンゴ達成" : "未達"}</td>
      </tr>`;
    });
  };

  if (rank1.length) {
    const label = rank1.length > 1 ? `1位（同率）` : "1位";
    addRows(rank1, label, "rank-1");
    rankNo = 2;
  }
  if (rank2.length) {
    const label = rank2.length > 1 ? `${rankNo}位（同率）` : `${rankNo}位`;
    addRows(rank2, label, "rank-2");
    rankNo++;
  }
  unranked.forEach((e) => {
    const prog = e.perCard
      .map(
        (c) =>
          `${escapeHtml(c.cardName)}: ${c.lineCount}/2ライン（${escapeHtml(c.lineLabels)}）`
      )
      .join("<br>");
    html += `<tr>
      <td>—</td>
      <td>${escapeHtml(e.team.name)}</td>
      <td>${prog}</td>
      <td>ビンゴ未達</td>
    </tr>`;
  });

  html += "</tbody></table>";
  html +=
    '<p class="hint" style="margin-top:0.75rem">※ 各カードでライン2本（縦・横・斜め、1マスかぶり可）。2枚とも達成でWビンゴ。第1試合達成が第2試合達成より上位。</p>';

  wrap.innerHTML = html;
}

function renderRoundLegend() {
  const el = document.getElementById("round-legend");
  if (!el) return;
  const rounds = [...new Set(state.matches.map((m) => m.round ?? 1))].sort((a, b) => a - b);
  if (!rounds.length) {
    el.innerHTML = "";
    return;
  }
  el.innerHTML =
    "<span style='color:var(--muted)'>〇の色 = 獲得した周:</span> " +
    rounds
      .map((round) => {
        const r = ((round - 1) % 6) + 1;
        return `<span class="round-legend-item"><span class="round-legend-swatch r${r}">〇</span>${round}周目</span>`;
      })
      .join("");
}

function renderBingoStatus() {
  const banner = document.getElementById("champion-banner");
  const rankingBanner = document.getElementById("ranking-banner");
  const list = document.getElementById("bingo-status-list");

  renderRoundLegend();

  const { rank1, rank2 } = getBingoRankings();

  if (rank1.length) {
    const names = rank1.map((x) => x.team.name).join("、");
    const tie = rank1.length > 1 ? "（同率優勝）" : "";
    banner.textContent = `🏆 1位: ${names}${tie} — 第1試合でWビンゴ達成`;
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }

  if (rank1.length || rank2.length) {
    let html = "<h4>順位（ビンゴ達成順）</h4><ul>";
    if (rank1.length) {
      html += `<li><strong>1位</strong>（第1試合ビンゴ・同率）: ${rank1.map((x) => escapeHtml(x.team.name)).join("、")}</li>`;
    }
    if (rank2.length) {
      html += `<li><strong>2位</strong>（第2試合ビンゴ・同率）: ${rank2.map((x) => escapeHtml(x.team.name)).join("、")}</li>`;
    }
    html += "</ul>";
    html +=
      '<p class="hint" style="margin:0.5rem 0 0">※ 各カードでライン2本（縦・横・斜め）。2枚とも達成が必要。</p>';
    rankingBanner.innerHTML = html;
    rankingBanner.classList.remove("hidden");
  } else {
    rankingBanner.classList.add("hidden");
  }

  if (!state.teams.length) {
    list.innerHTML = '<p class="empty-state">チームを登録してください</p>';
    return;
  }

  list.innerHTML = state.teams
    .map((team) => {
      const { bingo, perCard } = checkBingoForTeam(team);
      const cardsHtml = team.cardIds
        .map((cardId) => {
          const card = state.cards.find((c) => c.id === cardId);
          if (!card) return "";
          const marks = team.marks[cardId];
          const cellRounds = team.cellRounds?.[cardId];
          const cardInfo = perCard.find((p) => p.cardId === cardId);
          return `
            <div class="bingo-card-preview">
              <h4>${escapeHtml(card.name)}</h4>
              <p class="bingo-progress">完成ライン: ${cardInfo?.lineCount ?? 0}/2 ${cardInfo?.cardBingo ? '<span class="bingo-achieved">→ Wビンゴ!</span>' : ""}
                ${cardInfo?.lineLabels ? `<br><small>（${escapeHtml(cardInfo.lineLabels)}）</small>` : ""}</p>
              ${renderBingoGridHtml(card.weapons, cellRounds, marks)}
            </div>`;
        })
        .join("");

      const progress = perCard
        .map((c) => `${c.cardName} ${c.lineCount}/2ライン`)
        .join(" · ");
      const needBoth = bingo
        ? "★ 2枚ともWビンゴ達成"
        : `各カードライン2本必要（${progress}）`;

      return `
        <div class="team-bingo-section">
          <h3>${escapeHtml(team.name)} <small>${escapeHtml(needBoth)}</small></h3>
          <div class="team-cards-row">${cardsHtml}</div>
        </div>`;
    })
    .join("");
}

function renderBingoGridHtml(weapons, cellRounds, marks) {
  const highlight = marks ? getLineHighlightCells(marks) : new Set();
  let html = '<div class="bingo-grid">';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const round = cellRounds?.[r]?.[c] || 0;
      const classes = ["bingo-cell"];
      if (round > 0) classes.push(roundMarkClass(round));
      if (highlight.has(`${r},${c}`)) classes.push("line-complete");
      html += `<div class="${classes.join(" ")}">${escapeHtml(weapons[r][c])}</div>`;
    }
  }
  html += "</div>";
  return html;
}

function escapeHtml(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

rebuildAllMarks();
renderAll();
