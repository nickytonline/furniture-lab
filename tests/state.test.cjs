// Dependency-free checks of real controller/renderer code. Browser painting and
// hit testing still require Chrome; this intentionally does not pretend otherwise.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');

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
        selector === '[data-joint]' ? joints : steps,
      querySelector: () => panel,
      documentElement: {},
      addEventListener() {},
    },
    getComputedStyle: () => ({ getPropertyValue: () => 'oklch(50% .01 90)' }),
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

test('assembly narration changes only for new actions, not frames or checklist renders', () => {
  for (const sequence of ['individual', 'together']) {
    const app = boot({ sequence, reducedMotion: false });
    app.textWrites.length = 0;
    app.click('play');
    for (const time of [
      1000, 1100, 3000, 3100, 18000, 18100, 24600, 24700, 37500, 37600, 43900,
    ]) {
      app.tick(time);
      app.check('part-leg-1', !app.elements['part-leg-1'].checked);
    }
    assert.deepEqual(
      app.textWrites.map((write) => write.value),
      [
        'Turn the tabletop face down',
        'Fit the screws',
        'Insert the cam locks',
        sequence === 'individual' ? 'Tighten leg 1 of 4' : 'Fit the legs',
        'Rotate to the other side',
        'Assembly complete',
      ],
      'each action produces one caption mutation even when render runs again',
    );
    app.textWrites.length = 0;
    for (const value of [87, 88, 90, 91]) {
      app.elements['assembly-range'].value = String(value);
      app.elements['assembly-range'].dispatch('input');
    }
    assert.deepEqual(
      app.textWrites.map((write) => write.value),
      [
        'Rotate to the other side',
        sequence === 'individual'
          ? 'Tighten leg 3 of 4'
          : 'Tighten the remaining cams',
      ],
      'scrubbing can revisit an action without repeating it within the same phase',
    );
  }
});

test('default sequence secures the first pair then fits both remaining legs before rotating to tighten', () => {
  const app = boot({ sequence: 'individual', reducedMotion: false }),
    scene = app.scene;
  const center = (points) =>
    points[0].map((_, i) =>
      points.reduce((sum, p) => sum + p[i] / points.length, 0),
    );
  const leg = (index) => {
    scene.build();
    return scene.faces
      .filter(
        (f) => f.partIndex === 5 + index && !f.el && !f.stroke && !f.decal,
      )
      .map((f) => f.points);
  };
  app.click('play');
  app.tick(21600);
  const loose = [0, 1, 2, 3].map(leg);
  assert.equal(scene.sequential, true);
  assert.equal(
    app.elements['step-title'].textContent,
    'Fit and tighten the legs.',
  );
  for (const [i, start] of [21600, 26100].entries()) {
    app.tick(start + 1000);
    assert.notDeepEqual(
      leg(i),
      loose[i],
      'the current leg travels toward its socket',
    );
    assert.equal(scene.camTurns[i], 0, 'a moving leg is not locked');
    assert.ok(
      scene.camTurns.slice(0, i).every((v) => v === 1),
      'earlier legs are locked first',
    );
    for (let j = i + 1; j < 4; j++)
      assert.deepEqual(leg(j), loose[j], 'later legs wait in inventory');
    const camera = [scene.scale, scene.ox, scene.oy];
    app.tick(start + 3000);
    const seated = leg(i);
    assert.equal(
      scene.camTurns[i],
      0,
      'three seconds of placement finish before tightening',
    );
    app.tick(start + 3750);
    assert.ok(
      leg(i)
        .flat(2)
        .every((v, k) => Math.abs(v - seated.flat(2)[k]) < 1e-8),
      'tightening never moves or spins the leg',
    );
    assert.ok(Math.abs(scene.camTurns[i] - 0.5) < 1e-8);
    assert.equal(scene.camTool.index, i);
    assert.deepEqual(
      [scene.scale, scene.ox, scene.oy],
      camera,
      'placement and tightening share a steady camera',
    );
    const blade = scene.faces.find((f) => f.kind === 'screwdriver');
    const slot = scene.faces.find(
      (f) => f.partIndex === 9 + i && f.stroke && f.weight === 2.8,
    );
    const tip = center(blade.points),
      head = center(slot.points);
    assert.ok(
      Math.hypot(...tip.map((v, k) => v - head[k])) < 1e-8,
      'the driver stays seated in the matching cam',
    );
    for (let j = i + 1; j < 4; j++) assert.deepEqual(leg(j), loose[j]);
    app.tick(start + 4500);
    assert.equal(scene.camTurns[i], 1);
    assert.ok(
      !scene.faces.some((f) => f.kind === 'screwdriver'),
      'driver stays hidden between cam passes',
    );
    assert.ok(partIds.every((id) => !app.elements[id].checked));
  }
  const camera = [scene.scale, scene.ox, scene.oy];
  for (const [offset, start] of [30600, 33600].entries()) {
    const i = offset + 2;
    app.tick(start + 1000);
    assert.notDeepEqual(
      leg(i),
      loose[i],
      'each remaining leg travels to its screw',
    );
    assert.equal(
      app.elements['rotation-range'].value,
      '0',
      'keep the original view during placement',
    );
    assert.equal(
      app.elements['view-caption'].textContent,
      `Fit leg ${i + 1} of 4`,
    );
    assert.deepEqual(
      Array.from(scene.camTurns),
      [1, 1, 0, 0],
      'second pair stays unlocked until after the turn',
    );
    assert.ok(
      !scene.faces.some((f) => f.kind === 'screwdriver'),
      'tool stays hidden during placement',
    );
    app.tick(start + 3000);
    assert.deepEqual(
      [scene.scale, scene.ox, scene.oy],
      camera,
      'placement keeps the camera steady',
    );
  }
  assert.equal(app.elements['legs-assembly'].textContent, '4 / 4 fitted');
  const seated = [0, 1, 2, 3].map(leg);
  app.tick(37500);
  assert.ok(
    Math.abs(Number(app.elements['rotation-range'].value) - 90) < 1e-8,
    'turn only after all four legs are seated',
  );
  assert.equal(
    app.elements['view-caption'].textContent,
    'Rotate to the other side',
  );
  for (const [offset, start] of [38400, 39900].entries()) {
    const i = offset + 2;
    app.tick(start + 750);
    assert.equal(app.elements['rotation-range'].value, '-180');
    assert.equal(
      app.elements['view-caption'].textContent,
      `Tighten leg ${i + 1} of 4`,
    );
    assert.ok(Math.abs(scene.camTurns[i] - 0.5) < 1e-8);
    for (let j = 0; j < 4; j++)
      assert.ok(
        leg(j)
          .flat(2)
          .every((v, k) => Math.abs(v - seated[j].flat(2)[k]) < 1e-8),
        'all legs remain seated while the cams tighten',
      );
    const blade = scene.faces.find((f) => f.kind === 'screwdriver');
    const slot = scene.faces.find(
      (f) => f.partIndex === 9 + i && f.stroke && f.weight === 2.8,
    );
    assert.ok(
      Math.hypot(
        ...center(blade.points).map((v, k) => v - center(slot.points)[k]),
      ) < 1e-8,
    );
    app.tick(start + 1500);
    assert.equal(scene.camTurns[i], 1);
  }
  app.tick(43900);
  assert.equal(scene.amount, 1);
  assert.equal(app.elements.progress.value, 4);
  assert.equal(app.elements['sequence-individual']['aria-current'], 'page');
});

test('per-leg guided steps prepare cams then fit and tighten, with reduced motion and history', () => {
  const app = boot({ sequence: 'individual' });
  app.inventory();
  app.click('next');
  assert.equal(app.scene.amount, 0.42);
  app.click('next');
  assert.equal(app.scene.amount, 0.56);
  assert.equal(app.elements['step-title'].textContent, 'Prepare the legs.');
  assert.equal(app.elements.next.disabled, false);
  assert.ok(app.scene.camInsertion.every(Boolean));
  assert.ok(app.scene.camTurns.every((v) => v === 0));
  const saved = app.stored();
  const resumed = boot({ sequence: 'individual', saved });
  resumed.click('resume-progress');
  assert.equal(resumed.scene.amount, 0.56);
  assert.equal(resumed.scene.sequential, true);
  app.click('next');
  assert.equal(app.scene.amount, 1);
  assert.ok(app.scene.camTurns.every((v) => v === 1));
  app.history.back();
  assert.equal(app.scene.amount, 0.56);
  assert.ok(app.scene.camTurns.every((v) => v === 0));
  app.history.forward();
  assert.equal(app.scene.amount, 1);
  assert.ok(app.scene.camTurns.every((v) => v === 1));
  assert.ok(partIds.every((id) => !app.elements[id].checked));
});

test('per-leg scrubbing retraces the same poses and unlocks each cam before removing its leg', () => {
  const app = boot({ sequence: 'individual' }),
    scene = app.scene;
  app.click('play');
  const snapshot = (value) => {
    app.elements['assembly-range'].value = String(value);
    app.elements['assembly-range'].dispatch('input');
    scene.build();
    return {
      turns: [...scene.camTurns],
      tool: scene.camTool,
      points: scene.faces
        .filter((f) => !f.el && !f.stroke)
        .map((f) => f.points),
    };
  };
  const samples = [
    56, 59, 62, 63.5, 65, 68, 71, 72.5, 74, 76, 78, 81, 84, 85.5, 87, 90, 93,
    94.5, 96,
  ];
  const poses = samples.map(snapshot);
  for (let i = samples.length - 1; i >= 0; i--)
    assert.deepEqual(snapshot(samples[i]), poses[i]);
  for (const [i, value] of [59, 68, 77, 83].entries()) {
    snapshot(value);
    assert.equal(
      scene.camTurns[i],
      0,
      'leg removal begins only after its cam is unlocked',
    );
    assert.ok(
      scene.camTurns.slice(0, Math.min(i, 2)).every((v) => v === 1),
      'previously secured legs stay locked',
    );
  }
});

test('inventory checkboxes follow the requested native DOM order', () => {
  const html = readMarkup();
  const controls = [...html.matchAll(/<input id="(part-[^"]+)"[^>]*>/g)];
  assert.deepEqual(
    controls.map((match) => match[1]),
    [
      'part-screwdriver',
      ...[1, 2, 3, 4].map((i) => `part-stud-${i}`),
      ...[1, 2, 3, 4].map((i) => `part-cam-${i}`),
      'part-top',
      ...[1, 2, 3, 4].map((i) => `part-leg-${i}`),
    ],
  );
  for (const [markup] of controls)
    assert.doesNotMatch(
      markup,
      /tabindex=/,
      'native order needs no tabindex overrides',
    );
});

test('identical parts share visible references while preserving unique checkbox identities', () => {
  const html = readMarkup();
  for (const [kind, name, ref, group] of [
    ['stud', 'Screw', 'B', 'studs'],
    ['leg', 'Leg', 'L', 'legs'],
    ['cam', 'Cam lock', 'D', 'cams'],
  ]) {
    for (let i = 1; i <= 4; i++) {
      const label = html.match(
        new RegExp(`<label[^>]*id="label-${kind}-${i}"[^>]*>(.*?)</label>`),
      )[1];
      assert.match(
        label,
        new RegExp(
          `id="part-${kind}-${i}" name="${group}" value="${kind}-${i}"`,
        ),
      );
      assert.match(label, new RegExp(`aria-label="${name} ${ref}, ${i} of 4"`));
      assert.match(label, new RegExp(`>${ref}</(?:span|strong)>`));
    }
  }
});

test('all fourteen loose parts have independently drawn controls at startup', () => {
  const app = boot();
  const ids = new Set(app.painted.map((p) => p.id));
  assert.equal(ids.size, 14);
  for (const id of partIds) assert.equal(app.elements[id].checked, false);
  assert.equal(
    app.elements['inventory-summary'].textContent,
    '0 of 14 pieces found',
  );
  assert.equal(app.elements['assemble-legs'].disabled, false);
});

test('cam labels restore opaque snapshots after assembly, reversal, and label toggling', () => {
  for (const native of [true, false]) {
    const app = boot({ native }),
      scene = app.scene;
    for (const amount of [0, 0.217, 0.81, 1, 0]) {
      app.painted.length = 0;
      scene.setAmount(amount);
      if (amount !== 0) continue;
      for (let i = 1; i <= 4; i++) {
        const id = `label-cam-${i}`,
          label = app.elements[id];
        assert.ok(
          scene.faces.some((face) => face.el === label),
          'each loose cam retains its label',
        );
        assert.equal(
          native
            ? app.painted.findLast((p) => p.id === id).opacity
            : Number(label.style.opacity),
          1,
          'loose cam text is fully visible',
        );
      }
      app.check('show-labels', false);
      for (let i = 1; i <= 4; i++) {
        const id = `label-cam-${i}`;
        assert.ok(
          scene.faces.some((face) => face.el === app.elements[id]),
          'hidden cam text retains its real control',
        );
        assert.equal(
          native
            ? app.painted.findLast((p) => p.id === id).opacity
            : Number(app.elements[id].style.opacity),
          0,
        );
      }
      app.painted.length = 0;
      app.check('show-labels', true);
      for (let i = 1; i <= 4; i++) {
        const id = `label-cam-${i}`;
        assert.equal(
          native
            ? app.painted.findLast((p) => p.id === id).opacity
            : Number(app.elements[id].style.opacity),
          1,
          'turning labels back on restores opaque D labels',
        );
      }
      app.check('magnify-view');
      app.elements['label-cam-1'].dispatch('focusin');
      assert.equal(scene.magnifier.part, 9);
      assert.equal(
        native
          ? app.painted.findLast((p) => p.id === 'label-cam-1').opacity
          : Number(app.elements['label-cam-1'].style.opacity),
        1,
        'magnifier copies a canvas with visible cam text',
      );
      app.elements['label-cam-1'].dispatch('focusout');
      app.check('magnify-view', false);
    }
    assert.deepEqual(app.paintMutations, []);
  }
});

test('hiding label text preserves controls, checked state, focus, and framing', () => {
  for (const native of [true, false]) {
    const app = boot({ native }),
      scene = app.scene;
    app.check('part-leg-1');
    for (const amount of [0, 0.3, 0.56, 0.7, 0.92, 1, 0]) {
      scene.setAmount(amount);
      const controls = () =>
        scene.faces
          .filter((face) => face.el)
          .map((face) => ({ id: face.el.id, points: face.points }));
      const visible = controls(),
        frame = [scene.scale, scene.ox, scene.oy];
      app.painted.length = 0;
      app.check('show-labels', false);
      assert.deepEqual(
        controls(),
        visible,
        'only text visibility changes, including during assembly and reversal',
      );
      assert.deepEqual([scene.scale, scene.ox, scene.oy], frame);
      for (const { id } of visible) {
        const label = app.elements[id];
        assert.ok(
          !label.inert && !label.hidden,
          'label controls remain available',
        );
        assert.equal(
          native
            ? app.painted.findLast((p) => p.id === id).opacity
            : Number(label.style.opacity),
          0,
        );
      }
      assert.equal(app.elements['part-leg-1'].checked, true);
      app.check('show-labels', true);
    }
    app.check('show-labels', false);
    const input = app.elements['part-leg-1'];
    input.matches = () => true;
    const outlined = [];
    scene.drawPartOutline = (part, color) => outlined.push([part, color]);
    app.elements['label-leg-1'].dispatch('focusin', { target: input });
    assert.ok(
      outlined.some(([part, color]) => part === 5 && color === 'focus'),
      'keyboard focus remains visible without text',
    );
    assert.ok(
      outlined.some(([part, color]) => part === 5 && color === 'success'),
      'checked outline remains visible without text',
    );
    assert.deepEqual(
      app.paintMutations,
      [],
      'text visibility does not mutate native snapshots during paint',
    );
  }
});

test('floor controls do not overlap each other', () => {
  const app = boot();
  const latest = new Map(app.painted.map((p) => [p.id, p]));
  const rects = [...latest.values()].map(
    ({ id, matrix: [a, b, c, d, e, f], args: [, , w, h] }) => {
      const points = [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
      return {
        id,
        left: Math.min(...points.map((p) => p[0])),
        right: Math.max(...points.map((p) => p[0])),
        top: Math.min(...points.map((p) => p[1])),
        bottom: Math.max(...points.map((p) => p[1])),
      };
    },
  );
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i],
        b = rects[j];
      assert.ok(
        a.right <= b.left ||
          b.right <= a.left ||
          a.bottom <= b.top ||
          b.bottom <= a.top,
        `${a.id} does not cover ${b.id}`,
      );
    }
  const bounds = (kind) => {
    const ys = app.scene.faces
      .filter((f) => f.kind === kind)
      .flatMap((f) => f.points.map((p) => app.scene.project(p)[1]));
    return { top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  assert.ok(
    bounds('cam').bottom + 10 < bounds('tabletop').top,
    'hardware sits above the lowered tabletop',
  );
  assert.ok(
    bounds('cam').top > bounds('bolt').bottom + 10,
    'cam captions clear the screw row',
  );
});

test('hardware captions stay upright below screws and cams through rotation without reframing', () => {
  const app = boot(),
    scene = app.scene;
  for (const angle of [0, 45, 90, 135, 180, 225, 270, 315]) {
    scene.setAmount(0);
    scene.setRotation(angle);
    for (const [kind, offset] of [
      ['stud', 0],
      ['cam', 8],
    ])
      for (let i = 1; i <= 4; i++) {
        const label = scene.faces.find(
          (f) => f.el?.id === `label-${kind}-${i}`,
        );
        assert.ok(label, `${kind} ${i} has a caption at ${angle} degrees`);
        const body = scene.faces
          .filter((f) => f.partIndex === offset + i && !f.el)
          .flatMap((f) => f.points.map((p) => scene.project(p)));
        const box = label.points.map((p) => scene.project(p));
        assert.ok(
          Math.min(...box.map((p) => p[1])) >
            Math.max(...body.map((p) => p[1])),
          'caption is below the entire piece',
        );
        const o = scene.project(label.o),
          right = scene.project(label.p),
          down = scene.project(label.q);
        assert.ok(
          right[0] > o[0] &&
            Math.abs(right[1] - o[1]) < 1e-8 &&
            down[1] > o[1] &&
            Math.abs(down[0] - o[0]) < 1e-8,
          'caption remains upright through camera rotation',
        );
      }
    for (const amount of [0, 0.42, 0.65, 0.8, 1]) {
      scene.setAmount(amount);
      const frame = [scene.scale, scene.ox, scene.oy];
      app.check('show-labels', false);
      assert.deepEqual([scene.scale, scene.ox, scene.oy], frame);
      app.check('show-labels', true);
      assert.deepEqual([scene.scale, scene.ox, scene.oy], frame);
    }
    scene.setAmount(0);
  }
});

test('partial inventory updates exact counts and persists', () => {
  const app = boot();
  app.check('part-leg-4');
  app.check('part-stud-4');
  app.check('part-cam-2');
  assert.equal(app.elements['legs-count'].textContent, '1 of 4');
  assert.equal(app.elements['studs-count'].textContent, '1 of 4');
  assert.equal(app.elements['cams-count'].textContent, '1 of 4');
  const restored = boot({ saved: app.stored() });
  assert.equal(restored.elements['part-leg-4'].checked, false);
  restored.click('resume-progress');
  assert.equal(restored.elements['part-leg-4'].checked, true);
  assert.equal(restored.elements['part-leg-1'].checked, false);
});

test('bulk checkbox tracks empty, partial, and complete inventory without advancing steps', () => {
  const app = boot(),
    all = app.elements['check-all'];
  assert.equal(all.checked, false);
  assert.equal(all.indeterminate, false);
  assert.equal(app.elements['check-all-label'].textContent, 'Check all');
  app.check('part-leg-1');
  assert.equal(all.checked, false);
  assert.equal(all.indeterminate, true);
  app.check('check-all');
  assert.ok(partIds.every((id) => app.elements[id].checked));
  assert.equal(all.checked, true);
  assert.equal(all.indeterminate, false);
  assert.equal(app.elements['check-all-label'].textContent, 'Uncheck all');
  assert.equal(app.elements['check-all-toggle'].title, 'Uncheck all');
  assert.equal(app.elements['parts-form'].checkValidity(), true);
  assert.equal(app.elements.next.disabled, false);
  assert.equal(app.history.state.flatpackStep, 0);
  assert.equal(app.scene.amount, 0, 'bulk checking waits for Next');
  app.check('part-screwdriver', false);
  assert.equal(all.indeterminate, true);
  assert.equal(all.checked, false);
  assert.equal(app.elements.next.disabled, true);
  app.check('check-all', false);
  assert.ok(partIds.every((id) => !app.elements[id].checked));
  assert.equal(all.indeterminate, false);
  assert.equal(app.elements.progress.value, 0);
  app.check('check-all');
  app.click('next');
  assert.equal(all.checked, false);
  assert.equal(
    all.indeterminate,
    false,
    'assembly starts with a fresh optional checklist',
  );
});

test('bulk assembly checks are explicit and do not change verification, motion, or tightening', () => {
  const app = boot({ reducedMotion: false });
  app.check('check-all');
  app.click('play');
  assert.equal(app.elements['check-all'].checked, false);
  app.check('check-all');
  app.tick(2800);
  assert.equal(app.scene.amount, 0.18, 'bulk checks do not pause assembly');
  assert.ok(partIds.every((id) => app.elements[id].checked));
  app.check('check-all', false);
  app.tick(17600);
  assert.equal(app.scene.amount, 0.42);
  assert.ok(partIds.every((id) => !app.elements[id].checked));
  app.tick(43900);
  assert.equal(app.elements.progress.value, 4);
  assert.ok(app.scene.camTurns.every((value) => value === 1));
  app.check('check-all');
  app.check('part-leg-1', false);
  assert.equal(app.elements['check-all'].indeterminate, true);
  const saved = app.stored();
  assert.ok(
    JSON.parse(saved).parts.every(Boolean),
    'verified inventory is unaffected',
  );
  const restored = boot({ saved });
  restored.click('resume-progress');
  assert.equal(restored.elements['check-all'].indeterminate, true);
  assert.equal(restored.elements['part-leg-1'].checked, false);
  restored.check('check-all', false);
  assert.equal(restored.elements.progress.value, 4);
  assert.ok(restored.scene.camTurns.every((value) => value === 1));
  restored.click('reset');
  restored.click('undo-reset');
  assert.equal(restored.elements['check-all'].checked, false);
  assert.equal(restored.elements['check-all'].indeterminate, false);
  app.history.back();
  assert.equal(app.history.state.flatpackStep, 0);
  assert.equal(
    app.elements['check-all'].checked,
    true,
    'Back restores the inventory bulk state',
  );
  app.history.forward();
  assert.equal(
    app.elements['check-all'].indeterminate,
    true,
    'Forward restores optional assembly checks',
  );
});

test('drawing options keep native checkbox labels in the requested order with decorative icons', () => {
  const html = readMarkup();
  const options = html.match(
    /<div class="drawing-options"[^>]*>([\s\S]*?)<\/div>/,
  )[1];
  const labels = [...options.matchAll(/<label[^>]*>([\s\S]*?)<\/label>/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(
    labels.map(
      (label) => label.match(/<input type="checkbox" id="([^"]+)"/)[1],
    ),
    ['magnify-view', 'show-labels', 'check-all'],
  );
  for (const [i, name] of ['Magnifier', 'Part labels', 'Check all'].entries()) {
    assert.match(
      labels[i],
      new RegExp(`<span class="drawing-option-label"[^>]*>${name}</span>`),
      'each icon retains a real text label',
    );
    assert.match(
      labels[i],
      /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/,
      'decorative icons do not duplicate accessible names or tab stops',
    );
  }
});

test('required parts block later steps and scrubbing until Next or explicit automatic assembly', () => {
  const app = boot(),
    form = app.elements['parts-form'];
  assert.equal(form.checkValidity(), false);
  assert.equal(app.elements.next.disabled, true);
  assert.ok(app.steps.slice(1).every((step) => step.disabled));
  app.steps[1].dispatch('click');
  assert.equal(form.reported, true);
  assert.equal(app.history.state.flatpackStep, 0);
  app.elements['assembly-range'].value = '100';
  app.elements['assembly-range'].dispatch('input');
  assert.equal(app.scene.amount, 0, 'scrubbing cannot bypass verification');
  partIds.slice(0, -1).forEach((id) => app.check(id));
  assert.equal(form.checkValidity(), false);
  app.check(partIds.at(-1));
  assert.equal(form.checkValidity(), true);
  assert.equal(
    app.history.state.flatpackStep,
    0,
    'finding the final part waits for Next',
  );
  assert.equal(app.historyEntries.length, 1);
  assert.equal(app.elements.next.disabled, false);
  assert.equal(
    app.steps[2].disabled,
    true,
    'verification alone does not unlock leg attachment',
  );
  app.click('next');
  assert.equal(app.history.state.flatpackStep, 1);
  assert.equal(app.elements['step-title'].textContent, 'Fit the screws.');
  assert.ok(
    partIds.every(
      (id) =>
        !app.elements[id].checked &&
        !app.elements[id].disabled &&
        !app.elements[id].required,
    ),
  );
  assert.ok(
    JSON.parse(app.stored()).parts.every(Boolean),
    'assembly retains the verified inventory',
  );
  assert.equal(
    app.elements.progress.value,
    2,
    'fitted screws complete step two automatically',
  );
  const automatic = boot();
  automatic.click('assemble-legs');
  assert.equal(
    automatic.elements.progress.value,
    4,
    'Assemble remains the explicit bypass',
  );
  const html = readMarkup();
  assert.equal(
    [...html.matchAll(/<input id="part-[^"]+"[^>]*\brequired\b/g)].length,
    14,
  );
  assert.match(html, /<button type="submit" form="parts-form"[^>]*id="next"/);
  assert.doesNotMatch(html, /id="step-complete"|I’ve completed this step/);
});

test('Next clears checks through the crossfade while history restores verified inventory', async () => {
  const app = boot({ reducedMotion: false, viewTransitions: true });
  app.inventory();
  assert.equal(
    app.history.scrollRestoration,
    'manual',
    'browser history cannot undo the focused-heading scroll',
  );
  assert.equal(
    app.transitions.length,
    0,
    'checking the last item does not start a transition',
  );
  app.click('next');
  assert.equal(app.transitions.length, 1);
  assert.ok(
    partIds.every((id) => app.elements[id].checked),
    'old snapshot retains the found pieces',
  );
  const transition = app.transitions[0];
  transition.update();
  assert.equal(app.history.state.flatpackStep, 1);
  assert.equal(app.historyEntries.length, 2);
  assert.equal(app.historyEntries[1].url, '#step-2');
  assert.equal(app.scene.amount, 0);
  assert.ok(partIds.every((id) => !app.elements[id].checked));
  assert.ok(!app.scene.found.parts.some(Boolean));
  assert.equal(app.elements['step-title'].focused, true);
  const heading = app.elements['step-title'];
  assert.equal(
    heading.scrollRequests.length,
    1,
    'Next reveals the newly focused step heading',
  );
  assert.equal(
    heading.scrollRequests[0].focused,
    true,
    'focus moves before revealing the heading',
  );
  assert.equal(
    heading.scrollRequests[0].block,
    'nearest',
    'visible headings need no unnecessary recentering',
  );
  assert.equal(
    heading.scrollRequests[0].behavior,
    'instant',
    'revealing focus does not add scroll animation',
  );
  app.tick(100);
  assert.equal(app.scene.amount, 0, 'assembly waits for the crossfade');
  transition.finish();
  await Promise.resolve();
  app.tick(17700);
  assert.equal(app.scene.amount, 0.42);
  assert.equal(app.elements.next.disabled, false);
  app.history.back();
  app.transitions[1].update();
  app.transitions[1].finish();
  await Promise.resolve();
  app.tick(35300);
  assert.equal(app.history.state.flatpackStep, 0);
  assert.equal(app.scene.amount, 0);
  assert.ok(
    partIds.every(
      (id) => app.elements[id].checked && !app.elements[id].disabled,
    ),
  );
  assert.equal(
    app.historyEntries.length,
    2,
    'Back does not push an extra entry',
  );
  assert.equal(
    heading.scrollRequests.length,
    2,
    'Back also reveals the focused heading',
  );
  app.history.forward();
  app.transitions[2].update();
  app.transitions[2].finish();
  await Promise.resolve();
  assert.equal(app.history.state.flatpackStep, 1);
  assert.equal(app.historyEntries.length, 2);
  assert.equal(
    heading.scrollRequests.length,
    3,
    'Forward also reveals the focused heading',
  );
});

test('step-two transition redraws unchecked outlines without waiting for suppressed native paint', async () => {
  const app = boot({ reducedMotion: false, viewTransitions: true });
  app.inventory();
  app.click('next');
  const inventoryFrame = [app.scene.scale, app.scene.ox, app.scene.oy];
  const transition = app.transitions[0];
  assert.ok(
    partIds.every((id) => app.elements[id].checked),
    'old transition snapshot retains green checks',
  );
  app.elements.assembly.deferPaint = true;
  const before = app.draws();
  const updated = transition.update();
  assert.equal(
    updated,
    undefined,
    'transition callback returns synchronously even when paint events are suppressed',
  );
  assert.ok(
    partIds.every((id) => !app.elements[id].checked),
    'new form state is unchecked',
  );
  assert.ok(
    app.draws() > before,
    'existing native label snapshots are redrawn synchronously',
  );
  assert.ok(!app.scene.found.parts.some(Boolean));
  assert.ok(
    app.painted.slice(-14).some((p) => p.id === 'label-top'),
    'tabletop label remains in the transition snapshot',
  );
  assert.deepEqual(
    [app.scene.scale, app.scene.ox, app.scene.oy],
    inventoryFrame,
    'clearing checks changes no camera geometry during the fade',
  );
  app.tick(100);
  assert.equal(
    app.scene.amount,
    0,
    'screw fitting waits for the checked-to-unchecked fade',
  );
  app.elements.assembly.deferPaint = false;
  transition.finish();
  await Promise.resolve();
  app.tick(17700);
  assert.equal(app.scene.amount, 0.42);
  assert.ok(partIds.every((id) => !app.elements[id].checked));
  assert.deepEqual(
    app.paintMutations,
    [],
    'snapshot DOM remains stable during paint',
  );
});

test('reduced motion skips view transitions and incomplete inventory blocks history Forward', () => {
  const app = boot({ viewTransitions: true });
  app.inventory();
  app.click('next');
  assert.equal(app.transitions.length, 0);
  assert.equal(app.scene.amount, 0.42);
  assert.equal(
    app.elements['step-title'].scrollRequests[0].behavior,
    'instant',
    'reduced motion still reveals the heading immediately',
  );
  app.history.back();
  app.check('part-cam-4', false);
  app.history.forward();
  assert.equal(app.history.state.flatpackStep, 0);
  assert.equal(app.elements.next.disabled, true);
  assert.equal(app.elements['parts-form'].checkValidity(), false);
});

test('reset cancels a pending step transition without stale navigation or animation', async () => {
  const app = boot({ reducedMotion: false, viewTransitions: true });
  app.inventory();
  app.click('next');
  const transition = app.transitions[0];
  app.click('reset');
  transition.update();
  transition.finish();
  await Promise.resolve();
  app.tick(50000);
  assert.equal(app.history.state.flatpackStep, 0);
  assert.equal(app.historyEntries.length, 1);
  assert.equal(app.scene.amount, 0);
  assert.equal(app.elements.progress.value, 0);
  assert.equal(
    app.elements['step-title'].scrollRequests,
    undefined,
    'cancelled navigation never scrolls to a stale heading',
  );
});

test('steps validate attachment and tightening without a completion checkbox', () => {
  const app = boot();
  app.inventory();
  app.click('next');
  assert.equal(app.elements.progress.value, 2);
  app.click('manual-assembly');
  assert.equal(app.scene.amount, 0.8);
  assert.equal(app.elements.progress.value, 3);
  app.click('next');
  assert.equal(app.elements['step-title'].textContent, 'Tighten the legs.');
  assert.equal(app.elements['turn-upright'].disabled, true);
  app.elements['assembly-range'].value = '100';
  app.elements['assembly-range'].dispatch('input');
  assert.equal(app.scene.amount, 0.8);
  for (let i = 0; i < 4; i++) {
    app.joints[i].dispatch('click');
    app.click('tighten-selected');
    app.click('tighten-selected');
  }
  assert.equal(
    app.elements.progress.value,
    3,
    'uprighting is still required to finish',
  );
  app.click('turn-upright');
  assert.equal(app.elements.progress.value, 4);
  assert.equal(app.scene.amount, 1);
  const restored = boot({ saved: app.stored() });
  restored.click('resume-progress');
  assert.equal(restored.scene.amount, 1);
});

test('selecting the final guided step drives all cams and turns the table upright', () => {
  const app = boot({ reducedMotion: false });
  app.inventory();
  app.click('next');
  app.tick(17600);
  app.steps[2].dispatch('click');
  app.tick(33600);
  assert.equal(app.scene.amount, 0.8);
  app.steps[3].dispatch('click');
  assert.equal(app.elements['step-title'].textContent, 'Tighten the legs.');
  app.tick(34350);
  assert.equal(app.scene.camTool.index, 0);
  assert.ok(app.scene.camTurns[0] > 0 && app.scene.camTurns[0] < 1);
  app.tick(36600);
  assert.deepEqual(Array.from(app.scene.camTurns), [1, 1, 0, 0]);
  app.tick(43900);
  assert.equal(app.scene.amount, 1);
  assert.ok(app.scene.camTurns.every((value) => value === 1));
  assert.equal(app.elements.progress.value, 4);
  const reduced = boot();
  reduced.inventory();
  reduced.click('next');
  reduced.click('next');
  reduced.click('next');
  assert.equal(reduced.scene.amount, 1);
  assert.ok(reduced.scene.camTurns.every((value) => value === 1));
  assert.equal(reduced.elements.progress.value, 4);
});

test('assembly never checks pieces automatically and preserves only explicit assembly checks', () => {
  for (const entry of ['play', 'assemble-legs']) {
    const app = boot({ reducedMotion: false });
    app.inventory();
    app.click(entry);
    const preview = (value) => {
      app.elements['assembly-range'].value = String(value);
      app.elements['assembly-range'].dispatch('input');
    };
    assert.ok(
      partIds.every(
        (id) => !app.elements[id].checked && !app.elements[id].disabled,
      ),
      'starting assembly clears inventory check styling without disabling controls',
    );
    for (const value of [
      18, 24, 30, 36, 42, 52.4, 56, 62, 80, 96, 100, 80, 42, 0,
    ]) {
      preview(value);
      assert.ok(
        partIds.every((id) => !app.elements[id].checked),
        'fitting, tightening, finishing, and reversal never add checks',
      );
      assert.ok(!app.scene.found.parts.some(Boolean));
    }
    preview(42);
    app.check('part-leg-1');
    for (const value of [62, 80, 100, 80, 42, 0]) {
      preview(value);
      assert.deepEqual(
        partIds.filter((id) => app.elements[id].checked),
        ['part-leg-1'],
      );
      assert.equal(
        app.elements['inventory-summary'].textContent,
        '1 of 14 pieces found',
      );
    }
    app.check('part-leg-1', false);
    preview(100);
    assert.ok(
      partIds.every((id) => !app.elements[id].checked),
      'unchecking is not undone by assembly',
    );
    assert.equal(
      app.elements.progress.value,
      4,
      'completion depends on assembly, not optional checks',
    );
  }
  const bypass = boot();
  bypass.click('assemble-legs');
  assert.equal(bypass.elements.progress.value, 4);
  assert.ok(
    !JSON.parse(bypass.stored()).parts.some(Boolean),
    'the explicit shortcut does not fabricate inventory checks',
  );
  assert.ok(!JSON.parse(bypass.stored()).assemblyParts.some(Boolean));
});

test('explicit assembly checks survive navigation, resume, and reset Undo without changing verification', () => {
  const app = boot();
  app.inventory();
  app.click('next');
  app.check('part-leg-2');
  assert.ok(
    app.elements['parts-form'].checkValidity(),
    'unchecked optional pieces never block Next',
  );
  app.click('next');
  assert.equal(app.scene.amount, 0.8);
  app.click('next');
  assert.equal(app.scene.amount, 1);
  assert.deepEqual(
    partIds.filter((id) => app.elements[id].checked),
    ['part-leg-2'],
  );
  const saved = app.stored(),
    restored = boot({ saved });
  restored.click('resume-progress');
  assert.equal(restored.scene.amount, 1);
  assert.deepEqual(
    partIds.filter((id) => restored.elements[id].checked),
    ['part-leg-2'],
  );
  restored.click('reset');
  restored.click('undo-reset');
  assert.deepEqual(
    partIds.filter((id) => restored.elements[id].checked),
    ['part-leg-2'],
  );
  app.history.back();
  app.history.back();
  app.history.back();
  assert.equal(app.history.state.flatpackStep, 0);
  assert.ok(
    partIds.every(
      (id) => app.elements[id].checked && app.elements[id].required,
    ),
    'Back restores the verified inventory',
  );
  app.history.forward();
  assert.deepEqual(
    partIds.filter((id) => app.elements[id].checked),
    ['part-leg-2'],
    'Forward restores only explicit assembly checks',
  );
  const legacy = JSON.parse(saved);
  delete legacy.assemblyParts;
  delete legacy.bypassInventory;
  const old = boot({ saved: JSON.stringify(legacy) });
  old.click('resume-progress');
  assert.equal(old.scene.amount, 1);
  assert.ok(
    partIds.every((id) => !old.elements[id].checked),
    'old auto-checked saves do not create assembly selections',
  );
  const shortcut = boot();
  shortcut.click('play');
  const resumed = boot({ saved: shortcut.stored() });
  resumed.click('resume-progress');
  assert.equal(resumed.scene.amount, 1);
  assert.equal(resumed.elements.progress.value, 4);
  assert.ok(
    partIds.every((id) => !resumed.elements[id].checked),
    'shortcut progress resumes without fabricated checks',
  );
});

test('working hardware keeps native checkbox controls and blue interaction states during assembly', () => {
  for (const native of [true, false]) {
    const app = boot({ native, reducedMotion: false }),
      scene = app.scene;
    app.click('play');
    const preview = (value) => {
      app.elements['assembly-range'].value = String(value);
      app.elements['assembly-range'].dispatch('input');
    };
    for (const [value, ids] of [
      [21.7, ['label-stud-1', 'label-screwdriver']],
      [81, ['label-cam-1', 'label-screwdriver']],
    ]) {
      preview(value);
      scene.setRotation(5);
      for (const id of ids) {
        const label = app.elements[id],
          input = label.querySelector();
        assert.ok(
          scene.faces.some((face) => face.el === label),
          'working hardware retains its real checkbox surface',
        );
        assert.equal(
          native
            ? app.painted.findLast((p) => p.id === id).opacity
            : Number(label.style.opacity),
          0,
          'working checkbox is drawn transparently without hiding its DOM text',
        );
        assert.equal(native ? label.inert : label.hidden, false);
        assert.equal(input.disabled, false);
        assert.equal(input.required, false);
        assert.equal(input.checked, false);
        input.matches = () => true;
        label.dispatch('focusin', { target: input });
        const drawn = [],
          draw = scene.drawPartOutline.bind(scene);
        scene.drawPartOutline = (part, color, ...args) => {
          drawn.push(color);
          draw(part, color, ...args);
        };
        scene.drawPieceFocus();
        assert.ok(
          drawn.includes('focus'),
          'unchecked hardware can receive blue keyboard focus',
        );
        scene.drawPartOutline = draw;
        label.dispatch('focusout');
      }
    }
    const cap = scene.faces.find((face) => face.partIndex === 9 && face.decal);
    const center = cap.points.reduce(
      (a, p) => a.map((v, i) => v + p[i] / cap.points.length),
      [0, 0, 0],
    );
    const [clientX, clientY] = scene.project(center),
      location = { clientX, clientY };
    // Pause between cam passes so the driver does not cover the clicked face.
    preview(86);
    scene.setRotation(5);
    const canvas = app.elements.assembly;
    canvas.dispatch('pointermove', location);
    app.tick(16);
    assert.equal(scene.hoveredPart, 9);
    canvas.dispatch('pointerdown', { button: 0, pointerId: 1, ...location });
    canvas.dispatch('pointerup', { pointerId: 1, ...location });
    canvas.dispatch('click', location);
    assert.equal(
      app.elements['part-cam-1'].checked,
      true,
      'the fitted cam surface can explicitly check its native checkbox',
    );
    preview(100);
    assert.equal(app.elements['part-cam-1'].checked, true);
    assert.equal(app.elements['part-cam-2'].checked, false);
    assert.deepEqual(
      app.paintMutations,
      [],
      'all checkbox snapshot preparation happens before paint',
    );
  }
});

test('older inventory saves add the included screwdriver without changing the four-cam count', () => {
  const app = boot();
  app.inventory();
  const saved = JSON.parse(app.stored());
  saved.parts.pop();
  const restored = boot({ saved: JSON.stringify(saved) });
  restored.click('resume-progress');
  assert.equal(
    restored.elements['inventory-summary'].textContent,
    '13 of 14 pieces found',
  );
  assert.equal(restored.elements['cams-count'].textContent, '4 of 4');
  assert.equal(restored.elements['part-screwdriver'].checked, false);
  restored.check('part-screwdriver');
  assert.equal(restored.elements['screwdriver-count'].textContent, '1 of 1');
  restored.elements['label-screwdriver'].dispatch('focusin');
  assert.equal(restored.scene.focusedPart, 13);
});

test('completion keeps assembly available and marks the fixed status ready', () => {
  const app = boot();
  app.inventory();
  assert.equal(app.elements['assemble-legs'].disabled, false);
  assert.equal(app.elements['manual-assembly'].disabled, true);
  assert.equal(app.elements['next'].disabled, false);
  assert.equal(app.panel.dataset.ready, 'true');
  assert.match(
    app.elements['inventory-status'].textContent,
    /Everything is here/,
  );
  assert.equal(app.elements['assemble-legs'].hidden, false);
  app.check('part-cam-4', false);
  assert.equal(app.elements['assemble-legs'].disabled, false);
  assert.equal(app.panel.dataset.ready, 'false');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.doesNotMatch(css, /line-through|output::after/);
  assert.match(css, /table-layout: fixed/);
});

test('automatic assembly positions all parts and tightens all four cams', () => {
  const app = boot();
  app.inventory();
  app.click('assemble-legs');
  assert.equal(app.elements['assembly-range'].value, '100');
  assert.equal(app.elements['cams-assembly'].textContent, '4 / 4 tightened');
  assert.equal(
    app.elements.progress.value,
    4,
    'finished assembly completes the booklet',
  );
  assert.ok(
    partIds.every(
      (id) =>
        !app.elements[id].checked &&
        !app.elements[id].disabled &&
        !app.elements[id].required,
    ),
  );
  assert.ok(JSON.parse(app.stored()).parts.every(Boolean));
});

test('manual assembly requires two quarter-turns on each separate cam', () => {
  const app = boot();
  app.inventory();
  app.click('next');
  app.click('manual-assembly');
  app.click('next');
  assert.equal(app.elements['assembly-range'].value, '80');
  assert.equal(
    app.elements['joint-status'].textContent,
    '0 of 4 cam locks tightened',
  );
  for (let i = 0; i < 4; i++) {
    app.joints[i].dispatch('click');
    app.click('tighten-selected');
    assert.equal(app.elements[`tighten-cam-${i + 1}`].disabled, false);
    app.click(`tighten-cam-${i + 1}`);
    assert.equal(app.elements[`tighten-cam-${i + 1}`].disabled, true);
  }
  assert.equal(
    app.elements['joint-status'].textContent,
    '4 of 4 cam locks tightened',
  );
  app.click('loosen-cams');
  assert.equal(
    app.elements['joint-status'].textContent,
    '0 of 4 cam locks tightened',
  );
});

test('orbit controls rotate both directions and normalize wraparound', () => {
  const app = boot();
  app.click('rotate-right');
  assert.equal(app.elements['rotation-range'].value, '45');
  app.click('rotate-left');
  assert.equal(app.elements['rotation-range'].value, '0');
  for (let i = 0; i < 8; i++) app.click('rotate-right');
  assert.equal(app.elements['rotation-range'].value, '0');
});

test('cam tightening changes the cam slot without spinning the leg', () => {
  const app = boot();
  const scene = new app.context.TableScene(app.elements.assembly, {
    amount: 0.8,
  });
  scene.setCamTurns([0, 0, 0, 0]);
  const before = scene.faces
    .filter((f) => ['wood', 'wood-side', 'wood-dark'].includes(f.color))
    .map((f) => f.points);
  scene.setCamTurns([1, 0, 0, 0]);
  const after = scene.faces
    .filter((f) => ['wood', 'wood-side', 'wood-dark'].includes(f.color))
    .map((f) => f.points);
  assert.equal(JSON.stringify(before), JSON.stringify(after));
});

test('fit view keeps all shapes inside the canvas during assembly and a full camera orbit', () => {
  for (const sequence of ['individual', 'together'])
    for (const [width, height] of [
      [286, 350],
      [366, 390],
      [686, 460],
      [720, 520],
    ]) {
      const app = boot({ sequence, width, height });
      const scene = app.scene;
      for (const amount of [
        0, 0.06, 0.09, 0.1, 0.18, 0.19, 0.2, 0.3, 0.4, 0.5, 0.54, 0.55, 0.56,
        0.6, 0.7, 0.8, 0.9, 0.96, 0.97, 0.98, 0.99, 1,
      ])
        for (const angle of [0, 45, 90, 135, 180, 225, 270, 315]) {
          scene.setRotation(angle);
          scene.setAmount(amount);
          for (const f of scene.faces)
            for (const point of f.points) {
              const [x, y] = scene.project(point);
              assert.ok(x >= 7 && x <= width - 7);
              assert.ok(y >= 7 && y <= height - 7);
            }
        }
    }
});

test('reset/undo restores inventory and manual cam progress', () => {
  const app = boot();
  app.inventory();
  app.click('next');
  app.click('manual-assembly');
  app.click('next');
  app.click('tighten-selected');
  app.click('tighten-selected');
  app.click('reset');
  assert.equal(
    app.elements['inventory-summary'].textContent,
    '0 of 14 pieces found',
  );
  app.click('undo-reset');
  assert.equal(
    app.elements['inventory-summary'].textContent,
    '0 of 14 pieces found',
  );
  assert.equal(
    app.elements['joint-status'].textContent,
    '1 of 4 cam locks tightened',
  );
});

test('storage errors and unsupported canvas API keep checklist usable', () => {
  assert.equal(boot({ saved: '{oops' }).elements.progress.value, 0);
  const app = boot({ native: false, blockedStorage: true });
  app.inventory();
  assert.equal(app.elements['support-note'].hidden, false);
  assert.match(app.elements['saved-note'].textContent, /this visit only/);
  app.scene.setAmount(0.179);
  assert.ok(
    Number(app.elements['label-screwdriver'].style.opacity) < 0.01,
    'fallback label fades with the resting tool',
  );
  app.scene.setAmount(0);
  assert.equal(app.elements['label-screwdriver'].style.opacity, '1');
});

test('three hardware groups contain native legends and four independent checkboxes', () => {
  const html = readMarkup();
  for (const name of ['legs', 'studs', 'cams']) {
    const group = html.match(
      new RegExp(`<fieldset[^>]+id="${name}-group"[\\s\\S]*?</fieldset>`),
    )[0];
    assert.match(group, /<legend[^>]*>[^<]+4 required/);
    assert.equal(
      [...group.matchAll(new RegExp(`name="${name}"`, 'g'))].length,
      4,
    );
  }
});

test('loose controls stay unobstructed and finished controls stay above their own surfaces', () => {
  const app = boot();
  const labels = [
    'label-top',
    ...['stud', 'leg', 'cam'].flatMap((k) =>
      [1, 2, 3, 4].map((i) => `label-${k}-${i}`),
    ),
    'label-screwdriver',
  ].map((id) => app.elements[id]);
  const scene = new app.context.TableScene(app.elements.assembly, { labels });
  function inside(p, polygon) {
    let result = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i],
        b = polygon[j];
      if (
        a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        result = !result;
    }
    return result;
  }
  for (const amount of [0, 1]) {
    scene.setAmount(amount);
    const controls = scene.faces.filter((f) => f.el);
    if (amount === 0) assert.equal(controls.length, 14);
    else
      assert.equal(
        controls.filter((f) => f.el.id.startsWith('label-leg-')).length,
        4,
      );
    for (const control of controls) {
      const center = scene.project(
        control.points[0].map((n, i) => (n + control.points[2][i]) / 2),
      );
      // The enlarged top can naturally cover far-leg controls in the finished
      // view; every loose control must remain exposed for the inventory step.
      const later = scene.faces
        .slice(scene.faces.indexOf(control) + 1)
        .filter(
          (f) =>
            !f.el &&
            !f.stroke &&
            (amount === 0 || f.partIndex === control.partIndex),
        );
      assert.ok(
        !later.some((f) =>
          inside(
            center,
            f.points.map((p) => scene.project(p)),
          ),
        ),
        `${control.el.id} stays visually clickable at ${amount}: ${JSON.stringify(
          later
            .filter((f) =>
              inside(
                center,
                f.points.map((p) => scene.project(p)),
              ),
            )
            .map((f) => ({ kind: f.kind, index: f.partIndex, color: f.color })),
        )}`,
      );
    }
  }
});

test('assembled joints stay below the solid tabletop and cams are recessed', () => {
  const app = boot();
  const scene = new app.context.TableScene(app.elements.assembly, {
    amount: 1,
  });
  assert.equal(scene.faces.filter((f) => f.kind === 'bolt').length, 0);
  const firstTop = scene.faces.findIndex((f) => f.kind === 'tabletop');
  assert.ok(scene.faces.slice(firstTop).every((f) => f.kind === 'tabletop'));
});

test('tabletop flips in place above the floor without crossing the loose legs', () => {
  const { scene } = boot();
  const solid = (index) =>
    scene.faces.filter(
      (f) => f.partIndex === index && !f.el && !f.stroke && !f.decal,
    );
  const center = (faces) =>
    faces[0].points[0].map((_, i) => {
      const values = faces.flatMap((f) => f.points.map((p) => p[i]));
      return (Math.min(...values) + Math.max(...values)) / 2;
    });
  const dot = (p, n) => p.reduce((sum, v, i) => sum + v * n[i], 0);
  scene.build();
  const start = center(solid(0));
  const looseLegs = [5, 6, 7, 8].map((index) => JSON.stringify(solid(index)));
  for (let step = 0; step <= 72; step++) {
    scene.amount = (0.18 * step) / 72;
    scene.build();
    const top = solid(0),
      position = center(top),
      points = top.flatMap((f) => f.points);
    assert.ok(
      Math.abs(position[0] - start[0]) < 1e-8 &&
        Math.abs(position[1] - start[1]) < 1e-8,
      'flip keeps the tabletop over its original location',
    );
    assert.ok(
      points.every((p) => p[2] >= -1e-8),
      'board clears the floor throughout its flip',
    );
    for (let index = 5; index <= 8; index++) {
      const leg = solid(index),
        legPoints = leg.flatMap((f) => f.points);
      assert.equal(
        JSON.stringify(leg),
        looseLegs[index - 5],
        'loose legs remain stationary',
      );
      assert.ok(
        [...top, ...leg].some(({ normal }) => {
          const a = points.map((p) => dot(p, normal)),
            b = legPoints.map((p) => dot(p, normal));
          return (
            Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)
          );
        }),
        `tabletop stays separated from leg ${index - 4} at flip sample ${step}`,
      );
    }
  }
  scene.amount = 0.42;
  scene.build();
  const sockets = scene.faces.filter(
    (f) => f.kind === 'tabletop' && f.color === 'hole',
  );
  for (let i = 0; i < 4; i++) {
    const socket = center([sockets[i]]),
      bolt = center(solid(1 + i));
    assert.ok(
      Math.hypot(socket[0] - bolt[0], socket[1] - bolt[1]) < 1e-8,
      'bolts align with sockets at the fixed tabletop location',
    );
  }
  scene.amount = 0.8;
  scene.build();
  for (let i = 0; i < 4; i++) {
    const socket = center([sockets[i]]),
      leg = center(solid(5 + i));
    assert.ok(
      Math.hypot(socket[0] - leg[0], socket[1] - leg[1]) < 1e-8,
      'legs assemble over the same sockets',
    );
  }
});

test('mouse drag and canvas keyboard rotation synchronize the slider without selecting parts', () => {
  const app = boot(),
    canvas = app.elements.assembly;
  canvas.dispatch('pointerdown', {
    button: 0,
    pointerId: 1,
    clientX: 100,
    clientY: 100,
  });
  canvas.dispatch('pointermove', { pointerId: 1, clientX: 200, clientY: 100 });
  assert.equal(app.elements['rotation-range'].value, '45');
  canvas.dispatch('pointerup', { pointerId: 1 });
  canvas.dispatch('click', { clientX: 200, clientY: 100 });
  assert.equal(
    app.elements['inventory-summary'].textContent,
    '0 of 14 pieces found',
  );
  canvas.dispatch('keydown', { key: 'ArrowRight', preventDefault() {} });
  assert.equal(app.elements['rotation-range'].value, '50');
  canvas.dispatch('keydown', {
    key: 'ArrowLeft',
    shiftKey: true,
    preventDefault() {},
  });
  assert.equal(app.elements['rotation-range'].value, '35');
  canvas.dispatch('keydown', { key: 'Home', preventDefault() {} });
  assert.equal(app.elements['rotation-range'].value, '0');
});

test('rotation suppresses selection only during manipulation and leaves label text selectable', () => {
  const app = boot(),
    canvas = app.elements.assembly;
  let prevented = 0;
  canvas.dispatch('selectstart', {
    preventDefault() {
      prevented++;
    },
  });
  assert.equal(prevented, 0);
  canvas.dispatch('pointerdown', {
    button: 0,
    pointerId: 1,
    clientX: 100,
    clientY: 100,
  });
  canvas.dispatch('pointermove', { pointerId: 1, clientX: 140, clientY: 100 });
  assert.equal(canvas.dataset.manipulating, 'true');
  canvas.dispatch('selectstart', {
    preventDefault() {
      prevented++;
    },
  });
  assert.equal(prevented, 1);
  canvas.dispatch('pointercancel', { pointerId: 1 });
  assert.equal(canvas.dataset.manipulating, 'false');
  canvas.dispatch('selectstart', {
    preventDefault() {
      prevented++;
    },
  });
  assert.equal(prevented, 1);
  const angle = app.elements['rotation-range'].value;
  canvas.dispatch('pointerdown', {
    button: 0,
    pointerId: 2,
    clientX: 100,
    clientY: 100,
    target: { matches: () => false },
  });
  canvas.dispatch('pointermove', { pointerId: 2, clientX: 160, clientY: 100 });
  assert.equal(
    app.elements['rotation-range'].value,
    angle,
    'dragging label text does not rotate the table',
  );
});

test('resting tabletop has matching left and right edge angles', () => {
  const { scene } = boot();
  scene.build();
  const face = scene.faces.find(
    (f) => f.kind === 'tabletop' && f.normal?.[2] > 0.99,
  );
  const points = face.points.map((p) => scene.project(p));
  const edge = (i) =>
    points[(i + 1) % points.length].map((v, k) => v - points[i][k]);
  const long = edge(0),
    side = edge(2),
    oppositeLong = edge(4),
    oppositeSide = edge(6);
  assert.ok(long[0] * side[0] < 0, 'the two axes lean in opposite directions');
  assert.ok(
    Math.abs(Math.abs(long[1] / long[0]) - Math.abs(side[1] / side[0])) < 1e-10,
    'left and right slopes match',
  );
  for (const [a, b] of [
    [long, oppositeLong],
    [side, oppositeSide],
  ]) {
    assert.ok(
      Math.abs(a[0] + b[0]) < 1e-10 && Math.abs(a[1] + b[1]) < 1e-10,
      'opposite edges stay parallel and equal',
    );
  }
});

test('tighter workspace makes parts larger without relying on user zoom', () => {
  const { scene } = boot({ sequence: 'individual', width: 923, height: 425 });
  // The previous workspace used a 0.32142 scale at this canvas size.
  assert.equal(scene.zoom, 1);
  assert.ok(
    scene.scale > 0.32142 * 1.1,
    'parts are at least 10% larger at the laptop canvas size',
  );
});

test('camera fits the arranged workspace and keeps explicit user zoom', () => {
  const app = boot(),
    scene = app.scene,
    scale = scene.scale;
  assert.equal(scene.zoom, 1);
  app.click('zoom-view');
  assert.equal(scene.zoom, 1.5);
  assert.ok(Math.abs(scene.scale - scale * 1.5) < 1e-10);
  app.click('zoom-view');
  assert.equal(scene.scale, scale);
  const points = scene.faces
    .filter((f) => !f.el)
    .flatMap((f) => f.points.map((p) => scene.project(p)));
  assert.ok(
    points.every(
      ([x, y]) =>
        x >= 7 && x <= scene.width - 7 && y >= 7 && y <= scene.height - 7,
    ),
  );
});

test('inventory scale and framing stay fixed through the flip, screws, cams, and all leg placements', () => {
  for (const sequence of ['individual', 'together'])
    for (const [width, height] of [
      [1000, 650],
      [360, 500],
    ]) {
      const { scene } = boot({ sequence, width, height });
      for (const angle of [0, 45, 90, 185]) {
        scene.setAmount(0);
        scene.setRotation(angle);
        const frame = [scene.scale, scene.ox, scene.oy],
          frames = [];
        const end = 86;
        for (let step = 0; step <= end; step++) {
          scene.setAmount(step / 100);
          const current = [scene.scale, scene.ox, scene.oy];
          frames.push(current);
          assert.deepEqual(
            current,
            frame,
            `no opening pullback or stage zoom at ${step}%, ${angle}°`,
          );
        }
        for (const step of [end, 56, 42, 18, 9, 0]) {
          scene.setAmount(step / 100);
          assert.deepEqual(
            [scene.scale, scene.ox, scene.oy],
            frames[step],
            'reverse scrubbing retraces the same camera',
          );
        }
      }
    }
});

test('automatic assembly keeps inventory scale through both camera turns without clipping', () => {
  for (const sequence of ['individual', 'together'])
    for (const [width, height] of [
      [1000, 650],
      [360, 500],
    ]) {
      const app = boot({ sequence, width, height, reducedMotion: false }),
        scene = app.scene,
        scale = scene.scale;
      app.click('play');
      for (let time = 0; time <= 44000; time += 200) {
        app.tick(time);
        assert.equal(
          scene.scale,
          scale,
          `automatic motion never zooms at ${time} ms`,
        );
        for (const face of scene.faces)
          if (face.opacity !== 0)
            for (const point of face.points) {
              const [x, y] = scene.project(point);
              assert.ok(
                x >= 7 && x <= width - 7 && y >= 7 && y <= height - 7,
                `whole parts and captions fit at ${time} ms, ${sequence}, ${width} × ${height}`,
              );
            }
      }
      app.click('play');
      for (let time = 0; time <= 43800; time += 200) {
        app.tick(44000 + time);
        assert.equal(
          scene.scale,
          scale,
          'reversal never changes the inventory scale either',
        );
      }
    }
});

test('preparing legs keeps the camera angle unchanged', () => {
  const app = boot({ sequence: 'individual', reducedMotion: false });
  app.click('play');
  for (const time of [17600, 19000, 20500, 21600, 24600, 30600, 33600, 36600]) {
    app.tick(time);
    assert.equal(
      app.elements['rotation-range'].value,
      '0',
      'no turn during preparation or any leg placement',
    );
  }
  app.tick(38400);
  assert.equal(
    app.elements['rotation-range'].value,
    '-180',
    'rotate only after the second pair is fitted',
  );
});

test('whole-piece picking finds visible surfaces of all fourteen floor parts', () => {
  const app = boot(),
    scene = new app.context.TableScene(app.elements.assembly),
    found = new Set();
  for (const f of scene.faces) {
    if (f.stroke || f.partIndex === undefined) continue;
    const p = f.points.reduce(
      (a, b) => a.map((v, i) => v + b[i] / f.points.length),
      [0, 0, 0],
    );
    const [clientX, clientY] = scene.project(p);
    const hit = scene.pick({ clientX, clientY });
    if (hit) found.add(hit.partIndex);
  }
  assert.equal(found.size, 14);
});

test('bolts remain exposed after threading and shorten only as legs cover them', () => {
  const app = boot(),
    scene = new app.context.TableScene(app.elements.assembly, { amount: 0.42 });
  const boltHeight = () => {
    const points = scene.faces
      .filter((f) => f.partIndex === 1 && !f.el)
      .flatMap((f) => f.points);
    return points.length
      ? Math.max(...points.map((p) => p[2])) -
          Math.min(...points.map((p) => p[2]))
      : 0;
  };
  assert.ok(boltHeight() > 30);
  assert.ok(scene.faces.some((f) => f.kind === 'bolt'));
  const heights = [];
  for (const a of [0.614, 0.615, 0.616, 0.617, 0.618, 0.619, 0.62]) {
    scene.setAmount(a);
    heights.push(boltHeight());
  }
  assert.ok(
    heights.some((h) => h > 0 && h < 30),
    'a partly enclosed shaft remains visible',
  );
  assert.equal(heights.at(-1), 0);
  assert.ok(heights.every((h, i) => !i || h <= heights[i - 1] + 0.001));
  scene.setAmount(0.8);
  const tableHeights = scene.faces
    .filter((f) => f.kind === 'tabletop')
    .flatMap((f) => f.points.map((p) => p[2]));
  assert.ok(
    Math.max(...tableHeights) < 21,
    'tabletop remains face down during tightening',
  );
  scene.setAmount(1);
  assert.ok(
    Math.min(
      ...scene.faces
        .filter((f) => f.kind === 'tabletop')
        .flatMap((f) => f.points.map((p) => p[2])),
    ) > 219,
  );
});

test('clicking a wood surface toggles its real checkbox exactly once', () => {
  const app = boot(),
    scene = app.scene,
    canvas = app.elements.assembly;
  const f = scene.faces.find(
    (f) => f.partIndex === 5 && !f.el && !f.stroke && f.points.length > 3,
  );
  let location;
  for (const face of scene.faces.filter(
    (f) => f.partIndex === 5 && !f.el && !f.stroke,
  )) {
    const center = face.points.reduce(
        (a, b) => a.map((n, i) => n + b[i] / face.points.length),
        [0, 0, 0],
      ),
      [clientX, clientY] = scene.project(center);
    if (scene.pick({ clientX, clientY })?.partIndex === 5) {
      location = { clientX, clientY };
      break;
    }
  }
  assert.ok(location);
  canvas.dispatch('pointerdown', { button: 0, pointerId: 1, ...location });
  canvas.dispatch('pointerup', { pointerId: 1, ...location });
  canvas.dispatch('click', location);
  assert.equal(app.elements['part-leg-1'].checked, true);
  assert.equal(app.elements['legs-count'].textContent, '1 of 4');
  canvas.dispatch('click', { ...location, target: app.elements['part-leg-1'] });
  assert.equal(
    app.elements['part-leg-1'].checked,
    true,
    'native checkbox click is not toggled again',
  );
});

test('hovering hardware captions highlights their associated pieces in native and fallback views', () => {
  for (const native of [true, false]) {
    const app = boot({ native }),
      scene = app.scene,
      drawn = [];
    const draw = scene.drawPartOutline.bind(scene);
    scene.drawPartOutline = (part, color, ...args) => {
      drawn.push([part, color]);
      draw(part, color, ...args);
    };
    for (const [kind, offset] of [
      ['stud', 0],
      ['cam', 8],
    ])
      for (let copy = 1; copy <= 4; copy++) {
        const index = offset + copy;
        const label = app.elements[`label-${kind}-${copy}`],
          face = scene.faces.find((f) => f.el === label);
        const center = face.points.reduce(
          (a, p) => a.map((v, i) => v + p[i] / face.points.length),
          [0, 0, 0],
        );
        const [clientX, clientY] = scene.project(center),
          location = { clientX, clientY, target: label };
        assert.ok(
          clientY >
            Math.max(
              ...scene.faces
                .filter((f) => f.partIndex === index && !f.el)
                .flatMap((f) => f.points.map((p) => scene.project(p)[1])),
            ),
          'caption hover target is outside the hardware body',
        );
        assert.equal(
          scene.pick(location)?.partIndex,
          index,
          'caption resolves to its associated checkbox',
        );
        const surface = native ? app.elements.assembly : label;
        drawn.length = 0;
        surface.dispatch('pointermove', location);
        app.tick(index * 16);
        assert.equal(scene.hoveredPart, index);
        assert.deepEqual(
          drawn.filter(([, color]) => color === 'accent'),
          [[index, 'accent']],
        );
        assert.equal(
          app.elements[`part-${kind}-${copy}`].checked,
          false,
          'hover never changes checked state',
        );
        surface.dispatch('pointerleave');
        app.tick(index * 16 + 1);
        assert.equal(scene.hoveredPart, null);
      }
    const caption = scene.faces.find(
      (f) => f.el === app.elements['label-stud-4'],
    );
    const center = caption.points.reduce(
      (a, p) => a.map((v, i) => v + p[i] / caption.points.length),
      [0, 0, 0],
    );
    const [clientX, clientY] = scene.project(center);
    app.check('magnify-view');
    app.elements.assembly.dispatch('pointermove', { clientX, clientY });
    app.tick(100);
    assert.equal(
      scene.magnifier.part,
      4,
      'magnifier recognizes hover on the associated caption',
    );
    drawn.length = 0;
    app.check('show-labels', false);
    assert.ok(
      drawn.some(([part, color]) => part === 4 && color === 'accent'),
      'hiding text preserves hover on the same control',
    );
    assert.ok(partIds.every((id) => !app.elements[id].checked));
    assert.deepEqual(app.paintMutations, []);
  }
});

test('green found outlines follow pieces through assembly and reversal', () => {
  const app = boot(),
    scene = app.scene,
    outlined = [];
  const draw = scene.drawPartOutline.bind(scene);
  scene.drawPartOutline = (part, color, ...args) => {
    if (color === 'success') outlined.push(part);
    draw(part, color, ...args);
  };
  app.check('part-leg-2');
  assert.ok(outlined.includes(6));
  for (const amount of [0.001, 0.42, 0.65, 0.8, 1, 0.8, 0.65, 0.42, 0.001]) {
    outlined.length = 0;
    scene.setAmount(amount);
    assert.deepEqual(
      outlined,
      [6],
      'only the found piece keeps its outline as it moves',
    );
    assert.equal(
      app.elements['part-leg-2'].checked,
      true,
      'inventory progress remains available to assistive technology',
    );
  }
  outlined.length = 0;
  scene.setAmount(0);
  assert.ok(
    outlined.includes(6),
    'inventory outline returns with the loose pieces',
  );
});

test('found outlines preserve the screwdriver silhouette and reuse its bitmap while hovering', () => {
  const { scene } = boot({ width: 1200, height: 900 });
  scene.drawPartOutline(13, 'success', 2.5);
  const polygons = scene.faces
    .filter((f) => f.partIndex === 13 && !f.el && !f.stroke)
    .map((f) => f.points.map((p) => scene.project(p)));
  assert.equal(
    JSON.stringify(scene.outlineMask.paths),
    JSON.stringify(polygons),
    'mask paints the actual solid faces',
  );
  const points = polygons.flat().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (items) => {
    const out = [];
    for (const p of items) {
      while (out.length >= 2 && cross(out.at(-2), out.at(-1), p) <= 0)
        out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  const hull = [...half(points), ...half([...points].reverse())];
  const inside = (p, poly) => {
    let result = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i],
        b = poly[j];
      if (
        a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        result = !result;
    }
    return result;
  };
  let gap = null;
  for (
    let x = Math.min(...points.map((p) => p[0]));
    x <= Math.max(...points.map((p) => p[0])) && !gap;
    x++
  )
    for (
      let y = Math.min(...points.map((p) => p[1]));
      y <= Math.max(...points.map((p) => p[1]));
      y++
    ) {
      if (
        inside([x, y], hull) &&
        !polygons.some((poly) => inside([x, y], poly))
      ) {
        gap = [x, y];
        break;
      }
    }
  assert.ok(
    gap,
    'narrow shaft leaves empty space inside the former convex outline',
  );
  assert.ok(
    !scene.outlineMask.paths.some((poly) => inside(gap, poly)),
    'outline silhouette does not bridge that empty space',
  );
  const image = scene.outlineCache.get('13:success:2.5:2').image;
  scene.drawPartOutline(13, 'success', 2.5);
  assert.equal(
    scene.outlineCache.get('13:success:2.5:2').image,
    image,
    'hover paints reuse the silhouette bitmap',
  );
  scene.setFrame(0.8, [0, 0, 0, 0], null, { index: 0, progress: 0.02 });
  scene.drawPartOutline(13, 'success', 2.5);
  const approaching = scene.outlineCache.get('13:success:2.5:2');
  scene.setFrame(0.8, [0, 0, 0, 0], null, { index: 0, progress: 0.1 });
  scene.drawPartOutline(13, 'success', 2.5);
  const engaged = scene.outlineCache.get('13:success:2.5:2');
  assert.notEqual(
    engaged.image,
    approaching.image,
    'moving the driver refreshes its outline before the cam starts turning',
  );
  assert.notDeepEqual(
    engaged.bounds,
    approaching.bounds,
    'the outline follows the approaching driver',
  );
  scene.setAmount(0.7);
  scene.drawPartOutline(6, 'success', 2.5);
  const grouped = scene.outlineCache.get('6:success:2.5:2');
  scene.sequential = true;
  scene.requestDraw();
  scene.drawPartOutline(6, 'success', 2.5);
  assert.notEqual(
    scene.outlineCache.get('6:success:2.5:2').image,
    grouped.image,
    'changing assembly order invalidates the old leg silhouette',
  );
});

test('focus follows the piece without completed-group messages in any view', () => {
  const app = boot();
  app.elements['label-leg-3'].dispatch('focusin');
  assert.equal(app.scene.focusedPart, 7);
  app.elements['label-leg-3'].dispatch('focusout');
  assert.equal(app.scene.focusedPart, null);
  for (let i = 1; i <= 4; i++) app.check(`part-leg-${i}`);
  assert.equal(app.elements['legs-count'].textContent, '4 of 4');
  app.inventory();
  for (const amount of [0, 0.001, 0.1, 0.5, 1, 0.5, 0.1, 0]) {
    app.painted.length = 0;
    app.scene.setAmount(amount);
    assert.ok(
      !app.painted.some((p) => p.id.endsWith('-legend')),
      'no group completion message is painted',
    );
  }
  const html = readMarkup();
  assert.doesNotMatch(
    html,
    /class="group-legend"|All 14 pieces found/,
    'completion messages are absent from the fallback DOM too',
  );
  app.check('part-leg-2', false);
  assert.equal(app.elements['legs-count'].textContent, '3 of 4');
});

test('tabletop label rotates continuously and framing stays smooth at the first screw handoff', () => {
  const { scene } = boot({ width: 1000, height: 650 });
  let previous = null;
  for (let step = 1; step < 180; step++) {
    scene.setAmount(step / 1000);
    const label = scene.faces.find((f) => f.el?.id === 'label-top');
    assert.ok(
      label,
      'tabletop label stays drawn even while its face passes edge-on',
    );
    assert.equal(
      scene.labels[0].inert,
      false,
      'the native tabletop snapshot remains interactive throughout the flip',
    );
    if (label) {
      const direction = label.p.map((v, i) => v - label.o[i]);
      if (previous && previous.width === label.width)
        assert.ok(
          direction.reduce((sum, v, i) => sum + v * previous.direction[i], 0) >
            0.99,
          'label does not suddenly turn halfway through a visible face',
        );
      previous = { width: label.width, direction };
    } else previous = null;
  }
  for (const yaw of [0, 45, 90, 180, 270]) {
    scene.setRotation(yaw);
    for (const boundary of [0.09, 0.14, 0.18, 0.24]) {
      scene.setAmount(boundary - 1e-6);
      const before = [scene.scale, scene.ox, scene.oy];
      scene.setAmount(boundary + 1e-6);
      assert.ok(
        Math.abs(scene.scale - before[0]) < 0.001,
        'camera scale has no step change',
      );
      assert.ok(
        Math.hypot(scene.ox - before[1], scene.oy - before[2]) < 0.1,
        'camera position has no step change',
      );
    }
  }
  scene.setAmount(0.179);
  const resting = scene.faces.filter((f) => f.kind === 'screwdriver' && !f.el);
  assert.ok(
    resting.length && resting.every((f) => f.opacity < 0.01),
    'resting tool fades before the upright tool appears',
  );
});

test('native paint keeps drawable snapshots stable and bolt labels above their own faces', () => {
  const app = boot(),
    scene = app.scene;
  for (let frame = 0; frame <= 100; frame++) {
    scene.setAmount(frame / 100);
    for (const f of scene.faces.filter((f) => f.el && f.kind === 'bolt')) {
      assert.ok(
        !scene.faces
          .slice(scene.faces.indexOf(f) + 1)
          .some((later) => later.partIndex === f.partIndex && !later.el),
        'bolt head geometry never overwrites its checkbox',
      );
    }
  }
  assert.deepEqual(
    app.paintMutations,
    [],
    'no drawable DOM changes occur during paint',
  );
});

test('rotating bolt heads have one top surface without an overlapping shaft cap', () => {
  const { scene } = boot();
  for (let frame = 580; frame <= 700; frame++) {
    scene.setAmount(frame / 2000);
    for (let index = 1; index <= 4; index++) {
      const caps = scene.faces.filter(
        (f) =>
          f.partIndex === index &&
          !f.el &&
          !f.stroke &&
          f.points.length === 32 &&
          f.points.every((p) => Math.abs(p[2] - f.points[0][2]) < 1e-8),
      );
      const top = Math.max(...caps.map((f) => f.points[0][2]));
      const headCaps = caps.filter(
        (f) => Math.abs(f.points[0][2] - top) < 1e-8,
      );
      assert.equal(
        headCaps.length,
        1,
        'only the wide head cap paints the top while the screw turns',
      );
      const center = headCaps[0].points.reduce(
        (sum, p) => sum.map((v, i) => v + p[i] / 32),
        [0, 0, 0],
      );
      assert.ok(
        Math.abs(
          Math.hypot(
            headCaps[0].points[0][0] - center[0],
            headCaps[0].points[0][1] - center[1],
          ) - 12,
        ) < 1e-8,
      );
      assert.ok(
        caps
          .filter((f) => f !== headCaps[0])
          .every((f) => f.points[0][2] <= top - 4 + 1e-8),
        'shaft ends beneath the head',
      );
    }
  }
});

test('first screw seats before the assembly screwdriver appears, including reverse scrubbing', () => {
  const { scene } = boot();
  assert.ok(
    scene.faces.some((f) => f.kind === 'screwdriver'),
    'included tool remains visible in inventory',
  );
  const frames = [];
  for (let tick = 0; tick <= 100; tick++) {
    const progress = tick / 100;
    scene.setAmount(0.18 + 0.06 * progress);
    const tool = scene.faces.filter((f) => f.kind === 'screwdriver');
    const visible = tool.some((f) => (f.opacity ?? 1) > 0);
    if (progress < 0.44) {
      assert.equal(
        tool.length,
        0,
        'no tool geometry or interactive label precedes seating',
      );
    } else if (progress > 0.44) {
      assert.ok(
        visible,
        'driver appears after seating and stays for tightening',
      );
    }
    if (visible) {
      const head = scene.faces.find(
        (f) => f.partIndex === 1 && f.stroke && f.weight === 3,
      );
      const tipHeight = head.points[0][2] - 0.15 - 62;
      assert.ok(
        tipHeight < 20,
        'first screw is already inserted into the tabletop',
      );
    }
    frames.push(tool.map((f) => f.opacity ?? 1));
  }
  for (let tick = 100; tick >= 0; tick--) {
    scene.setAmount(0.18 + 0.06 * (tick / 100));
    assert.deepEqual(
      scene.faces
        .filter((f) => f.kind === 'screwdriver')
        .map((f) => f.opacity ?? 1),
      frames[tick],
    );
  }
});

test('screwdriver stays hidden after the tabletop screws until a cam needs tightening', () => {
  for (const sequence of ['individual', 'together']) {
    const { scene } = boot({ sequence });
    const end = sequence === 'individual' ? 0.62 : 0.8;
    for (const amount of [0.42, 0.43, 0.48, 0.54, 0.56, 0.59, end].concat([
      end,
      0.59,
      0.56,
      0.54,
      0.48,
      0.43,
      0.42,
    ])) {
      scene.setAmount(amount);
      assert.ok(
        !scene.faces.some((f) => f.kind === 'screwdriver'),
        'preparation and leg placement do not restore the resting tool',
      );
      assert.ok(
        !scene.faces.some((f) => f.el === scene.labels[13]),
        'no invisible tool control remains',
      );
    }
    scene.setAmount(end);
    scene.setCamTurns([0.5, 0, 0, 0], { index: 0, progress: 0.5 });
    assert.ok(
      scene.faces.some((f) => f.kind === 'screwdriver' && (f.opacity ?? 1) > 0),
      'tool returns to tighten the cam',
    );
    scene.setCamTurns([1, 0, 0, 0], null);
    assert.ok(
      !scene.faces.some((f) => f.kind === 'screwdriver'),
      'tool disappears again after tightening',
    );
    scene.setAmount(0);
    assert.ok(
      scene.faces.some((f) => f.kind === 'screwdriver'),
      'inventory still includes the screwdriver',
    );
  }
});

test('screws enter their holes before turning and one screwdriver stays engaged while driving', () => {
  const { scene } = boot(),
    previous = new Map(),
    seated = new Set(),
    driven = new Set(),
    rotation = [0, 0, 0, 0];
  let previousBlade = null;
  const center = (points) =>
    points[0].map((_, i) =>
      points.reduce((sum, p) => sum + p[i] / points.length, 0),
    );
  for (let step = 180; step <= 420; step++) {
    scene.amount = step / 1000;
    scene.build();
    const sockets = scene.faces
      .filter((f) => f.kind === 'tabletop' && f.color === 'hole')
      .map((f) => center(f.points));
    const blades = scene.faces.filter(
      (f) =>
        f.kind === 'screwdriver' &&
        f.points.length === 4 &&
        Math.abs(
          Math.hypot(...f.points[1].map((v, i) => v - f.points[0][i])) - 2,
        ) < 1e-8 &&
        Math.abs(
          Math.hypot(...f.points[2].map((v, i) => v - f.points[1][i])) - 10,
        ) < 1e-8,
    );
    assert.ok(
      blades.length <= 1,
      'a single screwdriver moves between the screws',
    );
    let turning = 0;
    for (let i = 0; i < 4; i++) {
      const slot = scene.faces.find(
        (f) =>
          f.partIndex === 1 + i &&
          f.color === 'ink' &&
          f.stroke &&
          f.weight === 3,
      );
      const head = center(slot.points),
        direction = slot.points[0].map((v, j) => v - slot.points[1][j]);
      const angle = Math.atan2(direction[1], direction[0]),
        tipHeight = head[2] - 0.15 - 62;
      const changed =
        previous.has(i) && Math.abs(angle - previous.get(i)) > 1e-8;
      if (previous.has(i))
        rotation[i] += Math.atan2(
          Math.sin(angle - previous.get(i)),
          Math.cos(angle - previous.get(i)),
        );
      if (step === 420) {
        assert.ok(
          Math.abs(rotation[i] - 8 * Math.PI) < 1e-8,
          'each screw makes four full turns after seating',
        );
        assert.ok(
          Math.abs(tipHeight - 1) < 1e-8,
          'finished screw is seated 19 mm into the 20 mm tabletop',
        );
        assert.ok(
          Math.abs(direction[1]) < 1e-8 && Math.abs(direction[2]) < 1e-8,
          'all finished screw slots align with the tabletop long edge',
        );
      }
      if (changed) {
        turning++;
        driven.add(i);
        assert.ok(
          seated.has(i),
          'tip is already inside its hole before the first turn',
        );
        assert.ok(tipHeight < 20, 'rotating screw remains inside the wood');
        assert.ok(
          Math.abs(tipHeight - (19 - (rotation[i] * 4.5) / (2 * Math.PI))) <
            1e-8,
          'each full turn advances the screw 4.5 mm into the wood',
        );
        assert.ok(
          Math.hypot(head[0] - sockets[i][0], head[1] - sockets[i][1]) < 1e-8,
          'rotating screw stays aligned with its hole',
        );
        assert.equal(blades.length, 1, 'every turning screw has a screwdriver');
        const blade = blades[0],
          tip = center(blade.points);
        assert.ok(
          Math.hypot(...tip.map((v, j) => v - head[j])) < 1e-8,
          'blade stays in the head slot as the screw descends',
        );
        const bladeDirection = blade.points[3].map(
          (v, j) => v - blade.points[0][j],
        );
        assert.ok(
          Math.abs(
            bladeDirection[0] * direction[1] - bladeDirection[1] * direction[0],
          ) < 1e-8,
          'blade rotates with the slot',
        );
      } else if (
        tipHeight < 20 &&
        Math.hypot(head[0] - sockets[i][0], head[1] - sockets[i][1]) < 1e-8
      )
        seated.add(i);
      previous.set(i, angle);
    }
    assert.ok(turning <= 1, 'only the screw under the tool turns');
    if (blades.length && step < 420) {
      const bladeDirection = blades[0].points[3].map(
        (v, i) => v - blades[0].points[0][i],
      );
      if (previousBlade && turning === 0)
        assert.ok(
          Math.hypot(...bladeDirection.map((v, i) => v - previousBlade[i])) <
            1e-8,
          'screwdriver does not spin while traveling or withdrawing',
        );
      previousBlade = bladeDirection;
    }
    if (step === 420)
      assert.equal(
        blades.length,
        0,
        'tool stays hidden after the last tabletop screw',
      );
  }
  assert.equal(driven.size, 4, 'the screwdriver drives all four screws');
  scene.amount = 0.8;
  scene.build();
  for (let i = 0; i < 4; i++) {
    const cap = scene.faces.find((f) => f.partIndex === 9 + i && f.decal);
    assert.ok(
      Math.abs(center(cap.points)[2] - 61) < 1e-8,
      'cam bore meets the center of the deeper screw head',
    );
  }
});

test('screwdriver seats in each cam slot before automatic and manual turns, then withdraws', () => {
  const check = (scene, index, engaged) => {
    assert.equal(scene.camTool.index, index);
    scene.build();
    const blade = scene.faces.find((f) => f.kind === 'screwdriver');
    const slot = scene.faces.find(
      (f) => f.partIndex === 9 + index && f.stroke && f.weight === 2.8,
    );
    const center = (points) =>
      points[0].map((_, i) =>
        points.reduce((sum, p) => sum + p[i] / points.length, 0),
      );
    const tip = center(blade.points),
      head = center(slot.points),
      distance = Math.hypot(...tip.map((v, i) => v - head[i]));
    if (engaged) {
      assert.ok(
        distance < 1e-8,
        'blade stays in the cam slot throughout rotation',
      );
      const a = blade.points[3].map((v, i) => v - blade.points[0][i]),
        b = slot.points[0].map((v, i) => v - slot.points[1][i]);
      assert.ok(
        Math.hypot(
          a[1] * b[2] - a[2] * b[1],
          a[2] * b[0] - a[0] * b[2],
          a[0] * b[1] - a[1] * b[0],
        ) < 1e-8,
        'blade turns with the cam slot',
      );
    } else
      assert.ok(distance > 1, 'tool approaches and withdraws outside the cam');
    scene.draw();
    for (const f of scene.faces)
      for (const p of f.points) {
        const [x, y] = scene.project(p);
        assert.ok(
          x >= 7 && x <= scene.width - 7 && y >= 7 && y <= scene.height - 7,
          'tool fits within the camera framing',
        );
      }
  };
  const app = boot({ reducedMotion: false });
  app.inventory();
  app.click('assemble-legs');
  for (const [index, start] of [33600, 35100, 38400, 39900].entries()) {
    for (const offset of [75, 300, 750, 1200, 1425]) {
      app.tick(start + offset);
      check(app.scene, index, offset >= 300 && offset <= 1200);
      if (offset === 75)
        assert.equal(app.scene.camTurns[index], 0, 'cam waits for the blade');
      if (offset === 1425)
        assert.equal(
          app.scene.camTurns[index],
          1,
          'cam stops before the blade withdraws',
        );
    }
  }
  app.tick(41400);
  assert.equal(app.scene.camTool, null);
  assert.ok(
    !app.scene.faces.some((f) => f.kind === 'screwdriver'),
    'tool disappears after the final cam',
  );
  const manual = boot({ reducedMotion: false });
  manual.inventory();
  manual.click('next');
  manual.tick(17600);
  manual.click('manual-assembly');
  manual.tick(33600);
  manual.click('next');
  manual.joints[2].dispatch('click');
  manual.click('tighten-selected');
  manual.tick(33650);
  check(manual.scene, 2, false);
  assert.equal(manual.scene.camTurns[2], 0);
  manual.tick(34050);
  check(manual.scene, 2, true);
  assert.ok(Math.abs(manual.scene.camTurns[2] - 0.25) < 1e-8);
  manual.tick(34450);
  check(manual.scene, 2, false);
  assert.equal(manual.scene.camTurns[2], 0.5);
  manual.tick(34500);
  assert.equal(manual.scene.camTool, null);
  assert.ok(
    !manual.scene.faces.some((f) => f.kind === 'screwdriver'),
    'idle manual tightening does not restore the inventory tool',
  );
});

test('optional magnifier follows the whole canvas smoothly and preserves native controls', () => {
  const app = boot(),
    scene = app.scene,
    canvas = app.elements.assembly;
  assert.equal(scene.magnifierEnabled, false);
  app.check('magnify-view');
  for (const [label, part] of [
    ['label-stud-1', 1],
    ['label-cam-1', 9],
    ['label-screwdriver', 13],
  ]) {
    app.painted.length = 0;
    app.elements[label].dispatch('focusin');
    assert.equal(scene.magnifier.part, part);
    assert.ok(scene.magnifier.zoom > 1);
    assert.equal(
      scene.magnifier.radius,
      1.5 * Math.min(78, scene.width / 5, scene.height / 3),
      'lens diameter is 1.5 times its previous size',
    );
    assert.equal(
      app.painted.filter((p) => p.id === label).length,
      1,
      'lens copies pixels without moving the real control hit region',
    );
    const { center } = scene.magnifier;
    const points = scene.faces
      .filter((f) => f.partIndex === part && !f.el && !f.stroke)
      .flatMap((f) => f.points.map((p) => scene.project(p)));
    assert.ok(
      center[0] >= Math.min(...points.map((p) => p[0])) &&
        center[0] <= Math.max(...points.map((p) => p[0])) &&
        center[1] >= Math.min(...points.map((p) => p[1])) &&
        center[1] <= Math.max(...points.map((p) => p[1])),
      'keyboard lens is centered on the hardware itself',
    );
    app.elements[label].dispatch('focusout');
    assert.equal(scene.magnifier, null);
  }
  let location;
  for (const face of scene.faces.filter(
    (f) => f.partIndex === 13 && !f.el && !f.stroke,
  )) {
    const center = face.points.reduce(
      (a, p) => a.map((v, i) => v + p[i] / face.points.length),
      [0, 0, 0],
    );
    const [clientX, clientY] = scene.project(center);
    if (scene.pick({ clientX, clientY })?.partIndex === 13) {
      location = { clientX, clientY };
      break;
    }
  }
  assert.ok(location);
  const draws = app.draws();
  canvas.dispatch('pointermove', location);
  canvas.dispatch('pointermove', location);
  assert.equal(
    app.draws(),
    draws,
    'pointer events coalesce into a single animation frame',
  );
  app.tick(16);
  assert.equal(scene.magnifier.part, 13);
  assert.ok(
    Math.hypot(
      scene.magnifier.center[0] - location.clientX,
      scene.magnifier.center[1] - location.clientY,
    ) < 1e-8,
    'hover lens is directly under the pointer',
  );
  canvas.dispatch('pointerdown', { button: 0, pointerId: 1, ...location });
  canvas.dispatch('pointerup', { pointerId: 1, ...location });
  canvas.dispatch('click', location);
  assert.equal(
    app.elements['part-screwdriver'].checked,
    true,
    'clicking through the lens checks off the tool',
  );
  canvas.dispatch('keydown', { key: 'Escape' });
  assert.equal(scene.magnifier, null);
  canvas.dispatch('pointerleave');
  app.tick(32);
  assert.equal(scene.magnifier, null);
  app.elements['part-screwdriver'].matches = () => false;
  app.elements['label-screwdriver'].dispatch('focusin', {
    target: app.elements['part-screwdriver'],
  });
  canvas.dispatch('pointermove', { clientX: 10, clientY: 10 });
  app.tick(48);
  assert.equal(scene.magnifier.center[0], 10);
  assert.equal(scene.magnifier.center[1], 10, 'lens works in empty space too');
  canvas.dispatch('pointerleave');
  app.tick(64);
  assert.equal(
    scene.magnifier,
    null,
    'mouse focus does not jump the lens back to an old checkbox',
  );
  app.elements['label-leg-1'].dispatch('focusin');
  assert.equal(
    scene.magnifier.part,
    5,
    'keyboard focus magnifies wood as well',
  );
  app.check('magnify-view', false);
  assert.equal(scene.magnifier, null);
  const animated = boot({ reducedMotion: false });
  animated.check('magnify-view');
  animated.elements.assembly.dispatch('pointermove', {
    clientX: 100,
    clientY: 100,
  });
  animated.tick(16);
  assert.ok(
    animated.scene.magnifier.zoom > 1 && animated.scene.magnifier.zoom < 3,
    'lens eases in',
  );
  for (const time of [32, 48, 64, 80, 96, 112, 128, 144]) animated.tick(time);
  assert.equal(animated.scene.magnifier.zoom, 3);
  animated.elements.assembly.dispatch('pointermove', {
    clientX: 200,
    clientY: 110,
  });
  animated.tick(160);
  assert.equal(
    animated.scene.magnifier.zoom,
    3,
    'crossing gaps does not reset magnification',
  );
  assert.equal(animated.scene.magnifier.center[0], 200);
  animated.elements.assembly.dispatch('pointerleave');
  animated.tick(176);
  assert.ok(animated.scene.magnifier.zoom < 3);
  for (const time of [192, 208, 224, 240, 256, 272, 288, 304])
    animated.tick(time);
  assert.equal(
    animated.scene.magnifier,
    null,
    'lens fades out after leaving the drawing',
  );
});

test('automatic tour tightens visible inner pair, rotates, tightens the other pair, then flips', () => {
  const app = boot({ reducedMotion: false });
  app.inventory();
  app.click('assemble-legs');
  app.tick(2800);
  assert.equal(
    app.scene.amount,
    0.18,
    'tabletop finishes flipping before the slower screwdriver sequence',
  );
  app.tick(10200);
  assert.equal(
    app.scene.amount,
    0.3,
    'slower screw fitting leaves time to turn the deeper screws',
  );
  app.tick(17600);
  assert.equal(
    app.scene.amount,
    0.42,
    'all screws are fitted after the extended sequence',
  );
  app.tick(21600);
  assert.equal(
    app.scene.amount,
    0.56,
    'leg assembly starts after cam insertion',
  );
  app.tick(24600);
  assert.equal(app.scene.amount, 0.62, 'the first leg takes three seconds');
  app.tick(27600);
  assert.equal(app.scene.amount, 0.68, 'the second leg gets the same time');
  app.tick(33600);
  assert.equal(app.scene.amount, 0.8, 'all four legs take twelve seconds');
  app.tick(35100);
  assert.equal(app.scene.camTurns[0], 1);
  assert.equal(app.scene.camTurns[2], 0);
  app.tick(36600);
  assert.equal(app.scene.camTurns[1], 1);
  assert.equal(app.elements['rotation-range'].value, '0');
  assert.ok(
    !app.scene.faces.some((f) => f.kind === 'screwdriver'),
    'tool stays hidden after withdrawing from the first pair',
  );
  app.tick(37500);
  assert.ok(Math.abs(Number(app.elements['rotation-range'].value) - 90) < 0.01);
  assert.equal(app.scene.camTurns[2], 0);
  assert.ok(
    !app.scene.faces.some((f) => f.kind === 'screwdriver'),
    'camera rotation never restores the inventory tool pose',
  );
  assert.equal(
    app.elements['label-screwdriver'].inert,
    true,
    'hidden tool label stays out of the tab order',
  );
  app.tick(38400);
  assert.equal(app.elements['rotation-range'].value, '-180');
  assert.equal(app.scene.camTurns[3], 0);
  app.tick(38475);
  const approachingTool = app.scene.faces.filter(
    (f) => f.kind === 'screwdriver',
  );
  assert.ok(
    approachingTool.length > 0 &&
      approachingTool.every(
        (f) => f.camOwner === 2 && f.opacity > 0 && f.opacity < 1,
      ),
    'tool fades in at the next cam after rotation',
  );
  app.tick(39900);
  assert.equal(app.scene.camTurns[2], 1);
  app.tick(41400);
  assert.equal(app.scene.camTurns[3], 1);
  assert.ok(
    app.scene.faces
      .filter((f) => f.kind === 'tabletop')
      .every((f) => f.points.every((p) => p[2] < 21)),
  );
  app.tick(42650);
  assert.ok(app.scene.amount > 0.96 && app.scene.amount < 1);
  app.tick(43900);
  assert.equal(app.elements['rotation-range'].value, '90');
  assert.equal(app.scene.amount, 1);
  assert.equal(app.elements['assembly-range'].value, '100');
  assert.deepEqual(app.paintMutations, []);
});

test('finished tabletop control reads left to right from either tour viewpoint', () => {
  const app = boot(),
    scene = app.scene;
  scene.setAmount(1);
  for (const angle of [0, 90, 180]) {
    scene.setRotation(angle);
    const label = scene.faces.find((f) => f.el?.id === 'label-top');
    assert.ok(scene.project(label.p)[0] > scene.project(label.o)[0]);
  }
});

test('legs fit the far corner first in each pair, with L1/L2 and L3/L4 destinations swapped', () => {
  const { scene } = boot();
  const center = (points) =>
    [0, 1, 2].map(
      (axis) =>
        (Math.min(...points.map((p) => p[axis])) +
          Math.max(...points.map((p) => p[axis]))) /
        2,
    );
  const legCenter = (index) =>
    center(
      scene.faces
        .filter(
          (f) => f.partIndex === 5 + index && !f.el && !f.stroke && !f.decal,
        )
        .flatMap((f) => f.points),
    );
  const sameXY = (a, b) =>
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7);
  scene.amount = 0.42;
  scene.build();
  const holes = scene.faces
    .filter((f) => f.kind === 'tabletop' && f.color === 'hole')
    .map((f) => center(f.points));
  const back = holes.toSorted((a, b) => scene.raw(a)[1] - scene.raw(b)[1])[0];
  const formerFirst = holes.toSorted(
    (a, b) => scene.raw(b)[0] - scene.raw(a)[0],
  )[0];
  for (const [index, target] of [back, formerFirst].entries()) {
    const slot = scene.faces.find(
      (f) => f.partIndex === 1 + index && f.stroke && f.weight === 3,
    );
    sameXY(center(slot.points), target);
  }
  const loose = [0, 1, 2, 3].map(legCenter);
  scene.amount = 0.62;
  scene.build();
  sameXY(legCenter(0), back);
  for (const i of [1, 2, 3]) sameXY(legCenter(i), loose[i]);
  scene.amount = 0.68;
  scene.build();
  sameXY(legCenter(0), back);
  sameXY(legCenter(1), formerFirst);
  for (const i of [2, 3]) sameXY(legCenter(i), loose[i]);
  const third = holes.toSorted((a, b) => scene.raw(a)[0] - scene.raw(b)[0])[0];
  const fourth = holes.toSorted((a, b) => scene.raw(b)[1] - scene.raw(a)[1])[0];
  scene.amount = 0.74;
  scene.build();
  sameXY(legCenter(2), third);
  sameXY(legCenter(3), loose[3]);
  scene.amount = 0.8;
  scene.build();
  sameXY(legCenter(3), fourth);
  for (const i of [0, 1, 2, 3]) {
    const leg = legCenter(i),
      cam = center(
        scene.faces.find((f) => f.partIndex === 9 + i && f.decal).points,
      );
    assert.ok(
      holes.some(
        (hole) => Math.hypot(leg[0] - hole[0], leg[1] - hole[1]) < 1e-7,
      ),
      'each leg meets a tabletop hole',
    );
    assert.ok(
      Math.abs(cam[0] - leg[0]) < 1e-7 &&
        Math.abs(Math.abs(cam[1] - leg[1]) - 32.15) < 1e-7,
      'numbered cam stays in its matching leg',
    );
  }
});

test('cams pre-fit into loose legs, move with them, and stay visible for tightening', () => {
  const app = boot(),
    scene = app.scene;
  const center = (f) =>
    f.points.reduce(
      (sum, p) => sum.map((v, i) => v + p[i] / f.points.length),
      [0, 0, 0],
    );
  const norm = (v) => v.map((n) => n / Math.hypot(...v));
  const legFrame = (index) => {
    const faces = scene.faces.filter(
      (f) => f.partIndex === 5 + index && !f.el && !f.stroke && !f.decal,
    );
    const origin = center(faces[0]).map(
      (v, i) => (v + center(faces[1])[i]) / 2,
    );
    const axes = [
      norm(faces[4].normal),
      norm(faces[2].normal).map((v) => -v),
      norm(faces[0].normal),
    ];
    return (p) =>
      axes.map((axis) =>
        axis.reduce((sum, v, i) => sum + v * (p[i] - origin[i]), 0),
      );
  };
  scene.build();
  const looseLegs = JSON.stringify(
    scene.faces
      .filter((f) => f.kind === 'leg' && !f.decal)
      .map((f) => f.points),
  );
  for (let step = 420; step <= 800; step += 2) {
    scene.setAmount(step / 1000);
    scene.build();
    if (step <= 560)
      assert.ok(
        scene.faces
          .filter((f) => f.kind === 'cam')
          .every((f) => f.points.every((p) => p[2] <= 64 + 1e-8)),
        'cams approach beside the legs without hovering above them',
      );
    const frames = [0, 1, 2, 3].map(legFrame);
    for (const f of scene.faces.filter((f) => f.kind === 'cam' && !f.el))
      for (const p of f.points)
        for (let i = 0; i < 4; i++) {
          const [x, y, z] = frames[i](p);
          if (
            step <= 560 &&
            Math.abs(x) < 31.99 &&
            Math.abs(y) < 31.99 &&
            Math.abs(z) < 199.99
          ) {
            assert.equal(f.partIndex, 9 + i);
            assert.ok(
              Math.hypot(x, z - 159) <= 18.6,
              'cam enters only its own round bore',
            );
          }
        }
    if (step === 560)
      assert.equal(
        JSON.stringify(
          scene.faces
            .filter((f) => f.kind === 'leg' && !f.decal)
            .map((f) => f.points),
        ),
        looseLegs,
        'all cams are seated before any leg moves',
      );
    if (step >= 560)
      for (let i = 0; i < 4; i++) {
        const cap = scene.faces.find((f) => f.partIndex === 9 + i && f.decal),
          [x, y, z] = frames[i](center(cap));
        assert.ok(
          Math.abs(x) < 1e-8 &&
            Math.abs(Math.abs(y) - 32.15) < 1e-8 &&
            Math.abs(z - 159) < 1e-8,
          'seated cam stays fixed in its leg',
        );
      }
  }
  scene.setAmount(0.82);
  for (const [angle, indices] of [
    [5, [9, 10]],
    [185, [11, 12]],
  ]) {
    scene.setRotation(angle);
    for (const index of indices) {
      const face = scene.faces.find((f) => f.partIndex === index && f.decal);
      assert.ok(face, 'inside cam faces the camera');
      const center = face.points.reduce(
        (a, b) => a.map((v, i) => v + b[i] / face.points.length),
        [0, 0, 0],
      );
      for (const radius of [0, 0.5, 0.95])
        for (const point of face.points) {
          const [clientX, clientY] = scene.project(
            point.map((v, i) => center[i] + (v - center[i]) * radius),
          );
          assert.equal(
            scene.pick({ clientX, clientY })?.partIndex,
            index,
            'both cam faces stay exposed across their full width',
          );
        }
    }
  }
});

test('complete cam bodies and moving legs stay clear of other legs throughout assembly', () => {
  for (const sequence of ['together', 'individual']) {
    const { scene } = boot({ sequence }),
      half = [32, 32, 200];
    const center = (f) =>
      f.points.reduce(
        (sum, p) => sum.map((v, i) => v + p[i] / f.points.length),
        [0, 0, 0],
      );
    const norm = (v) => v.map((n) => n / Math.hypot(...v)),
      dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    for (
      let step = 420;
      step <= (sequence === 'individual' ? 960 : 800);
      step += 2
    ) {
      scene.amount = step / 1000;
      scene.build();
      const legs = [5, 6, 7, 8].map((index) => {
        const f = scene.faces.filter(
          (f) => f.partIndex === index && !f.el && !f.stroke && !f.decal,
        );
        return {
          center: center(f[0]).map((v, i) => (v + center(f[1])[i]) / 2),
          axes: [
            norm(f[4].normal),
            norm(f[2].normal).map((v) => -v),
            norm(f[0].normal),
          ],
        };
      });
      assert.ok(
        legs.every((leg) => leg.center[2] <= 300 + 1e-8),
        'legs take a low clearance route instead of a high fly-over',
      );
      const tableFaces = scene.faces.filter(
        (f) => f.kind === 'tabletop' && !f.el && !f.stroke && !f.decal,
      );
      const table = {
        center: center(tableFaces[0]).map(
          (v, i) => (v + center(tableFaces[1])[i]) / 2,
        ),
        axes: [
          norm(tableFaces[4].normal),
          norm(tableFaces[2].normal),
          norm(tableFaces[0].normal),
        ],
        half: [230, 170, 10],
      };
      for (const leg of legs) {
        const delta = leg.center.map((v, i) => v - table.center[i]),
          axes = [
            ...leg.axes,
            ...table.axes,
            ...leg.axes.flatMap((x) => table.axes.map((y) => cross(x, y))),
          ];
        assert.ok(
          axes.some(
            (axis) =>
              Math.hypot(...axis) > 1e-8 &&
              Math.abs(dot(delta, axis)) >=
                leg.axes.reduce(
                  (sum, v, k) => sum + half[k] * Math.abs(dot(v, axis)),
                  0,
                ) +
                  table.axes.reduce(
                    (sum, v, k) => sum + table.half[k] * Math.abs(dot(v, axis)),
                    0,
                  ) -
                  1e-8,
          ),
          `legs clear the tabletop at ${step}%/10`,
        );
        assert.ok(
          leg.center[2] -
            leg.axes.reduce((sum, v, k) => sum + half[k] * Math.abs(v[2]), 0) >=
            -1e-8,
          'legs stay above the floor',
        );
      }
      for (let i = 0; i < 4; i++)
        for (let j = i + 1; j < 4; j++) {
          const a = legs[i],
            b = legs[j],
            delta = a.center.map((v, k) => v - b.center[k]);
          const axes = [
            ...a.axes,
            ...b.axes,
            ...a.axes.flatMap((x) => b.axes.map((y) => cross(x, y))),
          ];
          assert.ok(
            axes.some(
              (axis) =>
                Math.hypot(...axis) > 1e-8 &&
                Math.abs(dot(delta, axis)) >=
                  a.axes.reduce(
                    (sum, v, k) => sum + half[k] * Math.abs(dot(v, axis)),
                    0,
                  ) +
                    b.axes.reduce(
                      (sum, v, k) => sum + half[k] * Math.abs(dot(v, axis)),
                      0,
                    ) -
                    1e-8,
            ),
            `legs ${i + 1} and ${j + 1} stay separated at ${step}%/10`,
          );
        }
      for (let i = 0; i < 4; i++) {
        const cap = scene.faces.find((f) => f.partIndex === 9 + i && f.decal),
          axis = norm(cap.normal),
          cc = center(cap).map((v, k) => v - 19.15 * axis[k]);
        const progress = (scene.amount - 0.42 - i * 0.012) / 0.104;
        if (progress < 0.8) {
          const local = table.axes.map((axis) =>
            dot(
              axis,
              cc.map((v, k) => v - table.center[k]),
            ),
          );
          const clearance = Math.hypot(
            ...local.map((v, k) => Math.max(0, Math.abs(v) - table.half[k])),
          );
          assert.ok(
            clearance >= Math.hypot(18, 19.35) - 1e-8,
            'cam routes clear the lowered tabletop',
          );
        }
        for (let j = 0; j < 4; j++) {
          if (i === j && progress >= 0.8) continue; // The intended bore receives this cam.
          const leg = legs[j],
            local = leg.axes.map((axis) =>
              dot(
                axis,
                cc.map((v, k) => v - leg.center[k]),
              ),
            );
          const clearance = Math.hypot(
            ...local.map((v, k) => Math.max(0, Math.abs(v) - half[k])),
          );
          assert.ok(
            clearance >= Math.hypot(18, 19.35) - 1e-8,
            `full cam ${i + 1} clears leg ${j + 1} at ${step}%/10`,
          );
        }
      }
    }
  }
});

test('piece focus uses focus-visible so pointer selection does not leave a keyboard ring', () => {
  const app = boot();
  const input = app.elements['part-leg-1'];
  let outlines = 0;
  const ctx = app.scene.ctx,
    previous = ctx.drawImage;
  ctx.drawImage = () => {
    outlines++;
  };
  input.matches = () => false;
  app.elements['label-leg-1'].dispatch('focusin', { target: input });
  outlines = 0;
  app.scene.drawPieceFocus();
  assert.equal(outlines, 0);
  input.matches = () => true;
  app.scene.drawPieceFocus();
  assert.equal(outlines, 1, 'keyboard focus follows the physical silhouette');
  ctx.drawImage = previous;
  const focused = [];
  app.scene.drawPartOutline = (part, color) => focused.push([part, color]);
  for (const amount of [0, 0.3, 0.65, 0.82, 1]) {
    app.scene.setAmount(amount);
    focused.length = 0;
    app.scene.drawPieceFocus();
    assert.deepEqual(
      focused,
      [[5, 'focus']],
      'keyboard focus stays distinct from checked green throughout assembly',
    );
  }
});

test('checked, focus, and hover outlines remain independent in native and fallback rendering', () => {
  for (const native of [true, false]) {
    const app = boot({ native }),
      scene = app.scene,
      canvas = app.elements.assembly,
      drawn = [];
    const draw = scene.drawPartOutline.bind(scene);
    scene.drawPartOutline = (part, color, width = 2, gap = 2) => {
      drawn.push({ part, color, width, gap });
      draw(part, color, width, gap);
    };
    const pointFor = (part) => {
      for (const face of scene.faces.filter(
        (f) => f.partIndex === part && !f.el && !f.stroke,
      )) {
        const center = face.points.reduce(
          (a, p) => a.map((v, i) => v + p[i] / face.points.length),
          [0, 0, 0],
        );
        const [clientX, clientY] = scene.project(center);
        if (scene.pick({ clientX, clientY })?.partIndex === part)
          return { clientX, clientY };
      }
      assert.fail('piece has a visible surface');
    };
    const paint = () => {
      drawn.length = 0;
      scene.requestDraw();
    };
    const partsFor = (color) =>
      drawn
        .filter((outline) => outline.color === color)
        .map((outline) => outline.part)
        .sort();
    app.check('part-leg-1');
    app.check('part-leg-2');
    app.elements['part-leg-1'].matches = () => true;
    app.elements['part-leg-2'].matches = () => true;
    app.elements['label-leg-1'].dispatch('focusin', {
      target: app.elements['part-leg-1'],
    });
    const surface = native ? canvas : app.elements['label-leg-2'],
      location = pointFor(6);
    const before = app.draws();
    surface.dispatch('pointermove', location);
    surface.dispatch('pointermove', location);
    assert.equal(
      app.draws(),
      before,
      'hover paints coalesce even with magnification off',
    );
    drawn.length = 0;
    app.tick(16);
    assert.deepEqual(partsFor('success'), [5, 6]);
    assert.deepEqual(partsFor('focus'), [5]);
    assert.deepEqual(partsFor('accent'), [6]);
    const checked = drawn.find((o) => o.color === 'success');
    for (const ring of drawn.filter(
      (o) => o.color === 'focus' || o.color === 'accent',
    )) {
      assert.equal(
        ring.gap,
        checked.gap,
        'interaction uses the same gap as checked',
      );
      assert.equal(
        ring.width,
        checked.width,
        'interaction uses the same stroke as checked',
      );
      assert.deepEqual(
        scene.outlineCache.get(`${ring.part}:${ring.color}:2.5:2`).bounds,
        scene.outlineCache.get(`${ring.part}:success:2.5:2`).bounds,
        'blue and green trace the identical silhouette',
      );
    }
    app.elements['label-leg-1'].dispatch('focusout');
    app.elements['label-leg-2'].dispatch('focusin', {
      target: app.elements['part-leg-2'],
    });
    paint();
    assert.deepEqual(
      partsFor('focus'),
      [6],
      'only the current piece has focus',
    );
    assert.deepEqual(
      partsFor('accent'),
      [],
      'focus takes precedence over hover on the same piece',
    );
    assert.deepEqual(
      partsFor('success'),
      [5, 6],
      'changing focus does not uncheck either piece',
    );
    app.check('part-leg-2', false);
    paint();
    assert.deepEqual(partsFor('success'), [5]);
    assert.deepEqual(
      partsFor('focus'),
      [6],
      'unchecked controls can still have focus',
    );
    app.elements['label-leg-2'].dispatch('focusout');
    paint();
    assert.deepEqual(partsFor('focus'), []);
    assert.deepEqual(partsFor('accent'), [6]);
    surface.dispatch('pointermove', { ...location, buttons: 1 });
    app.tick(32);
    paint();
    assert.deepEqual(partsFor('accent'), [], 'dragging clears hover');
    surface.dispatch('pointermove', { ...location, pointerType: 'touch' });
    app.tick(48);
    paint();
    assert.deepEqual(
      partsFor('accent'),
      [],
      'touch does not leave hover behind',
    );
    surface.dispatch('pointermove', location);
    app.tick(64);
    scene.setAmount(0.8);
    paint();
    assert.notEqual(
      scene.hoveredPart,
      6,
      'moving geometry is re-picked beneath a stationary pointer',
    );
    scene.setAmount(0);
    app.elements['part-leg-2'].disabled = true;
    surface.dispatch('pointermove', location);
    app.tick(80);
    paint();
    assert.deepEqual(
      partsFor('accent'),
      [],
      'disabled controls do not advertise hover',
    );
    surface.dispatch('pointerleave');
    app.tick(96);
    paint();
    assert.equal(scene.hoveredPart, null);
    assert.deepEqual(
      partsFor('success'),
      [5],
      'leaving keeps checked green intact',
    );
    assert.deepEqual(
      app.paintMutations,
      [],
      'hover never mutates native drawable snapshots during paint',
    );
  }
});

test('assembly cam focus and hover coexist with persistent checked outlines', () => {
  const app = boot(),
    scene = app.scene;
  app.inventory();
  app.click('next');
  app.click('manual-assembly');
  app.click('next');
  app.check('part-cam-1');
  app.check('part-cam-2');
  scene.setRotation(5);
  const input = app.elements['tighten-cam-1'];
  assert.equal(input.disabled, false);
  input.matches = () => true;
  app.elements['tighten-cam-1'].dispatch('focusin', { target: input });
  const cap = scene.faces.find((f) => f.partIndex === 10 && f.decal);
  const center = cap.points.reduce(
    (a, p) => a.map((v, i) => v + p[i] / cap.points.length),
    [0, 0, 0],
  );
  const [clientX, clientY] = scene.project(center);
  assert.equal(scene.pick({ clientX, clientY })?.partIndex, 10);
  const drawn = [];
  scene.drawPartOutline = (part, color) => drawn.push([part, color]);
  app.elements.assembly.dispatch('pointermove', { clientX, clientY });
  app.tick(16);
  assert.deepEqual(
    drawn.filter(([, color]) => color === 'focus'),
    [[9, 'focus']],
  );
  assert.deepEqual(
    drawn.filter(([, color]) => color === 'accent'),
    [[10, 'accent']],
  );
  for (const part of [9, 10])
    assert.ok(
      drawn.some(([p, color]) => p === part && color === 'success'),
      'checked cam stays green during interaction',
    );
  assert.deepEqual(
    partIds.filter((id) => app.elements[id].checked),
    ['part-cam-1', 'part-cam-2'],
    'only explicit assembly checks are green',
  );
  assert.ok(
    JSON.parse(app.stored()).parts.every(Boolean),
    'interaction does not alter verified inventory',
  );
});

test('all four underside sockets and all four loose cam bores are visible', () => {
  const app = boot(),
    scene = app.scene;
  const bores = scene.faces.filter(
    (f) => f.kind === 'leg' && f.color === 'hole',
  );
  assert.equal(new Set(bores.map((f) => f.partIndex)).size, 4);
  scene.setAmount(0.18);
  const sockets = scene.faces.filter(
    (f) => f.kind === 'tabletop' && f.color === 'hole',
  );
  assert.equal(sockets.length, 4);
  function inside(p, polygon) {
    let result = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i],
        b = polygon[j];
      if (
        a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        result = !result;
    }
    return result;
  }
  for (const f of sockets) {
    const p = f.points.reduce(
        (a, b) => a.map((v, i) => v + b[i] / f.points.length),
        [0, 0, 0],
      ),
      center = scene.project(p);
    assert.ok(
      !scene.faces
        .slice(scene.faces.indexOf(f) + 1)
        .filter((face) => !face.stroke)
        .some((face) =>
          inside(
            center,
            face.points.map((p) => scene.project(p)),
          ),
        ),
      'socket is not covered by the label or tabletop',
    );
  }
});

test('visible cam face persists while its barrel slides into the inner bore', () => {
  const app = boot(),
    scene = app.scene;
  scene.setRotation(0);
  for (let index = 0; index < 4; index++) {
    const lengths = [];
    for (let step = 800; step <= 1000; step += 5) {
      const progress = step / 1000;
      scene.setAmount(0.42 + index * 0.012 + 0.104 * progress);
      const cap = scene.faces.find(
        (f) =>
          f.partIndex === 9 + index && f.color === 'metal-light' && f.decal,
      );
      assert.ok(cap, 'outer slotted face stays present');
      const center = cap.points.reduce(
          (a, b) => a.map((v, i) => v + b[i] / cap.points.length),
          [0, 0, 0],
        ),
        [clientX, clientY] = scene.project(center);
      assert.equal(
        scene.pick({ clientX, clientY })?.partIndex,
        9 + index,
        'visible face is not suddenly covered by its own leg',
      );
      const axis = cap.normal.map((v) => v / Math.hypot(...cap.normal));
      const barrel = scene.faces
        .filter(
          (f) => f.partIndex === 9 + index && !f.decal && !f.stroke && !f.el,
        )
        .flatMap((f) => f.points)
        .map((p) => p.reduce((sum, v, j) => sum + v * axis[j], 0));
      lengths.push(
        barrel.length ? Math.max(...barrel) - Math.min(...barrel) : 0,
      );
    }
    assert.ok(lengths.some((v) => v > 0 && v < 38));
    assert.equal(lengths.at(-1), 0);
    assert.ok(lengths.every((v, i) => !i || v <= lengths[i - 1] + 0.001));
  }
});
