// Keyboard shortcut routing for the main viewport.
export type ShortcutAction =
  | 'delete'
  | 'clear-selection'
  | 'toggle-labels'
  | 'reset-view'
  | 'toggle-play'
  | 'step-back'
  | 'step-forward';

export interface KeyEventLike {
  key: string;
  target: EventTarget | null;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

const EDITABLE_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA']);
const ACTIVATABLE_TAGS = new Set(['BUTTON', 'A', 'SUMMARY']);

function targetTag(target: EventTarget | null): string {
  if (!target || typeof target !== 'object') return '';
  const el = target as { tagName?: unknown };
  return typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { isContentEditable?: unknown };
  if (el.isContentEditable === true) return true;
  return EDITABLE_TAGS.has(targetTag(target));
}

/** Maps a document keydown event to a viewport shortcut, or null when ignored. */
export function resolveShortcut(event: KeyEventLike, hasSelection: boolean): ShortcutAction | null {
  if (isEditableTarget(event.target)) return null;
  if ((event.key === 'Delete' || event.key === 'Backspace') && hasSelection) return 'delete';
  if (event.key === 'Escape') return 'clear-selection';

  const modified = !!(event.ctrlKey || event.metaKey || event.altKey);
  if (modified) return null;

  if (event.key === 'l' || event.key === 'L') return 'toggle-labels';
  if (event.key === 'r' || event.key === 'R') return 'reset-view';
  if (event.key === ' ' && !ACTIVATABLE_TAGS.has(targetTag(event.target))) return 'toggle-play';
  if (event.key === 'ArrowLeft') return 'step-back';
  if (event.key === 'ArrowRight') return 'step-forward';
  return null;
}
