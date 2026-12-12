// Emberwick — The Lantern Maze.
// Carry a lantern through five seeded stone mazes. The exit is sealed until
// every ember gem is collected, and the gems hide off the solution route, so
// the shortest path is never the whole game. Oil burns as you walk: wrong
// turns literally cost light. The minimap fills only where you have been.

import { LEVELS, canWalk, cellAt, cellKey, findPath, generateMaze } from './maze.js';
import { drawBoard, drawMinimap } from './render.js';
import { LanternAudio } from './audio.js';

const DIFFICULTIES = {
  cozy: { label: 'Cozy', lantern: 4.4, oilPerSecond: 0.5, scoreScale: 0.8 },
  standard: { label: 'Standard', lantern: 3.6, oilPerSecond: 0.85, scoreScale: 1 },
  ember: { label: 'Ember', lantern: 2.9, oilPerSecond: 1.3, scoreScale: 1.35 },
};

const board = document.getElementById('board');
const minimap = document.getElementById('minimap');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayBody = document.getElementById('overlay-body');
const overlayStats = document.getElementById('overlay-stats');
const overlayActions = document.getElementById('overlay-actions');
const messageEl = document.getElementById('message');
const difficultyEl = document.getElementById('difficulty');
const audio = new LanternAudio();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const baseSeed = params.get('seed') || 'emberwick';

const state = {
  mode: 'title', // title | playing | paused | level-won | campaign-won
  levelIndex: 0,
  seed: baseSeed,
  maze: null,
  player: { x: 0, y: 0, px: 0, py: 0, facing: { x: 1, y: 0 }, moving: false },
  explored: new Set(),
  chalk: new Set(),
  held: [],
  walkQueue: [],
  timeMs: 0,
  steps: 0,
  gemsTaken: 0,
  oil: 100,
  flares: 3,
  flareUntil: 0,
  score: 0,
  scoreAtLevelStart: 0,
  totalTimeMs: 0,
  totalSteps: 0,
  lowOilWarned: false,
  geometry: null,
  lastFrame: 0,
};

function difficulty() {
  return DIFFICULTIES[difficultyEl.value] || DIFFICULTIES.standard;
}

function exitOpen() {
  return state.gemsTaken >= state.maze.gems.length;
}

function lanternRadius() {
  const base = difficulty().lantern;
  if (state.oil <= 0) return 1.35;
  if (state.oil < 25) return base * 0.72;
  return base;
}

function formatTime(ms) {
  const tenths = Math.floor(ms / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = (tenths - minutes * 600) / 10;
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`;
}

function say(text) {
  messageEl.textContent = text;
}

function revealAround(x, y, radius) {
  const r = Math.ceil(radius);
  for (let cy = y - r; cy <= y + r; cy++) {
    for (let cx = x - r; cx <= x + r; cx++) {
      if (!cellAt(state.maze, cx, cy)) continue;
      if (Math.hypot(cx - x, cy - y) <= radius) state.explored.add(cellKey(cx, cy));
    }
  }
}

function loadLevel(levelIndex, seed, { keepScore = true } = {}) {
  state.levelIndex = levelIndex;
  state.seed = seed;
  state.maze = generateMaze(levelIndex, seed);
  state.player = {
    x: state.maze.start.x,
    y: state.maze.start.y,
    px: state.maze.start.x,
    py: state.maze.start.y,
    facing: { x: 1, y: 0 },
    moving: false,
  };
  state.explored = new Set();
  state.chalk = new Set();
  state.held = [];
  state.walkQueue = [];
  state.timeMs = 0;
  state.steps = 0;
  state.gemsTaken = 0;
  state.oil = 100;
  state.flares = 3;
  state.flareUntil = 0;
  state.lowOilWarned = false;
  if (!keepScore) state.score = 0;
  state.scoreAtLevelStart = state.score;
  revealAround(state.player.x, state.player.y, 2.7);
  updateHud();
}

function updateHud() {
  document.getElementById('hud-level').textContent =
    `${state.levelIndex + 1} / ${LEVELS.length}`;
  document.getElementById('map-title').textContent =
    `Map — ${state.maze.level.name} (fills as you explore)`;
  document.getElementById('hud-time').textContent = formatTime(state.timeMs);
  document.getElementById('hud-steps').textContent = String(state.steps);
  document.getElementById('hud-gems').textContent = `${state.gemsTaken} / ${state.maze.gems.length}`;
  document.getElementById('hud-score').textContent = String(Math.round(state.score));
  const fill = document.getElementById('oil-fill');
  fill.style.width = `${Math.max(0, Math.min(100, state.oil))}%`;
  fill.classList.toggle('low', state.oil < 25);
}

function view(now) {
  return {
    maze: state.maze,
    player: state.player,
    explored: state.explored,
    chalk: state.chalk,
    exitOpen: exitOpen(),
    lanternRadius: lanternRadius(),
    flareActive: now < state.flareUntil,
    timeMs: shotMode ? 1400 : now,
  };
}

function draw(now) {
  const v = view(now);
  state.geometry = drawBoard(board, v);
  drawMinimap(minimap, v);
}

function showOverlay({ title, body, chips = [], actions = [] }) {
  overlayTitle.textContent = title;
  overlayBody.textContent = body;
  overlayStats.replaceChildren(...chips.map((chip) => {
    const span = document.createElement('span');
    span.className = 'chip';
    span.textContent = chip;
    return span;
  }));
  overlayActions.replaceChildren(...actions.map(({ label, primary, onClick }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (primary) button.className = 'primary';
    button.addEventListener('click', onClick);
    return button;
  }));
  overlay.hidden = false;
  const first = overlayActions.querySelector('button');
  if (first) first.focus();
}

function hideOverlay() {
  overlay.hidden = true;
  board.focus();
}

function showTitle() {
  state.mode = 'title';
  showOverlay({
    title: 'EMBERWICK',
    body: 'Five stone mazes, one lantern. Collect every ember gem to unseal the WAY OUT — '
      + 'the gems hide in dead ends off the obvious route. Oil burns while you walk, '
      + 'so wrong turns cost light. Your map fills only where you have been.',
    chips: ['WASD / arrows / click to walk', 'Shift hurry', 'Space chalk', 'F flare ×3', 'P pause'],
    actions: [{
      label: 'Light the lantern — Level 1',
      primary: true,
      onClick: () => {
        audio.ensureContext();
        state.totalTimeMs = 0;
        state.totalSteps = 0;
        loadLevel(0, baseSeed, { keepScore: false });
        state.mode = 'playing';
        hideOverlay();
        say('Find the ember gems. The WAY OUT is sealed until you hold them all.');
      },
    }],
  });
}

function levelClearBonus() {
  const parBonus = Math.max(0, Math.round((state.maze.level.par - state.timeMs / 1000) * 5));
  const oilBonus = Math.round(state.oil * 2);
  return Math.round((500 + parBonus + oilBonus) * difficulty().scoreScale);
}

function winLevel() {
  const bonus = levelClearBonus();
  state.score += bonus;
  state.totalTimeMs += state.timeMs;
  state.totalSteps += state.steps;
  state.lastWin = { timeMs: state.timeMs, steps: state.steps };
  audio.win();
  updateHud();
  const chips = [
    `Time ${formatTime(state.timeMs)} (par ${state.maze.level.par}s)`,
    `Steps ${state.steps}`,
    `Gems ${state.gemsTaken} / ${state.maze.gems.length}`,
    `Oil left ${Math.round(state.oil)}%`,
    `Clear bonus +${bonus}`,
    `Score ${Math.round(state.score)}`,
  ];
  if (state.levelIndex >= LEVELS.length - 1) {
    state.mode = 'campaign-won';
    showOverlay({
      title: 'THE LAST LANTERN LIT',
      body: 'Every maze walked, every gem gathered, and the lantern still burning. '
        + 'Emberwick is yours — try Ember difficulty, or a new seed, and beat your time.',
      chips: [...chips, `Campaign time ${formatTime(state.totalTimeMs)}`, `Campaign steps ${state.totalSteps}`],
      actions: [
        {
          label: 'Play again — new mazes',
          primary: true,
          onClick: () => {
            state.totalTimeMs = 0;
            state.totalSteps = 0;
            loadLevel(0, `emberwick-${Date.now()}`, { keepScore: false });
            state.mode = 'playing';
            hideOverlay();
          },
        },
        { label: 'Title screen', onClick: () => { loadLevel(0, baseSeed, { keepScore: false }); showTitle(); } },
      ],
    });
    return;
  }
  state.mode = 'level-won';
  const next = LEVELS[state.levelIndex + 1];
  showOverlay({
    title: `${state.maze.level.name} — CLEAR`,
    body: `The seal breaks, the arch glows green, and you step through. Next: ${next.name}, `
      + `${next.cols}×${next.rows} with ${next.gems} gems in the dark.`,
    chips,
    actions: [
      {
        label: `Enter ${next.name}`,
        primary: true,
        onClick: () => {
          loadLevel(state.levelIndex + 1, state.seed);
          state.mode = 'playing';
          hideOverlay();
          say(`${next.name}: ${next.gems} ember gems seal the WAY OUT.`);
        },
      },
      {
        label: 'Replay this level',
        onClick: () => {
          state.score = state.scoreAtLevelStart;
          if (state.lastWin) {
            state.totalTimeMs -= state.lastWin.timeMs;
            state.totalSteps -= state.lastWin.steps;
            state.lastWin = null;
          }
          loadLevel(state.levelIndex, state.seed);
          state.mode = 'playing';
          hideOverlay();
        },
      },
    ],
  });
}

function enterCell(x, y) {
  state.steps += 1;
  revealAround(x, y, 2.7);
  for (const gem of state.maze.gems) {
    if (!gem.taken && gem.x === x && gem.y === y) {
      gem.taken = true;
      state.gemsTaken += 1;
      state.score += Math.round(150 * difficulty().scoreScale);
      audio.gem(state.gemsTaken);
      if (exitOpen()) {
        audio.unseal();
        say('Every ember gem is yours — the WAY OUT is unsealed. Go!');
      } else {
        say(`Ember gem ${state.gemsTaken} of ${state.maze.gems.length}. The seal weakens…`);
      }
    }
  }
  for (const flask of state.maze.flasks) {
    if (!flask.taken && flask.x === x && flask.y === y) {
      flask.taken = true;
      state.oil = Math.min(100, state.oil + 38);
      state.score += 25;
      audio.flask();
      say('Oil flask — the lantern brightens.');
    }
  }
  if (x === state.maze.exit.x && y === state.maze.exit.y) {
    if (exitOpen()) {
      winLevel();
    } else {
      say(`The WAY OUT is sealed. ${state.maze.gems.length - state.gemsTaken} ember gem(s) still hide in the dark.`);
      audio.bump();
    }
  }
  updateHud();
}

function tryStep(dx, dy) {
  const p = state.player;
  const turned = p.facing.x !== dx || p.facing.y !== dy;
  p.facing = { x: dx, y: dy };
  if (!canWalk(state.maze, p.x, p.y, dx, dy)) {
    // One thud per wall, not sixty a second while the key is held.
    const now = performance.now();
    if (turned || now - (state.lastBumpAt || 0) > 350) {
      state.lastBumpAt = now;
      audio.bump();
    }
    return false;
  }
  p.x += dx;
  p.y += dy;
  audio.step();
  enterCell(p.x, p.y);
  return true;
}

function updateMovement(dt) {
  const p = state.player;
  const hurry = heldKeys.has('shift');
  const speed = hurry ? 10.5 : 7;
  // Smooth-glide the drawn position toward the logical cell.
  const dx = p.x - p.px;
  const dy = p.y - p.py;
  const dist = Math.hypot(dx, dy);
  p.moving = dist > 0.01;
  if (p.moving) {
    const travel = Math.min(dist, speed * dt);
    p.px += (dx / dist) * travel;
    p.py += (dy / dist) * travel;
    return; // finish this stride before starting the next
  }
  p.px = p.x;
  p.py = p.y;
  if (state.walkQueue.length > 0) {
    const next = state.walkQueue[0];
    const stepX = Math.sign(next.x - p.x);
    const stepY = Math.sign(next.y - p.y);
    if (stepX === 0 && stepY === 0) {
      state.walkQueue.shift();
    } else if (tryStep(stepX, stepY)) {
      state.walkQueue.shift();
    } else {
      state.walkQueue = [];
    }
    return;
  }
  const dir = state.held[state.held.length - 1];
  if (dir) tryStep(dir.dx, dir.dy);
}

const heldKeys = new Set();
const KEY_DIRS = {
  arrowup: { dx: 0, dy: -1 }, w: { dx: 0, dy: -1 },
  arrowdown: { dx: 0, dy: 1 }, s: { dx: 0, dy: 1 },
  arrowleft: { dx: -1, dy: 0 }, a: { dx: -1, dy: 0 },
  arrowright: { dx: 1, dy: 0 }, d: { dx: 1, dy: 0 },
};

function pressDirection(dir) {
  state.walkQueue = [];
  state.held = state.held.filter((d) => d !== dir);
  state.held.push(dir);
}

function releaseDirection(dir) {
  state.held = state.held.filter((d) => d !== dir);
}

function togglePause() {
  if (state.mode === 'playing') {
    state.mode = 'paused';
    state.flareRemainingMs = Math.max(0, state.flareUntil - performance.now());
    showOverlay({
      title: 'PAUSED',
      body: 'The lantern waits. Oil and timer are frozen with you.',
      chips: [`Level ${state.levelIndex + 1} · ${state.maze.level.name}`,
        `Time ${formatTime(state.timeMs)}`, `Steps ${state.steps}`,
        `Gems ${state.gemsTaken} / ${state.maze.gems.length}`],
      actions: [
        { label: 'Keep walking', primary: true, onClick: resumeFromPause },
        { label: 'Restart level', onClick: restartLevel },
      ],
    });
  } else if (state.mode === 'paused') {
    resumeFromPause();
  }
}

function resumeFromPause() {
  state.mode = 'playing';
  if (state.flareRemainingMs > 0) state.flareUntil = performance.now() + state.flareRemainingMs;
  state.flareRemainingMs = 0;
  hideOverlay();
}

function restartLevel() {
  state.score = state.scoreAtLevelStart;
  loadLevel(state.levelIndex, state.seed);
  state.mode = 'playing';
  hideOverlay();
  say(`${state.maze.level.name} again — same maze, cleaner run.`);
}

function newMaze() {
  state.score = state.scoreAtLevelStart;
  loadLevel(state.levelIndex, `emberwick-${Date.now()}`);
  state.mode = 'playing';
  hideOverlay();
  say('A new maze is carved. Same level, fresh dark.');
}

function dropChalk() {
  const key = cellKey(state.player.x, state.player.y);
  if (state.chalk.has(key)) state.chalk.delete(key);
  else state.chalk.add(key);
  audio.chalk();
  say(state.chalk.has(key) ? 'Chalk mark left. Dead ends remember.' : 'Chalk mark wiped away.');
}

function useFlare(now) {
  if (state.flares <= 0) {
    say('No flares left this level.');
    audio.bump();
    return;
  }
  state.flares -= 1;
  state.flareUntil = now + 2600;
  revealAround(state.player.x, state.player.y, 7);
  audio.flare();
  say(`Flare lit — the maze shows itself. ${state.flares} left.`);
}

function toggleMute() {
  audio.setMuted(!audio.muted);
  const button = document.getElementById('btn-mute');
  button.textContent = audio.muted ? 'Sound: off (M)' : 'Sound: on (M)';
  button.setAttribute('aria-pressed', String(audio.muted));
}

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'shift') heldKeys.add('shift');
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (event.repeat) return;
  if (key === 'p' || key === 'escape') { togglePause(); return; }
  if (key === 'm') { toggleMute(); return; }
  if (state.mode !== 'playing') {
    if ((key === 'enter' || key === ' ') && state.mode === 'title') {
      const button = overlayActions.querySelector('button.primary');
      if (button) button.click();
    }
    return;
  }
  if (key === 'r') restartLevel();
  else if (key === 'n') newMaze();
  else if (key === ' ') dropChalk();
  else if (key === 'f') useFlare(performance.now());
  else if (KEY_DIRS[key]) {
    audio.ensureContext();
    pressDirection(KEY_DIRS[key]);
  }
});

document.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'shift') heldKeys.delete('shift');
  if (KEY_DIRS[key]) releaseDirection(KEY_DIRS[key]);
});

board.addEventListener('pointerdown', (event) => {
  if (state.mode !== 'playing' || !state.geometry) return;
  audio.ensureContext();
  const rect = board.getBoundingClientRect();
  const scaleX = board.width / rect.width;
  const scaleY = board.height / rect.height;
  const geo = state.geometry;
  const cellX = Math.floor(((event.clientX - rect.left) * scaleX - geo.ox) / geo.cell);
  const cellY = Math.floor(((event.clientY - rect.top) * scaleY - geo.oy) / geo.cell);
  const target = cellAt(state.maze, cellX, cellY);
  if (!target) return;
  if (!state.explored.has(cellKey(cellX, cellY))) {
    say('That corridor is still dark — walk nearer before clicking it.');
    return;
  }
  const path = findPath(state.maze, { x: state.player.x, y: state.player.y }, target);
  if (path && path.length > 0) {
    state.held = [];
    state.walkQueue = path;
    say(`Walking ${path.length} step${path.length === 1 ? '' : 's'}…`);
  }
});

document.querySelectorAll('#dpad button').forEach((button) => {
  const [dx, dy] = button.dataset.dir.split(',').map(Number);
  const dir = Object.values(KEY_DIRS).find((d) => d.dx === dx && d.dy === dy);
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (state.mode === 'playing') {
      audio.ensureContext();
      pressDirection(dir);
    }
  });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) {
    button.addEventListener(type, () => releaseDirection(dir));
  }
});

document.getElementById('btn-pause').addEventListener('click', togglePause);
document.getElementById('btn-restart').addEventListener('click', () => {
  if (state.mode === 'playing' || state.mode === 'paused') restartLevel();
});
document.getElementById('btn-new').addEventListener('click', () => {
  if (state.mode === 'playing' || state.mode === 'paused') newMaze();
});
document.getElementById('btn-mute').addEventListener('click', toggleMute);
difficultyEl.addEventListener('change', () => {
  if (state.mode === 'level-won' || state.mode === 'campaign-won') {
    say(`${difficulty().label} difficulty applies from the next level.`);
    return;
  }
  say(`${difficulty().label} difficulty — level restarted under the new dark.`);
  if (state.mode === 'playing' || state.mode === 'paused') restartLevel();
  else loadLevel(state.levelIndex, state.seed);
});

window.addEventListener('blur', () => {
  // Alt-tabbing mid-stride must not leave a direction held down forever.
  state.held = [];
  heldKeys.clear();
});

function frame(now) {
  const dt = Math.min(0.05, (now - state.lastFrame) / 1000 || 0);
  state.lastFrame = now;
  if (state.mode === 'playing') {
    state.timeMs += dt * 1000;
    // Oil burns while you walk, as promised: standing still costs time, not light.
    const hurry = heldKeys.has('shift') && state.player.moving;
    if (state.player.moving || state.walkQueue.length > 0) {
      state.oil = Math.max(0, state.oil - difficulty().oilPerSecond * dt * (hurry ? 1.8 : 1));
    }
    if (state.oil < 25 && !state.lowOilWarned) {
      state.lowOilWarned = true;
      audio.lowOil();
      say('Oil is low — the lantern shrinks. Find a blue flask.');
    }
    if (state.oil >= 30) state.lowOilWarned = false;
    updateMovement(dt);
    updateHud();
  }
  draw(now);
  requestAnimationFrame(frame);
}

// --- Screenshot staging -------------------------------------------------
// ?shot=cover|play|win|start renders a real, deterministic moment of the
// game (same code, same maze) so screenshots are honest browser renders.
function walkTo(target) {
  const path = findPath(state.maze, { x: state.player.x, y: state.player.y }, target);
  if (!path) return;
  for (const cell of path) {
    state.player.x = cell.x;
    state.player.y = cell.y;
    state.player.px = cell.x;
    state.player.py = cell.y;
    state.steps += 1;
    revealAround(cell.x, cell.y, 2.7);
    for (const gem of state.maze.gems) {
      if (!gem.taken && gem.x === cell.x && gem.y === cell.y) {
        gem.taken = true;
        state.gemsTaken += 1;
        state.score += 150;
      }
    }
    for (const flask of state.maze.flasks) {
      if (!flask.taken && flask.x === cell.x && flask.y === cell.y) flask.taken = true;
    }
  }
}

function stageShot(kind) {
  if (kind === 'start') {
    loadLevel(0, baseSeed, { keepScore: false });
    showTitle();
    say('WASD, arrows, or click a corridor. Collect the gems, unseal the WAY OUT.');
    return;
  }
  if (kind === 'play') {
    loadLevel(0, baseSeed, { keepScore: false });
    state.mode = 'playing';
    walkTo(state.maze.gems[0]);
    walkTo(state.maze.gems[1]);
    const towardExit = findPath(state.maze, state.player, state.maze.exit);
    if (towardExit) walkTo(towardExit[Math.floor(towardExit.length * 0.45)]);
    state.timeMs = 64200;
    state.oil = 71;
    state.chalk.add(cellKey(state.maze.start.x + 2, state.maze.start.y));
    say(`Ember gem ${state.gemsTaken} of ${state.maze.gems.length}. The seal weakens…`);
    updateHud();
    return;
  }
  if (kind === 'win') {
    loadLevel(1, baseSeed, { keepScore: false });
    state.mode = 'playing';
    for (const gem of state.maze.gems) walkTo(gem);
    walkTo(state.maze.exit);
    state.timeMs = 98400;
    state.oil = 46;
    say('Every ember gem is yours — the WAY OUT is unsealed. Go!');
    winLevel();
    updateHud();
    return;
  }
  // cover: deep in level 3, map half-filled, gems partly gathered.
  loadLevel(2, baseSeed, { keepScore: false });
  state.mode = 'playing';
  state.score = 1150;
  walkTo(state.maze.gems[0]);
  walkTo(state.maze.gems[1]);
  walkTo(state.maze.gems[2]);
  const towardExit = findPath(state.maze, state.player, state.maze.exit);
  if (towardExit && towardExit.length > 6) {
    walkTo(towardExit[Math.floor(towardExit.length * 0.55)]);
  }
  // End beside the fourth gem, close enough that it glows in the lantern
  // light but not yet collected: the cover shows what is still at stake.
  const gemPath = findPath(state.maze, state.player, state.maze.gems[3]);
  if (gemPath && gemPath.length > 3) walkTo(gemPath[gemPath.length - 3]);
  state.timeMs = 107300;
  state.oil = 58;
  state.chalk.add(cellKey(state.maze.gems[0].x, state.maze.gems[0].y));
  state.chalk.add(cellKey(state.player.x, state.player.y));
  state.player.facing = { x: 1, y: 0 };
  say(`Ember gem ${state.gemsTaken} of ${state.maze.gems.length} — the WAY OUT stays sealed.`);
  updateHud();
}

if (shotMode) {
  stageShot(shotMode);
  draw(1400);
} else {
  loadLevel(0, baseSeed, { keepScore: false });
  showTitle();
  requestAnimationFrame(frame);
}

// Exposed for local play-testing and screenshot tooling; harmless in play.
window.__emberwick = { state, loadLevel, walkTo, LEVELS };
