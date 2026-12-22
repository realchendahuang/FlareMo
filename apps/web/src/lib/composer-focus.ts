/**
 * Focus the composer input and park the caret at the end. Supports both the
 * lightweight compact `<textarea>` facade (before TipTap hydrates) and the
 * upgraded TipTap `contenteditable` body.
 */
export function focusComposerInput() {
  const el = document.getElementById("flaremo-composer-input");
  if (el instanceof HTMLTextAreaElement) {
    el.focus();
    const end = el.value.length;
    el.setSelectionRange(end, end);
    return;
  }
  if (!(el instanceof HTMLElement) || !el.isContentEditable) return;
  el.focus();
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  selection?.removeAllRanges();
  selection?.addRange(range);
}
