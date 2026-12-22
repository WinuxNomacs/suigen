import { describe, expect, it } from 'vitest';
import { isEditableTarget, resolveShortcut } from './shortcuts';

const el = (tagName: string, isContentEditable = false) =>
  ({ tagName, isContentEditable }) as unknown as EventTarget;

describe('keyboard shortcuts', () => {
  it('ignores L while typing in form controls or editable fields', () => {
    for (const target of [el('INPUT'), el('TEXTAREA'), el('SELECT'), el('DIV', true)]) {
      expect(isEditableTarget(target)).toBe(true);
      expect(resolveShortcut({ key: 'l', target }, false)).toBeNull();
      expect(resolveShortcut({ key: 'L', target }, true)).toBeNull();
    }
  });

  it('toggles labels on bare L outside editable targets, and ignores modified L', () => {
    const body = el('BODY');
    expect(resolveShortcut({ key: 'l', target: body }, false)).toBe('toggle-labels');
    expect(resolveShortcut({ key: 'L', target: body }, true)).toBe('toggle-labels');
    expect(resolveShortcut({ key: 'l', target: body, ctrlKey: true }, false)).toBeNull();
    expect(resolveShortcut({ key: 'l', target: body, metaKey: true }, false)).toBeNull();
    expect(resolveShortcut({ key: 'l', target: body, altKey: true }, false)).toBeNull();
  });

  it('handles Delete, Backspace, and Escape outside editable targets', () => {
    const body = el('BODY');
    expect(resolveShortcut({ key: 'Delete', target: body }, true)).toBe('delete');
    expect(resolveShortcut({ key: 'Backspace', target: body }, true)).toBe('delete');
    expect(resolveShortcut({ key: 'Delete', target: body }, false)).toBeNull();
    expect(resolveShortcut({ key: 'Escape', target: body }, true)).toBe('clear-selection');
    expect(resolveShortcut({ key: 'Delete', target: el('INPUT') }, true)).toBeNull();
    expect(resolveShortcut({ key: 'Escape', target: el('TEXTAREA') }, true)).toBeNull();
  });

  it('handles playback and camera shortcuts and avoids double-triggering focused buttons on Space', () => {
    const body = el('BODY');
    expect(resolveShortcut({ key: ' ', target: body }, false)).toBe('toggle-play');
    expect(resolveShortcut({ key: ' ', target: el('BUTTON') }, false)).toBeNull();
    expect(resolveShortcut({ key: ' ', target: el('A') }, false)).toBeNull();
    expect(resolveShortcut({ key: ' ', target: el('SUMMARY') }, false)).toBeNull();
    expect(resolveShortcut({ key: ' ', target: el('INPUT') }, false)).toBeNull();

    expect(resolveShortcut({ key: 'ArrowLeft', target: body }, false)).toBe('step-back');
    expect(resolveShortcut({ key: 'ArrowRight', target: body }, false)).toBe('step-forward');
    expect(resolveShortcut({ key: 'ArrowLeft', target: el('INPUT') }, false)).toBeNull();

    expect(resolveShortcut({ key: 'r', target: body }, false)).toBe('reset-view');
    expect(resolveShortcut({ key: 'R', target: body }, false)).toBe('reset-view');
    expect(resolveShortcut({ key: 'r', target: body, ctrlKey: true }, false)).toBeNull();
    expect(resolveShortcut({ key: 'r', target: el('INPUT') }, false)).toBeNull();
  });
});
