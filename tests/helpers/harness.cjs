// Dependency-free checks of real controller/renderer code. Browser painting and
// hit testing still require Chrome; this intentionally does not pretend otherwise.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');

// Source assertions ignore attribute wrapping, while preserving text content.
function readMarkup() {
  return fs
    .readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<[^>]+>/g, (tag) =>
      tag.replace(/\s+/g, ' ').replace(/\s+(\/?>)$/, '$1'),
    );
}

// Existing regression cases exercise the retained grouped comparison; per-leg cases opt into the new default.
function boot({
  sequence = 'together',
  native = true,
  saved = null,
  blockedStorage = false,
  width = 720,
  height = 450,
  reducedMotion = true,
  viewTransitions = false,
} = {}) {
  const ids = [...readMarkup().matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  let drawCalls = 0,
    lastMatrix = null,
    painting = false,
    now = 0,
    nextFrame = 0;
  const paintMutations = [],
    textWrites = [],
    raf = new Map();
  const painted = [],
    geometry = [];
  const windowEvents = {},
    historyEntries = [{ state: null, url: '' }],
    transitions = [];
  let historyIndex = 0;
  const history = {
    get state() {
      return historyEntries[historyIndex].state;
    },
    pushState(state, title, url) {
      historyEntries.splice(++historyIndex);
      historyEntries.push({ state, url });
    },
    replaceState(state, title, url) {
      historyEntries[historyIndex] = { state, url };
    },
    back() {
      if (historyIndex > 0) {
        historyIndex--;
        windowEvents.popstate?.({ state: this.state });
      }
    },
    forward() {
      if (historyIndex < historyEntries.length - 1) {
        historyIndex++;
        windowEvents.popstate?.({ state: this.state });
      }
    },
  };
  function element(id) {
    const listeners = {};
    const el = {
      id,
      checked: false,
      disabled: false,
      hidden: false,
      value: '',
      style: {},
      dataset: {},
      children: [],
      addEventListener(name, callback) {
        (listeners[name] ||= []).push(callback);
      },
      dispatch(name, props = {}) {
        for (const callback of listeners[name] || [])
          callback({ target: this, ...props });
      },
      querySelector() {
        return elements[this.id.replace('label-', 'part-')];
      },
      focus() {
        this.focused = true;
      },
      click() {
        this.checked = !this.checked;
        this.dispatch('change');
      },
      setPointerCapture() {
        this.captured = true;
      },
      hasPointerCapture() {
        return this.captured;
      },
      releasePointerCapture() {
        this.captured = false;
      },
      setAttribute(name, value) {
        this[name] = value;
      },
      removeAttribute(name) {
        delete this[name];
      },
      getBoundingClientRect() {
        return { width, height, left: 0, top: 0 };
      },
      scrollIntoView(options) {
        (this.scrollRequests ||= []).push({
          ...options,
          focused: this.focused,
        });
      },
      parentElement: { append() {} },
    };
    return new Proxy(el, {
      set(target, key, value) {
        if (key === 'textContent' && id === 'view-caption')
          textWrites.push({ id, value });
        if (
          painting &&
          ['hidden', 'inert', 'textContent', 'innerHTML'].includes(key)
        )
          paintMutations.push({ id, key });
        target[key] = value;
        return true;
      },
    });
  }
  const elements = Object.fromEntries(ids.map((id) => [id, element(id)]));
  const requiredIds = [
    ...readMarkup().matchAll(/<input id="(part-[^"]+)"[^>]*\brequired\b/g),
  ].map((m) => m[1]);
  elements['parts-form'].checkValidity = () =>
    requiredIds.every(
      (id) =>
        !elements[id].required || elements[id].disabled || elements[id].checked,
    );
  elements['parts-form'].reportValidity = () => {
    elements['parts-form'].reported = true;
    return elements['parts-form'].checkValidity();
  };
  const steps = Array.from({ length: 4 }, (_, i) =>
    Object.assign(element(`step-${i}`), { dataset: { step: String(i) } }),
  );
  const joints = Array.from({ length: 4 }, (_, i) =>
    Object.assign(element(`joint-${i}`), { dataset: { joint: String(i) } }),
  );
  const panel = element('inventory-panel');
  const ctx = new Proxy(
    {},
    {
      get(target, name) {
        if (name === 'moveTo' || name === 'lineTo')
          return (x, y) => geometry.push([x, y]);
        if (name === 'ellipse')
          return (x, y, rx, ry) =>
            geometry.push([x - rx, y - ry], [x + rx, y + ry]);
        if (name === 'transform')
          return (...matrix) => {
            lastMatrix = matrix;
          };
        if (name === 'drawElementImage')
          return native
            ? (...args) => {
                drawCalls++;
                painted.push({
                  id: args[0].id,
                  args: args.slice(1),
                  matrix: lastMatrix,
                  opacity: ctx.globalAlpha,
                });
              }
            : undefined;
        return target[name] ?? (() => {});
      },
    },
  );
  elements.assembly.getContext = () => ctx;
  const flushPaint = () => {
    painting = true;
    try {
      elements.assembly.dispatch('paint');
    } finally {
      painting = false;
    }
  };
  if (native)
    elements.assembly.requestPaint = () => {
      if (!elements.assembly.deferPaint) flushPaint();
    };
  let stored = saved;
  function bitmapCanvas() {
    let width = 0,
      height = 0,
      current = [];
    const paths = [];
    const context = new Proxy(
      {
        beginPath() {
          current = [];
        },
        moveTo(x, y) {
          current.push([x, y]);
        },
        lineTo(x, y) {
          current.push([x, y]);
        },
        fill() {
          paths.push(current.map((p) => [...p]));
        },
        clearRect() {
          paths.length = 0;
        },
      },
      { get: (target, key) => target[key] ?? (() => {}) },
    );
    return {
      get width() {
        return width;
      },
      set width(value) {
        width = value;
        paths.length = 0;
      },
      get height() {
        return height;
      },
      set height(value) {
        height = value;
        paths.length = 0;
      },
      paths,
      getContext: () => context,
    };
  }
  const context = {
    console,
    structuredClone,
    URLSearchParams,
    location: {
      search: sequence === 'individual' ? '' : `?sequence=${sequence}`,
    },
    performance: { now: () => now },
    window: null,
    document: {
      getElementById: (id) => elements[id],
      createElement: bitmapCanvas,
      querySelectorAll: (selector) =>
        selector.includes('[data-joint]') ? joints : steps,
      querySelector: (selector) =>
        selector.includes('inventory-panel') ? panel : null,
      documentElement: {},
      addEventListener() {},
    },
    getComputedStyle: () => ({
      getPropertyValue: () => 'oklch(50% .01 90)',
      // Harness has no real CSSOM; scenes fall back to THEME_COLOR_FALLBACKS.
      color: '',
      backgroundColor: '',
    }),
    ResizeObserver: class {
      observe() {}
    },
    devicePixelRatio: 2,
    localStorage: {
      getItem() {
        if (blockedStorage) throw Error('blocked');
        return stored;
      },
      setItem(key, value) {
        if (blockedStorage) throw Error('blocked');
        stored = value;
      },
    },
    matchMedia: () => ({ matches: reducedMotion, addEventListener() {} }),
    requestAnimationFrame: (fn) => {
      raf.set(++nextFrame, fn);
      return nextFrame;
    },
    cancelAnimationFrame(id) {
      raf.delete(id);
    },
  };
  context.window = context;
  context.history = history;
  context.addEventListener = (name, fn) => {
    windowEvents[name] = fn;
  };
  if (viewTransitions)
    context.document.startViewTransition = (update) => {
      let resolve;
      const finished = new Promise((done) => {
        resolve = done;
      });
      const transition = {
        ready: Promise.resolve(),
        finished,
        update,
        finish: resolve,
        skipTransition: resolve,
      };
      transitions.push(transition);
      return transition;
    };
  vm.createContext(context);
  const scripts = [
    ...readMarkup().matchAll(/<script src="([^"?]+)(?:\?[^"\s]*)?"[^>]*>/g),
  ].map((match) => match[1]);
  const controllerIndex = scripts.indexOf('table.js');
  for (const script of scripts.slice(0, controllerIndex)) {
    vm.runInContext(fs.readFileSync(path.join(root, script), 'utf8'), context, {
      filename: script,
    });
  }
  const Renderer = context.TableScene;
  let scene;
  context.TableScene = class extends Renderer {
    constructor(...args) {
      super(...args);
      scene = this;
    }
  };
  vm.runInContext(
    fs.readFileSync(path.join(root, 'table.js'), 'utf8'),
    context,
  );
  function click(id) {
    assert.equal(elements[id].disabled, false);
    elements[id].dispatch('click');
    if (id === 'next' && elements['parts-form'].reportValidity())
      elements['parts-form'].dispatch('submit', { preventDefault() {} });
  }
  function check(id, value = true) {
    assert.equal(elements[id].disabled, false);
    elements[id].checked = value;
    elements[id].dispatch('change');
  }
  function inventory() {
    [
      'part-top',
      ...[1, 2, 3, 4].map((i) => `part-stud-${i}`),
      ...[1, 2, 3, 4].map((i) => `part-leg-${i}`),
      ...[1, 2, 3, 4].map((i) => `part-cam-${i}`),
      'part-screwdriver',
    ].forEach((id) => check(id));
  }
  return {
    scene,
    flushPaint,
    paintMutations,
    textWrites,
    history,
    historyEntries,
    transitions,
    tick(ms) {
      now = ms;
      const batch = [...raf.values()];
      raf.clear();
      for (const callback of batch) callback(now);
    },
    elements,
    steps,
    click,
    check,
    inventory,
    stored: () => stored,
    draws: () => drawCalls,
    context,
    painted,
    geometry,
    joints,
    panel,
  };
}

const partIds = [
  'part-top',
  ...['stud', 'leg', 'cam'].flatMap((name) =>
    [1, 2, 3, 4].map((i) => `part-${name}-${i}`),
  ),
  'part-screwdriver',
];

module.exports = { boot, partIds, readMarkup, root };
