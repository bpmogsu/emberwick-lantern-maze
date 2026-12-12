// Emberwick logic tests: generation, solvability, pickups, determinism.
// Run: node test/maze.test.mjs
import assert from 'node:assert/strict';
import { LEVELS, canWalk, cellAt, distancesFrom, findPath, generateMaze, openNeighbours } from '../game/src/maze.js';
import { hashSeed, makeRng } from '../game/src/rng.js';

let checks = 0;
const ok = (cond, label) => { assert.ok(cond, label); checks++; };

for (let level = 0; level < LEVELS.length; level++) {
  for (const seed of ['emberwick', 'alpha', 'beta-42', 7]) {
    const maze = generateMaze(level, seed);
    const spec = LEVELS[level];
    ok(maze.cols === spec.cols && maze.rows === spec.rows, `level ${level} size`);
    ok(maze.gems.length === spec.gems, `level ${level} gem count`);
    ok(maze.flasks.length === spec.flasks, `level ${level} flask count`);

    // Every cell reachable from the start: no sealed pockets.
    const dist = distancesFrom(maze, maze.start);
    ok(dist.every((d) => d >= 0), `level ${level} seed ${seed} fully connected`);

    // Exit is the farthest cell and the solution path is walkable.
    const exitDist = dist[maze.exit.y * maze.cols + maze.exit.x];
    ok(exitDist === Math.max(...dist), 'exit is farthest from start');
    const solution = findPath(maze, maze.start, maze.exit);
    ok(solution && solution.length === exitDist, 'solution length matches BFS distance');
    let cursor = maze.start;
    for (const step of solution) {
      ok(canWalk(maze, cursor.x, cursor.y, step.x - cursor.x, step.y - cursor.y), 'solution step open');
      cursor = step;
    }
    ok(cursor.x === maze.exit.x && cursor.y === maze.exit.y, 'solution ends at exit');

    // Walls are symmetric: my east wall is your west wall.
    for (const cell of maze.cells) {
      const east = cellAt(maze, cell.x + 1, cell.y);
      if (east) ok(cell.walls.e === east.walls.w, 'east/west wall symmetry');
      const south = cellAt(maze, cell.x, cell.y + 1);
      if (south) ok(cell.walls.s === south.walls.n, 'south/north wall symmetry');
      ok(openNeighbours(maze, cell).length >= 1, 'no isolated cell');
    }

    // Pickups never sit on start/exit and are all reachable.
    const occupied = new Set();
    for (const pickup of [...maze.gems, ...maze.flasks]) {
      const key = `${pickup.x},${pickup.y}`;
      ok(!occupied.has(key), 'pickups do not overlap');
      occupied.add(key);
      ok(!(pickup.x === maze.start.x && pickup.y === maze.start.y), 'pickup not on start');
      ok(!(pickup.x === maze.exit.x && pickup.y === maze.exit.y), 'pickup not on exit');
      ok(findPath(maze, maze.start, pickup) !== null, 'pickup reachable');
    }

    // Same seed, same maze — byte for byte.
    const again = generateMaze(level, seed);
    ok(JSON.stringify(again.cells) === JSON.stringify(maze.cells), 'deterministic walls');
    ok(JSON.stringify(again.gems) === JSON.stringify(maze.gems), 'deterministic gems');
  }
}

// Different seeds carve different mazes.
const a = generateMaze(2, 'emberwick');
const b = generateMaze(2, 'another-seed');
ok(JSON.stringify(a.cells) !== JSON.stringify(b.cells), 'seed changes the maze');

// findPath edge cases.
ok(findPath(a, a.start, a.start).length === 0, 'path to self is empty');

// RNG sanity: range, determinism, shuffle is a permutation.
const rng = makeRng('test');
for (let i = 0; i < 1000; i++) {
  const v = rng();
  ok(v >= 0 && v < 1, 'rng in [0,1)');
}
ok(makeRng('x')() === makeRng('x')(), 'rng deterministic');
ok(hashSeed('a') !== hashSeed('b'), 'hashSeed separates seeds');
const shuffled = makeRng('s').shuffle([1, 2, 3, 4, 5]);
ok([...shuffled].sort().join() === '1,2,3,4,5', 'shuffle permutes');

console.log(`PASS ${checks} checks`);
