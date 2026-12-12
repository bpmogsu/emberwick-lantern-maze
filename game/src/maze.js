// Maze generation and route-finding for Emberwick.
// A maze is a grid of cells; each cell knows which of its four walls stand.
// Generation carves a perfect maze (recursive backtracker), then "braids" it:
// knocking extra walls down so loops exist and a wrong turn is a choice,
// not a sentence. Gems are placed in dead ends far from the solution route,
// so collecting them all means deliberately leaving the obvious path.

import { makeRng } from './rng.js';

export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opposite: 's', name: 'north' },
  { dx: 1, dy: 0, wall: 'e', opposite: 'w', name: 'east' },
  { dx: 0, dy: 1, wall: 's', opposite: 'n', name: 'south' },
  { dx: -1, dy: 0, wall: 'w', opposite: 'e', name: 'west' },
];

export const LEVELS = [
  { name: 'The Wick Gate', cols: 15, rows: 11, gems: 3, flasks: 2, braid: 0.08, par: 75 },
  { name: 'Cinder Rows', cols: 19, rows: 13, gems: 4, flasks: 3, braid: 0.12, par: 110 },
  { name: 'The Soot Warren', cols: 21, rows: 15, gems: 5, flasks: 3, braid: 0.16, par: 150 },
  { name: 'Ashfall Deep', cols: 25, rows: 17, gems: 6, flasks: 4, braid: 0.2, par: 200 },
  { name: 'The Last Lantern', cols: 27, rows: 19, gems: 7, flasks: 4, braid: 0.24, par: 260 },
];

export function cellKey(x, y) {
  return `${x},${y}`;
}

function blankCells(cols, rows) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  return cells;
}

export function cellAt(maze, x, y) {
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return null;
  return maze.cells[y * maze.cols + x];
}

function carve(maze, from, dir) {
  const to = cellAt(maze, from.x + dir.dx, from.y + dir.dy);
  if (!to) return null;
  from.walls[dir.wall] = false;
  to.walls[dir.opposite] = false;
  return to;
}

/** Open neighbours of a cell: the corridors a walker may actually take. */
export function openNeighbours(maze, cell) {
  const out = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.wall]) continue;
    const next = cellAt(maze, cell.x + dir.dx, cell.y + dir.dy);
    if (next) out.push({ cell: next, dir });
  }
  return out;
}

export function canWalk(maze, x, y, dx, dy) {
  const cell = cellAt(maze, x, y);
  if (!cell) return false;
  const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
  return Boolean(dir) && !cell.walls[dir.wall] && Boolean(cellAt(maze, x + dx, y + dy));
}

/** Breadth-first distances (in steps) from a start cell; -1 means unreachable. */
export function distancesFrom(maze, startAt) {
  const start = cellAt(maze, startAt.x, startAt.y);
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [start];
  dist[start.y * maze.cols + start.x] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    const here = dist[cell.y * maze.cols + cell.x];
    for (const { cell: next } of openNeighbours(maze, cell)) {
      const idx = next.y * maze.cols + next.x;
      if (dist[idx] === -1) {
        dist[idx] = here + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/** Shortest corridor path from start to goal, as a list of cells (goal last). */
export function findPath(maze, startAt, goal) {
  const start = cellAt(maze, startAt.x, startAt.y);
  if (start.x === goal.x && start.y === goal.y) return [];
  const parent = new Map([[cellKey(start.x, start.y), null]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (const { cell: next } of openNeighbours(maze, cell)) {
      const key = cellKey(next.x, next.y);
      if (parent.has(key)) continue;
      parent.set(key, cell);
      if (next.x === goal.x && next.y === goal.y) {
        const path = [];
        let cursor = next;
        while (cursor && !(cursor.x === start.x && cursor.y === start.y)) {
          path.unshift(cursor);
          cursor = parent.get(cellKey(cursor.x, cursor.y));
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

function deadEnds(maze) {
  return maze.cells.filter((cell) => openNeighbours(maze, cell).length === 1);
}

function placePickups(maze, rng, level, start, exit, solutionKeys) {
  const dist = distancesFrom(maze, start);
  const taken = new Set([cellKey(start.x, start.y), cellKey(exit.x, exit.y)]);
  const scoreCell = (cell) => {
    const d = dist[cell.y * maze.cols + cell.x];
    const offRoute = solutionKeys.has(cellKey(cell.x, cell.y)) ? 0 : 40;
    const isDeadEnd = openNeighbours(maze, cell).length === 1 ? 60 : 0;
    return d + offRoute + isDeadEnd + rng.range(0, 18);
  };
  const ranked = maze.cells
    .filter((cell) => !taken.has(cellKey(cell.x, cell.y)) && dist[cell.y * maze.cols + cell.x] > 4)
    .map((cell) => ({ cell, score: scoreCell(cell) }))
    .sort((a, b) => b.score - a.score);

  const gems = [];
  for (const { cell } of ranked) {
    if (gems.length >= level.gems) break;
    if (gems.some((g) => Math.abs(g.x - cell.x) + Math.abs(g.y - cell.y) < 5)) continue;
    gems.push({ x: cell.x, y: cell.y, taken: false });
    taken.add(cellKey(cell.x, cell.y));
  }
  // Top up from any remaining cell if spacing starved the level.
  for (const { cell } of ranked) {
    if (gems.length >= level.gems) break;
    if (taken.has(cellKey(cell.x, cell.y))) continue;
    gems.push({ x: cell.x, y: cell.y, taken: false });
    taken.add(cellKey(cell.x, cell.y));
  }

  const flasks = [];
  const flaskPool = rng.shuffle(
    maze.cells.filter((cell) => !taken.has(cellKey(cell.x, cell.y))
      && dist[cell.y * maze.cols + cell.x] > 6),
  );
  for (const cell of flaskPool) {
    if (flasks.length >= level.flasks) break;
    if (flasks.some((f) => Math.abs(f.x - cell.x) + Math.abs(f.y - cell.y) < 6)) continue;
    flasks.push({ x: cell.x, y: cell.y, taken: false });
    taken.add(cellKey(cell.x, cell.y));
  }
  return { gems, flasks };
}

/**
 * Build one seeded level. The exit is the cell farthest (by corridor) from the
 * entrance, so the WAY OUT is always worth finding; gems sit off that route.
 */
export function generateMaze(levelIndex, seed) {
  const level = LEVELS[Math.min(levelIndex, LEVELS.length - 1)];
  const rng = makeRng(`${seed}:level:${levelIndex}`);
  const maze = { cols: level.cols, rows: level.rows, cells: blankCells(level.cols, level.rows) };

  // Recursive backtracker, iterative so big levels cannot blow the stack.
  const start = cellAt(maze, 0, level.rows - 1);
  start.visited = true;
  const stack = [start];
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRS
      .map((dir) => ({ dir, next: cellAt(maze, current.x + dir.dx, current.y + dir.dy) }))
      .filter(({ next }) => next && !next.visited);
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, next } = rng.pick(options);
    carve(maze, current, dir);
    next.visited = true;
    stack.push(next);
  }

  // Braid: remove a share of dead-end walls to create loops and shortcuts.
  for (const cell of rng.shuffle(deadEnds(maze))) {
    if (rng() > level.braid * 3) continue;
    const closed = DIRS.filter((dir) => cell.walls[dir.wall]
      && cellAt(maze, cell.x + dir.dx, cell.y + dir.dy));
    if (closed.length > 0) carve(maze, cell, rng.pick(closed));
  }

  const dist = distancesFrom(maze, start);
  let exit = start;
  let best = -1;
  for (const cell of maze.cells) {
    const d = dist[cell.y * maze.cols + cell.x];
    if (d > best) {
      best = d;
      exit = cell;
    }
  }
  const solution = findPath(maze, start, exit) || [];
  const solutionKeys = new Set(solution.map((cell) => cellKey(cell.x, cell.y)));
  const { gems, flasks } = placePickups(maze, rng, level, start, exit, solutionKeys);

  return {
    level,
    levelIndex,
    seed,
    cols: maze.cols,
    rows: maze.rows,
    cells: maze.cells,
    start: { x: start.x, y: start.y },
    exit: { x: exit.x, y: exit.y },
    solutionSteps: solution.length,
    gems,
    flasks,
  };
}
