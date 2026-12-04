import type { Drawing, DrawOp, PosterArtwork } from './drawing';

/**
 * Canvas 2D painter. The same Drawing is painted for the animated story stage, the scaled studio
 * preview and the full-size export, so the saved PNG matches what the viewer saw.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** `scale` maps output pixels to the canvas backing store (1 for exports, smaller for previews). */
export function paint(ctx: Ctx, d: Drawing, scale = 1, artwork?: PosterArtwork): void {
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = d.background;
  ctx.fillRect(0, 0, d.width, d.height);
  if (d.texture?.glow) glow(ctx, d.width, d.height, d.texture.glow);
  if (d.texture?.vignette) vignette(ctx, d.width, d.height, d.texture.vignette);
  for (const op of d.ops) paintOp(ctx, op, artwork);
  if (d.texture?.grain) grain(ctx, d.width, d.height, d.texture.grain);
  ctx.restore();
}

function vignette(ctx: Ctx, w: number, h: number, strength: number) {
  const g = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Light bleeding in from the top-left and bottom-right corners, fading to the background. */
function glow(ctx: Ctx, w: number, h: number, color: string) {
  for (const [cx, cy, strength] of [
    [-0.12, 0.08, 0.85],
    [1.12, 0.94, 0.7],
  ] as const) {
    const g = ctx.createRadialGradient(w * cx, h * cy, 0, w * cx, h * cy, Math.max(w, h) * 0.62);
    g.addColorStop(0, withAlpha(color, strength));
    g.addColorStop(0.45, withAlpha(color, strength * 0.28));
    g.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

let grainTile: HTMLCanvasElement | null = null;

/** Deterministic film grain from a small tile, so every export of a card is identical. */
function grain(ctx: Ctx, w: number, h: number, strength: number) {
  if (typeof document === 'undefined') return;
  if (!grainTile) {
    const c = document.createElement('canvas');
    c.width = c.height = 192;
    const g = c.getContext('2d');
    if (!g) return;
    const img = g.createImageData(c.width, c.height);
    const rand = mulberry32(2026);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rand() < 0.5 ? 0 : 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.floor(rand() * 200);
    }
    g.putImageData(img, 0, 0);
    grainTile = c;
  }
  const pattern = ctx.createPattern(grainTile, 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function paintOp(ctx: Ctx, op: DrawOp, artwork?: PosterArtwork): void {
  const alpha = op.alpha ?? 1;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  if (op.dx || op.dy) ctx.translate(op.dx ?? 0, op.dy ?? 0);
  switch (op.op) {
    case 'rect':
      if (op.radius) roundRect(ctx, op.x, op.y, op.w, op.h, op.radius);
      else {
        ctx.beginPath();
        ctx.rect(op.x, op.y, op.w, op.h);
      }
      if (op.fill) {
        ctx.fillStyle = op.fill;
        ctx.fill();
      }
      if (op.stroke) {
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = op.lineWidth ?? 2;
        ctx.setLineDash(op.dash ?? []);
        ctx.stroke();
      }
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
    case 'text': {
      ctx.font = op.font;
      ctx.textAlign = op.align ?? 'left';
      ctx.textBaseline = 'alphabetic';
      let x = op.x;
      let y = op.y;
      if (op.angle) {
        ctx.translate(x, y);
        ctx.rotate(op.angle);
        x = y = 0;
      }
      // Outline first, fill on top (CSS paint-order: stroke): the fill hides the contour overlaps
      // that variable fonts leave inside each glyph, so only the outer half of the line shows.
      if (op.stroke) {
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = op.lineWidth ?? 3;
        ctx.lineJoin = 'round';
        ctx.strokeText(op.text, x, y);
      }
      if (op.fill) {
        ctx.fillStyle = op.fill;
        ctx.fillText(op.text, x, y);
      }
      break;
    }
    case 'line':
      ctx.strokeStyle = op.stroke;
      ctx.lineWidth = op.width;
      ctx.lineCap = op.cap ?? 'round';
      ctx.setLineDash(op.dash ?? []);
      ctx.beginPath();
      ctx.moveTo(op.x1, op.y1);
      ctx.lineTo(op.x2, op.y2);
      ctx.stroke();
      break;
    case 'sticker': {
      ctx.translate(op.x + op.w / 2, op.y + op.h / 2);
      ctx.rotate(op.angle);
      if (op.shadow && op.offset) {
        ctx.fillStyle = op.shadow;
        roundRect(ctx, -op.w / 2 + op.offset, -op.h / 2 + op.offset, op.w, op.h, op.radius);
        ctx.fill();
      }
      ctx.fillStyle = op.fill;
      roundRect(ctx, -op.w / 2, -op.h / 2, op.w, op.h, op.radius);
      ctx.fill();
      break;
    }
    case 'path': {
      const p = op.points;
      if (p.length < 4) break;
      ctx.beginPath();
      ctx.moveTo(p[0]!, p[1]!);
      if (op.smooth && p.length >= 6) {
        for (let i = 2; i < p.length - 2; i += 2) {
          const mx = (p[i]! + p[i + 2]!) / 2;
          const my = (p[i + 1]! + p[i + 3]!) / 2;
          ctx.quadraticCurveTo(p[i]!, p[i + 1]!, mx, my);
        }
        ctx.lineTo(p[p.length - 2]!, p[p.length - 1]!);
      } else {
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
      }
      if (op.closed) ctx.closePath();
      if (op.fill) {
        ctx.fillStyle = op.fill;
        ctx.fill();
      }
      if (op.stroke) {
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = op.lineWidth ?? 3;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      break;
    }
    case 'arc':
      if (op.end <= op.start) break;
      ctx.beginPath();
      ctx.arc(op.cx, op.cy, op.r, op.start - Math.PI / 2, op.end - Math.PI / 2);
      ctx.strokeStyle = op.stroke;
      ctx.lineWidth = op.lineWidth;
      ctx.lineCap = op.cap ?? 'butt';
      ctx.stroke();
      break;
    case 'play': {
      const { cx, cy, r } = op;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.55, cy - r * 0.8);
      ctx.lineTo(cx + r * 0.85, cy);
      ctx.lineTo(cx - r * 0.55, cy + r * 0.8);
      ctx.closePath();
      ctx.fillStyle = op.fill;
      ctx.lineJoin = 'round';
      ctx.fill();
      break;
    }
    case 'cover':
      paintCover(ctx, op, op.title ? artwork?.get(op.title) : undefined);
      break;
  }
  ctx.restore();
}

export function withAlpha(hex: string, a: number): string {
  if (!hex.startsWith('#') || hex.length !== 7) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Small deterministic PRNG for the grain texture. */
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

function paintCover(ctx: Ctx, op: Extract<DrawOp, { op: 'cover' }>, poster?: ImageBitmap) {
  const { x, y, w, h, radius, fill } = op;
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  if (!poster) return;

  const scale = Math.min(w / poster.width, h / poster.height);
  const width = poster.width * scale;
  const height = poster.height * scale;
  ctx.drawImage(poster, x + (w - width) / 2, y + (h - height) / 2, width, height);
}
