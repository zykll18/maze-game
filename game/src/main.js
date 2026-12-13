// main.js — game state, input, the run clock, and the HUD.
// Lantern Labyrinth: fetch the brass key from a dead end, open the
// locked gate, and reach the glowing EXIT. The map inks in as you
// explore, chalk marks your trail, and every run is timed and counted.

import { generateMaze, findRoute, canStep, cellIndex, DIRECTIONS } from './maze.js';
import { hashSeed, makeRandom } from './rng.js';
import { drawScene, drawMinimap, mazeGeometry } from './render.js';
import { setSoundEnabled, playStep, playBump, playGem, playKey, playGate, playWin } from './audio.js';

const DIFFICULTIES = {
  meadow: { label: 'Meadow', cols: 15, rows: 11, braid: 0.10 },
  grove: { label: 'Grove', cols: 21, rows: 15, braid: 0.08 },
  deep: { label: 'Deep', cols: 27, rows: 19, braid: 0.06 },
};
const STEP_MS = 135;

const canvas = document.getElementById('maze-canvas');
const ctx = canvas.getContext('2d');
const minimap = document.getElementById('minimap-canvas');
const minimapCtx = minimap.getContext('2d');
const el = (id) => document.getElementById(id);

const game = {
  difficulty: 'meadow',
  level: 1,
  seedText: '',
  maze: null,
  player: { x: 0, y: 0 },
  renderX: 0, renderY: 0,
  facing: { dx: 1, dy: 0 },
  explored: new Set(),
  trail: [],
  steps: 0,
  gemsTaken: 0,
  hasKey: false,
  gateOpen: false,
  hintsLeft: 3,
  hintRoute: null,
  hintUntil: 0,
  chalkOn: true,
  soundOn: true,
  startedAt: null,
  finishedMs: null,
  walkQueue: [],
  animating: null,
  heldKeys: new Set(),
  won: false,
};

/** Start a fresh labyrinth at the current difficulty and level. */
function startMaze(seedText) {
  const spec = DIFFICULTIES[game.difficulty];
  game.seedText = seedText;
  game.maze = generateMaze(makeRandom(hashSeed(seedText)), spec.cols, spec.rows, spec.braid);
  game.player = { ...game.maze.start };
  game.renderX = game.player.x;
  game.renderY = game.player.y;
  game.facing = { dx: 1, dy: 0 };
  game.explored = new Set();
  game.trail = [{ ...game.player }];
  game.steps = 0;
  game.gemsTaken = 0;
  game.hasKey = false;
  game.gateOpen = false;
  game.hintsLeft = 3;
  game.hintRoute = null;
  game.startedAt = null;
  game.finishedMs = null;
  game.walkQueue = [];
  game.animating = null;
  game.won = false;
  revealAround(game.player);
  el('win-overlay').hidden = true;
  updateHud();
  showToast(`Level ${game.level} · ${spec.label} — find the brass key 🗝`);
}

/** Ink the map around a cell: itself and every corridor it can see into. */
function revealAround(cell) {
  const { maze } = game;
  game.explored.add(cellIndex(maze, cell.x, cell.y));
  for (const dir of DIRECTIONS) {
    if (maze.cells[cellIndex(maze, cell.x, cell.y)].walls[dir.wall]) continue;
    const nx = cell.x + dir.dx;
    const ny = cell.y + dir.dy;
    if (nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows) {
      game.explored.add(cellIndex(maze, nx, ny));
    }
  }
}

/** Elapsed run time in milliseconds, frozen once the exit is reached. */
function elapsedMs(now) {
  if (game.finishedMs !== null) return game.finishedMs;
  if (game.startedAt === null) return 0;
  return now - game.startedAt;
}

function formatTime(ms) {
  const tenths = Math.floor(ms / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths % 10}`;
}

/** Refresh every HUD number, the objective line, and the exit compass. */
function updateHud(now = performance.now()) {
  const { maze } = game;
  el('hud-level').textContent = String(game.level);
  el('hud-difficulty').textContent = DIFFICULTIES[game.difficulty].label;
  el('hud-time').textContent = formatTime(elapsedMs(now));
  el('hud-steps').textContent = String(game.steps);
  el('hud-gems').textContent = `${game.gemsTaken} / ${maze.gems.length}`;
  el('hud-explored').textContent = `${Math.round((game.explored.size / maze.cells.length) * 100)}%`;
  el('hud-hints').textContent = String(game.hintsLeft);
  el('hud-seed').textContent = game.seedText;
  const best = localStorage.getItem(`lantern-best-${game.difficulty}`);
  el('hud-best').textContent = best ? formatTime(Number(best)) : '—';

  const objective = el('objective-text');
  const icon = el('objective-icon');
  if (game.won) { icon.textContent = '🏆'; objective.textContent = 'Objective complete — the way out is yours!'; }
  else if (!game.hasKey) { icon.textContent = '⚿'; objective.textContent = 'Objective: find the brass key'; }
  else if (!game.gateOpen) { icon.textContent = '🔓'; objective.textContent = 'Objective: open the gate by the EXIT'; }
  else { icon.textContent = '✦'; objective.textContent = 'Objective: step into the glowing EXIT'; }

  const target = game.hasKey ? maze.exit : maze.key;
  const dx = target.x - game.player.x;
  const dy = target.y - game.player.y;
  const angle = Math.atan2(dy, dx) * (180 / Math.PI);
  el('compass-arrow').style.transform = `rotate(${angle}deg)`;
  const distance = Math.abs(dx) + Math.abs(dy);
  el('compass-text').textContent = game.hasKey
    ? `EXIT glows ${distance} cells away — follow the green light`
    : `The brass key glints ${distance} cells away`;
}

/** A short-lived message pill over the maze. */
let toastTimer = null;
function showToast(message) {
  const toast = el('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

/** Queue one step in a direction; bumps thud against the hedge. */
function tryStep(dir) {
  if (game.won || game.animating) return false;
  if (!canStep(game.maze, game.player.x, game.player.y, dir, game.hasKey)) {
    const nx = game.player.x + dir.dx;
    const ny = game.player.y + dir.dy;
    if (!game.hasKey && nx === game.maze.gate.x && ny === game.maze.gate.y
        && !game.maze.cells[cellIndex(game.maze, game.player.x, game.player.y)].walls[dir.wall]) {
      showToast('🔒 Locked! The gate needs the brass key.');
    }
    playBump();
    return false;
  }
  beginMove({ x: game.player.x + dir.dx, y: game.player.y + dir.dy });
  return true;
}

/** Begin gliding the keeper into the next cell. */
function beginMove(next) {
  if (game.startedAt === null) game.startedAt = performance.now();
  game.facing = { dx: Math.sign(next.x - game.player.x), dy: Math.sign(next.y - game.player.y) };
  game.animating = {
    fromX: game.renderX, fromY: game.renderY,
    toX: next.x, toY: next.y, startedAt: performance.now(),
  };
  game.player = next;
  game.steps += 1;
  game.trail.push({ ...next });
  revealAround(next);
  playStep();
  collectHere();
  updateHud();
}

/** Pick up whatever the keeper is standing on: gem, key, gate, exit. */
function collectHere() {
  const { maze, player } = game;
  for (const gem of maze.gems) {
    if (!gem.taken && gem.x === player.x && gem.y === player.y) {
      gem.taken = true;
      game.gemsTaken += 1;
      playGem();
      showToast(`◆ Gem ${game.gemsTaken} of ${maze.gems.length} — detours pay off!`);
    }
  }
  if (!game.hasKey && player.x === maze.key.x && player.y === maze.key.y) {
    game.hasKey = true;
    playKey();
    showToast('🗝 Brass key found! Now open the gate by the EXIT.');
  }
  if (game.hasKey && !game.gateOpen && player.x === maze.gate.x && player.y === maze.gate.y) {
    game.gateOpen = true;
    playGate();
    showToast('🔓 The gate swings open — the EXIT is right there!');
  }
  if (player.x === maze.exit.x && player.y === maze.exit.y) finishRun();
}

/** The finish that lands: freeze the clock, rate the run, celebrate. */
function finishRun() {
  game.won = true;
  el('toast').classList.remove('show');
  game.finishedMs = game.startedAt === null ? 0 : performance.now() - game.startedAt;
  playWin();
  const par = game.maze.shortestRun;
  const efficiency = par / Math.max(1, game.steps);
  const stars = efficiency > 0.72 ? 3 : efficiency > 0.45 ? 2 : 1;
  el('win-stats').textContent =
    `Time ${formatTime(game.finishedMs)} · ${game.steps} steps (shortest ${par}) · `
    + `${game.gemsTaken}/${game.maze.gems.length} gems · ${Math.round((game.explored.size / game.maze.cells.length) * 100)}% explored`;
  el('win-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  el('win-overlay').hidden = false;
  const bestKey = `lantern-best-${game.difficulty}`;
  const previous = Number(localStorage.getItem(bestKey) ?? Infinity);
  if (game.finishedMs < previous) localStorage.setItem(bestKey, String(Math.round(game.finishedMs)));
  updateHud();
}

/** Spend a hint: dash the true route to the key (or the exit) in gold. */
function useHint() {
  if (game.won) return;
  if (game.hintsLeft <= 0) {
    showToast('💡 No hints left — trust the compass and the chalk.');
    return;
  }
  const target = game.hasKey ? game.maze.exit : game.maze.key;
  const route = findRoute(game.maze, game.player, target, game.hasKey);
  if (!route) return;
  game.hintsLeft -= 1;
  game.hintRoute = route;
  game.hintUntil = performance.now() + 4200;
  showToast(game.hasKey ? '💡 Golden route to the EXIT!' : '💡 Golden route to the brass key!');
  updateHud();
}

/** Mouse play: click any corridor and the keeper walks the route there. */
function walkToClickedCell(event) {
  if (game.won) return;
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (canvas.width / rect.width);
  const py = (event.clientY - rect.top) * (canvas.height / rect.height);
  const geo = mazeGeometry(canvas, game.maze);
  const cell = {
    x: Math.floor((px - geo.originX) / geo.cell),
    y: Math.floor((py - geo.originY) / geo.cell),
  };
  if (cell.x < 0 || cell.y < 0 || cell.x >= game.maze.cols || cell.y >= game.maze.rows) return;
  const route = findRoute(game.maze, game.player, cell, game.hasKey);
  if (!route || route.length < 2) {
    if (cell.x === game.maze.gate.x && cell.y === game.maze.gate.y && !game.hasKey) {
      showToast('🔒 Locked! The gate needs the brass key.');
    }
    return;
  }
  game.walkQueue = route.slice(1);
}

const KEY_DIRECTIONS = {
  ArrowUp: DIRECTIONS[0], KeyW: DIRECTIONS[0],
  ArrowRight: DIRECTIONS[1], KeyD: DIRECTIONS[1],
  ArrowDown: DIRECTIONS[2], KeyS: DIRECTIONS[2],
  ArrowLeft: DIRECTIONS[3], KeyA: DIRECTIONS[3],
};

window.addEventListener('keydown', (event) => {
  if (KEY_DIRECTIONS[event.code]) {
    event.preventDefault();
    game.walkQueue = [];
    game.heldKeys.add(event.code);
    tryStep(KEY_DIRECTIONS[event.code]);
  } else if (event.code === 'KeyH') useHint();
  else if (event.code === 'KeyR') startMaze(game.seedText);
  else if (event.code === 'KeyN') startMaze(randomSeed());
});
window.addEventListener('keyup', (event) => game.heldKeys.delete(event.code));
canvas.addEventListener('click', walkToClickedCell);

function randomSeed() {
  return `lantern-${Math.floor(Math.random() * 900000 + 100000)}`;
}

el('hint-button').addEventListener('click', useHint);
el('new-maze-button').addEventListener('click', () => startMaze(randomSeed()));
el('restart-button').addEventListener('click', () => startMaze(game.seedText));
el('next-level-button').addEventListener('click', () => {
  game.level += 1;
  if (game.level === 3) setDifficulty('grove');
  if (game.level === 6) setDifficulty('deep');
  startMaze(randomSeed());
});
el('chalk-button').addEventListener('click', (event) => {
  game.chalkOn = !game.chalkOn;
  event.currentTarget.setAttribute('aria-pressed', String(game.chalkOn));
  event.currentTarget.textContent = game.chalkOn ? '✏️ Chalk trail' : '✏️ Chalk off';
});
el('sound-button').addEventListener('click', (event) => {
  game.soundOn = !game.soundOn;
  setSoundEnabled(game.soundOn);
  event.currentTarget.setAttribute('aria-pressed', String(game.soundOn));
  event.currentTarget.textContent = game.soundOn ? '🔊 Sound' : '🔇 Muted';
});

/** Switch maze size; bigger labyrinths braid tighter and run longer. */
function setDifficulty(name) {
  game.difficulty = name;
  document.querySelectorAll('#difficulty-row .difficulty').forEach((button) => {
    button.classList.toggle('selected', button.dataset.difficulty === name);
  });
}
document.querySelectorAll('#difficulty-row .difficulty').forEach((button) => {
  button.addEventListener('click', () => {
    setDifficulty(button.dataset.difficulty);
    startMaze(randomSeed());
  });
});

/** One animation frame: glide, drain the walk queue, redraw, tick clock. */
function frame(now) {
  if (game.animating) {
    const t = Math.min(1, (now - game.animating.startedAt) / STEP_MS);
    const ease = t * (2 - t);
    game.renderX = game.animating.fromX + (game.animating.toX - game.animating.fromX) * ease;
    game.renderY = game.animating.fromY + (game.animating.toY - game.animating.fromY) * ease;
    if (t >= 1) game.animating = null;
  }
  if (!game.animating && !game.won) {
    if (game.walkQueue.length > 0) {
      beginMove(game.walkQueue.shift());
    } else {
      for (const code of game.heldKeys) {
        if (tryStep(KEY_DIRECTIONS[code])) break;
      }
    }
  }
  if (game.hintRoute && now > game.hintUntil) game.hintRoute = null;
  drawScene(ctx, canvas, game, now);
  drawMinimap(minimapCtx, minimap, game);
  if (game.startedAt !== null && !game.won) updateHud(now);
  requestAnimationFrame(frame);
}

/**
 * Screenshot staging (?demo=cover|grove|win): plays a real route partway
 * through a seeded maze so the maker's screenshots show a run in motion —
 * chalk trail laid, map half inked, clock and counters running.
 */
function stageDemo(mode) {
  if (mode === 'grove') { setDifficulty('grove'); game.level = 3; }
  if (mode === 'deep') { setDifficulty('deep'); game.level = 6; }
  startMaze(mode === 'cover' ? 'lantern-cover-7' : `lantern-${mode}-3`);
  const walkRoute = (route, fraction) => {
    const stops = Math.max(1, Math.floor((route.length - 1) * fraction));
    for (let i = 1; i <= stops; i++) {
      game.player = route[i];
      game.renderX = route[i].x;
      game.renderY = route[i].y;
      game.steps += 1;
      game.trail.push({ ...route[i] });
      revealAround(route[i]);
      collectHere();
    }
  };
  if (mode === 'win') {
    walkRoute(findRoute(game.maze, game.player, game.maze.key, false), 1);
    walkRoute(findRoute(game.maze, game.player, game.maze.exit, true), 1);
    game.startedAt = performance.now() - 75400;
    game.finishedMs = 75400;
    finishRun();
    game.finishedMs = 75400;
  } else {
    walkRoute(findRoute(game.maze, game.player, game.maze.key, false), mode === 'cover' ? 0.62 : 0.8);
    if (mode !== 'cover') {
      walkRoute(findRoute(game.maze, game.player, game.maze.key, false), 1);
      walkRoute(findRoute(game.maze, game.player, game.maze.gate, true), 0.55);
    }
    game.startedAt = performance.now() - (mode === 'cover' ? 42300 : 96800);
    if (mode === 'cover') useHint();
  }
  updateHud();
}

const demoMode = new URLSearchParams(location.search).get('demo');
if (demoMode) stageDemo(demoMode);
else startMaze(randomSeed());
requestAnimationFrame(frame);
