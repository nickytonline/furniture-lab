// Scene camera: methods operate on the shared TableScene instance.
(() => {
  const { unitPhase: phase, unitSpan: span, smooth } = window.Flatpack.timing;
  const { mix, add } = window.Flatpack.math;
  const timing = window.Flatpack.timing;
  const framingEnvelopes = new Map();
  window.Flatpack.camera = {
    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.width = r.width;
      this.height = r.height;
      this.dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.round(r.width * this.dpr);
      this.canvas.height = Math.round(r.height * this.dpr);
      this.requestDraw();
    },
    raw(p, yaw = this.yaw) {
      const c = Math.cos(yaw),
        s = Math.sin(yaw),
        x = p[0] * c - p[1] * s,
        z = p[0] * s + p[1] * c;
      // Equal-length, perpendicular screen axes keep this an orthographic camera,
      // rather than stretching the board with an oblique projection.
      return [
        (x - z) * 0.86,
        (x + z) * this.elevation - p[2] * this.verticalScale,
        x + z + ((2 * this.elevation) / this.verticalScale) * p[2],
      ];
    },
    project(p) {
      const q = this.raw(p);
      return [this.ox + q[0] * this.scale, this.oy + q[1] * this.scale];
    },
    getFramingEnvelope() {
      if (framingEnvelopes.has(this.sequential))
        return framingEnvelopes.get(this.sequential);
      // Sample the same rigid transforms with cheap bounding solids once.
      // No DOM, drawable snapshots, picking, or paint callbacks are involved.
      const probe = Object.assign(
        Object.create(window.Flatpack.TableScene.prototype),
        {
          labels: [],
          camButtons: [],
          showLabels: false,
          camTurns: [0, 0, 0, 0],
          camTool: null,
          yaw: 0,
          sequential: this.sequential,
        },
      );
      probe.control = () => {};
      probe.cube = (t, w, d, h) =>
        probe.face(
          [-1, 1].flatMap((x) =>
            [-1, 1].flatMap((y) =>
              [-1, 1].map((z) => t([(x * w) / 2, (y * d) / 2, (z * h) / 2])),
            ),
          ),
          'wood',
          false,
        );
      probe.cylinder = (t, r, h) => probe.cube(t, 2 * r, 2 * r, h);
      probe.camBarrel = (t, bottom, top) => {
        if (top > bottom)
          probe.cylinder(
            (p) => t(add(p, [0, 0, (bottom + top) / 2])),
            18,
            top - bottom,
          );
      };
      probe.disk = (t, r, color) =>
        probe.face(
          [
            [-r, -r, 0],
            [r, -r, 0],
            [r, r, 0],
            [-r, r, 0],
          ].map(t),
          color,
          false,
        );
      const clouds = { work: [], late: [], closing: [] },
        turnSize = [0, 0];
      for (let step = 0; step <= 400; step++) {
        probe.amount = step / 400;
        const starts = timing
          .camStarts(this.sequential)
          .map((start) => start / 100);
        const index = starts.findIndex(
          (start) => probe.amount >= start && probe.amount < start + span.cam,
        );
        probe.camTool =
          index < 0
            ? null
            : { index, progress: (probe.amount - starts[index]) / span.cam };
        probe.camTurns = starts.map((start) =>
          timing.camDrive((probe.amount - start) / span.cam),
        );
        probe.build();
        const points = probe.faces
          .filter((f) => !f.stroke && f.opacity !== 0)
          .flatMap((f) => f.points);
        clouds.work.push(...points);
        const turnStart = phase.secondPairTurn;
        if (probe.amount >= turnStart && probe.amount <= phase.camsTightened)
          clouds.late.push(...points);
        if (probe.amount >= phase.camsTightened) clouds.closing.push(...points);
        if (probe.amount >= turnStart) {
          const angle =
            ((180 * smooth((probe.amount - turnStart) / span.cameraTurn) -
              90 *
                smooth(
                  (probe.amount - phase.camsTightened) / span.cameraTurn,
                )) *
              Math.PI) /
            180;
          const projected = points.map((p) => probe.raw(p, angle));
          for (let axis = 0; axis < 2; axis++)
            turnSize[axis] = Math.max(
              turnSize[axis],
              Math.max(...projected.map((p) => p[axis])) -
                Math.min(...projected.map((p) => p[axis])),
            );
        }
      }
      // Keep the support points for a full orbit, rather than reprojecting
      // thousands of sampled vertices on every animation frame.
      const envelopes = { turnSize };
      for (const [phase, cloud] of Object.entries(clouds)) {
        const support = new Map();
        for (let degrees = 0; degrees < 360; degrees += 10) {
          const angle = (degrees * Math.PI) / 180,
            c = Math.cos(angle),
            s = Math.sin(angle),
            limits = [Infinity, Infinity, -Infinity, -Infinity],
            extreme = [];
          for (const p of cloud) {
            const x = p[0] * c - p[1] * s,
              y = p[0] * s + p[1] * c,
              sx = (x - y) * 0.86,
              sy = (x + y) * probe.elevation - p[2] * probe.verticalScale;
            if (sx < limits[0]) {
              limits[0] = sx;
              extreme[0] = p;
            }
            if (sy < limits[1]) {
              limits[1] = sy;
              extreme[1] = p;
            }
            if (sx > limits[2]) {
              limits[2] = sx;
              extreme[2] = p;
            }
            if (sy > limits[3]) {
              limits[3] = sy;
              extreme[3] = p;
            }
          }
          for (const p of extreme) support.set(p.join(','), p);
        }
        envelopes[phase] = [...support.values()];
      }
      framingEnvelopes.set(this.sequential, envelopes);
      return envelopes;
    },
    frameScene() {
      const boundsOf = (points, yaw = this.yaw) => {
        const projected = points.map((p) => this.raw(p, yaw));
        return [
          Math.min(...projected.map((p) => p[0])),
          Math.min(...projected.map((p) => p[1])),
          Math.max(...projected.map((p) => p[0])),
          Math.max(...projected.map((p) => p[1])),
        ];
      };
      const envelope = this.getFramingEnvelope(),
        padded = (points) =>
          points.map((v, i) => v + (i < 2 ? -8 : i === 3 ? 30 : 8));
      const reference = padded(boundsOf(envelope.work, this.framingYaw));
      const turnStart = phase.secondPairTurn;
      let frame = padded(boundsOf(envelope.work));
      if (this.amount >= turnStart)
        frame = mix(
          frame,
          padded(boundsOf(envelope.late)),
          smooth((this.amount - turnStart) / span.cameraTurn),
        );
      if (this.amount >= phase.camsTightened)
        frame = mix(
          frame,
          padded(boundsOf(envelope.closing)),
          smooth((this.amount - phase.camsTightened) / span.closingFrame),
        );
      this.frameBounds = frame;
      const [left, top, right, bottom] = frame;
      const padding = 12,
        availableWidth = Math.max(1, this.width - 2 * padding),
        availableHeight = Math.max(1, this.height - 2 * padding);
      // Choose the scale once for the arranged inventory and its routes. The
      // deliberate camera turns may recenter the parts but never zoom them.
      this.scale =
        this.zoom *
        Math.min(
          availableWidth /
            Math.max(reference[2] - reference[0], envelope.turnSize[0] + 16),
          availableHeight /
            Math.max(reference[3] - reference[1], envelope.turnSize[1] + 38),
        );
      this.ox =
        padding +
        (availableWidth - (right - left) * this.scale) / 2 -
        left * this.scale;
      this.oy =
        padding +
        (availableHeight - (bottom - top) * this.scale) * 0.25 -
        top * this.scale;
      if (
        (this.amount > turnStart &&
          this.amount < turnStart + span.cameraTurn) ||
        this.amount > phase.camsTightened
      ) {
        const visible = boundsOf(
          this.faces
            .filter((f) => !f.el && f.opacity !== 0)
            .flatMap((f) => f.points),
        );
        // Keep the turning assembly in view while the framing center moves.
        this.ox = Math.min(
          padding + availableWidth - visible[2] * this.scale,
          Math.max(padding - visible[0] * this.scale, this.ox),
        );
        this.oy = Math.min(
          padding + availableHeight - visible[3] * this.scale,
          Math.max(padding - visible[1] * this.scale, this.oy),
        );
      }
    },
  };
})();
