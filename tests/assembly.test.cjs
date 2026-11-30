const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boot, partIds } = require('./helpers/harness.cjs');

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
