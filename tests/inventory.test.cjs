const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { boot, partIds, readMarkup, root } = require('./helpers/harness.cjs');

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
