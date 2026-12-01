// HYLLBJÖRN controller: inventory, steps, playback, isolated storage.
(() => {
  const timing = window.Flatpack.bookcaseTiming;
  const phase = timing.phase;
  const $ = (id) => document.getElementById(id);
  const root = () => $('furniture-hyllbjorn');

  // Guided steps follow IKEA BILLY AA-2289108 (core assembly, no wall anchors).
  const steps = [
    {
      title: 'Check the parts.',
      description: 'Match the pieces to the parts list.',
      tip: 'Lay the boards on a soft surface before fitting dowels.',
      needs:
        '2 sides · top · bottom · fixed shelf · plinth · back · 4 shelves · hardware · screwdriver',
      view: 0,
    },
    {
      title: 'Prepare the boards and sides.',
      description:
        'Push dowels into the edges of the horizontal boards by hand. Then seat each cam screw in a side-panel face hole and drive it home with the screwdriver.',
      tip: 'Seat the screwdriver tip in the screw before turning. Heads stay proud on the inner face.',
      needs: '16 dowels · 12 cam screws · 4 boards · 2 sides · screwdriver',
      view: phase.prepared,
    },
    {
      title: 'Build the frame.',
      description:
        'Bring the prepared boards between the sides so the cam screws enter the board edges. Insert each cam lock into its face hole, then quarter-turn with the screwdriver.',
      tip: 'Boards seat first; sides close onto them. Never turn a cam that is still in the air.',
      needs: 'Prepared boards · 12 cam locks · screwdriver',
      view: phase.frameClosed,
    },
    {
      title: 'Fit the back.',
      description:
        'Slide the back panel into the rear grooves of the sides. The case turns to show the back; hammer each fastener home.',
      tip: 'Keep the frame square while the back slides in. The hammer jumps nail to nail.',
      needs: '1 back panel · 18 back fasteners · hammer',
      view: phase.backFitted,
    },
    {
      title: 'Add the shelves.',
      description:
        'Push shelf pins into matching holes on both sides, then lower each adjustable shelf onto its pins.',
      tip: 'Use the same height holes on the left and right.',
      needs: '16 shelf pins · 4 shelves',
      view: 100,
    },
  ];

  // Canvas-labeled parts (indices match bookcase/poses.js label slots).
  // 0–10 boards, 11–22 cam screws, 23–34 cams, 35 screwdriver,
  // 36–51 dowels, 52–67 shelf pins, 68–85 back fasteners.
  const canvasPartIds = [
    'book-part-side-1',
    'book-part-side-2',
    'book-part-plinth',
    'book-part-bottom',
    'book-part-fixed',
    'book-part-top',
    'book-part-back',
    'book-part-shelf-1',
    'book-part-shelf-2',
    'book-part-shelf-3',
    'book-part-shelf-4',
    ...Array.from({ length: 12 }, (_, i) => `book-part-camscrew-${i + 1}`),
    ...Array.from({ length: 12 }, (_, i) => `book-part-cam-${i + 1}`),
    'book-part-screwdriver',
    ...Array.from({ length: 16 }, (_, i) => `book-part-dowel-${i + 1}`),
    ...Array.from({ length: 16 }, (_, i) => `book-part-pin-${i + 1}`),
    ...Array.from({ length: 18 }, (_, i) => `book-part-fastener-${i + 1}`),
  ];

  const inventoryGroups = [
    { id: 'screwdriver', count: 1, prefix: 'book-part-screwdriver' },
    { id: 'camscrews', count: 12, prefix: 'book-part-camscrew-' },
    { id: 'dowels', count: 16, prefix: 'book-part-dowel-' },
    { id: 'cams', count: 12, prefix: 'book-part-cam-' },
    { id: 'pins', count: 16, prefix: 'book-part-pin-' },
    { id: 'fasteners', count: 18, prefix: 'book-part-fastener-' },
    { id: 'sides', count: 2, prefix: 'book-part-side-' },
    {
      id: 'boards',
      count: 4,
      ids: [
        'book-part-top',
        'book-part-bottom',
        'book-part-fixed',
        'book-part-plinth',
      ],
    },
    { id: 'back', count: 1, prefix: 'book-part-back' },
    { id: 'shelves', count: 4, prefix: 'book-part-shelf-' },
  ];

  function ensureHardwareInputs(form) {
    const mount = $('book-hardware-mount');
    if (!mount || mount.dataset.ready === 'true') return;
    // Drawable labels must live under the canvas (same as camscrews in HTML)
    // so native hit-testing and paint work; form-only nodes show as ghosts.
    const canvas = $('book-assembly');
    const make = (id, name, labelText, short) => {
      if ($(id)) return;
      const label = document.createElement('label');
      label.className = 'part-label hardware-label';
      label.id = `label-${id}`;
      label.setAttribute('drawable', '');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = id;
      input.name = name;
      input.value = id;
      input.required = true;
      input.setAttribute('aria-label', labelText);
      const span = document.createElement('span');
      span.setAttribute('aria-hidden', 'true');
      span.textContent = short;
      label.append(input, span);
      (canvas || form || mount).append(label);
    };
    for (let i = 1; i <= 16; i++)
      make(`book-part-dowel-${i}`, 'dowels', `Dowel W, ${i} of 16`, 'W');
    for (let i = 1; i <= 16; i++)
      make(`book-part-pin-${i}`, 'pins', `Shelf pin P, ${i} of 16`, 'P');
    for (let i = 1; i <= 18; i++)
      make(
        `book-part-fastener-${i}`,
        'fasteners',
        `Back fastener F, ${i} of 18`,
        'F',
      );
    mount.dataset.ready = 'true';
  }

  function allPartIds() {
    const ids = [];
    for (const group of inventoryGroups) {
      if (group.ids) ids.push(...group.ids);
      else if (group.count === 1) ids.push(group.prefix);
      else
        for (let i = 1; i <= group.count; i++) ids.push(`${group.prefix}${i}`);
    }
    return ids;
  }

  const app = {
    key: 'flatpack-lab:hyllbjorn:v1',
    active: false,
    state: null,
    resumeState: null,
    undoState: null,
    preview: 0,
    frame: null,
    automated: false,
    playbackSpeed: 1,
    parts: [],
    scene: null,
    fresh() {
      const n = allPartIds().length;
      return {
        step: 0,
        parts: Array(n).fill(false),
        assemblyParts: Array(n).fill(false),
        bypassInventory: false,
        completed: Array(steps.length).fill(false),
      };
    },
    save() {
      try {
        localStorage.setItem(this.key, JSON.stringify(this.state));
      } catch {
        const note = $('book-saved-note');
        if (note)
          note.textContent = 'Progress is available for this visit only.';
      }
    },
    loadSavedState() {
      try {
        const saved = JSON.parse(localStorage.getItem(this.key));
        const n = allPartIds().length;
        if (
          saved &&
          Number.isInteger(saved.step) &&
          saved.step >= 0 &&
          saved.step < steps.length &&
          Array.isArray(saved.parts) &&
          saved.parts.length === n &&
          saved.parts.every((v) => typeof v === 'boolean') &&
          Array.isArray(saved.completed) &&
          saved.completed.length === steps.length
        )
          return { ...this.fresh(), ...saved };
      } catch {
        /* ignore */
      }
      return null;
    },
    stepInfo(i) {
      return steps[i];
    },
    canGo(step) {
      return (
        Number.isInteger(step) &&
        step >= 0 &&
        step < steps.length &&
        (step === 0 ||
          ((this.state.step !== 0 || this.partsForm.checkValidity()) &&
            this.state.completed.slice(0, step).every(Boolean)))
      );
    },
    announce(text) {
      const el = $('book-announcement');
      if (el) el.textContent = text;
    },
    syncPartsFromDom() {
      this.parts.forEach((input, i) => {
        const bucket =
          this.state.step === 0 ? this.state.parts : this.state.assemblyParts;
        bucket[i] = input.checked;
      });
    },
    applyPartsToDom() {
      const bucket =
        this.state.step === 0 ? this.state.parts : this.state.assemblyParts;
      this.parts.forEach((input, i) => {
        input.checked = Boolean(bucket[i]);
      });
    },
    validateSteps() {
      this.state.completed[0] =
        this.state.parts.every(Boolean) || this.state.bypassInventory;
      for (let i = 1; i < steps.length; i++) {
        if (!this.state.completed[i - 1]) this.state.completed[i] = false;
      }
    },
    render() {
      if (!this.scene) return;
      this.validateSteps();
      this.applyPartsToDom();
      const found = this.state.parts.filter(Boolean).length;
      const total = this.parts.length;
      const selected =
        this.state.step === 0 ? this.state.parts : this.state.assemblyParts;
      const count = this.state.completed.filter(Boolean).length;
      const step = steps[this.state.step];

      for (const group of inventoryGroups) {
        const ids = group.ids
          ? group.ids
          : group.count === 1
            ? [group.prefix]
            : Array.from(
                { length: group.count },
                (_, i) => `${group.prefix}${i + 1}`,
              );
        const indexes = ids.map((id) => this.partIndexById.get(id));
        const checked = indexes.filter((i) => this.state.parts[i]).length;
        const out = $(`book-${group.id}-count`);
        if (out) out.textContent = `${checked} of ${group.count}`;
      }

      $('book-inventory-summary').textContent =
        `${found} of ${total} pieces found`;
      $('book-inventory-status').textContent =
        found === total
          ? 'Everything is here. Ready to assemble!'
          : `${total - found} pieces unchecked.`;
      $('book-step-counter').textContent =
        `STEP ${this.state.step + 1} OF ${steps.length}`;
      $('book-step-title').textContent = step.title;
      $('book-step-description').textContent = step.description;
      $('book-step-tip').textContent = step.tip;
      $('book-step-needs').textContent = step.needs;
      $('book-progress-text').textContent =
        `${count} of ${steps.length} steps complete`;
      $('book-progress').value = count;
      $('book-progress').max = steps.length;
      $('book-previous').disabled = this.state.step === 0;
      $('book-next').disabled = !this.canGo(this.state.step + 1);
      $('book-next').textContent =
        this.state.step === steps.length - 1 ? 'Last step' : 'Next step';
      $('book-finished').hidden = count !== steps.length;
      root()
        .querySelectorAll('[data-book-step]')
        .forEach((button, i) => {
          button.disabled = !this.canGo(i);
          if (i === this.state.step) button.setAttribute('aria-current', 'step');
          else button.removeAttribute('aria-current');
          button.dataset.done = String(this.state.completed[i]);
          button.textContent = this.state.completed[i] ? '✓' : String(i + 1);
        });
      $('book-view-caption').textContent =
        this.state.step === 0 ? 'Parts' : step.title.replace(/\.$/, '');
      this.scene.setFound({
        parts: canvasPartIds.map((id) => {
          const i = this.partIndexById.get(id);
          return Boolean(selected[i]);
        }),
      });
      $('book-preview-value').value = `${Math.round(this.preview)}%`;
      $('book-assembly-range').value = String(Math.round(this.preview));
    },
    setPreview(value) {
      this.preview = timing.clamp(value / 100) * 100;
      this.scene.setAmount(this.preview / 100);
      this.render();
    },
    setRotation(degrees) {
      degrees = ((((degrees + 180) % 360) + 360) % 360) - 180;
      $('book-rotation-range').value = String(degrees);
      $('book-rotation-value').value = `${Math.round(degrees)}°`;
      this.scene.setRotation(degrees);
    },
    go(step) {
      if (!this.canGo(step)) return;
      if (this.state.step === 0 && step > 0) {
        this.state.completed[0] = true;
        this.state.assemblyParts = this.state.parts.map(() => false);
      }
      if (step > this.state.step && step > 0)
        this.state.completed[step - 1] = true;
      this.state.step = step;
      this.stop();
      this.setPreview(steps[step].view);
      this.render();
      this.save();
      this.announce(steps[step].title);
      $('book-step-title').focus();
    },
    stop() {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.frame = null;
      this.automated = false;
      $('book-play').textContent = 'Assemble';
    },
    play() {
      if (this.automated) {
        this.stop();
        return;
      }
      this.automated = true;
      $('book-play').textContent = 'Pause';
      const start = performance.now();
      const fromProgress = this.preview >= 99.9 ? 0 : this.preview;
      if (fromProgress === 0 && this.preview >= 99.9) this.setPreview(0);
      const fromTime = timing.mapTimeline(fromProgress);
      const toTime = timing.mapTimeline(100);
      const speed = this.playbackSpeed > 0 ? this.playbackSpeed : 1;
      const duration = Math.max(
        timing.minimumPlaybackDuration,
        Math.abs(toTime - fromTime) / speed,
      );
      const tick = (now) => {
        if (!this.automated) return;
        const t = timing.clamp((now - start) / duration);
        this.setPreview(
          timing.mapTimeline(fromTime + (toTime - fromTime) * t, true),
        );
        if (t >= 1) {
          this.state.completed = this.state.completed.map(() => true);
          this.state.step = steps.length - 1;
          this.stop();
          this.render();
          this.save();
          this.announce('Assembly complete.');
          return;
        }
        this.frame = requestAnimationFrame(tick);
      };
      this.frame = requestAnimationFrame(tick);
    },
    bind() {
      ensureHardwareInputs($('book-parts-form'));
      this.partIds = allPartIds();
      this.partIndexById = new Map(this.partIds.map((id, i) => [id, i]));
      this.parts = this.partIds.map((id) => $(id)).filter(Boolean);
      this.partsForm = $('book-parts-form');
      const labels = canvasPartIds.map((id) => {
        const input = $(id);
        return input?.closest('label') || input?.parentElement;
      });
      this.scene = new window.BookcaseScene($('book-assembly'), { labels });
      this.state = this.fresh();
      this.resumeState = this.loadSavedState();
      $('book-resume-progress').disabled = !this.resumeState;

      this.parts.forEach((input) =>
        input.addEventListener('change', () => {
          this.syncPartsFromDom();
          if (this.state.step === 0 && this.state.parts.every(Boolean))
            this.state.completed[0] = true;
          this.render();
          this.save();
        }),
      );
      this.partsForm.addEventListener('submit', (event) => {
        event.preventDefault();
        if (this.state.step < steps.length - 1) this.go(this.state.step + 1);
      });
      root()
        .querySelectorAll('[data-book-step]')
        .forEach((button) =>
          button.addEventListener('click', () =>
            this.go(Number(button.dataset.bookStep)),
          ),
        );
      $('book-previous').addEventListener('click', () =>
        this.go(Math.max(0, this.state.step - 1)),
      );
      $('book-play').addEventListener('click', () => this.play());
      const speedSelect = $('book-playback-speed');
      if (speedSelect) {
        speedSelect.value = String(this.playbackSpeed);
        speedSelect.addEventListener('change', () => {
          const next = Number(speedSelect.value);
          this.playbackSpeed = timing.speedOptions.includes(next) ? next : 1;
          this.announce(`Playback speed ${this.playbackSpeed}×.`);
          if (this.automated) {
            this.stop();
            this.play();
          }
        });
      }
      $('book-assembly-range').addEventListener('input', (event) => {
        this.stop();
        this.setPreview(Number(event.target.value));
      });
      $('book-rotation-range').addEventListener('input', (event) =>
        this.setRotation(Number(event.target.value)),
      );
      $('book-rotate-left').addEventListener('click', () =>
        this.setRotation(Number($('book-rotation-range').value) - 45),
      );
      $('book-rotate-right').addEventListener('click', () =>
        this.setRotation(Number($('book-rotation-range').value) + 45),
      );
      $('book-show-labels').addEventListener('change', () => {
        this.scene.showLabels = $('book-show-labels').checked;
        this.scene.requestDraw();
      });
      $('book-magnify-view').addEventListener('change', () => {
        this.scene.magnifierEnabled = $('book-magnify-view').checked;
        this.scene.requestDraw();
      });
      $('book-check-all').addEventListener('change', () => {
        const checked = $('book-check-all').checked;
        const bucket =
          this.state.step === 0 ? this.state.parts : this.state.assemblyParts;
        bucket.fill(checked);
        this.applyPartsToDom();
        this.render();
        this.save();
      });
      $('book-reset').addEventListener('click', () => {
        this.undoState = structuredClone(this.state);
        this.state = this.fresh();
        this.stop();
        this.setRotation(0);
        this.setPreview(0);
        this.render();
        this.save();
        $('book-undo-reset').hidden = false;
        this.announce('Progress reset. Undo is available.');
      });
      $('book-undo-reset').addEventListener('click', () => {
        if (!this.undoState) return;
        this.state = this.undoState;
        this.undoState = null;
        this.render();
        this.setPreview(steps[this.state.step].view);
        this.save();
        $('book-undo-reset').hidden = true;
        this.announce('Progress restored.');
      });
      $('book-resume-progress').addEventListener('click', () => {
        if (!this.resumeState) return;
        this.state = this.resumeState;
        this.resumeState = null;
        $('book-resume-progress').disabled = true;
        this.render();
        this.setPreview(steps[this.state.step].view);
        this.announce('Saved progress restored.');
      });
      $('book-finished-view').addEventListener('click', () => this.setPreview(100));

      this.render();
      this.setRotation(0);
      this.setPreview(0);
    },
    activate() {
      this.active = true;
      if (!this.scene) this.bind();
      this.render();
      // Panel may still be laying out after unhiding; redraw once sized.
      const redraw = () => this.scene?.resize();
      redraw();
      requestAnimationFrame(() => {
        redraw();
        requestAnimationFrame(redraw);
      });
    },
    deactivate() {
      this.active = false;
      this.stop();
    },
  };

  window.Flatpack.bookcaseApp = app;
})();
