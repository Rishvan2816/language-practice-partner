"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  DEFAULT_HEIGHT,
  MAX_HEIGHT,
  MIN_HEIGHT,
  STORAGE_KEY,
  createConversationResize,
} = require("../public/conversation-resize");

class FakeTarget {
  constructor() {
    this.listeners = new Map();
    this.attributes = {};
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  dispatch(type, event = {}) {
    for (const listener of this.listeners.get(type) || []) {
      listener({ preventDefault() {}, ...event });
    }
  }
}

function setup(savedHeight = null) {
  const element = {
    style: { height: "" },
    measuredHeight: DEFAULT_HEIGHT,
    getBoundingClientRect() {
      return { height: Number.parseFloat(this.style.height) || this.measuredHeight };
    },
  };
  const handle = new FakeTarget();
  const windowObject = new FakeTarget();
  const values = new Map();
  if (savedHeight !== null) values.set(STORAGE_KEY, String(savedHeight));
  const storage = {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    removeItem(key) {
      values.delete(key);
    },
  };
  const controller = createConversationResize({ element, handle, storage, windowObject });
  return { controller, element, handle, values, windowObject };
}

test("restores a saved panel height and exposes its accessible range", () => {
  const { element, handle } = setup(760);
  assert.equal(element.style.height, "760px");
  assert.equal(handle.attributes["aria-valuemin"], String(MIN_HEIGHT));
  assert.equal(handle.attributes["aria-valuemax"], String(MAX_HEIGHT));
  assert.equal(handle.attributes["aria-valuenow"], "760");
});

test("pointer dragging resizes the panel and saves the chosen height", () => {
  const { element, handle, values, windowObject } = setup();
  handle.dispatch("pointerdown", { pointerId: 4, button: 0, clientY: 300 });
  windowObject.dispatch("pointermove", { pointerId: 4, clientY: 385 });
  windowObject.dispatch("pointerup", { pointerId: 4 });
  assert.equal(element.style.height, `${DEFAULT_HEIGHT + 85}px`);
  assert.equal(values.get(STORAGE_KEY), String(DEFAULT_HEIGHT + 85));
});

test("keyboard resizing is bounded and double-click restores the CSS default", () => {
  const { controller, element, handle, values } = setup(MIN_HEIGHT);
  handle.dispatch("keydown", { key: "ArrowDown" });
  assert.equal(element.style.height, `${MIN_HEIGHT}px`);
  handle.dispatch("keydown", { key: "ArrowUp", shiftKey: true });
  assert.equal(element.style.height, `${MIN_HEIGHT + 100}px`);
  handle.dispatch("keydown", { key: "End" });
  assert.equal(element.style.height, `${MAX_HEIGHT}px`);
  assert.equal(values.get(STORAGE_KEY), String(MAX_HEIGHT));
  handle.dispatch("dblclick");
  assert.equal(element.style.height, "");
  assert.equal(values.has(STORAGE_KEY), false);

  controller.reset();
  assert.equal(element.style.height, "");
});
