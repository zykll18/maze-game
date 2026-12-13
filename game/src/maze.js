// maze.js — labyrinth generation and route-finding.
//
// A maze is a grid of cells. Each cell records which of its four walls
// stand. Generation carves a spanning tree with the recursive-backtracker
// walk, then knocks through a few extra walls ("braiding") so the maze
// has loops: a wrong turn costs time, but rarely traps you in one long
// dead end. The exit sits in the far corner behind a locked gate cell,
// the brass key hides in a distant dead end, and gems reward detours.

import { shuffled } from './rng.js';

export const DIRECTIONS = [
  { name: 'north', dx: 0, dy: -1, wall: 'N', opposite: 'S' },
  { name: 'east', dx: 1, dy: 0, wall: 'E', opposite: 'W' },
  { name: 'south', dx: 0, dy: 1, wall: 'S', opposite: 'N' },
  { name: 'west', dx: -1, dy: 0, wall: 'W', opposite: 'E' },
];

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

/** Can the player step from (x, y) in direction dir? The gate needs the key. */
export function canStep(maze, x, y, dir, hasKey) {
  if (maze.cells[cellIndex(maze, x, y)].walls[dir.wall]) return false;
  const nx = x + dir.dx;
  const ny = y + dir.dy;
  if (!inBounds(maze, nx, ny)) return false;
  if (!hasKey && nx === maze.gate.x && ny === maze.gate.y) return false;
  return true;
}

/** Carve a fresh labyrinth of cols × rows cells with the given random source. */
export function generateMaze(random, cols, rows, braidChance) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { N: true, E: true, S: true, W: true }, visited: false });
    }
  }
  const maze = { cols, rows, cells, start: { x: 0, y: rows - 1 }, exit: { x: cols - 1, y: 0 } };

  // Recursive backtracker, written iteratively with an explicit stack.
  const stack = [cells[cellIndex(maze, maze.start.x, maze.start.y)]];
  stack[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRECTIONS.filter((dir) => {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      return inBounds(maze, nx, ny) && !cells[cellIndex(maze, nx, ny)].visited;
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(random() * options.length)];
    const next = cells[cellIndex(maze, current.x + dir.dx, current.y + dir.dy)];
    current.walls[dir.wall] = false;
    next.walls[dir.opposite] = false;
    next.visited = true;
    stack.push(next);
  }

  // Braid: remove some walls between two already-carved neighbours so
  // the labyrinth loops back on itself and routes can be chosen.
  for (const cell of cells) {
    for (const dir of DIRECTIONS) {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      if (!inBounds(maze, nx, ny) || !cell.walls[dir.wall]) continue;
      if (random() < braidChance) {
        cell.walls[dir.wall] = false;
        cells[cellIndex(maze, nx, ny)].walls[dir.opposite] = false;
      }
    }
  }

  placeKeyGateAndGems(random, maze);
  return maze;
}

/** Breadth-first distances from one cell, ignoring the gate lock. */
export function distancesFrom(maze, from) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [from];
  dist[cellIndex(maze, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    for (const dir of DIRECTIONS) {
      const nx = here.x + dir.dx;
      const ny = here.y + dir.dy;
      if (!inBounds(maze, nx, ny)) continue;
      if (maze.cells[cellIndex(maze, here.x, here.y)].walls[dir.wall]) continue;
      if (dist[cellIndex(maze, nx, ny)] !== -1) continue;
      dist[cellIndex(maze, nx, ny)] = dist[cellIndex(maze, here.x, here.y)] + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** Shortest open route from one cell to another, as a list of cells. */
export function findRoute(maze, from, to, hasKey) {
  const cameFrom = new Map();
  const seen = new Set([cellIndex(maze, from.x, from.y)]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    if (here.x === to.x && here.y === to.y) {
      const route = [here];
      let key = cellIndex(maze, here.x, here.y);
      while (cameFrom.has(key)) {
        const prev = cameFrom.get(key);
        route.unshift(prev);
        key = cellIndex(maze, prev.x, prev.y);
      }
      return route;
    }
    for (const dir of DIRECTIONS) {
      if (!canStep(maze, here.x, here.y, dir, hasKey)) continue;
      const next = { x: here.x + dir.dx, y: here.y + dir.dy };
      const key = cellIndex(maze, next.x, next.y);
      if (seen.has(key)) continue;
      seen.add(key);
      cameFrom.set(key, here);
      queue.push(next);
    }
  }
  return null;
}

/** Count a cell's open sides; one open side means a dead end. */
export function openSides(maze, cell) {
  return DIRECTIONS.filter((dir) => !cell.walls[dir.wall]).length;
}

/**
 * Place the locked gate beside the exit, the brass key in a far dead
 * end, and five gems scattered along tempting detours.
 */
function placeKeyGateAndGems(random, maze) {
  // The gate is the cell before the exit on the shortest start→exit route.
  const route = findRoute(maze, maze.start, maze.exit, true);
  maze.gate = route[route.length - 2];
  maze.shortestRun = route.length - 1;

  const fromStart = distancesFrom(maze, maze.start);
  const deadEnds = maze.cells
    .filter((cell) => openSides(maze, cell) === 1)
    .filter((cell) => !(cell.x === maze.start.x && cell.y === maze.start.y))
    .filter((cell) => !(cell.x === maze.exit.x && cell.y === maze.exit.y))
    .sort((a, b) => fromStart[cellIndex(maze, b.x, b.y)] - fromStart[cellIndex(maze, a.x, a.y)]);
  const keyCell = deadEnds[Math.min(2, deadEnds.length - 1)] ?? maze.cells[0];
  maze.key = { x: keyCell.x, y: keyCell.y };

  const gemSpots = shuffled(random, maze.cells.filter((cell) => {
    const d = fromStart[cellIndex(maze, cell.x, cell.y)];
    const special = (cell.x === maze.start.x && cell.y === maze.start.y)
      || (cell.x === maze.exit.x && cell.y === maze.exit.y)
      || (cell.x === maze.key.x && cell.y === maze.key.y)
      || (cell.x === maze.gate.x && cell.y === maze.gate.y);
    return !special && d > maze.cols * 0.45;
  }));
  maze.gems = gemSpots.slice(0, 5).map((cell) => ({ x: cell.x, y: cell.y, taken: false }));
}
