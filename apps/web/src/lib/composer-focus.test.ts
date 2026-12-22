// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { focusComposerInput } from "./composer-focus";

describe("focusComposerInput", () => {
  it("focuses the compact textarea facade and parks caret at end", () => {
    const textarea = document.createElement("textarea");
    textarea.id = "flaremo-composer-input";
    textarea.value = "hello";
    document.body.append(textarea);
    try {
      focusComposerInput();
      expect(document.activeElement).toBe(textarea);
      expect(textarea.selectionStart).toBe(5);
      expect(textarea.selectionEnd).toBe(5);
    } finally {
      textarea.remove();
    }
  });

  it("focuses the upgraded TipTap contenteditable element", () => {
    const editable = document.createElement("div");
    editable.id = "flaremo-composer-input";
    editable.contentEditable = "true";
    Object.defineProperty(editable, "isContentEditable", { value: true });
    editable.tabIndex = 0;
    editable.textContent = "rich note";
    document.body.append(editable);
    try {
      focusComposerInput();
      expect(document.activeElement).toBe(editable);
    } finally {
      editable.remove();
    }
  });
});
