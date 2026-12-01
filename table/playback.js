// Animation playback, deterministic scrubbing, automatic assembly, and manual cam turns.
(() => {
  window.Flatpack.createPlayback = (app) => {
    const $ = app.$;
    const timing = window.Flatpack.timing;
    const { phase, span, smooth, camDrive, tourAngle } = timing;
    const camViewAngle = 5;

    const legStarts = () => timing.legStarts(app.perLeg());

    const camStarts = () => timing.camStarts(app.perLeg());

    const mapTimeline = (value, inverse = false) =>
      timing.mapTimeline(value, app.perLeg(), inverse);

    function stop() {
      app.navigationVersion++;
      app.stepTransition?.skipTransition();
      app.stepTransition = null;
      if (app.frame !== null) cancelAnimationFrame(app.frame);
      app.frame = null;
      app.tourStart = null;
      if (app.jointFrame !== null) cancelAnimationFrame(app.jointFrame);
      app.jointFrame = null;
      app.updatePlay();
    }

    function setPreview(value) {
      app.preview = value;
      let camTool = null;
      if (!app.state.manual) {
        const starts = app.camStarts();
        app.state.camTurns = starts.map((start) =>
          camDrive((value - start) / span.cam),
        );
        const index = starts.findIndex(
          (start) => value >= start && value < start + span.cam,
        );
        if (index !== -1)
          camTool = { index, progress: (value - starts[index]) / span.cam };
      }
      const stepsChanged = app.validateSteps();
      if (
        app.perLeg() &&
        app.automated &&
        value >= phase.camsInserted &&
        app.state.step < 3
      ) {
        app.state.step = 3;
        app.writeStepHistory();
        app.render();
      }
      if (value >= 99.999 && app.state.step !== 3) {
        app.state.step = 3;
        app.writeStepHistory();
        app.announce('Table assembled. All four steps are complete.');
      }
      if (stepsChanged || value >= 99.999) {
        app.render();
        app.save();
      }
      $('assembly-range').value = String(value);
      $('preview-value').value = `${Math.round(value)}%`;
      let camera = null;
      if (app.tourStart) {
        if (app.state.manual) {
          const delta = ((90 - app.tourStart.angle + 540) % 360) - 180;
          camera =
            app.tourStart.angle +
            delta * smooth((value - phase.camsTightened) / span.cameraTurn);
        } else {
          const settle = smooth(Math.abs(value - app.tourStart.value) / 8);
          camera = tourAngle(value) + app.tourStart.offset * (1 - settle);
        }
        app.setRotation(camera, false);
      } else if (value >= 99.999) {
        camera = 90;
        app.setRotation(camera, false);
      }
      app.scene.setFrame(value / 100, app.state.camTurns, camera, camTool);
      app.renderAssemblyLegend();
      app.updatePlay();
      app.renderCaption();
    }

    function selectJoint(index) {
      app.state.selectedJoint = index;
      app.setRotation(index < 2 ? camViewAngle : camViewAngle + 180);
      app.renderManual();
    }

    function turnCam(index) {
      if (
        app.state.step !== 3 ||
        app.preview < phase.groupedLegsFitted ||
        !app.state.completed[0] ||
        app.state.camTurns[index] >= 0.999 ||
        app.jointFrame !== null
      )
        return;
      app.stop();
      app.state.manual = true;
      app.state.selectedJoint = index;
      const from = app.state.camTurns[index],
        target = Math.min(1, from + 0.5),
        started = performance.now();
      function update(value, progress = null) {
        app.state.camTurns[index] = value;
        app.scene.setCamTurns(
          app.state.camTurns,
          progress !== null && progress < 1 ? { index, progress } : null,
        );
        if (app.validateSteps()) {
          app.render();
          app.save();
        }
        app.renderAssemblyLegend();
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        update(target);
        app.save();
        return;
      }
      function tick(now) {
        const t = Math.min(1, (now - started) / timing.manualCamDuration);
        update(from + (target - from) * camDrive(t), t);
        if (t < 1) app.jointFrame = requestAnimationFrame(tick);
        else {
          app.jointFrame = null;
          app.renderManual();
          app.save();
        }
      }
      app.jointFrame = requestAnimationFrame(tick);
      app.renderManual();
    }

    function animateTo(target) {
      app.stop();
      app.tourStart = {
        angle: Number($('rotation-range').value),
        value: app.preview,
        offset: Number($('rotation-range').value) - tourAngle(app.preview),
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        app.setPreview(target);
        app.tourStart = null;
        return;
      }
      const fromTime = app.mapTimeline(app.preview),
        toTime = app.mapTimeline(target),
        started = performance.now(),
        speed = app.playbackSpeed > 0 ? app.playbackSpeed : 1,
        duration = Math.max(
          timing.minimumPlaybackDuration,
          Math.abs(toTime - fromTime) / speed,
        );
      function tick(now) {
        const t = Math.min(1, (now - started) / duration);
        app.setPreview(
          app.mapTimeline(fromTime + (toTime - fromTime) * t, true),
        );
        if (t < 1) app.frame = requestAnimationFrame(tick);
        else {
          app.frame = null;
          app.tourStart = null;
          app.updatePlay();
        }
      }
      app.frame = requestAnimationFrame(tick);
      app.updatePlay();
    }

    function startAutomatic(restart = false) {
      app.stop();
      app.automated = true;
      app.state.manual = false;
      app.state.bypassInventory = true;
      if (app.state.step === 0 || restart) {
        app.state.step = 2;
        app.writeStepHistory('push');
      }
      app.validateSteps();
      app.render();
      app.save();
      if (restart) app.setPreview(0);
      app.animateTo(app.preview >= 99.9 ? 0 : 100);
    }
    function bindPlayback() {
      $('assemble-legs').addEventListener('click', () =>
        app.startAutomatic(true),
      );
      $('manual-assembly').addEventListener('click', () => {
        if (!app.canGo(2)) return;
        app.stop();
        app.state.manual = true;
        app.state.camTurns = [0, 0, 0, 0];
        app.state.completed[2] = app.state.completed[3] = false;
        app.state.step = 2;
        app.writeStepHistory('push');
        app.render();
        app.animateTo(phase.groupedLegsFitted);
        app.selectJoint(0);
      });

      document
        .querySelectorAll('#furniture-tigertass [data-joint]')
        .forEach((button, i) =>
          button.addEventListener('click', () => app.selectJoint(i)),
        );
      [1, 2, 3, 4].forEach((i) =>
        $(`tighten-cam-${i}`).addEventListener('click', () =>
          app.turnCam(i - 1),
        ),
      );
      $('tighten-selected').addEventListener('click', () =>
        app.turnCam(app.state.selectedJoint),
      );
      $('turn-upright').addEventListener('click', () => {
        if (app.state.camTurns.every((v) => v >= 0.999)) app.animateTo(100);
      });
      $('loosen-cams').addEventListener('click', () => {
        app.stop();
        app.state.camTurns = [0, 0, 0, 0];
        app.state.completed[3] = false;
        app.scene.setCamTurns(app.state.camTurns);
        app.render();
        app.renderAssemblyLegend();
        app.save();
      });
      $('play').addEventListener('click', () => {
        if (app.frame !== null) {
          app.stop();
          return;
        }
        app.startAutomatic();
      });
      const speedSelect = $('playback-speed');
      if (speedSelect) {
        const options = [0.75, 1, 1.25, 1.5, 2];
        speedSelect.value = String(app.playbackSpeed);
        speedSelect.addEventListener('change', () => {
          const next = Number(speedSelect.value);
          app.playbackSpeed = options.includes(next) ? next : 1;
          if (app.frame !== null) {
            const target = app.preview >= 99.9 ? 0 : 100;
            app.stop();
            app.automated = true;
            if (target === 0) app.setPreview(0);
            app.animateTo(target === 0 ? 100 : target);
          }
        });
      }
      $('assembly-range').addEventListener('input', (event) => {
        app.stop();
        const limit = app.automated
          ? 100
          : app.state.step === 0
            ? 0
            : app.state.step === 1
              ? phase.screwsFitted
              : app.state.step === 2
                ? app.stepInfo(2).view
                : app.perLeg() || app.state.camTurns.every((v) => v >= 0.999)
                  ? 100
                  : phase.groupedLegsFitted;
        if (app.automated) app.state.manual = false;
        app.setPreview(Math.min(limit, Number(event.target.value)));
      });

      $('finished-view').addEventListener('click', () => {
        app.animateTo(100);
        $('assembly').scrollIntoView({ behavior: 'auto', block: 'center' });
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) app.stop();
      });
      matchMedia('(prefers-reduced-motion: reduce)').addEventListener(
        'change',
        () => app.stop(),
      );
    }
    return {
      legStarts,
      camStarts,
      mapTimeline,
      stop,
      setPreview,
      selectJoint,
      turnCam,
      animateTo,
      startAutomatic,
      bindPlayback,
    };
  };
})();
