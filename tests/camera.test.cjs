const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/harness.cjs');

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
