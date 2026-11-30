const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/harness.cjs');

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
