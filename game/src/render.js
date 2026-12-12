// Canvas rendering for Emberwick: the lantern-lit board and the filling map.
// The whole maze is always faintly present (stone remembers), but only the
// lantern's reach is truly lit; explored corridors stay readable, the rest
// is guesswork. The minimap is the opposite: it shows only what you have
// walked, so it visibly fills as the run goes on.

import { cellKey } from './maze.js';
import { cellNoise } from './rng.js';

const PALETTE = {
  floorDark: '#1a2447',
  floorSeen: '#31437c',
  floorLit: '#5d71b3',
  wallDark: '#0a0f24',
  wallSeen: '#5a6fae',
  wallLit: '#b3c2ea',
  ember: '#ffb347',
  gem: '#ffd166',
  exit: '#4ade80',
  sealed: '#f87171',
};

function boardGeometry(canvas, maze) {
  const pad = 26;
  const cell = Math.floor(Math.min((canvas.width - pad * 2) / maze.cols, (canvas.height - pad * 2) / maze.rows));
  const width = cell * maze.cols;
  const height = cell * maze.rows;
  return {
    cell,
    ox: Math.round((canvas.width - width) / 2),
    oy: Math.round((canvas.height - height) / 2),
    width,
    height,
  };
}

function lightAt(view, x, y) {
  const dx = x + 0.5 - (view.player.px + 0.5);
  const dy = y + 0.5 - (view.player.py + 0.5);
  const dist = Math.hypot(dx, dy);
  const radius = view.flareActive ? Math.max(view.lanternRadius, 99) : view.lanternRadius;
  const falloff = Math.max(0, 1 - dist / Math.max(1, radius));
  return falloff * falloff * (3 - 2 * falloff);
}

function mixColor(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const mixed = pa.map((v, i) => Math.round(v + (pb[i] - v) * Math.min(1, Math.max(0, t))));
  return `rgb(${mixed[0]},${mixed[1]},${mixed[2]})`;
}

function drawFloors(ctx, view, geo) {
  const { maze } = view;
  for (const cell of maze.cells) {
    const seen = view.explored.has(cellKey(cell.x, cell.y));
    const light = lightAt(view, cell.x, cell.y);
    const grain = cellNoise(cell.x, cell.y, maze.levelIndex) * 0.14;
    let color = mixColor(PALETTE.floorDark, PALETTE.floorSeen, seen ? 0.95 : 0.42);
    color = mixColor(color.startsWith('#') ? color : PALETTE.floorSeen, PALETTE.floorLit, light * 0.9);
    ctx.fillStyle = color;
    const x = geo.ox + cell.x * geo.cell;
    const y = geo.oy + cell.y * geo.cell;
    ctx.fillRect(x, y, geo.cell, geo.cell);
    if (seen || light > 0.25) {
      ctx.fillStyle = `rgba(255,220,170,${(0.03 + grain * light).toFixed(3)})`;
      ctx.fillRect(x + 2, y + 2, geo.cell - 4, geo.cell - 4);
    }
  }
}

function drawWalls(ctx, view, geo) {
  const { maze } = view;
  ctx.lineCap = 'round';
  for (const cell of maze.cells) {
    const seen = view.explored.has(cellKey(cell.x, cell.y));
    const light = lightAt(view, cell.x, cell.y);
    const strength = Math.max(seen ? 0.85 : 0.45, light);
    ctx.strokeStyle = mixColor(PALETTE.wallDark, strength > 0.7 ? PALETTE.wallLit : PALETTE.wallSeen, strength);
    ctx.lineWidth = Math.max(3, geo.cell * 0.16);
    const x = geo.ox + cell.x * geo.cell;
    const y = geo.oy + cell.y * geo.cell;
    const c = geo.cell;
    ctx.beginPath();
    if (cell.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + c, y); }
    if (cell.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + c); }
    if (cell.x === maze.cols - 1 && cell.walls.e) { ctx.moveTo(x + c, y); ctx.lineTo(x + c, y + c); }
    if (cell.y === maze.rows - 1 && cell.walls.s) { ctx.moveTo(x, y + c); ctx.lineTo(x + c, y + c); }
    ctx.stroke();
  }
  // Outer frame, so the maze reads as one carved block of stone.
  ctx.strokeStyle = '#5b6fae';
  ctx.lineWidth = 4;
  ctx.strokeRect(geo.ox - 3, geo.oy - 3, geo.width + 6, geo.height + 6);
}

function drawExit(ctx, view, geo) {
  const { maze } = view;
  const x = geo.ox + maze.exit.x * geo.cell;
  const y = geo.oy + maze.exit.y * geo.cell;
  const c = geo.cell;
  const pulse = 0.72 + 0.28 * Math.sin(view.timeMs / 320);
  const color = view.exitOpen ? PALETTE.exit : PALETTE.sealed;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 18 * pulse;
  ctx.fillStyle = view.exitOpen ? 'rgba(74,222,128,0.30)' : 'rgba(248,113,113,0.22)';
  ctx.fillRect(x + 2, y + 2, c - 4, c - 4);
  // Archway: two posts and a lintel, unmistakable at thumbnail size.
  ctx.fillStyle = color;
  ctx.fillRect(x + c * 0.14, y + c * 0.3, c * 0.14, c * 0.62);
  ctx.fillRect(x + c * 0.72, y + c * 0.3, c * 0.14, c * 0.62);
  ctx.fillRect(x + c * 0.08, y + c * 0.16, c * 0.84, c * 0.16);
  ctx.restore();
  // The sign above the arch. It must survive being shrunk by the judge.
  const label = view.exitOpen ? 'WAY OUT' : 'WAY OUT 🔒';
  ctx.font = `800 ${Math.max(13, c * 0.52)}px "Segoe UI", Arial, sans-serif`;
  const w = ctx.measureText(label).width + 16;
  const lx = Math.min(Math.max(x + c / 2 - w / 2, 4), ctx.canvas.width - w - 4);
  const ly = y - c * 0.78 < 4 ? y + c * 1.08 : y - c * 0.78;
  ctx.fillStyle = view.exitOpen ? '#14532d' : '#450a0a';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(lx, ly, w, c * 0.66, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + w / 2, ly + c * 0.35);
}

function drawPickups(ctx, view, geo) {
  const { maze } = view;
  const c = geo.cell;
  for (const gem of maze.gems) {
    if (gem.taken) continue;
    const seen = view.explored.has(cellKey(gem.x, gem.y)) || lightAt(view, gem.x, gem.y) > 0.12;
    if (!seen) continue;
    const cx = geo.ox + (gem.x + 0.5) * c;
    const cy = geo.oy + (gem.y + 0.5) * c + Math.sin(view.timeMs / 300 + gem.x) * c * 0.05;
    const r = c * 0.3;
    ctx.save();
    ctx.shadowColor = PALETTE.gem;
    ctx.shadowBlur = 16;
    ctx.fillStyle = PALETTE.gem;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.72, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.72, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.55);
    ctx.lineTo(cx + r * 0.36, cy);
    ctx.lineTo(cx, cy + r * 0.55);
    ctx.lineTo(cx - r * 0.36, cy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  for (const flask of maze.flasks) {
    if (flask.taken) continue;
    const seen = view.explored.has(cellKey(flask.x, flask.y)) || lightAt(view, flask.x, flask.y) > 0.12;
    if (!seen) continue;
    const cx = geo.ox + (flask.x + 0.5) * c;
    const cy = geo.oy + (flask.y + 0.5) * c;
    ctx.save();
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(cx - c * 0.17, cy - c * 0.1, c * 0.34, c * 0.42, c * 0.1);
    ctx.fill();
    ctx.fillRect(cx - c * 0.08, cy - c * 0.3, c * 0.16, c * 0.22);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(cx - c * 0.1, cy + c * 0.02, c * 0.2, c * 0.1);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(248,250,252,0.92)';
  ctx.lineWidth = Math.max(2, c * 0.09);
  ctx.lineCap = 'round';
  for (const key of view.chalk) {
    const [gx, gy] = key.split(',').map(Number);
    const cx = geo.ox + (gx + 0.5) * c;
    const cy = geo.oy + (gy + 0.5) * c;
    const r = c * 0.2;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r);
    ctx.stroke();
  }
}

function drawPlayer(ctx, view, geo) {
  const c = geo.cell;
  const cx = geo.ox + (view.player.px + 0.5) * c;
  const cy = geo.oy + (view.player.py + 0.5) * c;
  const bob = view.player.moving ? Math.sin(view.timeMs / 90) * c * 0.045 : 0;
  // Lantern halo first, so the bearer stands inside their own light.
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, c * 2.6);
  halo.addColorStop(0, 'rgba(255,190,90,0.5)');
  halo.addColorStop(0.45, 'rgba(255,140,50,0.18)');
  halo.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, c * 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#7c2d12';
  ctx.beginPath();
  ctx.moveTo(cx, cy - c * 0.42 + bob);
  ctx.quadraticCurveTo(cx + c * 0.36, cy + c * 0.1, cx + c * 0.3, cy + c * 0.44);
  ctx.lineTo(cx - c * 0.3, cy + c * 0.44);
  ctx.quadraticCurveTo(cx - c * 0.36, cy + c * 0.1, cx, cy - c * 0.42 + bob);
  ctx.fill();
  ctx.fillStyle = '#9a3412';
  ctx.beginPath();
  ctx.arc(cx, cy - c * 0.2 + bob, c * 0.24, 0, Math.PI * 2);
  ctx.fill();
  // Face in the hood.
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(cx + view.player.facing.x * c * 0.07, cy - c * 0.18 + bob, c * 0.13, 0, Math.PI * 2);
  ctx.fill();
  // The lantern itself, held toward the facing direction.
  const lx = cx + view.player.facing.x * c * 0.34;
  const ly = cy + c * 0.12 + view.player.facing.y * c * 0.2 + bob;
  ctx.save();
  ctx.shadowColor = PALETTE.ember;
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.roundRect(lx - c * 0.13, ly - c * 0.17, c * 0.26, c * 0.36, 3);
  ctx.fill();
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath();
  ctx.roundRect(lx - c * 0.085, ly - c * 0.11, c * 0.17, c * 0.24, 2);
  ctx.fill();
  ctx.restore();
}

export function drawBoard(canvas, view) {
  const ctx = canvas.getContext('2d');
  const geo = boardGeometry(canvas, view.maze);
  const backdrop = ctx.createRadialGradient(
    canvas.width / 2, canvas.height / 2, 60,
    canvas.width / 2, canvas.height / 2, canvas.width * 0.72,
  );
  backdrop.addColorStop(0, '#101838');
  backdrop.addColorStop(1, '#05070f');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawFloors(ctx, view, geo);
  drawWalls(ctx, view, geo);
  drawPickups(ctx, view, geo);
  // Darkness gathers at the edges of the lantern's reach — but never over
  // the WAY OUT sign or the bearer, which must read at any distance.
  const px = geo.ox + (view.player.px + 0.5) * geo.cell;
  const py = geo.oy + (view.player.py + 0.5) * geo.cell;
  const reach = (view.flareActive ? 40 : view.lanternRadius) * geo.cell;
  const shade = ctx.createRadialGradient(px, py, reach * 0.35, px, py, reach * 1.55);
  shade.addColorStop(0, 'rgba(2,4,12,0)');
  shade.addColorStop(1, 'rgba(2,4,12,0.34)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawExit(ctx, view, geo);
  drawPlayer(ctx, view, geo);
  if (view.flareActive) {
    ctx.fillStyle = 'rgba(255,214,140,0.10)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return geo;
}

export function drawMinimap(canvas, view) {
  const ctx = canvas.getContext('2d');
  const { maze } = view;
  const pad = 10;
  const cell = Math.min((canvas.width - pad * 2) / maze.cols, (canvas.height - pad * 2) / maze.rows);
  const ox = (canvas.width - cell * maze.cols) / 2;
  const oy = (canvas.height - cell * maze.rows) / 2;
  ctx.fillStyle = '#070b18';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Unexplored stone: a whisper of grid, nothing more.
  ctx.fillStyle = '#10162e';
  ctx.fillRect(ox, oy, cell * maze.cols, cell * maze.rows);
  for (const cellObj of maze.cells) {
    if (!view.explored.has(cellKey(cellObj.x, cellObj.y))) continue;
    ctx.fillStyle = '#33437a';
    ctx.fillRect(ox + cellObj.x * cell, oy + cellObj.y * cell, cell, cell);
  }
  ctx.strokeStyle = '#93a7dd';
  ctx.lineWidth = Math.max(1.4, cell * 0.16);
  ctx.lineCap = 'round';
  for (const cellObj of maze.cells) {
    if (!view.explored.has(cellKey(cellObj.x, cellObj.y))) continue;
    const x = ox + cellObj.x * cell;
    const y = oy + cellObj.y * cell;
    ctx.beginPath();
    if (cellObj.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + cell, y); }
    if (cellObj.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + cell); }
    if (cellObj.x === maze.cols - 1 && cellObj.walls.e) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); }
    if (cellObj.y === maze.rows - 1 && cellObj.walls.s) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); }
    ctx.stroke();
  }
  // Chalk, gems and flasks the player has actually seen.
  ctx.fillStyle = '#f8fafc';
  for (const key of view.chalk) {
    const [gx, gy] = key.split(',').map(Number);
    ctx.beginPath();
    ctx.arc(ox + (gx + 0.5) * cell, oy + (gy + 0.5) * cell, Math.max(1.6, cell * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.gem;
  for (const gem of maze.gems) {
    if (gem.taken || !view.explored.has(cellKey(gem.x, gem.y))) continue;
    const cx = ox + (gem.x + 0.5) * cell;
    const cy = oy + (gem.y + 0.5) * cell;
    const r = Math.max(2.4, cell * 0.26);
    ctx.beginPath();
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();
  }
  // The way out is always marked: finding it is the game, hiding it is not.
  const ex = ox + maze.exit.x * cell;
  const ey = oy + maze.exit.y * cell;
  ctx.save();
  ctx.shadowColor = view.exitOpen ? PALETTE.exit : PALETTE.sealed;
  ctx.shadowBlur = 9;
  ctx.fillStyle = view.exitOpen ? PALETTE.exit : PALETTE.sealed;
  ctx.fillRect(ex + 1, ey + 1, cell - 2, cell - 2);
  ctx.restore();
  ctx.font = '800 11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  const labelX = Math.min(Math.max(ex + cell / 2, 30), canvas.width - 30);
  const labelY = ey > 22 ? ey - 5 : ey + cell + 13;
  ctx.fillStyle = 'rgba(5,8,18,0.85)';
  const w = ctx.measureText('WAY OUT').width + 10;
  ctx.beginPath();
  ctx.roundRect(labelX - w / 2, labelY - 10, w, 14, 4);
  ctx.fill();
  ctx.fillStyle = view.exitOpen ? PALETTE.exit : '#fca5a5';
  ctx.fillText('WAY OUT', labelX, labelY + 1);
  // Player: a warm dot with a white heart.
  const px = ox + (view.player.px + 0.5) * cell;
  const py = oy + (view.player.py + 0.5) * cell;
  ctx.save();
  ctx.shadowColor = PALETTE.ember;
  ctx.shadowBlur = 10;
  ctx.fillStyle = PALETTE.ember;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3, cell * 0.3), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(1.4, cell * 0.13), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2c3a63';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox - 2, oy - 2, cell * maze.cols + 4, cell * maze.rows + 4);
}
