// DOM updates and accessible announcements derived from the current state.
(() => {
  window.Flatpack.createView = (app) => {
    const $ = app.$;
    const { phase, span } = window.Flatpack.timing;
    function announce(text) {
      $('announcement').textContent = text;
    }

    function updatePlay() {
      const html =
        app.frame !== null
          ? '<span aria-hidden="true">Ⅱ</span> Pause'
          : app.preview >= 99.9
            ? '<span aria-hidden="true">↶</span> Explode'
            : '<span aria-hidden="true">▶</span> Assemble';
      if ($('play').innerHTML !== html) $('play').innerHTML = html;
    }

    function renderManual() {
      $('manual-controls').hidden = !app.state.manual || app.state.step !== 3;
      const locked = app.state.camTurns.filter((v) => v >= 0.999).length;
      $('joint-status').textContent = `${locked} of 4 cam locks tightened`;
      $('turn-upright').disabled = locked !== 4;
      $('tighten-selected').textContent =
        app.state.camTurns[app.state.selectedJoint] >= 0.999
          ? `Cam D (${app.state.selectedJoint + 1} of 4) locked`
          : `Turn cam D (${app.state.selectedJoint + 1} of 4)`;
      $('tighten-selected').disabled =
        app.state.step !== 3 ||
        !app.state.completed[0] ||
        app.preview < phase.groupedLegsFitted ||
        app.state.camTurns[app.state.selectedJoint] >= 0.999 ||
        app.jointFrame !== null;
      document
        .querySelectorAll('#furniture-tigertass [data-joint]')
        .forEach((el, i) =>
          el.setAttribute(
            'aria-pressed',
            String(i === app.state.selectedJoint),
          ),
        );
      let controlsChanged = false;
      for (let i = 0; i < 4; i++) {
        const button = $(`tighten-cam-${i + 1}`);
        const disabled =
          !app.state.manual ||
          app.state.step !== 3 ||
          !app.state.completed[0] ||
          app.preview < phase.groupedLegsFitted ||
          app.state.camTurns[i] >= 0.999 ||
          app.jointFrame !== null;
        if (button.disabled !== disabled) {
          button.disabled = disabled;
          controlsChanged = true;
        }
        if (button.textContent !== '') button.textContent = '';
        button.setAttribute(
          'aria-label',
          `Cam lock D, ${i + 1} of 4: ${app.state.camTurns[i] >= 0.999 ? 'locked' : 'turn clockwise a quarter turn'}`,
        );
      }
      if (controlsChanged) app.scene.requestDraw();
    }

    function renderAssemblyLegend() {
      const locked = app.state.camTurns.filter((v) => v >= 0.999).length;
      const milestones = {
        top: phase.flipped,
        studs: phase.screwsFitted,
        legs: app.perLeg() ? phase.secondPairTurn : phase.groupedLegsFitted,
        cams: phase.camsTightened,
      };
      const fitted = app
        .legStarts()
        .filter((start) => app.preview >= start + span.leg - 1e-8).length;
      for (const name of Object.keys(milestones)) {
        const connected =
          name === 'cams' ? locked === 4 : app.preview >= milestones[name];
        $(`inventory-${name}`).dataset.assembly = connected
          ? 'connected'
          : app.preview > 0
            ? 'active'
            : 'waiting';
      }
      $('studs-assembly').textContent =
        app.preview >= phase.screwsFitted
          ? '4 / 4 fitted'
          : app.preview > phase.flipped
            ? 'Fitting…'
            : 'Cam connector';
      $('legs-assembly').textContent =
        app.preview > phase.camsInserted ? `${fitted} / 4 fitted` : '';
      $('top-assembly').textContent =
        app.preview >= 100
          ? 'Upright'
          : app.preview >= phase.flipped
            ? 'Face down'
            : app.preview > 0
              ? 'Turning…'
              : '';
      $('cams-assembly').textContent =
        app.preview < phase.screwsFitted
          ? ''
          : app.preview < phase.camsInserted
            ? 'Inserting…'
            : app.preview < app.camStarts()[0]
              ? 'Inserted'
              : `${locked} / 4 tightened`;
      $('screwdriver-assembly').textContent =
        (app.preview >= phase.flipped && app.preview < phase.screwsFitted) ||
        app.scene.camTool
          ? 'In use'
          : 'Flat-head · included';
      $('inventory-screwdriver').dataset.assembly =
        (app.preview >= phase.flipped && app.preview < phase.screwsFitted) ||
        app.scene.camTool
          ? 'active'
          : 'waiting';
      app.renderManual();
    }

    function renderCaption() {
      const value = app.preview;
      let caption =
        value < 1
          ? 'Parts'
          : value < phase.flipped
            ? 'Turn the tabletop face down'
            : value < phase.screwsFitted
              ? 'Fit the screws'
              : value < phase.camsInserted
                ? 'Insert the cam locks'
                : value < phase.groupedLegsFitted
                  ? 'Fit the legs'
                  : value < phase.secondPairTurn
                    ? 'Tighten the front cams'
                    : value < phase.secondPairFacing
                      ? 'Rotate to the other side'
                      : value < phase.camsTightened
                        ? 'Tighten the remaining cams'
                        : value < 100
                          ? 'Turn the table upright'
                          : 'Assembly complete';
      if (
        app.perLeg() &&
        value >= phase.camsInserted &&
        value < phase.camsTightened
      ) {
        const tightening = app
          .camStarts()
          .findIndex((start) => value >= start && value < start + span.cam);
        const i =
          tightening < 0
            ? app.legStarts().findLastIndex((start) => value >= start)
            : tightening;
        caption =
          value >= phase.secondPairTurn && value < phase.secondPairFacing
            ? 'Rotate to the other side'
            : `${tightening < 0 ? 'Fit' : 'Tighten'} leg ${i + 1} of 4`;
      }
      const status = $('view-caption');
      // Live-region mutations should describe a new action, never another frame.
      if (status.textContent !== caption) status.textContent = caption;
    }

    function render() {
      app.scene.sequential = app.perLeg();
      const step = app.stepInfo(app.state.step),
        count = app.state.completed.filter(Boolean).length;
      const finding = app.state.step === 0,
        selected = app.checkedParts();
      app.parts.forEach((part, i) => {
        part.checked = selected[i];
        part.disabled = false;
        part.required = finding;
      });
      const found = selected.filter(Boolean).length;
      $('check-all').checked = found === app.parts.length;
      $('check-all').indeterminate = found > 0 && found < app.parts.length;
      const allLabel = found === app.parts.length ? 'Uncheck all' : 'Check all';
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
        `${found} of ${app.parts.length} pieces found`;
      $('assemble-legs').disabled = false;
      $('manual-assembly').disabled = !app.canGo(2);
      document
        .querySelector('#furniture-tigertass .inventory-panel')
        .dataset.ready = String(found === app.parts.length);
      $('inventory-status').textContent =
        found === app.parts.length
          ? finding
            ? 'Everything is here. Ready to assemble!'
            : 'All 14 pieces checked.'
          : `${app.parts.length - found} ${found === app.parts.length - 1 ? 'piece' : 'pieces'} unchecked.`;
      $('step-counter').textContent = `STEP ${app.state.step + 1} OF 4`;
      $('step-title').textContent = step.title;
      $('step-description').textContent = step.description;
      $('step-tip').textContent = step.tip;
      $('step-needs').textContent = step.needs;
      app.renderCaption();
      $('progress-text').textContent = `${count} of 4 steps complete`;
      $('progress').value = count;
      $('progress').textContent = `${count} of 4 steps complete`;
      $('previous').disabled = app.state.step === 0;
      $('next').disabled = !app.canGo(app.state.step + 1);
      $('next').textContent = app.state.step === 3 ? 'Last step' : 'Next step';
      $('finished').hidden = count !== 4;
      document
        .querySelectorAll('#furniture-tigertass [data-step]')
        .forEach((button, i) => {
        button.disabled = !app.canGo(i);
        if (i === app.state.step) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
        button.dataset.done = String(app.state.completed[i]);
        button.setAttribute(
          'aria-label',
          `Step ${i + 1}: ${app.stepInfo(i).title.replace(/\.$/, '')}`,
        );
        button.textContent = app.state.completed[i] ? '✓' : String(i + 1);
      });
      $('scene-description').textContent =
        app.state.step === 0
          ? 'Click a piece or focus its label and press Space. A green outline marks it found.'
          : 'Click a piece or focus its label and press Space to check it. Checks do not affect assembly.';
      app.scene.setFound({ parts: [...selected] });
    }

    function setRotation(degrees, draw = true) {
      degrees = ((((degrees + 180) % 360) + 360) % 360) - 180;
      $('rotation-range').value = String(degrees);
      $('rotation-value').value = `${Math.round(degrees)}°`;
      if (draw) app.scene.setRotation(degrees);
    }

    return {
      announce,
      updatePlay,
      renderManual,
      renderAssemblyLegend,
      renderCaption,
      render,
      setRotation,
    };
  };
})();
