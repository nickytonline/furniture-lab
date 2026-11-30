const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boot, partIds, readMarkup } = require('./helpers/harness.cjs');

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

test('orbit controls rotate both directions and normalize wraparound', () => {
  const app = boot();
  app.click('rotate-right');
  assert.equal(app.elements['rotation-range'].value, '45');
  app.click('rotate-left');
  assert.equal(app.elements['rotation-range'].value, '0');
  for (let i = 0; i < 8; i++) app.click('rotate-right');
  assert.equal(app.elements['rotation-range'].value, '0');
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
