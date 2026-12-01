const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { root } = require('./helpers/harness.cjs');

function bootBookcase() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  const elements = {};
  for (const id of ids) {
    const listeners = {};
    elements[id] = {
      id,
      checked: false,
      disabled: false,
      hidden: false,
      value: id.includes('range') ? '0' : '',
      textContent: '',
      style: {},
      dataset: {},
      children: [],
      className: '',
      required: /book-part-/.test(id),
      addEventListener(name, fn) {
        (listeners[name] ||= []).push(fn);
      },
      dispatch(name, props = {}) {
        for (const fn of listeners[name] || [])
          fn({ target: this, preventDefault() {}, ...props });
      },
      setAttribute(k, v) {
        this[k] = v;
      },
      removeAttribute(k) {
        delete this[k];
      },
      focus() {
        this.focused = true;
      },
      querySelector(sel) {
        if (sel === 'input') return this;
        return null;
      },
      closest() {
        return this;
      },
      getBoundingClientRect() {
        return { width: 720, height: 450, left: 0, top: 0 };
      },
      parentElement: {
        append(child) {
          this.last = child;
        },
      },
    };
  }
  elements['book-parts-form'].checkValidity = () =>
    Object.values(elements)
      .filter((el) => el.required)
      .every((el) => el.checked || el.disabled);
  elements['book-parts-form'].reportValidity = () =>
    elements['book-parts-form'].checkValidity();

  let stored = null;
  const painted = [];
  const ctx = new Proxy(
    {},
    {
      get(target, name) {
        if (name === 'drawElementImage')
          return (...args) => painted.push(args[0]?.id);
        return target[name] ?? (() => {});
      },
    },
  );
  elements['book-assembly'].getContext = () => ctx;
  elements['book-assembly'].requestPaint = () => {
    elements['book-assembly'].dispatch('paint');
  };
  elements['book-assembly'].dataset = {};

  const bookRoot = {
    querySelectorAll(sel) {
      if (sel === '[data-book-step]')
        return [0, 1, 2, 3, 4].map((i) => {
          const el = elements[`book-step-${i}`] || {
            dataset: { bookStep: String(i) },
            disabled: false,
            textContent: String(i + 1),
            setAttribute() {},
            removeAttribute() {},
            addEventListener(name, fn) {
              (this._l ||= {})[name] = fn;
            },
          };
          el.dataset = el.dataset || { bookStep: String(i) };
          if (!elements[`__step${i}`]) {
            elements[`__step${i}`] = el;
            el.addEventListener?.('click', () => {});
          }
          return el;
        });
      return [];
    },
  };
  // Provide step buttons the app queries from root.
  const stepButtons = [0, 1, 2, 3, 4].map((i) => {
    const listeners = {};
    return {
      dataset: { bookStep: String(i) },
      disabled: i > 0,
      textContent: String(i + 1),
      setAttribute() {},
      removeAttribute() {},
      addEventListener(name, fn) {
        (listeners[name] ||= []).push(fn);
      },
      click() {
        for (const fn of listeners.click || []) fn();
      },
    };
  });
  bookRoot.querySelectorAll = (sel) =>
    sel === '[data-book-step]' ? stepButtons : [];

  function bitmapCanvas() {
    let width = 0,
      height = 0;
    const context2d = new Proxy(
      {
        beginPath() {},
        moveTo() {},
        lineTo() {},
        fill() {},
        stroke() {},
        clearRect() {},
        drawImage() {},
        save() {},
        restore() {},
        setTransform() {},
        transform() {},
        fillRect() {},
        strokeRect() {},
        clip() {},
        scale() {},
        translate() {},
      },
      { get: (target, key) => target[key] ?? (() => {}) },
    );
    return {
      get width() {
        return width;
      },
      set width(value) {
        width = value;
      },
      get height() {
        return height;
      },
      set height(value) {
        height = value;
      },
      getContext: () => context2d,
    };
  }
  const created = [];
  const context = {
    console,
    structuredClone,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    devicePixelRatio: 1,
    localStorage: {
      getItem: () => stored,
      setItem(k, v) {
        stored = v;
        this.lastKey = k;
      },
      lastKey: null,
    },
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => 'oklch(50% .01 90)' }),
    ResizeObserver: class {
      observe() {}
    },
    document: {
      getElementById: (id) =>
        id === 'furniture-hyllbjorn' ? bookRoot : elements[id],
      createElement(tag) {
        if (tag === 'canvas') return bitmapCanvas();
        const el = {
          tagName: String(tag).toUpperCase(),
          type: '',
          id: '',
          name: '',
          value: '',
          required: false,
          className: '',
          checked: false,
          textContent: '',
          dataset: {},
          children: [],
          setAttribute(k, v) {
            this[k] = v;
          },
          append(...kids) {
            for (const kid of kids) {
              this.children.push(kid);
              if (kid?.id) elements[kid.id] = kid;
            }
          },
          querySelector(sel) {
            if (sel === 'input')
              return this.children.find((c) => c.tagName === 'INPUT') || null;
            return null;
          },
          closest(sel) {
            if (sel === 'label' && this.tagName === 'LABEL') return this;
            return null;
          },
          addEventListener() {},
        };
        created.push(el);
        return el;
      },
      documentElement: {},
      addEventListener() {},
    },
    window: null,
  };
  context.window = context;
  bookRoot.append = () => {};
  const registerHardware = (child) => {
    created.push(child);
    if (child?.id) {
      elements[child.id] = {
        ...elements[child.id],
        ...child,
        checked: false,
        required: true,
        addEventListener(name, fn) {
          (this._l ||= {})[name] = fn;
        },
        dispatch(name) {
          this._l?.[name]?.({ target: this });
        },
        querySelector:
          child.querySelector?.bind(child) ||
          ((sel) =>
            sel === 'input'
              ? child.children?.find((c) => c.tagName === 'INPUT') || child
              : null),
      };
    }
    // Nested inputs inside drawable labels must resolve by id.
    for (const nested of child?.children || []) {
      if (nested?.id) {
        elements[nested.id] = {
          ...nested,
          checked: false,
          required: true,
          addEventListener(name, fn) {
            (this._l ||= {})[name] = fn;
          },
          closest(sel) {
            if (sel === 'label') return elements[child.id] || child;
            return null;
          },
        };
      }
    }
  };
  elements['book-hardware-mount'].append = registerHardware;
  elements['book-hardware-mount'].dataset = {};
  elements['book-parts-form'].append = registerHardware;
  // Drawable hardware labels must mount under the canvas (production path).
  elements['book-assembly'].append = registerHardware;

  vm.createContext(context);
  // Minimal Flatpack timing + math from real sources, then bookcase stack.
  const scripts = [
    'assembly-timing.js',
    'scene/math.js',
    'scene/model.js',
    'scene/geometry.js',
    'scene/poses.js',
    'scene/camera.js',
    'scene/controls.js',
    'scene/effects.js',
    'scene.js',
    'bookcase-timing.js',
    'bookcase/model.js',
    'bookcase/poses.js',
    'bookcase/scene.js',
    'bookcase/app.js',
  ];
  for (const script of scripts) {
    vm.runInContext(
      fs.readFileSync(path.join(root, script), 'utf8'),
      context,
      { filename: script },
    );
  }
  return { context, elements, stepButtons, created, getStored: () => stored };
}

test('bookcase storage key is isolated from the table', () => {
  const { context, elements } = bootBookcase();
  context.Flatpack.bookcaseApp.bind();
  assert.equal(context.Flatpack.bookcaseApp.key, 'flatpack-lab:hyllbjorn:v1');
  assert.ok(elements['book-assembly']);
  assert.ok(context.Flatpack.bookcaseApp.scene);
});

test('bookcase inventory gates the next step and scrub builds poses', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  assert.equal(app.canGo(1), false);
  assert.equal(app.parts.length, 86, 'tracks full BILLY packing-list instances');
  app.state.parts = app.state.parts.map(() => true);
  app.state.bypassInventory = false;
  app.state.completed[0] = true;
  app.partsForm.checkValidity = () => true;
  assert.equal(app.canGo(1), true);
  app.setPreview(0);
  assert.equal(app.scene.amount, 0);
  app.setPreview(100);
  assert.ok(app.scene.amount >= 0.99);
  assert.ok(Array.isArray(app.scene.faces));
  assert.ok(app.scene.faces.length > 10);
  app.save();
  assert.match(context.localStorage.lastKey || '', /hyllbjorn/);
});

test('packing-list hardware labels mount under the bookcase canvas', () => {
  const { context, elements, created } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  assert.ok(
    created.some(
      (el) => el.id === 'label-book-part-dowel-1' || el.tagName === 'LABEL',
    ),
    'drawable dowel labels are created',
  );
  assert.ok(
    elements['book-part-dowel-1'],
    'dowel checkbox is registered for inventory',
  );
  assert.ok(
    elements['book-part-pin-1'] && elements['book-part-fastener-1'],
    'pin and fastener checkboxes are registered',
  );
  // Labels resolve through canvasPartIds → scene.labels for hit targets.
  assert.ok(app.scene.labels[36], 'dowel label slotted for canvas picking');
  assert.ok(app.scene.labels[52], 'pin label slotted for canvas picking');
  assert.ok(app.scene.labels[68], 'fastener label slotted for canvas picking');
});

test('exploded tray shows every packing-list fastener count', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  app.scene.amount = 0;
  app.scene.build();
  const parts = new Map();
  for (const f of app.scene.faces) {
    if (f.stroke || f.el) continue;
    if (!parts.has(f.kind)) parts.set(f.kind, new Set());
    parts.get(f.kind).add(f.partIndex);
  }
  assert.equal(parts.get('camscrew')?.size, 12, '12 cam screws on tray');
  assert.equal(parts.get('cam')?.size, 12, '12 cam locks on tray');
  assert.equal(parts.get('dowel')?.size, 16, '16 dowels on tray');
  assert.equal(parts.get('pin')?.size, 16, '16 shelf pins on tray');
  assert.equal(parts.get('fastener')?.size, 18, '18 back fasteners on tray');
  assert.equal(parts.get('screwdriver')?.size, 1, 'screwdriver on tray');
});

test('bookcase 1× Assemble matches TIGERTASS wall-clock and speed shortens it', () => {
  const { context } = bootBookcase();
  const timing = context.Flatpack.bookcaseTiming;
  const tableMs = context.Flatpack.timing.mapTimeline(100, false);
  assert.equal(timing.mapTimeline(100), 43900);
  assert.equal(tableMs, 43900);
  assert.ok(timing.speedOptions.includes(1.5));
  const full = timing.mapTimeline(100) - timing.mapTimeline(0);
  assert.equal(full / 1.5, 43900 / 1.5);
});

test('axialX rolls around the shaft instead of yawing around vertical', () => {
  const { context } = bootBookcase();
  const { axialX } = context.Flatpack.math;
  const center = [100, 200, 50];
  const tipNeg = axialX(center, -1, 0)([0, 0, 10]);
  // Shaft +Z maps along +X when tipping left (tip −X).
  // Element-wise: vm realm Arrays are not deepEqual to outer literals.
  assert.equal(tipNeg[0], 110);
  assert.equal(tipNeg[1], 200);
  assert.equal(tipNeg[2], 50);
  const rolled = axialX(center, -1, Math.PI / 2)([8, 0, 10]);
  // Roll moves the off-axis point around X; X stays put, Y/Z swap.
  assert.equal(rolled[0], 110);
  assert.ok(Math.abs(rolled[1] - 208) < 1e-9);
  assert.ok(Math.abs(rolled[2] - 50) < 1e-9);
});

/** Prep amount for cam-screw index + pass (dowels occupy the first 28%). */
function screwAmount(prepared, index, pass) {
  const window = 0.28;
  return prepared * (window + ((index + pass) / 12) * (1 - window));
}

test('screwdriver rests horizontally above the hardware tray at the start', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  app.scene.amount = 0;
  app.scene.build();
  const grips = app.scene.faces.filter(
    (f) =>
      f.kind === 'screwdriver' &&
      f.stroke &&
      f.weight === 1.5 &&
      f.points?.length === 2,
  );
  assert.ok(grips.length >= 4);
  const xs = grips.flatMap((f) => f.points.map((p) => p[0]));
  const zs = grips.flatMap((f) => f.points.map((p) => p[2]));
  const span = (vals) => Math.max(...vals) - Math.min(...vals);
  assert.ok(
    span(xs) > span(zs),
    'resting screwdriver shaft lies horizontal, not upright',
  );
  const meanZ = zs.reduce((s, v) => s + v, 0) / zs.length;
  assert.ok(meanZ > 60, 'screwdriver sits above the tray hardware');
});

test('exploded side panels lie flat and clear of tray hardware', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  app.scene.amount = 0;
  app.scene.build();
  const sides = app.scene.faces.filter(
    (f) => f.kind === 'side' && !f.stroke && !f.el,
  );
  assert.ok(sides.length > 0);
  const zs = sides.flatMap((f) => f.points.map((p) => p[2]));
  const spanZ = Math.max(...zs) - Math.min(...zs);
  const xs = sides.flatMap((f) => f.points.map((p) => p[0]));
  const spanX = Math.max(...xs) - Math.min(...xs);
  assert.ok(
    spanX > spanZ * 2,
    'side panels lie flat (tall dimension along the floor)',
  );
  const sideMaxZ = Math.max(...zs);
  const hw = app.scene.faces.filter(
    (f) =>
      ['camscrew', 'cam', 'dowel', 'pin', 'fastener'].includes(f.kind) &&
      !f.stroke &&
      !f.el,
  );
  const hwZs = hw.flatMap((f) => f.points.map((p) => p[2]));
  assert.ok(
    sideMaxZ < 80,
    'flat sides stay low so they do not cover tray hardware',
  );
  assert.ok(Math.max(...hwZs) < 80, 'tray hardware stays on the floor plane');
});

test('hammer appears while driving back fasteners', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  const phase = context.Flatpack.bookcaseTiming.unitPhase;
  const mid =
    phase.frameClosed + (phase.backFitted - phase.frameClosed) * 0.55;
  app.scene.amount = mid;
  app.scene.build();
  const hammer = app.scene.faces.filter((f) => f.kind === 'hammer');
  assert.ok(hammer.length > 0, 'hammer is drawn during back nailing');
  assert.ok(
    Math.abs(app.scene.yaw) > 1,
    'case is turned to show the back while nailing',
  );
});

test('screwdriver turns on its shaft while driving sideways cam screws', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  const phase = context.Flatpack.bookcaseTiming.unitPhase;
  // Mid-drive after insert (drive starts at screwPass ≥ 0.48).
  app.scene.amount = screwAmount(phase.prepared, 2, 0.7);
  app.scene.build();
  const grips = app.scene.faces.filter(
    (f) =>
      f.kind === 'screwdriver' &&
      f.stroke &&
      f.weight === 1.5 &&
      f.points?.length === 2,
  );
  assert.ok(grips.length >= 4, 'handle grip lines are drawn while driving');
  const xs = grips.flatMap((f) => f.points.map((p) => p[0]));
  const ys = grips.flatMap((f) => f.points.map((p) => p[1]));
  const zs = grips.flatMap((f) => f.points.map((p) => p[2]));
  const span = (vals) => Math.max(...vals) - Math.min(...vals);
  assert.ok(span(xs) > span(zs), 'shaft lies along X into the side panel');
  assert.ok(span(xs) > span(ys), 'shaft is longer along X than across Y');
  app.scene.amount = screwAmount(phase.prepared, 2, 0.55);
  app.scene.build();
  const early = app.scene.faces
    .filter(
      (f) => f.kind === 'screwdriver' && f.stroke && f.weight === 1.5,
    )
    .flatMap((f) => f.points);
  app.scene.amount = screwAmount(phase.prepared, 2, 0.85);
  app.scene.build();
  const late = app.scene.faces
    .filter(
      (f) => f.kind === 'screwdriver' && f.stroke && f.weight === 1.5,
    )
    .flatMap((f) => f.points);
  assert.equal(early.length, late.length);
  const dx = early.reduce((s, p, i) => s + Math.abs(p[0] - late[i][0]), 0);
  const dy = early.reduce((s, p, i) => s + Math.abs(p[1] - late[i][1]), 0);
  const dz = early.reduce((s, p, i) => s + Math.abs(p[2] - late[i][2]), 0);
  assert.ok(dy + dz > dx * 3, 'turn rolls around the shaft, not yaw around Z');
});

test('cam screws seat into the side panel before the driver turns them', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  const phase = context.Flatpack.bookcaseTiming.unitPhase;
  const model = context.Flatpack.bookcaseModel;
  // Approach / insert only — drive has not started (screwPass 0.35).
  app.scene.amount = screwAmount(phase.prepared, 0, 0.35);
  app.scene.build();
  // Only the active screw (index 0 → partIndex 11), not the tray stack.
  const screws = app.scene.faces.filter(
    (f) => f.kind === 'camscrew' && f.partIndex === 11 && !f.stroke,
  );
  assert.ok(screws.length > 0);
  const xs = screws.flatMap((f) => f.points.map((p) => p[0]));
  const meanX = xs.reduce((s, v) => s + v, 0) / xs.length;
  // Left panel is exploded outward; the active screw tracks that panel.
  const panelX = -model.sideOffset - 420;
  assert.ok(
    Math.abs(meanX - panelX) < model.thickness * 2,
    'active screw stays at the side panel while seating',
  );
  // First screw: driver stays hidden until the tip is in the wood (TIGERTASS).
  const toolFaces = app.scene.faces.filter((f) => f.kind === 'screwdriver');
  assert.equal(
    toolFaces.length,
    0,
    'screwdriver is hidden until the first screw is seated',
  );
});

test('assembled bookcase uses isometric near/far paint order', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  app.scene.width = 720;
  app.scene.height = 450;
  app.scene.yaw = 0;
  app.scene.amount = 1;
  app.scene.build();
  app.scene.draw();
  const faces = app.scene.faces;
  const kinds = faces.map((f) => f.kind);
  const lastBack = kinds.lastIndexOf('back');
  const firstShelf = kinds.indexOf('shelf');
  assert.ok(lastBack >= 0 && firstShelf >= 0, 'back and shelves are drawn');
  assert.ok(
    lastBack < firstShelf,
    'back panel is painted before shelves (behind them)',
  );
  // Identify near/far sides from world X (yaw 0: +X is nearer in this camera).
  const sideCenters = new Map();
  for (const f of faces) {
    if (f.kind !== 'side' || f.stroke || f.el) continue;
    const xs = f.points.map((p) => p[0]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    sideCenters.set(
      f.partIndex,
      (sideCenters.get(f.partIndex) || 0) * 0.5 + cx * 0.5,
    );
  }
  assert.equal(sideCenters.size, 2, 'both side panels drawn');
  const [farId, nearId] = [...sideCenters.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([id]) => id);
  const lastFar = Math.max(
    ...faces.map((f, i) => (f.partIndex === farId ? i : -1)),
  );
  const lastNear = Math.max(
    ...faces.map((f, i) => (f.partIndex === nearId ? i : -1)),
  );
  const lastShelf = kinds.lastIndexOf('shelf');
  const firstShelfIdx = kinds.indexOf('shelf');
  assert.ok(
    lastFar < firstShelfIdx,
    'far side paints before shelves (shelves cover far panel)',
  );
  assert.ok(
    lastShelf < lastNear,
    'near side paints after shelves (covers shelf ends)',
  );
});

test('shelf pins seat inside the side panels when fitted', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  const model = context.Flatpack.bookcaseModel;
  app.scene.amount = 1;
  app.scene.build();
  const pins = app.scene.faces.filter((f) => f.kind === 'pin' && !f.stroke);
  assert.ok(pins.length > 0);
  const xs = pins.map(
    (f) => f.points.reduce((s, p) => s + p[0], 0) / f.points.length,
  );
  for (const x of xs) {
    const dist = Math.abs(Math.abs(x) - model.sideOffset);
    // Proud heads sit on the inner face and may extend a few mm into the bay.
    assert.ok(
      dist <= model.thickness + 2,
      'pin lies in the side face / proud-head zone',
    );
  }
});

test('driven cam screws keep the head inside and tip short of the outer face', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  const model = context.Flatpack.bookcaseModel;
  const phase = context.Flatpack.bookcaseTiming.unitPhase;
  // End of prep — all cam screws driven into the (still exploded) sides.
  app.scene.amount = phase.prepared;
  app.scene.build();
  const screws = app.scene.faces.filter(
    (f) => f.kind === 'camscrew' && f.partIndex === 11 && !f.stroke,
  );
  const xs = screws.flatMap((f) => f.points.map((p) => p[0]));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const panelX = -model.sideOffset - 420;
  const outerFace = panelX - model.thickness / 2;
  const innerFace = panelX + model.thickness / 2;
  // Tip is the more-outer extent; must stay inside the outer face.
  assert.ok(minX > outerFace - 0.5, 'tip does not pierce the outer face');
  // Head is the more-inner extent; stays proud of the inner face into the case.
  assert.ok(maxX > innerFace, 'head stays proud on the inner face');
});

test('cams recess into board faces rather than floating above them', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  app.scene.amount = 1;
  app.scene.build();
  const cams = app.scene.faces.filter(
    (f) => f.kind === 'cam' && f.partIndex === 23 && !f.stroke,
  );
  assert.ok(cams.length > 0);
  const zs = cams.flatMap((f) => f.points.map((p) => p[2]));
  const boardTop = context.Flatpack.bookcaseModel.boardZ.bottom +
    context.Flatpack.bookcaseModel.thickness / 2;
  const maxZ = Math.max(...zs);
  // Cam top should be near the board face, not hovering centimeters above.
  assert.ok(
    maxZ < boardTop + 3,
    'cam does not float above the board face',
  );
  assert.ok(Math.min(...zs) < boardTop, 'cam body sits down in the hole');
});

test('screwdriver reappears at the next screw instead of returning to the tray', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  const phase = context.Flatpack.bookcaseTiming.unitPhase;
  // Second screw, early in the pass — tool should already be at the work site.
  app.scene.amount = screwAmount(phase.prepared, 1, 0.15);
  app.scene.build();
  const grips = app.scene.faces.filter(
    (f) => f.kind === 'screwdriver' && f.stroke && f.weight === 1.5,
  );
  assert.ok(grips.length >= 4, 'tool stays visible between screws');
  const meanY =
    grips.flatMap((f) => f.points.map((p) => p[1])).reduce((s, v) => s + v, 0) /
    grips.flatMap((f) => f.points).length;
  // Tray sits near y ≈ -560; work sites are up on the side panels.
  assert.ok(
    meanY > -200,
    'tool is at the next screw, not back on the tray',
  );
});

test('assembled joint hardware keeps proud screw heads without buried shafts', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  app.scene.width = 720;
  app.scene.height = 450;
  app.scene.amount = 1;
  app.scene.build();
  app.scene.draw();
  const kinds = app.scene.faces.map((f) => f.kind);
  assert.ok(kinds.includes('camscrew'), 'proud cam-screw heads stay visible');
  assert.ok(!kinds.includes('dowel'), 'dowels stay inside joints when closed');
  // Head-only: far fewer faces than a full threaded screw (~30+).
  const screwFaces = app.scene.faces.filter(
    (f) => f.kind === 'camscrew' && f.partIndex === 11 && !f.stroke,
  );
  assert.ok(screwFaces.length > 0 && screwFaces.length < 40, 'shaft is clipped');
  assert.ok(kinds.includes('cam'), 'cams remain visible when locked');
  assert.ok(kinds.includes('pin'), 'proud shelf pins remain visible');
});

test('assembled cams are quarter-turned locked', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  const phase = context.Flatpack.bookcaseTiming.unitPhase;
  // Seated but not yet turned (start of first cam pass).
  const frameSpan = phase.frameClosed - phase.prepared;
  app.scene.amount = phase.prepared + frameSpan * 0.56;
  app.scene.build();
  const unlocked = app.scene.faces.find(
    (f) => f.kind === 'cam' && f.partIndex === 23 && f.stroke && f.weight === 3,
  );
  assert.ok(unlocked, 'unlocked cam has a slot stroke');
  const u = unlocked.points;
  const unlockedAlongX = Math.abs(u[0][0] - u[1][0]) > Math.abs(u[0][1] - u[1][1]);
  // Fully assembled — every cam quarter-turned.
  app.scene.amount = 1;
  app.scene.build();
  const locked = app.scene.faces.find(
    (f) => f.kind === 'cam' && f.partIndex === 23 && f.stroke && f.weight === 3,
  );
  assert.ok(locked, 'locked cam has a slot stroke');
  const l = locked.points;
  const lockedAlongX = Math.abs(l[0][0] - l[1][0]) > Math.abs(l[0][1] - l[1][1]);
  assert.notEqual(
    unlockedAlongX,
    lockedAlongX,
    'quarter-turn rotates the cam slot 90°',
  );
});

test('boards seat while sides stay wide so volumes do not phase', () => {
  const { context } = bootBookcase();
  const app = context.Flatpack.bookcaseApp;
  app.bind();
  const phase = context.Flatpack.bookcaseTiming.unitPhase;
  const model = context.Flatpack.bookcaseModel;
  // Boards seated, sides not yet closing (frame ≈ 0.4 of frame window).
  const frameSpan = phase.frameClosed - phase.prepared;
  app.scene.amount = phase.prepared + frameSpan * 0.4;
  app.scene.build();
  const bottom = app.scene.faces.filter(
    (f) => f.kind === 'bottom' && !f.stroke && !f.el,
  );
  const left = app.scene.faces.filter(
    (f) => f.kind === 'side' && f.partIndex === 0 && !f.stroke && !f.el,
  );
  assert.ok(bottom.length && left.length);
  const boardX =
    bottom.flatMap((f) => f.points.map((p) => p[0])).reduce((s, v) => s + v, 0) /
    bottom.flatMap((f) => f.points).length;
  const sideX =
    left.flatMap((f) => f.points.map((p) => p[0])).reduce((s, v) => s + v, 0) /
    left.flatMap((f) => f.points).length;
  assert.ok(Math.abs(boardX) < 20, 'boards have moved into the case footprint');
  assert.ok(
    sideX < -model.sideOffset - 100,
    'sides are still wide while boards seat',
  );
});
