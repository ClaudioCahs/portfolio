// 2048 — DOM-grid sliding-tile game.
// Exports initTwenty48(root, onScore) → { restart, _newBest }.
//
// Layout: a 4x4 background of .cell-2048 inside `root` (.grid-2048),
// with .tile-2048 elements absolutely positioned in a sibling .tiles-2048
// overlay. Movement is animated via CSS `transform: translate()` transitions;
// merge results are spawned as a new tile element after the slide so the
// "pop" reads naturally on top of the merged cell.

const SIZE   = 4;
const CELL   = 76;     // px
const GAP    = 10;     // px
const SLIDE_MS = 120;
const SWIPE_THRESHOLD = 30;

// Tile colour ramp. 2/4 are warm cream like the page bg; the curve heats up
// through the design coral (--color-accent2 = #f97316) and cools into the
// design indigo (--color-accent = #4f46e5) at 1024+. Anything past 2048
// keeps the deep-indigo treatment.
const TILE_COLORS = {
  2:    { bg: '#eee4da', fg: '#1a1917' },
  4:    { bg: '#ede0c8', fg: '#1a1917' },
  8:    { bg: '#f3b279', fg: '#ffffff' },
  16:   { bg: '#f59563', fg: '#ffffff' },
  32:   { bg: '#f67c5f', fg: '#ffffff' },
  64:   { bg: '#f97316', fg: '#ffffff' },
  128:  { bg: '#edcf72', fg: '#ffffff' },
  256:  { bg: '#edcc61', fg: '#ffffff' },
  512:  { bg: '#edc850', fg: '#ffffff' },
  1024: { bg: '#6366f1', fg: '#ffffff' },
  2048: { bg: '#4f46e5', fg: '#ffffff' },
};
function colorFor(v) {
  return TILE_COLORS[v] ?? { bg: '#3730a3', fg: '#ffffff' };
}

function posPx(r, c) {
  return [GAP + c * (CELL + GAP), GAP + r * (CELL + GAP)];
}

class Twenty48 {
  constructor(root) {
    this.root      = root;
    this.cells     = [];
    this.nextId    = 1;
    this.tileEls   = new Map();
    this.score     = 0;
    this.gameOver  = false;
    this.onScore   = null;
    this._newBest  = false;
    this._token    = 0;       // generation token to cancel stale timeouts
    this._pendingFlush = null;

    this._buildBoard();
    this._bindInput();
    this.reset();
  }

  // ---------- DOM scaffolding ----------

  _buildBoard() {
    // Background cells (4x4, laid out by CSS grid).
    for (let i = 0; i < SIZE * SIZE; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell-2048';
      this.root.appendChild(cell);
    }
    // Tiles overlay — absolutely positioned children.
    this.tilesEl = document.createElement('div');
    this.tilesEl.className = 'tiles-2048';
    this.root.appendChild(this.tilesEl);

    // Game-over overlay.
    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'overlay-2048';
    this.overlayEl.innerHTML = `
      <div class="overlay-2048-card">
        <div class="overlay-2048-title">Game over</div>
        <div class="overlay-2048-detail" data-overlay-detail></div>
        <div class="overlay-2048-sub">press R or click to restart</div>
      </div>`;
    this.root.appendChild(this.overlayEl);
  }

  _bindInput() {
    this.root.addEventListener('keydown', (e) => {
      const k = e.key;
      let dir = null;
      if      (k === 'ArrowUp'    || k === 'w' || k === 'W') dir = 'up';
      else if (k === 'ArrowDown'  || k === 's' || k === 'S') dir = 'down';
      else if (k === 'ArrowLeft'  || k === 'a' || k === 'A') dir = 'left';
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') dir = 'right';
      else if ((k === 'r' || k === 'R' || k === 'Enter') && this.gameOver) {
        e.preventDefault();
        this.restart();
        return;
      }
      if (dir) {
        e.preventDefault();
        this.move(dir);
      }
    });

    this.root.addEventListener('click', () => {
      this.root.focus();
      if (this.gameOver) this.restart();
    });

    // Touch swipe — captures start, reads delta on end.
    let tx = 0, ty = 0;
    this.root.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      tx = t.clientX;
      ty = t.clientY;
    }, { passive: true });

    this.root.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0];
      const dx = t.clientX - tx;
      const dy = t.clientY - ty;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (Math.max(ax, ay) < SWIPE_THRESHOLD) return;
      if (this.gameOver) { this.restart(); return; }
      if (ax > ay) this.move(dx > 0 ? 'right' : 'left');
      else         this.move(dy > 0 ? 'down'  : 'up');
    }, { passive: true });
  }

  // ---------- public API ----------

  restart() { this.reset(); }

  reset() {
    this._token++;
    this._pendingFlush = null;
    this.tileEls.forEach((el) => el.remove());
    this.tileEls.clear();
    this.cells = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
    this.score = 0;
    this.gameOver = false;
    this._newBest = false;
    this.overlayEl.classList.remove('overlay-2048-visible');
    this._addRandomTile();
    this._addRandomTile();
    if (this.onScore) this.onScore(0);
  }

  // ---------- core game logic ----------

  _addRandomTile() {
    const empty = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (!this.cells[r][c]) empty.push([r, c]);
      }
    }
    if (!empty.length) return;
    const [r, c] = empty[Math.floor(Math.random() * empty.length)];
    const value = Math.random() < 0.9 ? 2 : 4;
    const id = this.nextId++;
    this.cells[r][c] = { id, value };
    this._createTileEl(id, value, r, c, true);
  }

  _buildLines(dir) {
    // Returns SIZE arrays of [r,c]. The 0th entry of each line is the
    // "destination edge" (where tiles slide toward); subsequent entries
    // walk away from that edge.
    const lines = [];
    if (dir === 'left') {
      for (let r = 0; r < SIZE; r++) {
        const line = [];
        for (let c = 0; c < SIZE; c++) line.push([r, c]);
        lines.push(line);
      }
    } else if (dir === 'right') {
      for (let r = 0; r < SIZE; r++) {
        const line = [];
        for (let c = SIZE - 1; c >= 0; c--) line.push([r, c]);
        lines.push(line);
      }
    } else if (dir === 'up') {
      for (let c = 0; c < SIZE; c++) {
        const line = [];
        for (let r = 0; r < SIZE; r++) line.push([r, c]);
        lines.push(line);
      }
    } else {
      for (let c = 0; c < SIZE; c++) {
        const line = [];
        for (let r = SIZE - 1; r >= 0; r--) line.push([r, c]);
        lines.push(line);
      }
    }
    return lines;
  }

  move(dir) {
    if (this.gameOver) return;

    // Flush any animation that hasn't completed — keeps state consistent
    // on rapid arrow-key inputs.
    if (this._pendingFlush) {
      const f = this._pendingFlush;
      this._pendingFlush = null;
      f();
    }

    const lines = this._buildLines(dir);
    const newCells = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
    const slides = [];   // {id, toR, toC}
    const merges = [];   // {oldIds:[id1,id2], toR, toC, newValue, newId}
    let moved = false;
    let scoreGain = 0;

    for (const line of lines) {
      const lineTiles = [];
      for (const [r, c] of line) {
        const t = this.cells[r][c];
        if (t) lineTiles.push({ ...t, fromR: r, fromC: c });
      }

      let writeIdx = 0;
      let i = 0;
      while (i < lineTiles.length) {
        const tile = lineTiles[i];
        const next = lineTiles[i + 1];
        const [destR, destC] = line[writeIdx];

        if (next && next.value === tile.value) {
          // Merge: both old tiles slide to dest; a new tile is created there.
          const newValue = tile.value * 2;
          scoreGain += newValue;
          const newId = this.nextId++;
          newCells[destR][destC] = { id: newId, value: newValue };
          merges.push({
            oldIds: [tile.id, next.id],
            toR: destR, toC: destC,
            newValue, newId,
          });
          moved = true;
          i += 2;
        } else {
          newCells[destR][destC] = { id: tile.id, value: tile.value };
          slides.push({ id: tile.id, toR: destR, toC: destC });
          if (tile.fromR !== destR || tile.fromC !== destC) moved = true;
          i += 1;
        }
        writeIdx += 1;
      }
    }

    if (!moved) return;

    this.cells = newCells;

    // Kick off slide animations: every existing tile (sliding or about to
    // be eaten by a merge) gets its transform updated to its destination.
    for (const s of slides) this._slideTileEl(s.id, s.toR, s.toC);
    for (const m of merges) {
      for (const oldId of m.oldIds) this._slideTileEl(oldId, m.toR, m.toC);
    }

    // Update score immediately so the chip pops in sync with the slide.
    this.score += scoreGain;
    if (this.onScore) this.onScore(this.score);

    const myToken = this._token;
    const flush = () => {
      if (myToken !== this._token) return;
      // Drop merge-eaten tiles, spawn merge results, drop a new random tile.
      for (const m of merges) {
        for (const oldId of m.oldIds) {
          const el = this.tileEls.get(oldId);
          if (el) {
            this.tileEls.delete(oldId);
            el.remove();
          }
        }
        this._createTileEl(m.newId, m.newValue, m.toR, m.toC, false, true);
      }
      this._addRandomTile();

      if (this._isGameOver()) {
        this.gameOver = true;
        const detailEl = this.overlayEl.querySelector('[data-overlay-detail]');
        if (detailEl) {
          detailEl.textContent =
            `score ${this.score}` + (this._newBest ? '  🎉 new best!' : '');
        }
        this.overlayEl.classList.add('overlay-2048-visible');
      }
    };

    this._pendingFlush = flush;
    setTimeout(() => {
      if (this._pendingFlush === flush) {
        this._pendingFlush = null;
        flush();
      }
    }, SLIDE_MS);
  }

  _isGameOver() {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (!this.cells[r][c]) return false;
        const v = this.cells[r][c].value;
        if (r + 1 < SIZE && this.cells[r + 1][c] && this.cells[r + 1][c].value === v) return false;
        if (c + 1 < SIZE && this.cells[r][c + 1] && this.cells[r][c + 1].value === v) return false;
      }
    }
    return true;
  }

  // ---------- DOM tile primitives ----------

  _createTileEl(id, value, r, c, isNew, isMerged) {
    const el = document.createElement('div');
    el.className = 'tile-2048';
    const [x, y] = posPx(r, c);
    el.style.transform = `translate(${x}px, ${y}px)`;

    const inner = document.createElement('div');
    inner.className = 'tile-2048-inner';
    this._setTileVisual(inner, value);
    if (isNew)    inner.classList.add('tile-2048-new');
    if (isMerged) inner.classList.add('tile-2048-merged');
    el.appendChild(inner);

    this.tilesEl.appendChild(el);
    this.tileEls.set(id, el);
  }

  _setTileVisual(inner, value) {
    inner.dataset.value = String(value);
    inner.textContent = String(value);
    const colors = colorFor(value);
    inner.style.background = colors.bg;
    inner.style.color = colors.fg;
  }

  _slideTileEl(id, r, c) {
    const el = this.tileEls.get(id);
    if (!el) return;
    const [x, y] = posPx(r, c);
    el.style.transform = `translate(${x}px, ${y}px)`;
  }
}

export function initTwenty48(root, onScore) {
  const game = new Twenty48(root);
  game._newBest = false;
  game.onScore = (score) => { if (onScore) onScore(score); };
  return game;
}
