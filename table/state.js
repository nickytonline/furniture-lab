// Saved progress validation, persistence, and explicit resume/reset/undo.
(() => {
  window.Flatpack.createStateStore = (app) => {
    const $ = app.$;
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

    function save() {
      try {
        localStorage.setItem(app.key, JSON.stringify(app.state));
      } catch {
        $('saved-note').textContent =
          'Progress is available for this visit only.';
      }
    }
    function loadSavedState() {
      let state = null;
      try {
        const saved = JSON.parse(localStorage.getItem(app.key));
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
          state = {
            ...fresh(),
            ...saved,
            parts:
              saved.parts.length === 13 ? [...saved.parts, false] : saved.parts,
          };
      } catch {
        /* A blocked or malformed storage entry should not break the demo. */
      }
      if (!state) return null;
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
      return state;
    }
    function bindSavedStateControls() {
      $('reset').addEventListener('click', () => {
        app.undoState = structuredClone(app.state);
        app.state = app.fresh();
        app.stop();
        app.automated = false;
        app.setRotation(0);
        app.setPreview(0);
        app.render();
        app.save();
        app.writeStepHistory();
        $('undo-reset').hidden = false;
        app.announce('Progress reset. Undo is available.');
      });
      $('undo-reset').addEventListener('click', () => {
        if (!app.undoState) return;
        app.stop();
        app.state = app.undoState;
        app.undoState = null;
        app.render();
        app.save();
        app.writeStepHistory();
        app.animateTo(app.stepView(app.state.step));
        $('undo-reset').hidden = true;
        app.announce('Progress restored.');
      });

      $('resume-progress').disabled = !app.resumeState;
      $('resume-progress').addEventListener('click', () => {
        if (!app.resumeState) return;
        app.stop();
        app.state = app.resumeState;
        app.resumeState = null;
        while (!app.canGo(app.state.step)) app.state.step--;
        $('resume-progress').disabled = true;
        app.render();
        app.setPreview(app.stepView(app.state.step));
        app.writeStepHistory();
        app.announce('Saved progress restored.');
      });
    }
    return { fresh, save, loadSavedState, bindSavedStateControls };
  };
})();
