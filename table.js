(() => {
  const $ = (id) => document.getElementById(id);
  const sequential =
    new URLSearchParams(window.location.search).get('sequence') !== 'together';
  const key = sequential
    ? 'flatpack-lab:table:v5:individual'
    : 'flatpack-lab:table:v5';
  const fresh = () => ({
    step: 0,
    parts: Array(14).fill(false),
    assemblyParts: Array(14).fill(false),
    bypassInventory: false,
    completed: [false, false, false, false],
    camTurns: [0, 0, 0, 0],
    manual: false,
    selectedJoint: 0,
  });
  let state = fresh(),
    resumeState = null,
    undoState = null,
    frame = null,
    jointFrame = null,
    preview = 0,
    tourStart = null;
  let navigationVersion = 0,
    stepTransition = null,
    automated = false;
  const perLeg = () => sequential && !state.manual;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (
      saved &&
      Number.isInteger(saved.step) &&
      saved.step >= 0 &&
      saved.step < 4 &&
      Array.isArray(saved.parts) &&
      [13, 14].includes(saved.parts.length) &&
      saved.parts.every((v) => typeof v === 'boolean') &&
      Array.isArray(saved.completed) &&
      saved.completed.length === 4 &&
      saved.completed.every((v) => typeof v === 'boolean')
    )
      resumeState = {
        ...fresh(),
        ...saved,
        parts:
          saved.parts.length === 13 ? [...saved.parts, false] : saved.parts,
      };
  } catch {
    /* A blocked or malformed storage entry should not break the demo. */
  }
  const initialState = state;
  state = resumeState || state;
  if (
    !Array.isArray(state.camTurns) ||
    state.camTurns.length !== 4 ||
    state.camTurns.some(
      (v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1,
    )
  )
    state.camTurns = [0, 0, 0, 0];
  state.selectedJoint =
    Number.isInteger(state.selectedJoint) &&
    state.selectedJoint >= 0 &&
    state.selectedJoint < 4
      ? state.selectedJoint
      : 0;
  state.manual = state.manual === true;
  if (
    !Array.isArray(state.assemblyParts) ||
    state.assemblyParts.length !== 14 ||
    state.assemblyParts.some((value) => typeof value !== 'boolean')
  )
    state.assemblyParts = Array(14).fill(false);
  state.bypassInventory = state.bypassInventory === true;
  // Restore only a coherent sequence, including after manual storage edits.
  if (!state.parts.every(Boolean) && !state.bypassInventory)
    state.completed.fill(false);
  const firstIncomplete = state.completed.indexOf(false);
  if (firstIncomplete !== -1) state.completed.fill(false, firstIncomplete);
  if (resumeState) resumeState = state;
  state = initialState;
  const steps = [
    {
      title: 'Check the parts.',
      description: 'Match the pieces to the parts list.',
      tip: 'Use a soft surface to protect the tabletop.',
      needs: '1 tabletop · 4 screws · 4 legs · 4 cam locks · 1 screwdriver',
      view: 0,
    },
    {
      title: 'Fit the screws.',
      description:
        'Turn the tabletop face down. Fit four screws B into the holes.',
      tip: 'Leave the screw heads exposed for the cam locks.',
      needs: '1 tabletop · 4 screws · 1 screwdriver',
      view: 42,
    },
    {
      title: 'Attach the legs.',
      description:
        'Insert a cam lock D into each leg L. Fit each leg over its screw.',
      tip: 'Face each cam opening toward the screw hole.',
      needs: '4 legs · 4 cam locks',
      view: 80,
    },
    {
      title: 'Tighten the legs.',
      description:
        'Use the screwdriver to tighten all four cam locks. Then turn the table upright.',
      tip: 'Turn each cam clockwise to secure its leg.',
      needs: '4 cam locks · 1 screwdriver',
      view: 80,
    },
  ];
  const individualSteps = [
    steps[0],
    steps[1],
    {
      title: 'Prepare the legs.',
      description: 'Insert a cam lock D into each leg L.',
      tip: 'Face each cam opening toward the screw hole.',
      needs: '4 legs · 4 cam locks',
      view: 56,
    },
    {
      title: 'Fit and tighten the legs.',
      description:
        'Fit and tighten the first two legs. Fit the remaining legs, rotate the table, then tighten their cam locks.',
      tip: 'Fit both remaining legs before rotating to reach their cams.',
      needs: '4 prepared legs · 1 screwdriver',
      view: 56,
    },
  ];
  const stepInfo = (index) => (perLeg() ? individualSteps : steps)[index];
  const legStarts = () => (perLeg() ? [56, 65, 74, 80] : [56, 62, 68, 74]);
  const camStarts = () => (perLeg() ? [62, 71, 90, 93] : [80, 83, 90, 93]);
  const parts = [
    $('part-top'),
    ...[1, 2, 3, 4].map((i) => $(`part-stud-${i}`)),
    ...[1, 2, 3, 4].map((i) => $(`part-leg-${i}`)),
    ...[1, 2, 3, 4].map((i) => $(`part-cam-${i}`)),
    $('part-screwdriver'),
  ];
  const partsForm = $('parts-form');
  // Inventory verification survives navigation; assembly checks are user-owned.
  const checkedParts = () =>
    state.step === 0 ? state.parts : state.assemblyParts;
  const stepView = (step) =>
    step === 3 && (!state.manual || state.completed[3])
      ? 100
      : stepInfo(step).view;
  const scene = new TableScene($('assembly'), {
    sequential: perLeg(),
    labels: [
      $('label-top'),
      ...[1, 2, 3, 4].map((i) => $(`label-stud-${i}`)),
      ...[1, 2, 3, 4].map((i) => $(`label-leg-${i}`)),
      ...[1, 2, 3, 4].map((i) => $(`label-cam-${i}`)),
      $('label-screwdriver'),
    ],
    camButtons: [1, 2, 3, 4].map((i) => $(`tighten-cam-${i}`)),
  });
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      $('saved-note').textContent =
        'Progress is available for this visit only.';
    }
  }
  function announce(text) {
    $('announcement').textContent = text;
  }
  function stop() {
    navigationVersion++;
    stepTransition?.skipTransition();
    stepTransition = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    tourStart = null;
    if (jointFrame !== null) cancelAnimationFrame(jointFrame);
    jointFrame = null;
    updatePlay();
  }
  const canGo = (step) =>
    Number.isInteger(step) &&
    step >= 0 &&
    step < steps.length &&
    (step === 0 ||
      ((state.step !== 0 || partsForm.checkValidity()) &&
        state.completed.slice(0, step).every(Boolean)));
  function writeStepHistory(mode = 'replace') {
    try {
      // Step navigation owns focus and its scroll position, including Back and
      // Forward. Browser restoration must not move that heading offscreen again.
      window.history.scrollRestoration = 'manual';
      window.history[`${mode}State`](
        { ...window.history.state, flatpackStep: state.step },
        '',
        `#step-${state.step + 1}`,
      );
    } catch {
      /* Navigation still works when browser history is unavailable. */
    }
  }
  function validateSteps() {
    const completed = [
      state.parts.every(Boolean) || state.bypassInventory,
      false,
      false,
      false,
    ];
    completed[1] = completed[0] && preview >= 42;
    completed[2] = completed[1] && preview >= (perLeg() ? 56 : 80);
    completed[3] =
      completed[2] &&
      state.camTurns.every((value) => value >= 0.999) &&
      preview >= 99.999;
    let changed = false;
    completed.forEach((done, index) => {
      if (done && !state.completed[index]) {
        state.completed[index] = true;
        changed = true;
      }
    });
    return changed;
  }
  function updatePlay() {
    const html =
      frame !== null
        ? '<span aria-hidden="true">Ⅱ</span> Pause'
        : preview >= 99.9
          ? '<span aria-hidden="true">↶</span> Explode'
          : '<span aria-hidden="true">▶</span> Assemble';
    if ($('play').innerHTML !== html) $('play').innerHTML = html;
  }
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const smooth = (n) => {
    const t = clamp(n);
    return t * t * (3 - 2 * t);
  };
  const camViewAngle = 5;
  const tourAngle = (value) =>
    180 * smooth((value - 86) / 4) - 90 * smooth((value - 96) / 4);
  // Give each screwdriver pass time to seat, turn, and lift away.
  const groupedTimeline = [
    [0, 0],
    [18, 2800],
    [42, 17600],
    [56, 21600],
    [80, 33600],
    [83, 35100],
    [86, 36600],
    [90, 38400],
    [93, 39900],
    [96, 41400],
    [100, 43900],
  ];
  const individualTimeline = [
    [0, 0],
    [18, 2800],
    [42, 17600],
    [56, 21600],
    [62, 24600],
    [65, 26100],
    [71, 29100],
    [74, 30600],
    [80, 33600],
    [86, 36600],
    [90, 38400],
    [93, 39900],
    [96, 41400],
    [100, 43900],
  ];
  const camDrive = (progress) => smooth((progress - 0.15) / 0.7);
  function mapTimeline(value, inverse = false) {
    const timeline = perLeg() ? individualTimeline : groupedTimeline;
    const x = inverse ? 1 : 0,
      y = 1 - x;
    for (let i = 1; i < timeline.length; i++)
      if (value <= timeline[i][x]) {
        const a = timeline[i - 1],
          b = timeline[i];
        return a[y] + (b[y] - a[y]) * clamp((value - a[x]) / (b[x] - a[x]));
      }
    return timeline.at(-1)[y];
  }
  function renderManual() {
    $('manual-controls').hidden = !state.manual || state.step !== 3;
    const locked = state.camTurns.filter((v) => v >= 0.999).length;
    $('joint-status').textContent = `${locked} of 4 cam locks tightened`;
    $('turn-upright').disabled = locked !== 4;
    $('tighten-selected').textContent =
      state.camTurns[state.selectedJoint] >= 0.999
        ? `Cam D (${state.selectedJoint + 1} of 4) locked`
        : `Turn cam D (${state.selectedJoint + 1} of 4)`;
    $('tighten-selected').disabled =
      state.step !== 3 ||
      !state.completed[0] ||
      preview < 80 ||
      state.camTurns[state.selectedJoint] >= 0.999 ||
      jointFrame !== null;
    document
      .querySelectorAll('[data-joint]')
      .forEach((el, i) =>
        el.setAttribute('aria-pressed', String(i === state.selectedJoint)),
      );
    let controlsChanged = false;
    for (let i = 0; i < 4; i++) {
      const button = $(`tighten-cam-${i + 1}`);
      const disabled =
        !state.manual ||
        state.step !== 3 ||
        !state.completed[0] ||
        preview < 80 ||
        state.camTurns[i] >= 0.999 ||
        jointFrame !== null;
      if (button.disabled !== disabled) {
        button.disabled = disabled;
        controlsChanged = true;
      }
      if (button.textContent !== '') button.textContent = '';
      button.setAttribute(
        'aria-label',
        `Cam lock D, ${i + 1} of 4: ${state.camTurns[i] >= 0.999 ? 'locked' : 'turn clockwise a quarter turn'}`,
      );
    }
    if (controlsChanged) scene.requestDraw();
  }
  function renderAssemblyLegend() {
    const locked = state.camTurns.filter((v) => v >= 0.999).length;
    const milestones = {
      top: 18,
      studs: 42,
      legs: perLeg() ? 86 : 80,
      cams: 96,
    };
    const fitted = legStarts().filter(
      (start) => preview >= start + 6 - 1e-8,
    ).length;
    for (const name of Object.keys(milestones)) {
      const connected =
        name === 'cams' ? locked === 4 : preview >= milestones[name];
      $(`inventory-${name}`).dataset.assembly = connected
        ? 'connected'
        : preview > 0
          ? 'active'
          : 'waiting';
    }
    $('studs-assembly').textContent =
      preview >= 42
        ? '4 / 4 fitted'
        : preview > 18
          ? 'Fitting…'
          : 'Cam connector';
    $('legs-assembly').textContent = preview > 56 ? `${fitted} / 4 fitted` : '';
    $('top-assembly').textContent =
      preview >= 100
        ? 'Upright'
        : preview >= 18
          ? 'Face down'
          : preview > 0
            ? 'Turning…'
            : '';
    $('cams-assembly').textContent =
      preview < 42
        ? ''
        : preview < 56
          ? 'Inserting…'
          : preview < camStarts()[0]
            ? 'Inserted'
            : `${locked} / 4 tightened`;
    $('screwdriver-assembly').textContent =
      (preview >= 18 && preview < 42) || scene.camTool
        ? 'In use'
        : 'Flat-head · included';
    $('inventory-screwdriver').dataset.assembly =
      (preview >= 18 && preview < 42) || scene.camTool ? 'active' : 'waiting';
    renderManual();
  }
  function setPreview(value) {
    preview = value;
    let camTool = null;
    if (!state.manual) {
      const starts = camStarts();
      state.camTurns = starts.map((start) => camDrive((value - start) / 3));
      const index = starts.findIndex(
        (start) => value >= start && value < start + 3,
      );
      if (index !== -1)
        camTool = { index, progress: (value - starts[index]) / 3 };
    }
    const stepsChanged = validateSteps();
    if (perLeg() && automated && value >= 56 && state.step < 3) {
      state.step = 3;
      writeStepHistory();
      render();
    }
    if (value >= 99.999 && state.step !== 3) {
      state.step = 3;
      writeStepHistory();
      announce('Table assembled. All four steps are complete.');
    }
    if (stepsChanged || value >= 99.999) {
      render();
      save();
    }
    $('assembly-range').value = String(value);
    $('preview-value').value = `${Math.round(value)}%`;
    let camera = null;
    if (tourStart) {
      if (state.manual) {
        const delta = ((90 - tourStart.angle + 540) % 360) - 180;
        camera = tourStart.angle + delta * smooth((value - 96) / 4);
      } else {
        const settle = smooth(Math.abs(value - tourStart.value) / 8);
        camera = tourAngle(value) + tourStart.offset * (1 - settle);
      }
      setRotation(camera, false);
    } else if (value >= 99.999) {
      camera = 90;
      setRotation(camera, false);
    }
    scene.setFrame(value / 100, state.camTurns, camera, camTool);
    renderAssemblyLegend();
    updatePlay();
    renderCaption();
  }
  function renderCaption() {
    const value = preview;
    let caption =
      value < 1
        ? 'Parts'
        : value < 18
          ? 'Turn the tabletop face down'
          : value < 42
            ? 'Fit the screws'
            : value < 56
              ? 'Insert the cam locks'
              : value < 80
                ? 'Fit the legs'
                : value < 86
                  ? 'Tighten the front cams'
                  : value < 90
                    ? 'Rotate to the other side'
                    : value < 96
                      ? 'Tighten the remaining cams'
                      : value < 100
                        ? 'Turn the table upright'
                        : 'Assembly complete';
    if (perLeg() && value >= 56 && value < 96) {
      const tightening = camStarts().findIndex(
        (start) => value >= start && value < start + 3,
      );
      const i =
        tightening < 0
          ? legStarts().findLastIndex((start) => value >= start)
          : tightening;
      caption =
        value >= 86 && value < 90
          ? 'Rotate to the other side'
          : `${tightening < 0 ? 'Fit' : 'Tighten'} leg ${i + 1} of 4`;
    }
    const status = $('view-caption');
    // Live-region mutations should describe a new action, never another frame.
    if (status.textContent !== caption) status.textContent = caption;
  }
  function setRotation(degrees, draw = true) {
    degrees = ((((degrees + 180) % 360) + 360) % 360) - 180;
    $('rotation-range').value = String(degrees);
    $('rotation-value').value = `${Math.round(degrees)}°`;
    if (draw) scene.setRotation(degrees);
  }
  function selectJoint(index) {
    state.selectedJoint = index;
    setRotation(index < 2 ? camViewAngle : camViewAngle + 180);
    renderManual();
  }
  function turnCam(index) {
    if (
      state.step !== 3 ||
      preview < 80 ||
      !state.completed[0] ||
      state.camTurns[index] >= 0.999 ||
      jointFrame !== null
    )
      return;
    stop();
    state.manual = true;
    state.selectedJoint = index;
    const from = state.camTurns[index],
      target = Math.min(1, from + 0.5),
      started = performance.now();
    function update(value, progress = null) {
      state.camTurns[index] = value;
      scene.setCamTurns(
        state.camTurns,
        progress !== null && progress < 1 ? { index, progress } : null,
      );
      if (validateSteps()) {
        render();
        save();
      }
      renderAssemblyLegend();
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      update(target);
      save();
      return;
    }
    function tick(now) {
      const t = Math.min(1, (now - started) / 900);
      update(from + (target - from) * camDrive(t), t);
      if (t < 1) jointFrame = requestAnimationFrame(tick);
      else {
        jointFrame = null;
        renderManual();
        save();
      }
    }
    jointFrame = requestAnimationFrame(tick);
    renderManual();
  }
  function animateTo(target) {
    stop();
    tourStart = {
      angle: Number($('rotation-range').value),
      value: preview,
      offset: Number($('rotation-range').value) - tourAngle(preview),
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPreview(target);
      tourStart = null;
      return;
    }
    const fromTime = mapTimeline(preview),
      toTime = mapTimeline(target),
      started = performance.now(),
      duration = Math.max(300, Math.abs(toTime - fromTime));
    function tick(now) {
      const t = Math.min(1, (now - started) / duration);
      setPreview(mapTimeline(fromTime + (toTime - fromTime) * t, true));
      if (t < 1) frame = requestAnimationFrame(tick);
      else {
        frame = null;
        tourStart = null;
        updatePlay();
      }
    }
    frame = requestAnimationFrame(tick);
    updatePlay();
  }
  function render() {
    scene.sequential = perLeg();
    const step = stepInfo(state.step),
      count = state.completed.filter(Boolean).length;
    const finding = state.step === 0,
      selected = checkedParts();
    parts.forEach((part, i) => {
      part.checked = selected[i];
      part.disabled = false;
      part.required = finding;
    });
    const found = selected.filter(Boolean).length;
    $('check-all').checked = found === parts.length;
    $('check-all').indeterminate = found > 0 && found < parts.length;
    const allLabel = found === parts.length ? 'Uncheck all' : 'Check all';
    $('check-all-label').textContent = allLabel;
    $('check-all-toggle').title = allLabel;
    for (const [name, values, expected] of [
      ['top', selected.slice(0, 1), 1],
      ['studs', selected.slice(1, 5), 4],
      ['legs', selected.slice(5, 9), 4],
      ['cams', selected.slice(9, 13), 4],
      ['screwdriver', selected.slice(13), 1],
    ]) {
      const count = values.filter(Boolean).length;
      $(`${name}-count`).textContent = `${count} of ${expected}`;
      $(`inventory-${name}`).dataset.complete = String(
        finding && count === expected,
      );
      const group =
        name === 'top' || name === 'screwdriver'
          ? $(`label-${name}`)
          : $(`${name}-group`);
      group.dataset.complete = String(finding && count === expected);
    }
    $('inventory-summary').textContent =
      `${found} of ${parts.length} pieces found`;
    $('assemble-legs').disabled = false;
    $('manual-assembly').disabled = !canGo(2);
    document.querySelector('.inventory-panel').dataset.ready = String(
      found === parts.length,
    );
    $('inventory-status').textContent =
      found === parts.length
        ? finding
          ? 'Everything is here. Ready to assemble!'
          : 'All 14 pieces checked.'
        : `${parts.length - found} ${found === parts.length - 1 ? 'piece' : 'pieces'} unchecked.`;
    $('step-counter').textContent = `STEP ${state.step + 1} OF 4`;
    $('step-title').textContent = step.title;
    $('step-description').textContent = step.description;
    $('step-tip').textContent = step.tip;
    $('step-needs').textContent = step.needs;
    renderCaption();
    $('progress-text').textContent = `${count} of 4 steps complete`;
    $('progress').value = count;
    $('progress').textContent = `${count} of 4 steps complete`;
    $('previous').disabled = state.step === 0;
    $('next').disabled = !canGo(state.step + 1);
    $('next').textContent = state.step === 3 ? 'Last step' : 'Next step';
    $('finished').hidden = count !== 4;
    document.querySelectorAll('[data-step]').forEach((button, i) => {
      button.disabled = !canGo(i);
      if (i === state.step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      button.dataset.done = String(state.completed[i]);
      button.setAttribute(
        'aria-label',
        `Step ${i + 1}: ${stepInfo(i).title.replace(/\.$/, '')}`,
      );
      button.textContent = state.completed[i] ? '✓' : String(i + 1);
    });
    $('scene-description').textContent =
      state.step === 0
        ? 'Click a piece or focus its label and press Space. A green outline marks it found.'
        : 'Click a piece or focus its label and press Space to check it. Checks do not affect assembly.';
    scene.setFound({ parts: [...selected] });
  }
  function go(
    step,
    { historyMode = 'push', transition = state.step === 0 && step === 1 } = {},
  ) {
    if (step > 0 && state.step === 0 && !partsForm.reportValidity()) return;
    if (!canGo(step)) return;
    stop();
    automated = false;
    const version = navigationVersion;
    const update = (drawSnapshot = false) => {
      if (version !== navigationVersion) return;
      if (!canGo(step)) {
        navigationVersion++;
        return;
      }
      state.step = step;
      if (step < 2) state.manual = false;
      render();
      save();
      if (historyMode) writeStepHistory(historyMode);
      const heading = $('step-title');
      heading.focus({ preventScroll: true });
      // Reveal focus in the page and any nested guide scroller. Nearest keeps
      // visible headings steady; root scroll-padding clears the fixed footer.
      heading.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'instant',
      });
      announce(`Step ${step + 1}: ${stepInfo(step).title}`);
      // View transitions suppress paint events until this callback returns.
      // Recompose the existing drawable label snapshots synchronously so the
      // new capture has unchecked outlines without waiting for a blocked paint.
      if (drawSnapshot) scene.draw();
    };
    const finish = () => {
      if (version === navigationVersion) {
        stepTransition = null;
        const target = stepView(step);
        if (preview !== target) animateTo(target);
        else renderAssemblyLegend();
      }
    };
    if (
      transition &&
      document.startViewTransition &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      stepTransition = document.startViewTransition(() => update(true));
      stepTransition.ready.catch(() => {});
      stepTransition.finished.then(finish, () => {});
    } else {
      update();
      finish();
    }
  }
  function updateChecks() {
    if (state.step === 0) {
      state.bypassInventory = false;
      if (!partsForm.checkValidity()) state.completed.fill(false);
      else state.completed[0] = true;
    }
    render();
    save();
  }
  parts.forEach((part, i) =>
    part.addEventListener('change', () => {
      checkedParts()[i] = part.checked;
      updateChecks();
    }),
  );
  $('check-all').addEventListener('change', (event) => {
    const checked = event.target.checked;
    checkedParts().fill(checked);
    parts.forEach((part) => {
      part.checked = checked;
    });
    updateChecks();
    announce(checked ? 'All 14 pieces checked.' : 'All pieces unchecked.');
  });
  partsForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (state.step < 3) go(state.step + 1);
  });
  document
    .querySelectorAll('[data-step]')
    .forEach((button) =>
      button.addEventListener('click', () => go(Number(button.dataset.step))),
    );
  $('previous').addEventListener('click', () =>
    go(Math.max(0, state.step - 1)),
  );
  function startAutomatic(restart = false) {
    stop();
    automated = true;
    state.manual = false;
    state.bypassInventory = true;
    if (state.step === 0 || restart) {
      state.step = 2;
      writeStepHistory('push');
    }
    validateSteps();
    render();
    save();
    if (restart) setPreview(0);
    animateTo(preview >= 99.9 ? 0 : 100);
  }
  $('assemble-legs').addEventListener('click', () => startAutomatic(true));
  $('manual-assembly').addEventListener('click', () => {
    if (!canGo(2)) return;
    stop();
    state.manual = true;
    state.camTurns = [0, 0, 0, 0];
    state.completed[2] = state.completed[3] = false;
    state.step = 2;
    writeStepHistory('push');
    render();
    animateTo(80);
    selectJoint(0);
  });
  const canvas = $('assembly');
  let drag = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    // Text inside a label remains selectable; dragging the drawing rotates it.
    if (event.target !== canvas && !event.target.matches?.('input, button'))
      return;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      angle: Number($('rotation-range').value),
      moved: false,
    };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6
    )
      return;
    if (!drag.moved) {
      stop();
      document.getSelection?.()?.removeAllRanges();
    }
    drag.moved = true;
    canvas.dataset.manipulating = 'true';
    event.preventDefault?.();
    canvas.setPointerCapture(event.pointerId);
    setRotation(drag.angle + (event.clientX - drag.x) * 0.45);
    canvas.style.cursor = 'grabbing';
  });
  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (canvas.hasPointerCapture(event.pointerId))
      canvas.releasePointerCapture(event.pointerId);
    drag = null;
    canvas.dataset.manipulating = 'false';
    canvas.style.cursor = 'grab';
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', endDrag);
  canvas.addEventListener('selectstart', (event) => {
    if (drag?.moved) event.preventDefault();
  });
  canvas.addEventListener('keydown', (event) => {
    if (event.target !== canvas) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      setRotation(
        Number($('rotation-range').value) +
          (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 15 : 5),
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      setRotation(0);
    }
  });
  $('rotation-range').addEventListener('input', (e) => {
    stop();
    setRotation(Number(e.target.value));
  });
  $('rotate-left').addEventListener('click', () =>
    setRotation(Number($('rotation-range').value) - 45),
  );
  $('rotate-right').addEventListener('click', () =>
    setRotation(Number($('rotation-range').value) + 45),
  );
  $('zoom-view').addEventListener('click', () => {
    scene.zoom = scene.zoom === 1.5 ? 1 : 1.5;
    $('zoom-view').textContent = scene.zoom === 1.5 ? '1.5×' : '1×';
    $('zoom-view').setAttribute(
      'aria-label',
      scene.zoom === 1.5
        ? 'Fit all pieces in view'
        : 'Enlarge pieces to 1.5 times',
    );
    scene.requestDraw();
  });
  document
    .querySelectorAll('[data-joint]')
    .forEach((button, i) =>
      button.addEventListener('click', () => selectJoint(i)),
    );
  [1, 2, 3, 4].forEach((i) =>
    $(`tighten-cam-${i}`).addEventListener('click', () => turnCam(i - 1)),
  );
  $('tighten-selected').addEventListener('click', () =>
    turnCam(state.selectedJoint),
  );
  $('turn-upright').addEventListener('click', () => {
    if (state.camTurns.every((v) => v >= 0.999)) animateTo(100);
  });
  $('loosen-cams').addEventListener('click', () => {
    stop();
    state.camTurns = [0, 0, 0, 0];
    state.completed[3] = false;
    scene.setCamTurns(state.camTurns);
    render();
    renderAssemblyLegend();
    save();
  });
  $('play').addEventListener('click', () => {
    if (frame !== null) {
      stop();
      return;
    }
    startAutomatic();
  });
  $('assembly-range').addEventListener('input', (event) => {
    stop();
    const limit = automated
      ? 100
      : state.step === 0
        ? 0
        : state.step === 1
          ? 42
          : state.step === 2
            ? stepInfo(2).view
            : perLeg() || state.camTurns.every((v) => v >= 0.999)
              ? 100
              : 80;
    if (automated) state.manual = false;
    setPreview(Math.min(limit, Number(event.target.value)));
  });
  $('show-labels').addEventListener('change', (event) => {
    scene.showLabels = event.target.checked;
    scene.requestDraw();
  });
  $('magnify-view').addEventListener('change', (event) =>
    scene.setMagnifier(event.target.checked),
  );
  $('finished-view').addEventListener('click', () => {
    animateTo(100);
    $('assembly').scrollIntoView({ behavior: 'auto', block: 'center' });
  });
  $('reset').addEventListener('click', () => {
    undoState = structuredClone(state);
    state = fresh();
    stop();
    automated = false;
    setRotation(0);
    setPreview(0);
    render();
    save();
    writeStepHistory();
    $('undo-reset').hidden = false;
    announce('Progress reset. Undo is available.');
  });
  $('undo-reset').addEventListener('click', () => {
    if (!undoState) return;
    stop();
    state = undoState;
    undoState = null;
    render();
    save();
    writeStepHistory();
    animateTo(stepView(state.step));
    $('undo-reset').hidden = true;
    announce('Progress restored.');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener(
    'change',
    () => stop(),
  );
  $('resume-progress').disabled = !resumeState;
  $('resume-progress').addEventListener('click', () => {
    if (!resumeState) return;
    stop();
    state = resumeState;
    resumeState = null;
    while (!canGo(state.step)) state.step--;
    $('resume-progress').disabled = true;
    render();
    setPreview(stepView(state.step));
    writeStepHistory();
    announce('Saved progress restored.');
  });
  window.addEventListener('popstate', (event) => {
    const requested = event.state?.flatpackStep;
    if (
      !Number.isInteger(requested) ||
      requested < 0 ||
      requested >= steps.length
    )
      return;
    let step = requested;
    while (!canGo(step)) step--;
    go(step, {
      historyMode: step === requested ? null : 'replace',
      transition: true,
    });
  });
  $(sequential ? 'sequence-individual' : 'sequence-together').setAttribute(
    'aria-current',
    'page',
  );
  render();
  setRotation(0);
  setPreview(state.manual ? 80 : stepInfo(state.step).view);
  writeStepHistory();
})();
