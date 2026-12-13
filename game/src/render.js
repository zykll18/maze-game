// render.js — draws the labyrinth, the lantern keeper, and the
// explored map. Everything is canvas shapes: no image files, so the
// game plays offline from its own folder exactly as handed in.

import { cellIndex } from './maze.js';

const PALETTE = {
  floorSeen: '#1e4d3a',
  floorSeenAlt: '#235740',
  floorUnseen: '#16283a',
  floorUnseenAlt: '#182d42',
  hedge: '#2f8f5b',
  hedgeTop: '#46c47c',
  chalk: 'rgba(255, 244, 200, 0.75)',
  exitGlow: '#3dffb0',
  gold: '#ffc53d',
  gem: '#4dd8ff',
};

/** Pixel geometry of one maze cell inside the main canvas. */
export function mazeGeometry(canvas, maze) {
  const margin = 26;
  const cell = Math.floor(Math.min(
    (canvas.width - margin * 2) / maze.cols,
    (canvas.height - margin * 2) / maze.rows,
  ));
  return {
    cell,
    originX: Math.round((canvas.width - cell * maze.cols) / 2),
    originY: Math.round((canvas.height - cell * maze.rows) / 2),
  };
}

function cellCentre(geo, x, y) {
  return { px: geo.originX + (x + 0.5) * geo.cell, py: geo.originY + (y + 0.5) * geo.cell };
}

/** Draw the whole scene for one animation frame. */
export function drawScene(ctx, canvas, game, nowMs) {
  const { maze } = game;
  const geo = mazeGeometry(canvas, maze);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBackdrop(ctx, canvas);
  drawFloors(ctx, geo, game);
  if (game.chalkOn) drawChalkTrail(ctx, geo, game);
  if (game.hintRoute) drawHintRoute(ctx, geo, game.hintRoute);
  drawExitPortal(ctx, geo, game, nowMs);
  drawGate(ctx, geo, game);
  drawKeyAndGems(ctx, geo, game, nowMs);
  drawHedges(ctx, geo, game);
  drawStartMarker(ctx, geo, game);
  drawLanternKeeper(ctx, geo, game, nowMs);
}

/** Deep garden-green backdrop with a soft vignette. */
function drawBackdrop(ctx, canvas) {
  const gradient = ctx.createRadialGradient(
    canvas.width / 2, canvas.height / 2, 120,
    canvas.width / 2, canvas.height / 2, canvas.width * 0.75,
  );
  gradient.addColorStop(0, '#14332a');
  gradient.addColorStop(1, '#0a1e26');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

/** Corridor floors: explored cells glow warm, unseen ones stay dusk-blue. */
function drawFloors(ctx, geo, game) {
  const { maze, explored } = game;
  for (const cell of maze.cells) {
    const seen = explored.has(cellIndex(maze, cell.x, cell.y));
    const chequer = (cell.x + cell.y) % 2 === 0;
    ctx.fillStyle = seen
      ? (chequer ? PALETTE.floorSeen : PALETTE.floorSeenAlt)
      : (chequer ? PALETTE.floorUnseen : PALETTE.floorUnseenAlt);
    ctx.fillRect(geo.originX + cell.x * geo.cell, geo.originY + cell.y * geo.cell, geo.cell, geo.cell);
  }
}

/** Hedge walls: a thick rounded line per standing wall, lit from above. */
function drawHedges(ctx, geo, game) {
  const { maze } = game;
  ctx.lineCap = 'round';
  for (const pass of [{ width: geo.cell * 0.30, colour: '#1c5c3a', lift: 2 }, { width: geo.cell * 0.22, colour: PALETTE.hedge, lift: 0 }, { width: geo.cell * 0.10, colour: PALETTE.hedgeTop, lift: -2 }]) {
    ctx.strokeStyle = pass.colour;
    ctx.lineWidth = Math.max(3, pass.width);
    ctx.beginPath();
    for (const cell of maze.cells) {
      const x0 = geo.originX + cell.x * geo.cell;
      const y0 = geo.originY + cell.y * geo.cell;
      const x1 = x0 + geo.cell;
      const y1 = y0 + geo.cell;
      if (cell.walls.N) { ctx.moveTo(x0, y0 + pass.lift); ctx.lineTo(x1, y0 + pass.lift); }
      if (cell.walls.W) { ctx.moveTo(x0, y0 + pass.lift); ctx.lineTo(x0, y1 + pass.lift); }
      if (cell.y === maze.rows - 1 && cell.walls.S) { ctx.moveTo(x0, y1 + pass.lift); ctx.lineTo(x1, y1 + pass.lift); }
      if (cell.x === maze.cols - 1 && cell.walls.E) { ctx.moveTo(x1, y0 + pass.lift); ctx.lineTo(x1, y1 + pass.lift); }
    }
    ctx.stroke();
  }
}

/** Chalk dots along every corridor the keeper has already walked. */
function drawChalkTrail(ctx, geo, game) {
  ctx.fillStyle = PALETTE.chalk;
  for (const step of game.trail) {
    const { px, py } = cellCentre(geo, step.x, step.y);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2, geo.cell * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A dashed golden route, shown briefly after spending a hint. */
function drawHintRoute(ctx, geo, route) {
  ctx.strokeStyle = 'rgba(255, 210, 62, 0.95)';
  ctx.lineWidth = Math.max(3, geo.cell * 0.13);
  ctx.setLineDash([geo.cell * 0.34, geo.cell * 0.24]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  route.forEach((cell, i) => {
    const { px, py } = cellCentre(geo, cell.x, cell.y);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

/** The way out: a pulsing green portal with a flag and an EXIT sign. */
function drawExitPortal(ctx, geo, game, nowMs) {
  const { px, py } = cellCentre(geo, game.maze.exit.x, game.maze.exit.y);
  const pulse = 1 + Math.sin(nowMs / 280) * 0.10;
  const radius = geo.cell * 0.35 * pulse;
  const glow = ctx.createRadialGradient(px, py, 2, px, py, geo.cell * 1.15);
  glow.addColorStop(0, 'rgba(61, 255, 176, 0.85)');
  glow.addColorStop(1, 'rgba(61, 255, 176, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(px, py, geo.cell * 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0d5c3f';
  ctx.beginPath(); ctx.arc(px, py, radius, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = PALETTE.exitGlow;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(px, py, radius, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#d9ffe9';
  ctx.font = `bold ${Math.max(11, geo.cell * 0.34)}px sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', px, py);
  // Little flag above the portal so the way out reads at a glance.
  ctx.strokeStyle = '#f3ecd9'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(px, py - radius); ctx.lineTo(px, py - radius - geo.cell * 0.42); ctx.stroke();
  ctx.fillStyle = '#3dffb0';
  const flagDir = game.maze.exit.x >= game.maze.cols - 1 ? -1 : 1;
  ctx.beginPath();
  ctx.moveTo(px, py - radius - geo.cell * 0.42);
  ctx.lineTo(px + flagDir * geo.cell * 0.42, py - radius - geo.cell * 0.30);
  ctx.lineTo(px, py - radius - geo.cell * 0.18);
  ctx.closePath(); ctx.fill();
}

/** The locked gate cell before the exit: iron bars until the key turns. */
function drawGate(ctx, geo, game) {
  if (game.gateOpen) return;
  const { px, py } = cellCentre(geo, game.maze.gate.x, game.maze.gate.y);
  const half = geo.cell * 0.42;
  ctx.fillStyle = 'rgba(30, 34, 48, 0.88)';
  ctx.fillRect(px - half, py - half, half * 2, half * 2);
  ctx.strokeStyle = '#aeb9cc'; ctx.lineWidth = Math.max(2.5, geo.cell * 0.08);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(px + i * geo.cell * 0.18, py - half);
    ctx.lineTo(px + i * geo.cell * 0.18, py + half);
    ctx.stroke();
  }
  ctx.font = `${Math.max(14, geo.cell * 0.44)}px sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🔒', px, py);
}

/** The brass key and the five optional gems, gently bobbing. */
function drawKeyAndGems(ctx, geo, game, nowMs) {
  const bob = Math.sin(nowMs / 360) * geo.cell * 0.05;
  if (!game.hasKey) {
    const { px, py } = cellCentre(geo, game.maze.key.x, game.maze.key.y);
    const glow = ctx.createRadialGradient(px, py, 2, px, py, geo.cell * 0.85);
    glow.addColorStop(0, 'rgba(255, 197, 61, 0.75)');
    glow.addColorStop(1, 'rgba(255, 197, 61, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(px, py, geo.cell * 0.85, 0, Math.PI * 2); ctx.fill();
    drawBrassKey(ctx, px, py + bob, geo.cell);
  }
  for (const gem of game.maze.gems) {
    if (gem.taken) continue;
    const { px, py } = cellCentre(geo, gem.x, gem.y);
    const r = geo.cell * 0.20;
    ctx.fillStyle = PALETTE.gem;
    ctx.strokeStyle = '#e6f9ff'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px, py - r + bob); ctx.lineTo(px + r * 0.75, py + bob);
    ctx.lineTo(px, py + r + bob); ctx.lineTo(px - r * 0.75, py + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}

/** A hand-drawn brass key: ring bow, shaft, and two teeth. */
function drawBrassKey(ctx, px, py, cell) {
  ctx.strokeStyle = PALETTE.gold;
  ctx.fillStyle = PALETTE.gold;
  ctx.lineWidth = Math.max(3.5, cell * 0.11);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(px - cell * 0.18, py, cell * 0.17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px - cell * 0.02, py);
  ctx.lineTo(px + cell * 0.34, py);
  ctx.moveTo(px + cell * 0.20, py);
  ctx.lineTo(px + cell * 0.20, py + cell * 0.17);
  ctx.moveTo(px + cell * 0.34, py);
  ctx.lineTo(px + cell * 0.34, py + cell * 0.22);
  ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(px - cell * 0.18, py, cell * 0.055, 0, Math.PI * 2); ctx.fill();
}

/** A small "START" stone where the run began. */
function drawStartMarker(ctx, geo, game) {
  const { px, py } = cellCentre(geo, game.maze.start.x, game.maze.start.y);
  ctx.fillStyle = 'rgba(243, 236, 217, 0.85)';
  ctx.font = `bold ${Math.max(9, geo.cell * 0.26)}px sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('START', px, py + geo.cell * 0.33);
}

/** The lantern keeper: a hooded figure carrying a warm pool of light. */
function drawLanternKeeper(ctx, geo, game, nowMs) {
  const px = geo.originX + (game.renderX + 0.5) * geo.cell;
  const py = geo.originY + (game.renderY + 0.5) * geo.cell;
  const flicker = 1 + Math.sin(nowMs / 90) * 0.03 + Math.sin(nowMs / 37) * 0.015;
  const light = ctx.createRadialGradient(px, py, 4, px, py, geo.cell * 2.6 * flicker);
  light.addColorStop(0, 'rgba(255, 205, 92, 0.42)');
  light.addColorStop(1, 'rgba(255, 205, 92, 0)');
  ctx.fillStyle = light;
  ctx.beginPath(); ctx.arc(px, py, geo.cell * 2.6 * flicker, 0, Math.PI * 2); ctx.fill();

  const body = geo.cell * 0.30;
  ctx.fillStyle = '#7a4a21';
  ctx.beginPath(); ctx.arc(px, py + body * 0.35, body, Math.PI, 0); ctx.fill();
  ctx.fillRect(px - body, py + body * 0.35, body * 2, body * 0.75);
  ctx.fillStyle = '#ffd9a8';
  ctx.beginPath(); ctx.arc(px, py - body * 0.18, body * 0.58, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e7d5b';
  ctx.beginPath(); ctx.arc(px, py - body * 0.34, body * 0.66, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#20303c';
  const lookX = game.facing.dx * body * 0.18;
  ctx.beginPath(); ctx.arc(px - body * 0.2 + lookX, py - body * 0.16, body * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(px + body * 0.2 + lookX, py - body * 0.16, body * 0.09, 0, Math.PI * 2); ctx.fill();
  // The lantern itself, swung out to one side.
  const lx = px + body * 1.05;
  const ly = py + body * 0.25 + Math.sin(nowMs / 240) * 2;
  ctx.strokeStyle = '#5a3a17'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(px + body * 0.7, py + body * 0.1); ctx.lineTo(lx, ly - body * 0.4); ctx.stroke();
  ctx.fillStyle = '#ffca4d';
  ctx.strokeStyle = '#8a5a12'; ctx.lineWidth = 2;
  const lw = body * 0.52; const lh = body * 0.72;
  ctx.beginPath(); ctx.roundRect(lx - lw / 2, ly - lh / 2, lw, lh, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(lx, ly, body * 0.17, 0, Math.PI * 2); ctx.fill();
}

/** The sidebar map: only explored corridors are inked in. */
export function drawMinimap(ctx, canvas, game) {
  const { maze, explored } = game;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const cell = Math.floor(Math.min((canvas.width - 16) / maze.cols, (canvas.height - 16) / maze.rows));
  const originX = Math.round((canvas.width - cell * maze.cols) / 2);
  const originY = Math.round((canvas.height - cell * maze.rows) / 2);
  for (const c of maze.cells) {
    if (!explored.has(cellIndex(maze, c.x, c.y))) continue;
    ctx.fillStyle = '#2e7d5b';
    ctx.fillRect(originX + c.x * cell, originY + c.y * cell, cell, cell);
  }
  ctx.strokeStyle = 'rgba(220, 255, 235, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const c of maze.cells) {
    if (!explored.has(cellIndex(maze, c.x, c.y))) continue;
    const x0 = originX + c.x * cell;
    const y0 = originY + c.y * cell;
    if (c.walls.N) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + cell, y0); }
    if (c.walls.W) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 + cell); }
    if (c.walls.S) { ctx.moveTo(x0, y0 + cell); ctx.lineTo(x0 + cell, y0 + cell); }
    if (c.walls.E) { ctx.moveTo(x0 + cell, y0); ctx.lineTo(x0 + cell, y0 + cell); }
  }
  ctx.stroke();
  const dot = (x, y, colour, radius) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(originX + (x + 0.5) * cell, originY + (y + 0.5) * cell, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const gem of maze.gems) if (!gem.taken) dot(gem.x, gem.y, PALETTE.gem, Math.max(2.5, cell * 0.2));
  if (!game.hasKey) dot(maze.key.x, maze.key.y, PALETTE.gold, Math.max(3.5, cell * 0.3));
  dot(maze.exit.x, maze.exit.y, PALETTE.exitGlow, Math.max(4, cell * 0.34));
  dot(game.player.x, game.player.y, '#ffd23e', Math.max(4.5, cell * 0.38));
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(originX + (game.player.x + 0.5) * cell, originY + (game.player.y + 0.5) * cell, Math.max(4.5, cell * 0.38), 0, Math.PI * 2);
  ctx.stroke();
}
