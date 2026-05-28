const STORAGE_KEY = 'spikeball-rankings-v1';
const STARTING_ELO = 1500;
const K_FACTOR = 32;
const RANK_RATING_BASE = 2100;
const RANK_RATING_STEP = 40;
const RANK_WEIGHT = 0.6;

const state = loadState();

function normalizePlayer(p) {
  return {
    ...p,
    elo: typeof p.elo === 'number' ? p.elo : STARTING_ELO,
    rank: p.rank ?? null,
    wins: p.wins ?? 0,
    losses: p.losses ?? 0,
    matches: p.matches ?? 0,
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      data.players = (data.players || []).map(normalizePlayer);
      return data;
    }
  } catch (_) {}
  return { players: [], matches: [] };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid() {
  return crypto.randomUUID();
}

function rankToRating(rank) {
  return RANK_RATING_BASE - (rank - 1) * RANK_RATING_STEP;
}

function matchStrength(player) {
  const elo = player.elo ?? STARTING_ELO;
  if (player.rank == null) return elo;
  const fromRank = rankToRating(player.rank);
  return RANK_WEIGHT * fromRank + (1 - RANK_WEIGHT) * elo;
}

function teamStrength(playerIds) {
  const ratings = playerIds.map((id) => matchStrength(getPlayer(id)));
  return ratings.reduce((a, b) => a + b, 0) / ratings.length;
}

function expectedScore(ratingA, ratingB) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

function avgRank(playerIds) {
  const ranks = playerIds
    .map((id) => getPlayer(id).rank)
    .filter((r) => r != null);
  if (ranks.length === 0) return null;
  return ranks.reduce((a, b) => a + b, 0) / ranks.length;
}

function applyMatch(team1Ids, team2Ids, winnerTeam) {
  const t1Strength = teamStrength(team1Ids);
  const t2Strength = teamStrength(team2Ids);
  const t1Expected = expectedScore(t1Strength, t2Strength);
  const t1Actual = winnerTeam === 1 ? 1 : 0;
  const delta = Math.round(K_FACTOR * (t1Actual - t1Expected));
  const half = delta / 2;

  team1Ids.forEach((id) => {
    const p = getPlayer(id);
    p.elo += half;
    p.wins += winnerTeam === 1 ? 1 : 0;
    p.losses += winnerTeam === 1 ? 0 : 1;
    p.matches += 1;
  });

  team2Ids.forEach((id) => {
    const p = getPlayer(id);
    p.elo -= half;
    p.wins += winnerTeam === 2 ? 1 : 0;
    p.losses += winnerTeam === 2 ? 0 : 1;
    p.matches += 1;
  });

  const winnerIds = winnerTeam === 1 ? team1Ids : team2Ids;
  const loserIds = winnerTeam === 1 ? team2Ids : team1Ids;
  const winnerAvgRank = avgRank(winnerIds);
  const loserAvgRank = avgRank(loserIds);
  const upset =
    winnerAvgRank != null &&
    loserAvgRank != null &&
    winnerAvgRank > loserAvgRank;

  return { delta, upset, perPlayer: Math.abs(Math.round(half)) };
}

function compareByElo(a, b) {
  return (b.elo ?? STARTING_ELO) - (a.elo ?? STARTING_ELO);
}

function parseRankInput(value) {
  if (value === '' || value == null) return null;
  const n = parseInt(String(value).trim(), 10);
  if (isNaN(n) || n < 1) return undefined;
  return n;
}

function getPlayer(id) {
  return state.players.find((p) => p.id === id);
}

function getPlayerName(id) {
  const p = getPlayer(id);
  return p ? p.name : 'Unknown';
}

function winRate(player) {
  if (player.matches === 0) return '—';
  return Math.round((player.wins / player.matches) * 100) + '%';
}

// --- DOM refs ---
const tabs = document.querySelectorAll('.tab');
const panels = document.querySelectorAll('.panel');
const leaderboardList = document.getElementById('leaderboard-list');
const leaderboardEmpty = document.getElementById('leaderboard-empty');
const playerCount = document.getElementById('player-count');
const playerList = document.getElementById('player-list');
const playersEmpty = document.getElementById('players-empty');
const addPlayerForm = document.getElementById('add-player-form');
const playerNameInput = document.getElementById('player-name');
const namePreview = document.getElementById('name-preview');
const namePreviewText = document.getElementById('name-preview-text');
const playerError = document.getElementById('player-error');

let editingPlayerId = null;
const matchForm = document.getElementById('match-form');
const matchError = document.getElementById('match-error');
const historyList = document.getElementById('history-list');
const historyEmpty = document.getElementById('history-empty');
const clearHistoryBtn = document.getElementById('clear-history');
const exportDataBtn = document.getElementById('export-data');
const importDataInput = document.getElementById('import-data-file');
const toast = document.getElementById('toast');

// --- Tabs ---
tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.tab;
    tabs.forEach((t) => {
      t.classList.toggle('active', t === tab);
      t.setAttribute('aria-selected', t === tab);
    });
    panels.forEach((p) => {
      p.classList.toggle('active', p.id === target);
    });
  });
});

function showToast(message) {
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 2800);
}

function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideError(el) {
  el.classList.add('hidden');
}

// --- Render ---
function renderLeaderboard() {
  const sorted = [...state.players].sort(compareByElo);
  const rankedCount = sorted.filter((p) => p.rank != null).length;
  playerCount.textContent = `${sorted.length} players · ${rankedCount} with rank set`;

  if (sorted.length === 0) {
    leaderboardList.innerHTML = '';
    leaderboardEmpty.classList.remove('hidden');
    return;
  }

  leaderboardEmpty.classList.add('hidden');
  leaderboardList.innerHTML = sorted
    .map((p, i) => {
      const pos = i + 1;
      const posBadge = pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : pos;
      const hasRank = p.rank != null;
      const elo = Math.round(p.elo ?? STARTING_ELO);
      return `
        <li class="leaderboard-row ${pos <= 3 ? 'top-three' : ''} ${hasRank ? '' : 'unranked'}">
          <span class="rank">${posBadge}</span>
          <div class="player-info">
            <span class="name">${escapeHtml(p.name)}</span>
            <span class="record">${
              hasRank ? `Assigned #${p.rank}` : 'No rank set'
            } · ${p.wins}W – ${p.losses}L · ${winRate(p)}</span>
          </div>
          <span class="record-stat" title="ELO rating">${elo}</span>
        </li>
      `;
    })
    .join('');
}

function isDuplicateName(name, excludeId = null) {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return false;
  return state.players.some(
    (p) => p.id !== excludeId && p.name.trim().toLowerCase() === normalized
  );
}

function updateNamePreview() {
  const val = playerNameInput.value;
  if (val.trim()) {
    namePreviewText.textContent = val;
    namePreview.classList.remove('is-empty');
  } else {
    namePreviewText.textContent = 'Type a name above';
    namePreview.classList.add('is-empty');
  }
}

function renderPlayers() {
  if (state.players.length === 0) {
    playerList.innerHTML = '';
    playersEmpty.classList.remove('hidden');
    return;
  }

  playersEmpty.classList.add('hidden');
  playerList.innerHTML = state.players
    .sort(compareByElo)
    .map((p) => {
      if (editingPlayerId === p.id) {
        return `
          <li class="player-row player-row--editing">
            <div class="player-row-edit">
              <label class="field-label" for="edit-${p.id}">Edit name</label>
              <input
                type="text"
                id="edit-${p.id}"
                class="player-edit-input"
                value="${escapeHtml(p.name)}"
                maxlength="40"
                autocomplete="off"
                spellcheck="false"
              />
              <p class="player-edit-error hidden" data-edit-error="${p.id}"></p>
              <div class="player-edit-actions">
                <button type="button" class="btn btn-primary btn-sm" data-save="${p.id}">Save</button>
                <button type="button" class="btn btn-ghost btn-sm" data-cancel="${p.id}">Cancel</button>
              </div>
            </div>
          </li>
        `;
      }
      return `
        <li class="player-row">
          <div class="player-row-info">
            <span class="name">${escapeHtml(p.name)}</span>
            <span class="meta">${Math.round(p.elo ?? STARTING_ELO)} ELO · ${p.wins}W – ${p.losses}L</span>
          </div>
          <div class="rank-control">
            <label class="rank-control-label" for="rank-${p.id}">Rank</label>
            <input
              type="number"
              id="rank-${p.id}"
              class="rank-input"
              min="1"
              max="999"
              placeholder="—"
              value="${p.rank != null ? p.rank : ''}"
              data-rank-input="${p.id}"
            />
          </div>
          <div class="player-row-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-edit="${p.id}">Edit</button>
            <button type="button" class="btn btn-ghost btn-sm" data-delete="${p.id}">Remove</button>
          </div>
        </li>
      `;
    })
    .join('');

  playerList.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => startEditPlayer(btn.dataset.edit));
  });

  playerList.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => deletePlayer(btn.dataset.delete));
  });

  playerList.querySelectorAll('[data-save]').forEach((btn) => {
    btn.addEventListener('click', () => saveEditPlayer(btn.dataset.save));
  });

  playerList.querySelectorAll('[data-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => cancelEditPlayer());
  });

  const editInput = playerList.querySelector('.player-edit-input');
  if (editInput) {
    editInput.focus();
    editInput.select();
    editInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveEditPlayer(editingPlayerId);
      }
      if (e.key === 'Escape') cancelEditPlayer();
    });
  }

  playerList.querySelectorAll('[data-rank-input]').forEach((input) => {
    input.addEventListener('change', () => savePlayerRank(input.dataset.rankInput, input));
  });
}

function savePlayerRank(id, input) {
  const player = getPlayer(id);
  if (!player) return;

  const parsed = parseRankInput(input.value);

  if (input.value.trim() !== '' && parsed === undefined) {
    showToast('Rank must be a whole number of 1 or higher');
    input.value = player.rank != null ? player.rank : '';
    input.focus();
    return;
  }

  const prev = player.rank;
  player.rank = parsed === undefined ? null : parsed;
  saveState();
  render();

  if (player.rank === prev) return;
  if (player.rank == null) {
    showToast(`${player.name} — rank cleared`);
  } else {
    showToast(`${player.name} — ranked #${player.rank}`);
  }
}

function startEditPlayer(id) {
  editingPlayerId = id;
  renderPlayers();
}

function cancelEditPlayer() {
  editingPlayerId = null;
  renderPlayers();
}

function saveEditPlayer(id) {
  const input = document.getElementById(`edit-${id}`);
  const errorEl = playerList.querySelector(`[data-edit-error="${id}"]`);
  if (!input) return;

  const name = input.value.trim();
  if (!name) {
    errorEl.textContent = 'Name cannot be empty.';
    errorEl.classList.remove('hidden');
    input.focus();
    return;
  }

  if (isDuplicateName(name, id)) {
    errorEl.textContent = 'Another player already has that name.';
    errorEl.classList.remove('hidden');
    input.focus();
    input.select();
    return;
  }

  const player = getPlayer(id);
  if (!player) return;

  const oldName = player.name;
  player.name = name;
  editingPlayerId = null;
  saveState();
  render();
  showToast(oldName === name ? 'Name unchanged' : `Renamed to ${name}`);
}

function renderMatchSelects() {
  const selects = matchForm.querySelectorAll('select');
  const options =
    '<option value="">Select player</option>' +
    state.players
      .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`)
      .join('');

  selects.forEach((sel) => {
    const prev = sel.value;
    sel.innerHTML = options;
    if (prev && state.players.some((p) => p.id === prev)) sel.value = prev;
  });
}

function renderHistory() {
  if (state.matches.length === 0) {
    historyList.innerHTML = '';
    historyEmpty.classList.remove('hidden');
    clearHistoryBtn.classList.add('hidden');
    return;
  }

  historyEmpty.classList.add('hidden');
  clearHistoryBtn.classList.remove('hidden');

  historyList.innerHTML = [...state.matches]
    .reverse()
    .map((m) => {
      const t1 = m.team1.map(getPlayerName).join(' & ');
      const t2 = m.team2.map(getPlayerName).join(' & ');
      const winner = m.winner === 1 ? t1 : t2;
      const date = new Date(m.date).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
      return `
        <li class="history-row">
          <div class="history-match">
            <span class="team">${escapeHtml(t1)}</span>
            <span class="score">vs</span>
            <span class="team">${escapeHtml(t2)}</span>
          </div>
          <div class="history-meta">
            <span class="winner">${escapeHtml(winner)} won</span>
            ${
              m.upset
                ? '<span class="upset-badge">Upset</span>'
                : ''
            }
            ${
              m.perPlayer != null
                ? `<span class="elo-change">±${m.perPlayer} ELO</span>`
                : ''
            }
            <time>${date}</time>
          </div>
        </li>
      `;
    })
    .join('');
}

function render() {
  renderLeaderboard();
  renderPlayers();
  renderMatchSelects();
  renderHistory();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function exportData() {
  const snapshot = {
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      players: state.players,
      matches: state.matches,
    },
  };
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `wasatch-warriors-data-${date}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Data exported');
}

function normalizeImportedData(parsed) {
  const payload = parsed && parsed.data ? parsed.data : parsed;
  if (!payload || typeof payload !== 'object') return null;
  if (!Array.isArray(payload.players) || !Array.isArray(payload.matches)) return null;

  const players = payload.players.map((p) => normalizePlayer(p));
  const validIds = new Set(players.map((p) => p.id));
  const matches = payload.matches.filter((m) => {
    return (
      m &&
      Array.isArray(m.team1) &&
      Array.isArray(m.team2) &&
      m.team1.length === 2 &&
      m.team2.length === 2 &&
      (m.winner === 1 || m.winner === 2) &&
      m.team1.every((id) => validIds.has(id)) &&
      m.team2.every((id) => validIds.has(id))
    );
  });

  return { players, matches };
}

function importDataFromFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const imported = normalizeImportedData(parsed);
      if (!imported) {
        showToast('Invalid data file');
        return;
      }

      state.players = imported.players;
      state.matches = imported.matches;
      saveState();
      render();
      showToast('Data imported successfully');
    } catch (_) {
      showToast('Could not read data file');
    } finally {
      importDataInput.value = '';
    }
  };
  reader.readAsText(file);
}

// --- Actions ---
playerNameInput.addEventListener('input', updateNamePreview);
updateNamePreview();

addPlayerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  hideError(playerError);

  const name = playerNameInput.value.trim();
  if (!name) return;

  if (isDuplicateName(name)) {
    showError(playerError, 'A player with that name already exists.');
    return;
  }

  state.players.push({
    id: uid(),
    name,
    rank: null,
    elo: STARTING_ELO,
    wins: 0,
    losses: 0,
    matches: 0,
  });

  playerNameInput.value = '';
  updateNamePreview();
  saveState();
  render();
  showToast(`${name} added to the squad`);
  playerNameInput.focus();
});

function deletePlayer(id) {
  const player = getPlayer(id);
  if (!player) return;

  const inMatches = state.matches.some(
    (m) => m.team1.includes(id) || m.team2.includes(id)
  );

  if (inMatches) {
    if (!confirm(`Remove ${player.name}? Their match history will stay but they won't appear in new matches.`)) {
      return;
    }
  } else if (!confirm(`Remove ${player.name}?`)) {
    return;
  }

  state.players = state.players.filter((p) => p.id !== id);
  saveState();
  render();
  showToast(`${player.name} removed`);
}

matchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  hideError(matchError);

  if (state.players.length < 4) {
    showError(matchError, 'Add at least 4 players before logging a match.');
    return;
  }

  const fd = new FormData(matchForm);
  const team1 = [fd.get('t1p1'), fd.get('t1p2')];
  const team2 = [fd.get('t2p1'), fd.get('t2p2')];
  const winner = parseInt(fd.get('winner'), 10);
  const all = [...team1, ...team2];

  if (new Set(all).size !== 4) {
    showError(matchError, 'All four players must be different.');
    return;
  }

  const result = applyMatch(team1, team2, winner);

  state.matches.push({
    id: uid(),
    team1,
    team2,
    winner,
    upset: result.upset,
    perPlayer: result.perPlayer,
    date: new Date().toISOString(),
  });

  saveState();
  matchForm.reset();
  renderMatchSelects();
  render();

  const winners = (winner === 1 ? team1 : team2).map(getPlayerName).join(' & ');
  const eloMsg = result.perPlayer ? ` (+${result.perPlayer} ELO each)` : '';
  const upsetMsg = result.upset ? ' Upset!' : '';
  showToast(`Match recorded — ${winners} win${eloMsg}${upsetMsg}`);

  tabs.forEach((t) => {
    const goLeader = t.dataset.tab === 'leaderboard';
    t.classList.toggle('active', goLeader);
    t.setAttribute('aria-selected', goLeader);
  });
  panels.forEach((p) => {
    p.classList.toggle('active', p.id === 'leaderboard');
  });
});

clearHistoryBtn.addEventListener('click', () => {
  if (!confirm('Clear all match history? ELO and win/loss records will reset.')) {
    return;
  }

  state.players.forEach((p) => {
    p.elo = STARTING_ELO;
    p.wins = 0;
    p.losses = 0;
    p.matches = 0;
  });
  state.matches = [];
  saveState();
  render();
  showToast('History cleared — ELO and records reset');
});

exportDataBtn.addEventListener('click', exportData);
importDataInput.addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  importDataFromFile(file);
});

render();
