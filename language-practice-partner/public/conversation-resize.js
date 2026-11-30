(function (root, factory) {
  const conversationResize = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = conversationResize;
  } else {
    root.ConversationResize = conversationResize;
  }
})(globalThis, function () {
  "use strict";

  const DEFAULT_HEIGHT = 680;
  const MIN_HEIGHT = 480;
  const MAX_HEIGHT = 1200;
  const STORAGE_KEY = "say-something-conversation-height-v1";

  function createConversationResize({
    element,
    handle,
    storage,
    windowObject = globalThis.window,
    minHeight = MIN_HEIGHT,
    maxHeight = MAX_HEIGHT,
    defaultHeight = DEFAULT_HEIGHT,
    storageKey = STORAGE_KEY,
  } = {}) {
    if (!element || !handle || !windowObject) return null;

    let activePointer = null;

    function currentHeight() {
      const measured = element.getBoundingClientRect?.().height;
      if (Number.isFinite(measured) && measured > 0) return measured;
      const inlineHeight = Number.parseFloat(element.style?.height || "");
      return Number.isFinite(inlineHeight) ? inlineHeight : defaultHeight;
    }

    function updateHandle(height = currentHeight()) {
      handle.setAttribute("aria-valuemin", String(minHeight));
      handle.setAttribute("aria-valuemax", String(maxHeight));
      handle.setAttribute("aria-valuenow", String(Math.round(height)));
    }

    function saveHeight(height) {
      try {
        storage?.setItem(storageKey, String(Math.round(height)));
      } catch {
        // Resizing still works when local storage is unavailable.
      }
    }

    function applyHeight(height, persist = false) {
      const nextHeight = Math.round(Math.min(maxHeight, Math.max(minHeight, height)));
      element.style.height = `${nextHeight}px`;
      updateHandle(nextHeight);
      if (persist) saveHeight(nextHeight);
      return nextHeight;
    }

    function reset() {
      try {
        storage?.removeItem(storageKey);
      } catch {
        // Resetting the visual size still works when local storage is unavailable.
      }
      element.style.height = "";
      updateHandle();
    }

    try {
      const savedHeight = storage?.getItem(storageKey);
      if (savedHeight !== null && savedHeight !== undefined && savedHeight.trim() !== "") {
        const parsedHeight = Number(savedHeight);
        if (Number.isFinite(parsedHeight)) applyHeight(parsedHeight);
      }
    } catch {
      // Use the CSS default when local storage is unavailable.
    }
    updateHandle();

    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      activePointer = {
        id: event.pointerId,
        startY: event.clientY,
        startHeight: currentHeight(),
      };
    });

    windowObject.addEventListener("pointermove", (event) => {
      if (!activePointer || event.pointerId !== activePointer.id) return;
      applyHeight(activePointer.startHeight + event.clientY - activePointer.startY);
    });

    const finishPointer = (event) => {
      if (!activePointer || event.pointerId !== activePointer.id) return;
      saveHeight(currentHeight());
      activePointer = null;
    };
    windowObject.addEventListener("pointerup", finishPointer);
    windowObject.addEventListener("pointercancel", finishPointer);

    handle.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 100 : 40;
      let nextHeight;
      if (event.key === "ArrowUp") nextHeight = currentHeight() + step;
      else if (event.key === "ArrowDown") nextHeight = currentHeight() - step;
      else if (event.key === "Home") nextHeight = minHeight;
      else if (event.key === "End") nextHeight = maxHeight;
      else return;

      event.preventDefault();
      applyHeight(nextHeight, true);
    });

    handle.addEventListener("dblclick", reset);

    return { reset };
  }

  return {
    DEFAULT_HEIGHT,
    MAX_HEIGHT,
    MIN_HEIGHT,
    STORAGE_KEY,
    createConversationResize,
  };
});
