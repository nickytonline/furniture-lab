// Guided prerequisites, inventory verification, focus, transitions, and history.
(() => {
  window.Flatpack.createNavigation = (app) => {
    const $ = app.$;
    const { phase } = window.Flatpack.timing;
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
        view: phase.screwsFitted,
      },
      {
        title: 'Attach the legs.',
        description:
          'Insert a cam lock D into each leg L. Fit each leg over its screw.',
        tip: 'Face each cam opening toward the screw hole.',
        needs: '4 legs · 4 cam locks',
        view: phase.groupedLegsFitted,
      },
      {
        title: 'Tighten the legs.',
        description:
          'Use the screwdriver to tighten all four cam locks. Then turn the table upright.',
        tip: 'Turn each cam clockwise to secure its leg.',
        needs: '4 cam locks · 1 screwdriver',
        view: phase.groupedLegsFitted,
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
        view: phase.camsInserted,
      },
      {
        title: 'Fit and tighten the legs.',
        description:
          'Fit and tighten the first two legs. Fit the remaining legs, rotate the table, then tighten their cam locks.',
        tip: 'Fit both remaining legs before rotating to reach their cams.',
        needs: '4 prepared legs · 1 screwdriver',
        view: phase.camsInserted,
      },
    ];

    const perLeg = () => app.sequential && !app.state.manual;

    const stepInfo = (index) => (app.perLeg() ? individualSteps : steps)[index];

    const checkedParts = () =>
      app.state.step === 0 ? app.state.parts : app.state.assemblyParts;

    const stepView = (step) =>
      step === 3 && (!app.state.manual || app.state.completed[3])
        ? 100
        : app.stepInfo(step).view;

    const canGo = (step) =>
      Number.isInteger(step) &&
      step >= 0 &&
      step < steps.length &&
      (step === 0 ||
        ((app.state.step !== 0 || app.partsForm.checkValidity()) &&
          app.state.completed.slice(0, step).every(Boolean)));

    function writeStepHistory(mode = 'replace') {
      try {
        // Step navigation owns focus and its scroll position, including Back and
        // Forward. Browser restoration must not move that heading offscreen again.
        window.history.scrollRestoration = 'manual';
        window.history[`${mode}State`](
          { ...window.history.state, flatpackStep: app.state.step },
          '',
          `#step-${app.state.step + 1}`,
        );
      } catch {
        /* Navigation still works when browser history is unavailable. */
      }
    }

    function validateSteps() {
      const completed = [
        app.state.parts.every(Boolean) || app.state.bypassInventory,
        false,
        false,
        false,
      ];
      completed[1] = completed[0] && app.preview >= phase.screwsFitted;
      completed[2] =
        completed[1] &&
        app.preview >=
          (app.perLeg() ? phase.camsInserted : phase.groupedLegsFitted);
      completed[3] =
        completed[2] &&
        app.state.camTurns.every((value) => value >= 0.999) &&
        app.preview >= 99.999;
      let changed = false;
      completed.forEach((done, index) => {
        if (done && !app.state.completed[index]) {
          app.state.completed[index] = true;
          changed = true;
        }
      });
      return changed;
    }

    function go(
      step,
      {
        historyMode = 'push',
        transition = app.state.step === 0 && step === 1,
      } = {},
    ) {
      if (step > 0 && app.state.step === 0 && !app.partsForm.reportValidity())
        return;
      if (!app.canGo(step)) return;
      app.stop();
      app.automated = false;
      const version = app.navigationVersion;
      const update = (drawSnapshot = false) => {
        if (version !== app.navigationVersion) return;
        if (!app.canGo(step)) {
          app.navigationVersion++;
          return;
        }
        app.state.step = step;
        if (step < 2) app.state.manual = false;
        app.render();
        app.save();
        if (historyMode) app.writeStepHistory(historyMode);
        const heading = $('step-title');
        heading.focus({ preventScroll: true });
        // Reveal focus in the page and any nested guide scroller. Nearest keeps
        // visible headings steady; root scroll-padding clears the fixed footer.
        heading.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: 'instant',
        });
        app.announce(`Step ${step + 1}: ${app.stepInfo(step).title}`);
        // View transitions suppress paint events until this callback returns.
        // Recompose the existing drawable label snapshots synchronously so the
        // new capture has unchecked outlines without waiting for a blocked paint.
        if (drawSnapshot) app.scene.draw();
      };
      const finish = () => {
        if (version === app.navigationVersion) {
          app.stepTransition = null;
          const target = app.stepView(step);
          if (app.preview !== target) app.animateTo(target);
          else app.renderAssemblyLegend();
        }
      };
      if (
        transition &&
        document.startViewTransition &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        app.stepTransition = document.startViewTransition(() => update(true));
        app.stepTransition.ready.catch(() => {});
        app.stepTransition.finished.then(finish, () => {});
      } else {
        update();
        finish();
      }
    }

    function updateChecks() {
      if (app.state.step === 0) {
        app.state.bypassInventory = false;
        if (!app.partsForm.checkValidity()) app.state.completed.fill(false);
        else app.state.completed[0] = true;
      }
      app.render();
      app.save();
    }
    function bindNavigation() {
      app.parts.forEach((part, i) =>
        part.addEventListener('change', () => {
          app.checkedParts()[i] = part.checked;
          app.updateChecks();
        }),
      );
      $('check-all').addEventListener('change', (event) => {
        const checked = event.target.checked;
        app.checkedParts().fill(checked);
        app.parts.forEach((part) => {
          part.checked = checked;
        });
        app.updateChecks();
        app.announce(
          checked ? 'All 14 pieces checked.' : 'All pieces unchecked.',
        );
      });
      app.partsForm.addEventListener('submit', (event) => {
        event.preventDefault();
        if (app.state.step < 3) app.go(app.state.step + 1);
      });
      document
        .querySelectorAll('#furniture-tigertass [data-step]')
        .forEach((button) =>
          button.addEventListener('click', () =>
            app.go(Number(button.dataset.step)),
          ),
        );
      $('previous').addEventListener('click', () =>
        app.go(Math.max(0, app.state.step - 1)),
      );

      window.addEventListener('popstate', (event) => {
        const requested = event.state?.flatpackStep;
        if (
          !Number.isInteger(requested) ||
          requested < 0 ||
          requested >= steps.length
        )
          return;
        let step = requested;
        while (!app.canGo(step)) step--;
        app.go(step, {
          historyMode: step === requested ? null : 'replace',
          transition: true,
        });
      });
    }
    return {
      perLeg,
      stepInfo,
      checkedParts,
      stepView,
      canGo,
      writeStepHistory,
      validateSteps,
      go,
      updateChecks,
      bindNavigation,
    };
  };
})();
