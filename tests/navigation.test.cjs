const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boot, partIds, readMarkup } = require('./helpers/harness.cjs');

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
