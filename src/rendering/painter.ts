import type { Drawing, DrawOp, Palette4 } from './drawing';

/**
 * Canvas 2D painter. The same Drawing is painted for the animated story stage, the scaled studio
 * preview and the full-size export, so the saved PNG matches what the viewer saw.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** `scale` maps output pixels to the canvas backing store (1 for exports, smaller for previews). */
export function paint(ctx: Ctx, d: Drawing, scale = 1): void {
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = d.background;
  ctx.fillRect(0, 0, d.width, d.height);
  for (const op of d.ops) paintOp(ctx, op);
  ctx.restore();
}

function paintOp(ctx: Ctx, op: DrawOp): void {
  const alpha = op.alpha ?? 1;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  if (op.dx || op.dy) ctx.translate(op.dx ?? 0, op.dy ?? 0);
  switch (op.op) {
    case 'rect':
      ctx.fillStyle = op.fill;
      if (op.radius) {
        roundRect(ctx, op.x, op.y, op.w, op.h, op.radius);
        ctx.fill();
      } else ctx.fillRect(op.x, op.y, op.w, op.h);
      break;
    case 'circle':
      ctx.beginPath();
      ctx.arc(op.cx, op.cy, Math.max(0, op.r), 0, Math.PI * 2);
      if (op.fill) {
        ctx.fillStyle = op.fill;
        ctx.fill();
      }
      if (op.stroke) {
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = op.lineWidth ?? 2;
        ctx.stroke();
      }
      break;
    case 'text':
      ctx.font = op.font;
      ctx.fillStyle = op.fill;
      ctx.textAlign = op.align ?? 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(op.text, op.x, op.y);
      break;
    case 'line':
      ctx.strokeStyle = op.stroke;
      ctx.lineWidth = op.width;
      ctx.lineCap = 'round';
      ctx.setLineDash(op.dash ?? []);
      ctx.beginPath();
      ctx.moveTo(op.x1, op.y1);
      ctx.lineTo(op.x2, op.y2);
      ctx.stroke();
      break;
    case 'ticket':
      if (op.part) {
        ctx.beginPath();
        const pad = 24;
        if (op.vertical) {
          if (op.part === 'main') ctx.rect(op.x - pad, op.y - pad, op.w + pad * 2, op.perf + pad);
          else ctx.rect(op.x - pad, op.y + op.perf, op.w + pad * 2, op.h - op.perf + pad);
        } else if (op.part === 'main') ctx.rect(op.x - pad, op.y - pad, op.perf + pad, op.h + pad * 2);
        else ctx.rect(op.x + op.perf, op.y - pad, op.w - op.perf + pad, op.h + pad * 2);
        ctx.clip();
      }
      ticketPath(ctx, op.x, op.y, op.w, op.h, op.vertical, op.perf, op.notch, op.torn);
      ctx.fillStyle = op.fill;
      ctx.fill();
      if (op.plain) break;
      ctx.strokeStyle = op.perfColor;
      ctx.lineWidth = 4;
      ctx.setLineDash([2, 16]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (op.vertical) {
        ctx.moveTo(op.x + op.notch + 14, op.y + op.perf);
        ctx.lineTo(op.x + op.w - op.notch - 14, op.y + op.perf);
      } else {
        ctx.moveTo(op.x + op.perf, op.y + op.notch + 14);
        ctx.lineTo(op.x + op.perf, op.y + op.h - op.notch - 14);
      }
      ctx.stroke();
      break;
    case 'cover':
      paintCover(ctx, op.x, op.y, op.w, op.h, op.seed, op.palette, op.generic, op.radius);
      break;
    case 'glow': {
      const g = ctx.createRadialGradient(op.cx, op.cy, 0, op.cx, op.cy, op.r);
      g.addColorStop(0, withAlpha(op.color, op.strength));
      g.addColorStop(1, withAlpha(op.color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(op.cx - op.r, op.cy - op.r, op.r * 2, op.r * 2);
      break;
    }
  }
  ctx.restore();
}

export function withAlpha(hex: string, a: number): string {
  if (!hex.startsWith('#') || hex.length !== 7) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** The recurring ticket stub: rounded corners, perforation notches and one torn corner. */
function ticketPath(ctx: Ctx, x: number, y: number, w: number, h: number, vertical: boolean, perf: number, notch: number, torn: boolean) {
  const r = Math.min(28, w / 8, h / 8);
  const tear = torn ? Math.min(w, h) * 0.16 : 0;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  if (!vertical) {
    ctx.lineTo(x + perf - notch, y);
    ctx.arc(x + perf, y, notch, Math.PI, 0, true);
  }
  if (torn) {
    ctx.lineTo(x + w - tear, y);
    const teeth = 7;
    for (let i = 1; i <= teeth; i++) {
      const t = i / teeth;
      const px = x + w - tear + tear * t;
      const py = y + tear * t;
      const off = i === teeth ? 0 : (i % 2 ? 1 : -1) * 7;
      ctx.lineTo(px + off * 0.707, py - off * 0.707);
    }
  } else {
    ctx.arcTo(x + w, y, x + w, y + r, r);
  }
  if (vertical) {
    ctx.lineTo(x + w, y + perf - notch);
    ctx.arc(x + w, y + perf, notch, -Math.PI / 2, Math.PI / 2, true);
  }
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  if (!vertical) {
    ctx.lineTo(x + perf + notch, y + h);
    ctx.arc(x + perf, y + h, notch, 0, Math.PI, true);
  }
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  if (vertical) {
    ctx.lineTo(x, y + perf + notch);
    ctx.arc(x, y + perf, notch, Math.PI / 2, -Math.PI / 2, true);
  }
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/** Small deterministic PRNG so a title always gets the same cover. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const COVER_PATTERNS = ['projector', 'punches', 'stripes', 'arches', 'curtain', 'stubs'] as const;

/**
 * Procedural title covers from a small art-directed set (plan §3 "Artwork"). Original artwork only:
 * projector light, ticket punches, curtain folds and paper silhouettes.
 */
export function paintCover(ctx: Ctx, x: number, y: number, w: number, h: number, seed: number, pal: Palette4, generic: boolean, radius: number) {
  const rand = mulberry32(generic ? 7 : seed);
  const pattern = generic ? 'punches' : COVER_PATTERNS[seed % COVER_PATTERNS.length]!;
  const [base, a, b, c] = pal;
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = generic ? a : base;
  ctx.fillRect(x, y, w, h);

  switch (pattern) {
    case 'projector': {
      const ox = x + w * (0.15 + rand() * 0.2);
      const oy = y + h * 1.05;
      const rays = 9 + Math.floor(rand() * 5);
      for (let i = 0; i < rays; i++) {
        const a0 = -Math.PI * (0.08 + (i / rays) * 0.84);
        const a1 = a0 - (Math.PI * 0.84) / rays / 2;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + Math.cos(a0) * w * 2, oy + Math.sin(a0) * h * 2);
        ctx.lineTo(ox + Math.cos(a1) * w * 2, oy + Math.sin(a1) * h * 2);
        ctx.closePath();
        ctx.fillStyle = i % 3 === 0 ? b : a;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(ox, oy - h * 0.05, w * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
      break;
    }
    case 'punches': {
      const cols = generic ? 6 : 5 + Math.floor(rand() * 3);
      const pitch = w / cols;
      const rows = Math.ceil(h / pitch);
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          const filled = generic ? (r + k) % 3 === 0 : rand() < 0.45;
          ctx.beginPath();
          ctx.arc(x + pitch * (k + 0.5), y + pitch * (r + 0.5), pitch * (filled ? 0.32 : 0.12), 0, Math.PI * 2);
          ctx.fillStyle = filled ? (generic ? c : r % 2 ? b : c) : generic ? b : a;
          ctx.fill();
        }
      }
      break;
    }
    case 'stripes': {
      const angle = (rand() > 0.5 ? 1 : -1) * (Math.PI / 5 + rand() * 0.3);
      const band = w * (0.08 + rand() * 0.06);
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(angle);
      const span = Math.hypot(w, h);
      for (let i = -span; i < span; i += band * 2) {
        ctx.fillStyle = Math.round(i / band) % 4 === 0 ? b : a;
        ctx.fillRect(i, -span, band, span * 2);
      }
      break;
    }
    case 'arches': {
      const cx = x + w / 2;
      const cy = y + h * (0.95 + rand() * 0.15);
      const rings = 6 + Math.floor(rand() * 3);
      for (let i = rings; i > 0; i--) {
        ctx.beginPath();
        ctx.arc(cx, cy, (Math.max(w, h) * 1.05 * i) / rings, Math.PI, 0);
        ctx.closePath();
        ctx.fillStyle = i % 3 === 0 ? c : i % 2 ? a : b;
        ctx.fill();
      }
      break;
    }
    case 'curtain': {
      const folds = 6 + Math.floor(rand() * 4);
      const fw = w / folds;
      for (let i = 0; i < folds; i++) {
        const gx = ctx.createLinearGradient(x + i * fw, 0, x + (i + 1) * fw, 0);
        gx.addColorStop(0, a);
        gx.addColorStop(0.55, b);
        gx.addColorStop(1, a);
        ctx.fillStyle = gx;
        ctx.beginPath();
        ctx.moveTo(x + i * fw, y);
        ctx.lineTo(x + (i + 1) * fw, y);
        ctx.lineTo(x + (i + 1) * fw + Math.sin(i) * fw * 0.2, y + h);
        ctx.lineTo(x + i * fw + Math.sin(i - 1) * fw * 0.2, y + h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h * 0.08);
      break;
    }
    case 'stubs': {
      const rows = 5 + Math.floor(rand() * 3);
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let cx = x - rand() * w * 0.3;
        while (cx < x + w) {
          const sw = w * (0.25 + rand() * 0.35);
          ctx.fillStyle = rand() < 0.3 ? c : rand() < 0.5 ? b : a;
          roundRect(ctx, cx, y + r * rh + rh * 0.12, sw - rh * 0.18, rh * 0.76, rh * 0.12);
          ctx.fill();
          cx += sw;
        }
      }
      break;
    }
  }
  ctx.restore();
}

/** FNV-1a: a stable seed from the complete title. */
export function titleSeed(title: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < title.length; i++) {
    h ^= title.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
