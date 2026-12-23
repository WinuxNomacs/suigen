export interface LabelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LabelOffset {
  dx: number;
  dy: number;
}

const MAX_DISPLACEMENT_PX = 48;

/**
 * Pure 2D AABB repulsion solver: gently pushes overlapping label boxes apart (preferring
 * vertical separation since labels are wide horizontal pills) while clamping displacement so
 * every label remains visually tethered to its 3D anchor.
 */
export function resolveLabelOverlaps(
  boxes: readonly LabelBox[],
  pad = 4,
  iterations = 4,
): LabelOffset[] {
  const n = boxes.length;
  const offsets: LabelOffset[] = boxes.map(() => ({ dx: 0, dy: 0 }));
  if (n < 2) return offsets;

  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const ax = boxes[i].x + offsets[i].dx;
        const ay = boxes[i].y + offsets[i].dy;
        const bx = boxes[j].x + offsets[j].dx;
        const by = boxes[j].y + offsets[j].dy;

        const halfW = (boxes[i].width + boxes[j].width) * 0.5 + pad;
        const halfH = (boxes[i].height + boxes[j].height) * 0.5 + pad;
        const diffX = bx - ax;
        const diffY = by - ay;
        const overlapX = halfW - Math.abs(diffX);
        const overlapY = halfH - Math.abs(diffY);

        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY * 0.45) {
            const sign = diffX === 0 ? (i < j ? 1 : -1) : Math.sign(diffX);
            const push = overlapX * 0.52;
            offsets[i].dx = clampOffset(offsets[i].dx - sign * push);
            offsets[j].dx = clampOffset(offsets[j].dx + sign * push);
          } else {
            const sign = diffY === 0 ? (i < j ? 1 : -1) : Math.sign(diffY);
            const push = overlapY * 0.52;
            offsets[i].dy = clampOffset(offsets[i].dy - sign * push);
            offsets[j].dy = clampOffset(offsets[j].dy + sign * push);
          }
        }
      }
    }
    if (!moved) break;
  }

  return offsets;
}

function clampOffset(v: number): number {
  return Math.max(-MAX_DISPLACEMENT_PX, Math.min(MAX_DISPLACEMENT_PX, v));
}

const CSS2D_TRANSLATE_RE = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/g;

/**
 * Post-render pass over Three.js CSS2DRenderer output: reads the projected screen coordinates of
 * visible labels and appends small non-accumulating screen-space offsets to prevent overlap.
 */
export function declutterLabels(container: HTMLElement): void {
  const nodes = container.querySelectorAll<HTMLElement>('.particle-label');
  if (nodes.length < 2) return;

  const active: HTMLElement[] = [];
  const boxes: LabelBox[] = [];

  for (const el of nodes) {
    if (el.style.display === 'none' || el.style.opacity === '0') continue;
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    if (width <= 0 || height <= 0) continue;

    // CSS2DRenderer writes `translate(-50%,-50%) translate(Xpx,Ypx)` as its last translate().
    let match: RegExpExecArray | null;
    let lastMatch: RegExpExecArray | null = null;
    CSS2D_TRANSLATE_RE.lastIndex = 0;
    while ((match = CSS2D_TRANSLATE_RE.exec(el.style.transform)) !== null) {
      lastMatch = match;
    }
    if (!lastMatch) continue;
    const x = Number.parseFloat(lastMatch[1]);
    const y = Number.parseFloat(lastMatch[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    active.push(el);
    boxes.push({ x, y, width, height });
  }

  if (boxes.length < 2) return;
  const offsets = resolveLabelOverlaps(boxes);
  for (let i = 0; i < active.length; i++) {
    const { dx, dy } = offsets[i];
    if (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4) {
      active[i].style.transform += ` translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)`;
    }
  }
}
