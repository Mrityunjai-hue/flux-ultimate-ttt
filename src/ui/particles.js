/**
 * FLUX — Pooled canvas particle system.
 * Single rAF loop, max 300 reused particle objects, zero allocations per frame.
 */

const MAX_PARTICLES = 300;
const PALETTE = [
  '#b44dff', // X purple
  '#6ce04b', // O green
  '#ff4f8b', // pink
  '#ff7a1a', // orange
  '#1a7cff', // blue
  '#5b1f9e', // deep violet
  '#8f1245', // crimson
  '#a3441a', // rust
  '#ffffff',
];

export class ParticleSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.rafId = 0;
    this.lastTs = 0;
    this.activeCount = 0;
    this.previewArc = null;
    this.comets = [];

    // Pre-allocated fixed pool
    this.pool = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      mode: 0, // 0 = burst, 1 = homing energy transfer, 2 = confetti
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      tx: 0,
      ty: 0,
      life: 0,
      maxLife: 1,
      size: 4,
      color: '#ffffff',
      rot: 0,
      vrot: 0,
    }));

    this._boundTick = (ts) => this._tick(ts);
    this._onResize = () => this.resize();
    this.resize();
    window.addEventListener('resize', this._onResize, { passive: true });
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _acquire() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.pool[i].active) return this.pool[i];
    }
    // Overwrite oldest-style fallback at index 0 if pool is saturated
    return this.pool[Math.floor(Math.random() * MAX_PARTICLES)];
  }

  _ensureLoop() {
    if (!this.rafId) {
      this.lastTs = performance.now();
      this.rafId = requestAnimationFrame(this._boundTick);
    }
  }

  /** Signature vanish effect: particles erupt then magnetize into target mark. */
  emitEnergyTransfer(fromX, fromY, toX, toY, color, count = 28) {
    for (let i = 0; i < count; i++) {
      const p = this._acquire();
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 110 + Math.random() * 190;
      p.active = true;
      p.mode = 1;
      p.x = fromX + (Math.random() - 0.5) * 14;
      p.y = fromY + (Math.random() - 0.5) * 14;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.tx = toX;
      p.ty = toY;
      p.life = 0;
      p.maxLife = 0.34 + Math.random() * 0.16;
      p.size = 3 + Math.random() * 3.5;
      p.color = i % 4 === 0 ? '#ff4f8b' : color;
      p.rot = 0;
      p.vrot = 0;
    }
    this._ensureLoop();
  }

  /** Radial spark burst (used on board claim). */
  emitBurst(x, y, color, count = 26) {
    for (let i = 0; i < count; i++) {
      const p = this._acquire();
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 260;
      p.active = true;
      p.mode = 0;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.life = 0;
      p.maxLife = 0.38 + Math.random() * 0.25;
      p.size = 3 + Math.random() * 4;
      p.color = i % 5 === 0 ? '#ffffff' : color;
      p.rot = 0;
      p.vrot = 0;
    }
    this._ensureLoop();
  }

  /** Full-palette hard-edged confetti celebration on win. */
  emitConfetti(count = 170) {
    const cx = this.width * 0.5;
    const cy = this.height * 0.32;
    for (let i = 0; i < count; i++) {
      const p = this._acquire();
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
      const speed = 220 + Math.random() * 520;
      p.active = true;
      p.mode = 2;
      p.x = cx + (Math.random() - 0.5) * 140;
      p.y = cy + (Math.random() - 0.5) * 40;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 80;
      p.life = 0;
      p.maxLife = 1.6 + Math.random() * 1.4;
      p.size = 5 + Math.random() * 6;
      p.color = PALETTE[i % PALETTE.length];
      p.rot = Math.random() * Math.PI;
      p.vrot = (Math.random() - 0.5) * 11;
    }
    this._ensureLoop();
  }

  /** Faint curved hover/focus tether arc from cell to forced mini-board. */
  setPreviewArc(fromX, fromY, toX, toY, color) {
    this.previewArc = { fromX, fromY, toX, toY, color };
    this._ensureLoop();
  }

  clearPreviewArc() {
    this.previewArc = null;
  }

  /** Animated comet flying along a curved Bezier path (optional longer linger for opponent moves). */
  emitSendComet(fromX, fromY, toX, toY, color, maxLife = 0.36, linger = 0) {
    this.comets.push({ fromX, fromY, toX, toY, color, life: 0, maxLife, linger, bursted: false });
    this._ensureLoop();
  }

  clear() {
    for (let i = 0; i < MAX_PARTICLES; i++) this.pool[i].active = false;
    this.previewArc = null;
    this.comets.length = 0;
    this.ctx.clearRect(0, 0, this.width, this.height);
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  _quadPoint(ax, ay, bx, by, t) {
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5;
    const dx = bx - ax;
    const dy = by - ay;
    const lift = Math.min(84, Math.hypot(dx, dy) * 0.28);
    // Perpendicular control offset for a graceful arc
    const cx = mx - (dy / Math.max(1, Math.hypot(dx, dy))) * lift;
    const cy = my + (dx / Math.max(1, Math.hypot(dx, dy))) * lift - 18;
    const inv = 1 - t;
    return {
      x: inv * inv * ax + 2 * inv * t * cx + t * t * bx,
      y: inv * inv * ay + 2 * inv * t * cy + t * t * by,
      cx,
      cy,
    };
  }

  _tick(ts) {
    const dt = Math.min((ts - this.lastTs) / 1000, 0.05);
    this.lastTs = ts;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Draw live preview tether arc (if hovering/focusing a legal move)
    if (this.previewArc) {
      const a = this.previewArc;
      const pt = this._quadPoint(a.fromX, a.fromY, a.toX, a.toY, 0.5);
      ctx.save();
      ctx.strokeStyle = a.color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(a.fromX, a.fromY);
      ctx.quadraticCurveTo(pt.cx, pt.cy, a.toX, a.toY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = a.color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(a.toX, a.toY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw flying send comets (with optional lingering fade trail for opponent/CPU moves)
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const c = this.comets[i];
      c.life += dt;
      const total = c.maxLife + (c.linger || 0);
      const t = Math.min(1, c.life / c.maxLife);
      const eased = 1 - Math.pow(1 - t, 3);
      const head = this._quadPoint(c.fromX, c.fromY, c.toX, c.toY, eased);
      const tailT = c.linger ? 0 : Math.max(0, eased - 0.28);
      const tail = this._quadPoint(c.fromX, c.fromY, c.toX, c.toY, tailT);
      const fade = c.life <= c.maxLife
        ? 0.92
        : Math.max(0, 1 - (c.life - c.maxLife) / Math.max(0.01, c.linger)) * 0.72;

      ctx.save();
      ctx.strokeStyle = c.color;
      ctx.lineWidth = c.linger ? 2.8 : 3.5;
      ctx.globalAlpha = fade;
      if (c.life > c.maxLife) ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.quadraticCurveTo(head.cx, head.cy, head.x, head.y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (c.life <= c.maxLife) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(head.x, head.y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = c.color;
        ctx.beginPath();
        ctx.arc(c.toX, c.toY, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (!c.bursted && c.life >= c.maxLife) {
        c.bursted = true;
        this.emitBurst(c.toX, c.toY, c.color, c.linger ? 14 : 10);
      }
      if (c.life >= total) {
        this.comets.splice(i, 1);
      }
    }

    let alive = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      alive++;

      const t = p.life / p.maxLife;
      if (p.mode === 1) {
        // Energy transfer: accelerate sharply toward the newly placed mark
        const pull = 18 + t * 44;
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        p.vx = p.vx * 0.86 + dx * pull * dt;
        p.vy = p.vy * 0.86 + dy * pull * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else if (p.mode === 2) {
        p.vy += 520 * dt;
        p.vx *= 0.985;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
      } else {
        p.vx *= 0.92;
        p.vy *= 0.92;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      const alpha = p.mode === 1 ? Math.sin(Math.min(1, t) * Math.PI) : 1 - t * t;
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = p.color;

      if (p.mode === 2) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
        ctx.restore();
      } else {
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      }
    }

    ctx.globalAlpha = 1;
    this.activeCount = alive;
    if (alive > 0 || this.comets.length > 0 || this.previewArc) {
      this.rafId = requestAnimationFrame(this._boundTick);
    } else {
      this.rafId = 0;
    }
  }
}
