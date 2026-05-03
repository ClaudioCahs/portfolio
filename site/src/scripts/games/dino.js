// Dino — canvas-based side-scrolling endless runner.
// Exports initDino(canvas, onScore) → { restart, stop, isOver }.

// Square canvas, sized to match the Snake board so the two games line up
// visually on the page. The play strip is the bottom ~80px; the rest is sky.
const CANVAS_W = 480;
const CANVAS_H = 480;

// Ground line position (y) — dino's feet rest on this when grounded.
const GROUND_Y = 400;

// Dino dimensions
const DINO_X        = 56;
const DINO_W        = 32;
const DINO_H        = 38;
const DINO_DUCK_W   = 50;
const DINO_DUCK_H   = 22;

// Physics
const GRAVITY      = 0.65;
const JUMP_V       = -11.5;
const FAST_FALL_K  = 1.6;     // gravity multiplier while ArrowDown held mid-air

// World motion. Tuned for the 480-wide canvas: narrower play field gives
// less reaction time per pixel of speed, so the curve is gentler than the
// original 600-wide tuning would imply.
const INITIAL_SPEED      = 4.0;   // px per ~16.67ms frame
const SPEED_GAIN_PER_SEC = 0.09;
const SPEED_MAX          = 9.5;

const SCORE_PER_PIXEL    = 0.1;   // distance / 10 → score (Chrome-dino-ish)

// Obstacle spawn pacing — gap is randomized within [min,max] but
// scales with current speed so the game stays fair as it accelerates.
const SPAWN_MIN_GAP_PX   = 220;
const SPAWN_MAX_GAP_PX   = 460;

// Design colours — kept in sync with global.css tokens via constants
// (matches snake.js for visual consistency across both games).
const C_DINO    = '#4f46e5'; // indigo body
const C_DINO_DK = '#4338ca'; // darker indigo for head/details
const C_CACTUS  = '#3a7c47'; // forest green — readable against indigo dino
const C_BIRD    = '#f97316'; // coral
const C_GROUND  = '#1a1917'; // dark line
const C_BG      = '#f6f4ef'; // warm white, same as snake
const C_DOT     = 'rgba(0,0,0,0.06)';
const C_BORDER  = 'rgba(0,0,0,0.08)';

// Overlay card colours — same as snake.js
const C_BACKDROP = 'rgba(15,18,25,0.55)';
const C_CARD     = '#1a1917';

// Game-over sticker timeline (ms). Three phases run back-to-back:
//   pop-in → laugh wobble → zoom-out + fade → sticker is gone, score visible.
// Constants and timeline ported verbatim from snake.js.
const STICKER_POP_IN_MS = 500;
const STICKER_LAUGH_MS  = 2000;
const STICKER_ZOOM_MS   = 800;
const STICKER_TOTAL_MS  = STICKER_POP_IN_MS + STICKER_LAUGH_MS + STICKER_ZOOM_MS;

class DinoGame {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.onScore = null;
    this._rafId = null;
    this._lastT = 0;

    // Preload the game-over sticker. Reuses snake-laugh.png until a
    // dino-specific asset exists in /public.
    this._stickerImg = new Image();
    this._stickerImg.src = '/snake-laugh.png';

    this.reset();
    this._bindInput();
  }

  reset() {
    this.dino = {
      x: DINO_X,
      y: GROUND_Y - DINO_H,
      vy: 0,
      onGround: true,
      ducking: false,
      legPhase: 0, // ticks up while running for leg-swap animation
    };
    this.obstacles = [];     // {x, y, w, h, type: 'cactus'|'bird', birdPhase}
    this.groundDots = this._initGroundDots();
    this.clouds     = this._initClouds();
    this.distance = 0;       // px scrolled
    this.score    = 0;       // floor(distance * SCORE_PER_PIXEL)
    this.speed    = INITIAL_SPEED;
    this.spawnGap = 200;     // distance until next spawn
    this.gameOver = false;
    this._gameOverAt = 0;
    this.paused   = true;
    this.started  = false;
  }

  start() {
    this.paused  = false;
    this.started = true;
    this._lastT  = 0;
    this._animFrame();
  }

  stop() {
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

  _initGroundDots() {
    // Fixed-density specks across the visible width, randomised per reset
    // so the ground texture doesn't look identical run-to-run.
    const dots = [];
    for (let x = 0; x < CANVAS_W; x += 14) {
      dots.push({
        x: x + Math.random() * 10,
        y: GROUND_Y + 6 + Math.random() * 14,
        r: 1 + Math.random() * 1.2,
      });
    }
    return dots;
  }

  _initClouds() {
    // A handful of low-saturation clouds scattered through the upper sky.
    // Parallax-scrolled at ~0.25× world speed so the foreground motion still
    // reads as the fastest layer.
    const clouds = [];
    for (let i = 0; i < 5; i++) {
      clouds.push({
        x: Math.random() * CANVAS_W,
        y: 40 + Math.random() * 220,
        scale: 0.7 + Math.random() * 0.6,
      });
    }
    return clouds;
  }

  _jump() {
    if (this.dino.onGround && !this.gameOver) {
      this.dino.vy = JUMP_V;
      this.dino.onGround = false;
    }
  }

  _bindInput() {
    this.canvas.addEventListener('keydown', (e) => {
      const k = e.key;
      let handled = true;

      const isJumpKey = (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W');
      const isDuckKey = (k === 'ArrowDown' || k === 's' || k === 'S');
      const isRestartKey = (k === 'Enter' || k === 'r' || k === 'R');

      if (isJumpKey) {
        if (!this.started && !this.gameOver) {
          this.start();
          this._jump();
        } else if (!this.gameOver && this.paused) {
          // first-press-after-pause resumes; second press will jump on next frame
          this.togglePause();
        } else if (!this.gameOver) {
          this._jump();
        }
        // gameOver + jump key: do nothing (R/Enter/click restarts)
      } else if (isDuckKey) {
        if (this.started && !this.gameOver && !this.paused) {
          this.dino.ducking = true;
          // fast-fall while airborne
          if (!this.dino.onGround && this.dino.vy < 0) this.dino.vy = 0;
        }
      } else if (isRestartKey && this.gameOver) {
        this.restart();
      } else {
        handled = false;
      }

      if (handled) e.preventDefault();
    });

    this.canvas.addEventListener('keyup', (e) => {
      const k = e.key;
      if (k === 'ArrowDown' || k === 's' || k === 'S') {
        this.dino.ducking = false;
      }
    });

    this.canvas.addEventListener('click', () => {
      this.canvas.focus();
      if (this.gameOver) {
        this.restart();
      } else if (!this.started) {
        this.start();
        this._jump();
      } else if (!this.paused) {
        this._jump();
      }
    });
  }

  _spawnObstacle() {
    // Roughly 65% cactus, 35% bird; bias toward cactus early-game (slow speed).
    const speedFactor = (this.speed - INITIAL_SPEED) / (SPEED_MAX - INITIAL_SPEED);
    const birdChance = 0.15 + 0.30 * Math.max(0, Math.min(1, speedFactor));
    const isBird = Math.random() < birdChance;

    if (isBird) {
      // Low-flying bird — sits in dino's standing-torso zone, must duck under.
      // y is bird body center-top.
      const BIRD_W = 30;
      const BIRD_H = 18;
      // Hovering altitude that hits the standing dino's chest but clears the duck.
      const yTop = GROUND_Y - DINO_H - 2;
      this.obstacles.push({
        type: 'bird',
        x: CANVAS_W + 4,
        y: yTop,
        w: BIRD_W,
        h: BIRD_H,
        birdPhase: 0,
      });
    } else {
      // Cactus — variable height. Tall variants kill ducked dino too.
      const variant = Math.random();
      let w, h;
      if (variant < 0.55) {
        // short single
        w = 14; h = 28;
      } else if (variant < 0.85) {
        // tall single
        w = 16; h = 38;
      } else {
        // cluster (wide)
        w = 28; h = 30;
      }
      this.obstacles.push({
        type: 'cactus',
        x: CANVAS_W + 4,
        y: GROUND_Y - h,
        w,
        h,
      });
    }
  }

  _tick(dt) {
    if (this.paused || this.gameOver) return;

    // dt is ms; convert to frame-units (60fps reference).
    const fdt = dt / 16.6667;

    // ---- speed ramp ----
    this.speed = Math.min(
      SPEED_MAX,
      this.speed + SPEED_GAIN_PER_SEC * (dt / 1000)
    );
    const dx = this.speed * fdt;

    // ---- distance + score ----
    this.distance += dx;
    const newScore = Math.floor(this.distance * SCORE_PER_PIXEL);
    if (newScore !== this.score) {
      this.score = newScore;
      if (this.onScore) this.onScore(this.score);
    }

    // ---- dino physics ----
    const d = this.dino;
    const gMul = (!d.onGround && d.ducking) ? FAST_FALL_K : 1;
    d.vy += GRAVITY * gMul * fdt;
    d.y  += d.vy * fdt;

    const standingFootY = d.ducking ? GROUND_Y - DINO_DUCK_H : GROUND_Y - DINO_H;
    if (d.y >= standingFootY) {
      d.y = standingFootY;
      d.vy = 0;
      d.onGround = true;
    }
    if (d.onGround) {
      // run animation phase only when grounded
      d.legPhase += fdt;
    }

    // ---- obstacles ----
    for (const o of this.obstacles) {
      o.x -= dx;
      if (o.type === 'bird') o.birdPhase = (o.birdPhase ?? 0) + fdt;
    }
    // drop off-screen
    this.obstacles = this.obstacles.filter((o) => o.x + o.w > -8);

    // ---- spawn ----
    this.spawnGap -= dx;
    if (this.spawnGap <= 0) {
      this._spawnObstacle();
      // Speed-aware gap: fewer pixels at high speed equals less reaction
      // time, so widen the random window proportionally.
      const speedScale = this.speed / INITIAL_SPEED;
      const min = SPAWN_MIN_GAP_PX * (0.7 + 0.3 * speedScale);
      const max = SPAWN_MAX_GAP_PX * (0.8 + 0.4 * speedScale);
      this.spawnGap = min + Math.random() * (max - min);
    }

    // ---- ground texture scroll ----
    for (const g of this.groundDots) {
      g.x -= dx;
      if (g.x < -2) {
        g.x = CANVAS_W + Math.random() * 12;
        g.y = GROUND_Y + 6 + Math.random() * 14;
      }
    }

    // ---- cloud parallax ----
    const cloudDx = dx * 0.25;
    for (const c of this.clouds) {
      c.x -= cloudDx;
      if (c.x < -60) {
        c.x = CANVAS_W + 20 + Math.random() * 80;
        c.y = 40 + Math.random() * 220;
        c.scale = 0.7 + Math.random() * 0.6;
      }
    }

    // ---- collision ----
    const dinoBox = this._dinoHitbox();
    for (const o of this.obstacles) {
      if (this._aabb(dinoBox, o)) {
        this.gameOver = true;
        this._gameOverAt = performance.now();
        // rAF loop self-cancels after STICKER_TOTAL_MS — same pattern as snake.
        return;
      }
    }
  }

  _dinoHitbox() {
    const d = this.dino;
    const w = d.ducking ? DINO_DUCK_W : DINO_W;
    const h = d.ducking ? DINO_DUCK_H : DINO_H;
    // shrink hitbox slightly (~3px) for fairer collisions
    return {
      x: d.x + 3,
      y: d.y + 3,
      w: w - 6,
      h: h - 6,
    };
  }

  _aabb(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  // rAF loop — drives both physics tick and draw, self-cancels after the
  // game-over sticker timeline finishes.
  _animFrame() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    const loop = (t) => {
      const dt = this._lastT === 0 ? 16.6667 : Math.min(50, t - this._lastT);
      this._lastT = t;

      this._tick(dt);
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

    // ---- clouds (drawn first so the ground line and obstacles sit on top) ----
    for (const c of this.clouds) this._drawCloud(c);

    // ---- ground line ----
    ctx.strokeStyle = C_GROUND;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y + 0.5);
    ctx.lineTo(W, GROUND_Y + 0.5);
    ctx.stroke();

    // ---- ground texture dots ----
    ctx.fillStyle = C_DOT;
    for (const g of this.groundDots) {
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- obstacles ----
    for (const o of this.obstacles) {
      if (o.type === 'cactus') {
        this._drawCactus(o);
      } else {
        this._drawBird(o);
      }
    }

    // ---- dino ----
    this._drawDino();

    // ---- inner border ring around playing field ----
    ctx.strokeStyle = C_BORDER;
    ctx.lineWidth   = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

    // ---- overlays ----
    if (this.gameOver) {
      this._overlay('Game over', `score ${this.score}`, 'press R or click to restart', true);
    } else if (!this.started) {
      this._overlay('Dino', null, 'click or press space to play', false);
    } else if (this.paused) {
      this._overlay('Paused', null, 'press space to resume', false);
    }

    // ---- game-over sticker (drawn on top of the overlay card) ----
    // Three-phase timeline driven by elapsed-since-gameOver:
    //   pop-in (squash + grow, centered) → laugh wobble (side-to-side tilt)
    //   → zoom-out + fade (balloons past the canvas, fades to reveal score).
    // Ported verbatim from snake.js — only the image source differs.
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

      // Same sizing as snake — canvas is now square, so this matches.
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

  _drawDino() {
    const ctx = this.ctx;
    const d = this.dino;
    const r = 4;

    if (d.ducking) {
      // ---- ducking pose: long flat body ----
      const x = d.x;
      const y = d.y;
      const w = DINO_DUCK_W;
      const h = DINO_DUCK_H;

      ctx.fillStyle = C_DINO;
      this._roundRect(x, y, w, h, r);

      // head bump (forward end)
      ctx.fillStyle = C_DINO_DK;
      this._roundRect(x + w - 18, y - 4, 18, h + 4, r);

      // eye (white)
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x + w - 6, y + 4, 2, 0, Math.PI * 2);
      ctx.fill();
      // pupil
      ctx.fillStyle = C_DINO_DK;
      ctx.beginPath();
      ctx.arc(x + w - 5, y + 4, 0.9, 0, Math.PI * 2);
      ctx.fill();

      // legs (small) — alternate
      ctx.fillStyle = C_DINO_DK;
      const legSwap = Math.floor(d.legPhase / 4) % 2 === 0;
      ctx.fillRect(x + 6,  y + h, 4, 4);
      if (legSwap) ctx.fillRect(x + 18, y + h, 4, 4);
      else         ctx.fillRect(x + 26, y + h, 4, 4);

    } else {
      // ---- standing pose ----
      const x = d.x;
      const y = d.y;
      const w = DINO_W;
      const h = DINO_H;

      // body
      ctx.fillStyle = C_DINO;
      this._roundRect(x, y + 10, w - 6, h - 14, r);

      // tail
      ctx.fillStyle = C_DINO;
      ctx.beginPath();
      ctx.moveTo(x, y + 14);
      ctx.lineTo(x - 6, y + 18);
      ctx.lineTo(x, y + 22);
      ctx.closePath();
      ctx.fill();

      // head — darker, sits above body
      ctx.fillStyle = C_DINO_DK;
      this._roundRect(x + 6, y, w - 4, 14, r);

      // eye
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x + w - 4, y + 5, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C_DINO_DK;
      ctx.beginPath();
      ctx.arc(x + w - 3.2, y + 5, 0.9, 0, Math.PI * 2);
      ctx.fill();

      // legs — alternate while running, both planted while airborne
      ctx.fillStyle = C_DINO_DK;
      if (d.onGround) {
        const legSwap = Math.floor(d.legPhase / 5) % 2 === 0;
        if (legSwap) {
          ctx.fillRect(x + 4,  y + h - 4, 6, 4); // front leg down
          ctx.fillRect(x + 14, y + h - 8, 6, 4); // back leg up
        } else {
          ctx.fillRect(x + 4,  y + h - 8, 6, 4); // front leg up
          ctx.fillRect(x + 14, y + h - 4, 6, 4); // back leg down
        }
      } else {
        // tucked legs in flight
        ctx.fillRect(x + 4,  y + h - 6, 6, 4);
        ctx.fillRect(x + 14, y + h - 6, 6, 4);
      }

      // little arm
      ctx.fillStyle = C_DINO_DK;
      ctx.fillRect(x + w - 10, y + 16, 4, 3);
    }
  }

  _drawCactus(o) {
    const ctx = this.ctx;
    const r = 3;
    ctx.fillStyle = C_CACTUS;

    // main trunk
    this._roundRect(o.x, o.y, o.w, o.h, r);

    // stylised arms — depend on width: wide cluster gets two arms
    if (o.w >= 26) {
      // cluster
      ctx.fillRect(o.x + 4,  o.y + 6, 4, 8);
      ctx.fillRect(o.x + 12, o.y + 2, 4, 10);
      ctx.fillRect(o.x + 20, o.y + 8, 4, 6);
    } else {
      // single — a small arm on each side
      const armY = o.y + Math.floor(o.h * 0.35);
      ctx.fillRect(o.x - 3, armY,     3, 6);
      ctx.fillRect(o.x + o.w, armY + 4, 3, 6);
    }

    // subtle highlight strip
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    this._roundRect(o.x + 2, o.y + 2, Math.max(1, o.w - 8), Math.floor(o.h * 0.4), r - 1);
  }

  _drawBird(o) {
    const ctx = this.ctx;
    const r = 3;

    // body
    ctx.fillStyle = C_BIRD;
    this._roundRect(o.x, o.y, o.w, o.h, r);

    // alternate wing position — up vs down, ~5fps flap
    const wingUp = Math.floor((o.birdPhase ?? 0) / 6) % 2 === 0;
    ctx.fillStyle = C_BIRD;
    if (wingUp) {
      ctx.fillRect(o.x + 6, o.y - 8, 14, 8);
    } else {
      ctx.fillRect(o.x + 6, o.y + o.h, 14, 7);
    }

    // beak
    ctx.fillStyle = C_DINO_DK;
    ctx.beginPath();
    ctx.moveTo(o.x + o.w,     o.y + 6);
    ctx.lineTo(o.x + o.w + 6, o.y + 8);
    ctx.lineTo(o.x + o.w,     o.y + 10);
    ctx.closePath();
    ctx.fill();

    // eye
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(o.x + o.w - 5, o.y + 6, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawCloud(c) {
    // Soft cloud built from three overlapping ellipses. Slight blue-grey
    // tint reads against the warm-white background without competing with
    // the indigo dino or coral bird.
    const ctx = this.ctx;
    const s = c.scale;
    ctx.fillStyle = 'rgba(210,218,232,0.55)';
    ctx.beginPath();
    ctx.ellipse(c.x,            c.y,            18 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c.x + 14 * s,   c.y - 4 * s,    16 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c.x + 26 * s,   c.y + 1 * s,    14 * s,  9 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  _roundRect(x, y, w, h, r) {
    const ctx = this.ctx;
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, w, h);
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

    // card dimensions — match snake's overlay since the canvases are the same size
    const cardW  = Math.round(W * 0.78);
    const padV   = 20;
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

export function initDino(canvas, onScore) {
  const game    = new DinoGame(canvas);
  // _newBest is a flag the component sets via extended callback
  game._newBest = false;

  game.onScore = (score) => {
    if (onScore) onScore(score);
  };

  game._draw();
  return game;
}
