/* BookcaseScene: sibling renderer for HYLLBJÖRN; reuses Flatpack geometry/controls. */
(() => {
  const { clamp } = window.Flatpack.bookcaseTiming;
  const { mix } = window.Flatpack.math;

  class BookcaseScene {
    constructor(
      canvas,
      { labels = [], amount = 0, zoom = 1 } = {},
    ) {
      Object.assign(this, {
        canvas,
        // Keep label slots aligned with pose indices (do not compact holes).
        labels: labels.slice(),
        camButtons: [],
        camTurns: [0, 0, 0, 0],
        camTool: null,
        amount,
        zoom,
        yaw: 0,
        framingYaw: 0,
        showLabels: true,
        sequential: false,
      });
      this.ctx = canvas.getContext('2d');
      this.focusedPart = null;
      this.hoveredPart = null;
      this.hoveredPoint = null;
      this.magnifierDismissed = false;
      this.magnifierEnabled = false;
      this.hoverFrame = null;
      this.native =
        typeof this.ctx?.drawElementImage === 'function' &&
        typeof canvas.requestPaint === 'function';
      canvas.dataset.native = String(this.native);
      this.colors = window.Flatpack.readThemeColors();
      if (this.native && this.labels.some(Boolean))
        canvas.addEventListener('paint', () => this.draw());
      else if (this.labels.some(Boolean)) {
        const note = document.getElementById('book-support-note');
        if (note) note.hidden = false;
        for (const child of Array.from(canvas.children))
          canvas.parentElement.append(child);
      }
      this.bindInteractions();
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas);
      this.resize();
    }
    setAmount(a) {
      this.amount = clamp(a);
      this.requestDraw();
    }
    setFrame(a, _turns, degrees = null) {
      this.amount = clamp(a);
      if (degrees !== null) this.yaw = (degrees * Math.PI) / 180;
      this.requestDraw();
    }
    setFound(groups) {
      this.found = groups;
      this.requestDraw();
    }
    setRotation(degrees) {
      this.yaw = this.framingYaw = (degrees * Math.PI) / 180;
      this.requestDraw();
    }
    requestDraw() {
      this.build();
      this.prepareControls();
      if (this.native && this.labels.length) this.canvas.requestPaint();
      else this.draw();
    }
    // Simpler framing than the table tour envelope — fit current faces.
    getFramingEnvelope() {
      return null;
    }
    frameScene() {
      const points = (this.faces || [])
        .filter((f) => !f.stroke && f.opacity !== 0 && !f.el)
        .flatMap((f) => f.points);
      if (!points.length) {
        this.scale = 0.35 * this.zoom;
        this.ox = this.width / 2;
        this.oy = this.height * 0.62;
        return;
      }
      const projected = points.map((p) => this.raw(p));
      const left = Math.min(...projected.map((p) => p[0])) - 20;
      const top = Math.min(...projected.map((p) => p[1])) - 20;
      const right = Math.max(...projected.map((p) => p[0])) + 20;
      const bottom = Math.max(...projected.map((p) => p[1])) + 36;
      // Fill more of the white canvas — explode used to shrink the fit.
      const availableWidth = Math.max(1, this.width - 12);
      const availableHeight = Math.max(1, this.height - 12);
      const scale = Math.min(
        availableWidth / Math.max(1, right - left),
        availableHeight / Math.max(1, bottom - top),
      );
      this.scale = scale * this.zoom * 1.22;
      this.ox = this.width / 2 - ((left + right) / 2) * this.scale;
      this.oy = this.height / 2 - ((top + bottom) / 2) * this.scale;
    }
    partControl(part) {
      return this.labels[part]?.querySelector('input');
    }
    draw() {
      if (!this.width || !this.height) return;
      if (!this.faces) this.build();
      this.faces = this.faces.filter(
        (f) => !f.normal || this.raw(f.normal)[2] > 0.001,
      );
      this.frameScene();
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);
      for (const shadow of this.shadows || []) {
        ctx.beginPath();
        shadow.forEach((p, i) => {
          const q = this.project(p);
          i ? ctx.lineTo(...q) : ctx.moveTo(...q);
        });
        ctx.closePath();
        ctx.fillStyle = this.colors.shadow;
        ctx.fill();
      }
      const depth = (f) =>
        (f.sortPoint
          ? this.raw(f.sortPoint)[2]
          : f.points.reduce((sum, p) => sum + this.raw(p)[2], 0) /
            f.points.length) + (f.stroke ? 0.02 : 0);
      for (const f of this.faces) f.depth = depth(f);
      // Part mid-depth for same-layer ordering. Tall panels' Z span still
      // confuses side-vs-shelf order, so once the case is closed we use a
      // near/far structural layering: back + far side behind shelves; near
      // side covers shelf ends (real isometric bookcase, not sides-always-on-top).
      const partDepth = new Map();
      for (const f of this.faces) {
        if (f.el || f.stroke) continue;
        if (!partDepth.has(f.partIndex)) partDepth.set(f.partIndex, []);
        partDepth.get(f.partIndex).push(...f.points.map((p) => this.raw(p)[2]));
      }
      for (const [part, values] of partDepth)
        partDepth.set(
          part,
          values.length
            ? (Math.min(...values) + Math.max(...values)) / 2
            : 0,
        );
      const phase = window.Flatpack.bookcaseTiming.unitPhase;
      const model = window.Flatpack.bookcaseModel;
      const refZ = model.height / 2;
      const sideRanks = [];
      for (const f of this.faces) {
        if (f.kind !== 'side' || f.el || f.stroke) continue;
        if (sideRanks.some((s) => s.part === f.partIndex)) continue;
        const xs = [],
          ys = [];
        for (const face of this.faces) {
          if (face.partIndex !== f.partIndex || face.el || face.stroke) continue;
          for (const p of face.points) {
            xs.push(p[0]);
            ys.push(p[1]);
          }
        }
        if (!xs.length) continue;
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        sideRanks.push({
          part: f.partIndex,
          d: this.raw([cx, cy, refZ])[2],
        });
      }
      sideRanks.sort((a, b) => a.d - b.d);
      const farSide = sideRanks[0]?.part;
      const nearSide = sideRanks[sideRanks.length - 1]?.part;
      const caseLayer = (kind, partIndex) => {
        if (kind === 'back' || kind === 'dowel' || kind === 'fastener')
          return 0;
        if (kind === 'side' && partIndex === farSide) return 1;
        if (
          kind === 'plinth' ||
          kind === 'bottom' ||
          kind === 'fixed' ||
          kind === 'top' ||
          kind === 'shelf' ||
          kind === 'cam'
        )
          return 2;
        if (kind === 'side' && partIndex === nearSide) return 3;
        if (
          kind === 'camscrew' ||
          kind === 'pin' ||
          kind === 'screwdriver' ||
          kind === 'hammer'
        )
          return 4;
        if (kind === 'side') return 3;
        return 2;
      };
      const useLayers = this.amount >= phase.frameClosed;
      this.faces.sort((a, b) => {
        if (a.partIndex !== b.partIndex) {
          if (useLayers) {
            const layer =
              caseLayer(a.kind, a.partIndex) - caseLayer(b.kind, b.partIndex);
            if (layer) return layer;
          }
          return (
            (partDepth.get(a.partIndex) ?? 0) -
            (partDepth.get(b.partIndex) ?? 0)
          );
        }
        if (Boolean(a.el) !== Boolean(b.el)) return a.el ? 1 : -1;
        if (Boolean(a.stroke) !== Boolean(b.stroke)) return a.stroke ? 1 : -1;
        return a.depth - b.depth;
      });
      const lastPartFace = new Map(
        this.faces.map((face) => [face.partIndex, face]),
      );
      for (const face of this.faces) {
        ctx.globalAlpha = face.opacity ?? 1;
        const selected =
          this.found?.parts?.[face.partIndex] &&
          lastPartFace.get(face.partIndex) === face;
        if (face.el) {
          this.drawControl(face);
          ctx.globalAlpha = face.opacity ?? 1;
          if (selected) this.drawPartOutline(face.partIndex, 'success', 2.5);
          continue;
        }
        ctx.beginPath();
        face.points.forEach((p, i) => {
          const q = this.project(p);
          i ? ctx.lineTo(...q) : ctx.moveTo(...q);
        });
        if (!face.stroke || face.closed) ctx.closePath();
        if (!face.stroke) {
          ctx.fillStyle = this.colors[face.color];
          ctx.fill();
        }
        if (face.stroke || face.line) {
          ctx.strokeStyle = this.colors[face.stroke ? face.color : 'ink'];
          ctx.lineWidth = face.weight || 0.8;
          ctx.stroke();
        }
        if (selected) this.drawPartOutline(face.partIndex, 'success', 2.5);
      }
      ctx.globalAlpha = 1;
      this.drawPieceHover();
      this.drawPieceFocus();
      this.drawMagnifier();
    }
  }

  const { geometry, camera, controls, effects } = window.Flatpack;
  Object.assign(
    BookcaseScene.prototype,
    geometry,
    {
      resize: camera.resize,
      raw: camera.raw,
      project: camera.project,
    },
    controls,
    effects,
    window.Flatpack.bookcasePoses,
  );
  // Bookcase has no cam-turn buttons; keep hover/focus bindings safe.
  const baseBind = BookcaseScene.prototype.bindInteractions;
  BookcaseScene.prototype.bindInteractions = function bindInteractions() {
    this.camButtons = this.camButtons || [];
    // effects.bindInteractions iterates labels; skip empty pose slots.
    const labels = this.labels;
    this.labels = labels.filter(Boolean);
    try {
      baseBind.call(this);
    } finally {
      this.labels = labels;
    }
  };
  BookcaseScene.prototype.partControl = function partControl(part) {
    return this.labels[part]?.querySelector?.('input') || this.labels[part];
  };
  // Compact camera-facing captions matching #furniture-hyllbjorn .hardware-label.
  BookcaseScene.prototype.partCaption = function partCaption(el, anchor) {
    const { add, mul } = window.Flatpack.math;
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    const right = [(c - s) / (2 * 0.86), -(s + c) / (2 * 0.86), 0],
      down = [0, 0, -1 / this.verticalScale];
    const solids = this.faces.filter(
      (f) => f.partIndex === this.partIndex && !f.el && !f.stroke,
    );
    const bottomY = solids.length
      ? Math.max(...solids.flatMap((f) => f.points.map((p) => this.raw(p)[1])))
      : this.raw(anchor)[1];
    const origin = add(
      anchor,
      add(mul(right, -16), mul(down, bottomY - this.raw(anchor)[1] + 4)),
    );
    this.control(el, (p) => p, origin, right, down, 32, 20, true, anchor);
  };
  BookcaseScene.prototype.prepareControls = function prepareControls() {
    const drawn = new Set(this.faces.filter((f) => f.el).map((f) => f.el));
    for (const el of [...this.labels.filter(Boolean), ...this.camButtons]) {
      const shown = drawn.has(el);
      if (this.native) {
        if (el.inert !== !shown) el.inert = !shown;
        if (!shown && typeof this.canvas.clearElementGeometry === 'function')
          this.canvas.clearElementGeometry(el);
      } else {
        // Hide fully when Part labels is off so empty boxes do not linger.
        el.hidden = !shown || !this.showLabels;
        if (!this.showLabels) el.style.opacity = '0';
        else if (shown) el.style.opacity = '';
      }
    }
  };

  window.Flatpack.BookcaseScene = BookcaseScene;
  window.BookcaseScene = BookcaseScene;
})();
