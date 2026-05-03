// Snake — canvas-based grid game.
// Exports initSnake(canvas, onScore) → { restart, stop, isOver }.

const TILE = 24;
const COLS = 20;
const ROWS = 20;
const TICK_MS = 150;

// Design colours — kept in sync with global.css tokens via constants
// so the canvas can use them without CSS variable access.
const C_HEAD    = '#4338ca'; // slightly darker indigo for head
const C_BODY    = '#4f46e5'; // indigo body
const C_FOOD    = '#f97316'; // coral/orange
const C_BG      = '#f6f4ef'; // warm white, slightly warmer than page bg
const C_DOT     = 'rgba(0,0,0,0.06)';
const C_BORDER  = 'rgba(0,0,0,0.08)';

// Overlay card colours
const C_BACKDROP = 'rgba(15,18,25,0.55)';
const C_CARD     = '#1a1917';

// Game-over sticker timeline (ms). Three phases run back-to-back:
//   pop-in → laugh wobble → zoom-out + fade → sticker is gone, score visible.
const STICKER_POP_IN_MS = 500;
const STICKER_LAUGH_MS  = 2000;
const STICKER_ZOOM_MS   = 800;
const STICKER_TOTAL_MS  = STICKER_POP_IN_MS + STICKER_LAUGH_MS + STICKER_ZOOM_MS;

class SnakeGame {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.canvas.width = COLS * TILE;
    this.canvas.height = ROWS * TILE;
    this.onScore = null;
    this.intervalId = null;
    this._rafId = null;

    // Preload the game-over sticker. We don't await it — if it isn't
    // ready when game-over fires we just skip drawing it that run.
    this._stickerImg = new Image();
    this._stickerImg.src = '/snake-laugh.png';

    this.reset();
    this._bindInput();
  }

  reset() {
    this.snake = [
      { x: 10, y: 10 },
      { x: 9,  y: 10 },
      { x: 8,  y: 10 },
    ];
    this.dir      = { x: 1, y: 0 };
    this.nextDir  = { x: 1, y: 0 };
    this.food     = this._placeFood();
    this.score    = 0;
    this.gameOver = false;
    this._gameOverAt = 0;
    this.paused   = true;
    this.started  = false;
  }

  start() {
    if (this.intervalId) clearInterval(this.intervalId);
    this.paused  = false;
    this.started = true;
    this.intervalId = setInterval(() => this._tick(), TICK_MS);
    this._animFrame();
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    // cancel any pending animation frame
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  pause() {
    this.paused = true;
    this._draw();
  }

  togglePause() {
    if (this.gameOver) return;
    if (!this.started) { this.start(); return; }
    if (this.paused) this.start();
    else this.pause();
  }

  restart() {
    this.stop();
    this.reset();
    if (this.onScore) this.onScore(0);
    this.start();
  }

  isOver() {
    return this.gameOver;
  }

  // ---------- internal helpers ----------

  _placeFood() {
    while (true) {
      const f = {
        x: Math.floor(Math.random() * COLS),
        y: Math.floor(Math.random() * ROWS),
      };
      if (!this.snake.some((s) => s.x === f.x && s.y === f.y)) return f;
    }
  }

  _bindInput() {
    this.canvas.addEventListener('keydown', (e) => {
      const k = e.key;
      const d = this.dir;
      let handled = true;

      if ((k === 'ArrowUp'    || k === 'w' || k === 'W') && d.y === 0)
        this.nextDir = { x: 0, y: -1 };
      else if ((k === 'ArrowDown'  || k === 's' || k === 'S') && d.y === 0)
        this.nextDir = { x: 0, y: 1 };
      else if ((k === 'ArrowLeft'  || k === 'a' || k === 'A') && d.x === 0)
        this.nextDir = { x: -1, y: 0 };
      else if ((k === 'ArrowRight' || k === 'd' || k === 'D') && d.x === 0)
        this.nextDir = { x: 1, y: 0 };
      else if (k === ' ') this.togglePause();
      else if ((k === 'Enter' || k === 'r' || k === 'R') && this.gameOver)
        this.restart();
      else handled = false;

      if (handled) e.preventDefault();

      // Auto-start on first directional key press.
      if (
        !this.started &&
        !this.gameOver &&
        (k.startsWith('Arrow') ||
          ['w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(k))
      ) {
        this.start();
      }
    });

    this.canvas.addEventListener('click', () => {
      this.canvas.focus();
      if (this.gameOver) this.restart();
      else if (!this.started) this.start();
    });
  }

  _tick() {
    if (this.paused || this.gameOver) return;

    this.dir = this.nextDir;
    const head = {
      x: this.snake[0].x + this.dir.x,
      y: this.snake[0].y + this.dir.y,
    };

    const hitWall =
      head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS;
    const hitSelf = this.snake.some((s) => s.x === head.x && s.y === head.y);

    if (hitWall || hitSelf) {
      this.gameOver = true;
      this._gameOverAt = performance.now();
      // Clear the tick interval but leave the rAF loop running so the
      // sticker pop-in can animate; the loop self-cancels on completion.
      if (this.intervalId) {
        clearInterval(this.intervalId);
        this.intervalId = null;
      }
      return;
    }

    this.snake.unshift(head);

    if (head.x === this.food.x && head.y === this.food.y) {
      this.score++;
      if (this.onScore) this.onScore(this.score);
      this.food = this._placeFood();
    } else {
      this.snake.pop();
    }
    // _animFrame loop handles the visual redraw
  }

  // rAF loop — keeps food pulse animated even when paused
  _animFrame() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    // Runs continuously through play AND the full game-over sticker timeline,
    // then self-cancels so we don't burn CPU once the sticker has zoomed out.
    const loop = () => {
      this._draw();
      const animDone =
        this.gameOver &&
        performance.now() - this._gameOverAt >= STICKER_TOTAL_MS;
      if (animDone) {
        this._rafId = null;
      } else {
        this._rafId = requestAnimationFrame(loop);
      }
    };
    this._rafId = requestAnimationFrame(loop);
  }

  _draw() {
    const ctx = this.ctx;
    const W   = this.canvas.width;
    const H   = this.canvas.height;
    const now = performance.now();

    // ---- background ----
    ctx.fillStyle = C_BG;
    ctx.fillRect(0, 0, W, H);

    // ---- dot grid (replace harsh lines with subtle dots at intersections) ----
    ctx.fillStyle = C_DOT;
    for (let col = 1; col < COLS; col++) {
      for (let row = 1; row < ROWS; row++) {
        ctx.beginPath();
        ctx.arc(col * TILE, row * TILE, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ---- food with pulse + glow ----
    const pulseR = TILE / 2 - 3 + Math.sin(now / 300) * 1.5;
    const fx = this.food.x * TILE + TILE / 2;
    const fy = this.food.y * TILE + TILE / 2;

    ctx.save();
    ctx.shadowBlur  = 10;
    ctx.shadowColor = C_FOOD;
    ctx.fillStyle   = C_FOOD;
    ctx.beginPath();
    ctx.arc(fx, fy, pulseR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ---- snake ----
    const r = 5; // corner radius for body segments

    this.snake.forEach((seg, i) => {
      const x = seg.x * TILE + 1;
      const y = seg.y * TILE + 1;
      const sz = TILE - 2;

      if (i === 0) {
        // HEAD — darker indigo
        ctx.fillStyle = C_HEAD;
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(x, y, sz, sz, r + 1);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, sz, sz);
        }

        // inner highlight strip
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(x + 2, y + 2, sz - 4, Math.floor(sz * 0.38), r);
          ctx.fill();
        } else {
          ctx.fillRect(x + 2, y + 2, sz - 4, Math.floor(sz * 0.38));
        }

        // eye dots — offset toward direction of travel
        const d = this.dir;
        // eye positions depend on travel direction
        const eyeOffset = 6; // pixels from centre
        let e1, e2;
        if (d.x === 1) {        // moving right
          e1 = { ex: x + sz - 6, ey: y + 6 };
          e2 = { ex: x + sz - 6, ey: y + sz - 6 };
        } else if (d.x === -1) { // moving left
          e1 = { ex: x + 6, ey: y + 6 };
          e2 = { ex: x + 6, ey: y + sz - 6 };
        } else if (d.y === -1) { // moving up
          e1 = { ex: x + 6,      ey: y + 6 };
          e2 = { ex: x + sz - 6, ey: y + 6 };
        } else {                  // moving down
          e1 = { ex: x + 6,      ey: y + sz - 6 };
          e2 = { ex: x + sz - 6, ey: y + sz - 6 };
        }

        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(e1.ex, e1.ey, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(e2.ex, e2.ey, 2.5, 0, Math.PI * 2); ctx.fill();

      } else {
        // BODY segment
        ctx.fillStyle = C_BODY;
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(x, y, sz, sz, r);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, sz, sz);
        }

        // inner highlight
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(x + 2, y + 2, sz - 4, Math.floor(sz * 0.35), r - 1);
          ctx.fill();
        } else {
          ctx.fillRect(x + 2, y + 2, sz - 4, Math.floor(sz * 0.35));
        }
      }
    });

    // ---- inner border ring around playing field ----
    ctx.strokeStyle = C_BORDER;
    ctx.lineWidth   = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

    // ---- overlays ----
    if (this.gameOver) {
      this._overlay('Game over', `score ${this.score}`, 'press R or click to restart', true);
    } else if (!this.started) {
      this._overlay('Snake', null, 'click or press a key to play', false);
    } else if (this.paused) {
      this._overlay('Paused', null, 'press space to resume', false);
    }

    // ---- game-over sticker (drawn on top of the overlay card) ----
    // Three-phase timeline driven by elapsed-since-gameOver:
    //   pop-in (squash + grow, centered) → laugh wobble (side-to-side tilt)
    //   → zoom-out + fade (balloons past the canvas, fades to reveal score).
    const sticker = this._stickerImg;
    const elapsed = now - this._gameOverAt;
    if (
      this.gameOver &&
      this._gameOverAt > 0 &&
      sticker.complete &&
      sticker.naturalWidth > 0 &&
      elapsed < STICKER_TOTAL_MS
    ) {
      const FINAL_TILT_DEG = -6;
      const LAUGH_AMP_DEG  = 7;
      const LAUGH_FREQ_HZ  = 1.6;

      const popInEnd = STICKER_POP_IN_MS;
      const laughEnd = popInEnd + STICKER_LAUGH_MS;

      let sx, sy, rotDeg;
      let opacity     = 1;
      let useShadow   = true;

      if (elapsed < popInEnd) {
        // ---- Phase 1: pop-in ----
        const t = elapsed / popInEnd;

        // easeOutBack envelope — 0 → ~1.1 → 1.0.
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const tb = t - 1;
        const baseScale = 1 + c3 * tb * tb * tb + c1 * tb * tb;

        // Squash-and-stretch: peak compression at t=0.4, damped cosine after.
        const SQ_AMP = 0.22;
        let squash;
        if (t <= 0.4) {
          squash = SQ_AMP * (t / 0.4);
        } else {
          const k = (t - 0.4) / 0.6;
          squash = SQ_AMP * Math.cos(k * Math.PI * 1.6) * Math.exp(-k * 1.8);
        }
        sx = baseScale * (1 + squash);
        sy = baseScale * (1 - squash);

        // Two-segment wiggle -8° → +4° → 0°, shifted by FINAL_TILT_DEG.
        const easeCubic = (k) => 1 - Math.pow(1 - k, 3);
        let wiggleDeg;
        if (t < 0.5) {
          wiggleDeg = -8 + 12 * easeCubic(t / 0.5);
        } else {
          wiggleDeg = 4 - 4 * easeCubic((t - 0.5) / 0.5);
        }
        rotDeg = wiggleDeg + FINAL_TILT_DEG;

      } else if (elapsed < laughEnd) {
        // ---- Phase 2: laugh wobble ----
        sx = 1;
        sy = 1;
        const laughT = (elapsed - popInEnd) / 1000;
        const laughDeg = LAUGH_AMP_DEG * Math.sin(laughT * LAUGH_FREQ_HZ * 2 * Math.PI);
        rotDeg = FINAL_TILT_DEG + laughDeg;

      } else {
        // ---- Phase 3: zoom-out + fade ----
        const zoomT = (elapsed - laughEnd) / STICKER_ZOOM_MS; // 0..1
        const zoomEase = zoomT * zoomT;                       // ease-in
        const ZOOM_END_SCALE = 4.5;                           // bigger than canvas
        const baseScale = 1 + (ZOOM_END_SCALE - 1) * zoomEase;
        sx = baseScale;
        sy = baseScale;

        // Keep laughing on the way out.
        const laughT = (elapsed - popInEnd) / 1000;
        const laughDeg = LAUGH_AMP_DEG * Math.sin(laughT * LAUGH_FREQ_HZ * 2 * Math.PI);
        rotDeg = FINAL_TILT_DEG + laughDeg;

        // Fade out over the last ~35% of the zoom so the disappear is smooth.
        const FADE_START = 0.65;
        if (zoomT > FADE_START) {
          opacity = 1 - (zoomT - FADE_START) / (1 - FADE_START);
        }

        // Skip the shadow during zoom — at 4.5× scale the shadow looks goofy.
        useShadow = false;
      }

      const sw = W * 0.5;
      const sh = sw * (sticker.naturalHeight / sticker.naturalWidth);

      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.translate(W / 2, H / 2);
      ctx.rotate((rotDeg * Math.PI) / 180);
      ctx.scale(sx, sy);
      if (useShadow) {
        // Shadow offset rides the transform, so it tightens during squash
        // (impact) and lengthens on the stretch rebound — sells the slap.
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 8;
      }
      ctx.drawImage(sticker, -sw / 2, -sh / 2, sw, sh);
      ctx.restore();
    }
  }

  // isNewBest is provided from outside via _newBest flag set by onScore handler
  _overlay(title, detail, subtitle, isGameOver) {
    const ctx = this.ctx;
    const W   = this.canvas.width;
    const H   = this.canvas.height;

    // translucent full-canvas backdrop
    ctx.fillStyle = C_BACKDROP;
    ctx.fillRect(0, 0, W, H);

    // card dimensions
    const cardW  = Math.round(W * 0.78);
    const padV   = 20;
    const padH   = 28;
    const lineH  = 32;
    // height: title line + optional detail + subtitle + vertical padding
    const lines  = detail ? 3 : 2;
    const cardH  = lines * lineH + padV * 2;
    const cardX  = (W - cardW) / 2;
    const cardY  = (H - cardH) / 2;
    const cardR  = 16;

    // card background
    ctx.fillStyle = C_CARD;
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, cardR);
      ctx.fill();
    } else {
      ctx.fillRect(cardX, cardY, cardW, cardH);
    }

    // title
    ctx.fillStyle  = '#ffffff';
    ctx.textAlign  = 'center';
    ctx.font       = '700 24px Inter, system-ui, sans-serif';
    const titleY   = detail
      ? cardY + padV + lineH * 0.85
      : cardY + cardH / 2 - lineH * 0.3;
    ctx.fillText(title, W / 2, titleY);

    if (detail) {
      // score line — slightly muted
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font      = '500 15px Inter, system-ui, sans-serif';
      ctx.fillText(detail, W / 2, titleY + lineH);

      // subtitle
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font      = '400 13px Inter, system-ui, sans-serif';
      // append new-best if flag set
      const sub = this._newBest
        ? subtitle + '  🎉 new best!'
        : subtitle;
      ctx.fillText(sub, W / 2, titleY + lineH * 2);
    } else {
      // no detail line — just subtitle below title
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font      = '400 13px Inter, system-ui, sans-serif';
      ctx.fillText(subtitle, W / 2, titleY + lineH);
    }
  }
}

export function initSnake(canvas, onScore) {
  const game    = new SnakeGame(canvas);
  // _newBest is a flag the component sets via extended callback
  game._newBest = false;

  game.onScore = (score) => {
    if (onScore) onScore(score);
  };

  game._draw();
  return game;
}
