import { describe, expect, it } from 'vitest';
import { LabelBox, resolveLabelOverlaps } from './labelLayout';

describe('resolveLabelOverlaps', () => {
  it('leaves well-separated labels completely untouched', () => {
    const boxes: LabelBox[] = [
      { x: 100, y: 100, width: 80, height: 20 },
      { x: 300, y: 200, width: 80, height: 20 },
    ];
    expect(resolveLabelOverlaps(boxes)).toEqual([
      { dx: 0, dy: 0 },
      { dx: 0, dy: 0 },
    ]);
  });

  it('pushes co-located labels apart vertically so their bounding boxes no longer overlap', () => {
    const boxes: LabelBox[] = [
      { x: 200, y: 200, width: 100, height: 20 },
      { x: 204, y: 200, width: 100, height: 20 },
      { x: 200, y: 202, width: 100, height: 20 },
    ];
    const offsets = resolveLabelOverlaps(boxes, 4, 6);
    const placed = boxes.map((b, i) => ({ ...b, x: b.x + offsets[i].dx, y: b.y + offsets[i].dy }));
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const dx = Math.abs(placed[i].x - placed[j].x);
        const dy = Math.abs(placed[i].y - placed[j].y);
        const separated = dx >= (placed[i].width + placed[j].width) / 2 || dy >= (placed[i].height + placed[j].height) / 2;
        expect(separated).toBe(true);
      }
    }
  });
});
