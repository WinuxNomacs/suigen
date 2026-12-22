// Keyboard shortcut routing for the main viewport.
export type ShortcutAction = 'delete' | 'clear-selection' | 'toggle-labels';

export interface KeyEventLike {
  key: string;
  target: EventTarget | null;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

const EDITABLE_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA']);

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  if (el.isContentEditable === true) return true;
  return typeof el.tagName === 'string' && EDITABLE_TAGS.has(el.tagName.toUpperCase());
}

/** Maps a document keydown event to a viewport shortcut, or null when ignored. */
export function resolveShortcut(event: KeyEventLike, hasSelection: boolean): ShortcutAction | null {
  if (isEditableTarget(event.target)) return null;
  if ((event.key === 'Delete' || event.key === 'Backspace') && hasSelection) return 'delete';
  if (event.key === 'Escape') return 'clear-selection';
  if ((event.key === 'l' || event.key === 'L') && !event.ctrlKey && !event.metaKey && !event.altKey) {
    return 'toggle-labels';
  }
  return null;
}
