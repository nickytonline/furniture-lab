// Scene controls: methods operate on the shared TableScene instance.
(() => {
  const { unitPhase: phase } = window.Flatpack.timing;
  const { add, mul, transform } = window.Flatpack.math;
  window.Flatpack.controls = {
    partControl(part) {
      const cam =
        part >= 9 && part <= 12 && this.amount >= phase.groupedLegsFitted
          ? this.camButtons[part - 9]
          : null;
      return cam && !cam.disabled
        ? cam
        : this.labels[part]?.querySelector('input');
    },
    screwdriverCheckbox(t, opacity) {
      if (opacity <= 0.01) return;
      const zero = t([0, 0, 0]);
      const normals = Array.from({ length: 16 }, (_, i) => [
        Math.cos((i * Math.PI) / 8),
        Math.sin((i * Math.PI) / 8),
        0,
      ]);
      const n = normals.reduce((best, n) =>
        this.raw(t(n).map((v, i) => v - zero[i]))[2] >
        this.raw(t(best).map((v, i) => v - zero[i]))[2]
          ? n
          : best,
      );
      const side = [n[1], -n[0], 0],
        origin = add(add(mul(n, 11.2), mul(side, -9)), [0, 0, 82]);
      this.checkboxControl(
        this.labels[13],
        t,
        origin,
        [0, 0, 1],
        side,
        42,
        18,
        true,
        add(mul(n, 11.2), [0, 0, 103]),
      );
    },
    control(
      el,
      t,
      origin,
      u,
      v,
      width,
      height,
      enabled = true,
      sortCenter = null,
      minFacing = 0.015,
    ) {
      if (!el) return;
      const o = t(origin),
        p = t(add(origin, u)),
        q = t(add(origin, v));
      const du = p.map((n, i) => n - o[i]),
        dv = q.map((n, i) => n - o[i]);
      const normal = [
        du[1] * dv[2] - du[2] * dv[1],
        du[2] * dv[0] - du[0] * dv[2],
        du[0] * dv[1] - du[1] * dv[0],
      ];
      const n = this.raw(normal)[2];
      if (!enabled || n <= minFacing) return;
      const points = [
        o,
        add(o, mul(du, width)),
        add(add(o, mul(du, width)), mul(dv, height)),
        add(o, mul(dv, height)),
      ];
      this.faces.push({
        points,
        el,
        width,
        height,
        o,
        p,
        q,
        kind: this.partKind,
        partIndex: this.partIndex,
        sortPoint: sortCenter ? t(sortCenter) : null,
      });
    },
    checkboxControl(...args) {
      const before = this.faces.length;
      this.control(...args);
      if (this.faces.length > before) this.faces.at(-1).controlOnly = true;
    },
    partCaption(el, anchor) {
      // Keep loose hardware references facing the camera, independently of
      // the barrel/head orientation. The caption remains a real HTML label.
      const c = Math.cos(this.yaw),
        s = Math.sin(this.yaw);
      const right = [(c - s) / (2 * 0.86), -(s + c) / (2 * 0.86), 0],
        down = [0, 0, -1 / this.verticalScale];
      const bottomY = Math.max(
        ...this.faces
          .filter((f) => f.partIndex === this.partIndex && !f.el && !f.stroke)
          .flatMap((f) => f.points.map((p) => this.raw(p)[1])),
      );
      const origin = add(
        anchor,
        add(mul(right, -28), mul(down, bottomY - this.raw(anchor)[1] + 6)),
      );
      this.control(el, (p) => p, origin, right, down, 56, 32, true, anchor);
    },
    prepareControls() {
      const drawn = new Set(this.faces.filter((f) => f.el).map((f) => f.el));
      for (const el of [...this.labels, ...this.camButtons]) {
        const shown = drawn.has(el);
        if (this.native) {
          // Keep every snapshot alive. display:none inside paint invalidates it.
          // Inert controls are neither tabbable nor interactive while occluded.
          if (el.inert !== !shown) el.inert = !shown;
          if (!shown && typeof this.canvas.clearElementGeometry === 'function')
            this.canvas.clearElementGeometry(el);
        } else el.hidden = !shown;
      }
    },
    drawControl(face) {
      const ctx = this.ctx;
      const o = this.project(face.o),
        p = this.project(face.p),
        q = this.project(face.q);
      const matrix = [p[0] - o[0], p[1] - o[1], q[0] - o[0], q[1] - o[1], ...o];
      // Keep label text in its drawable snapshot at all times. Suppress
      // only the composited pixels for hidden text or working surfaces.
      // Transparent controls retain native hit geometry and keyboard access;
      // focus, hover, and checked outlines are painted independently below.
      const labelOpacity =
        face.controlOnly || (!this.showLabels && this.labels.includes(face.el))
          ? 0
          : (face.opacity ?? 1);
      if (this.native) {
        ctx.save();
        ctx.globalAlpha = labelOpacity;
        ctx.transform(...matrix);
        ctx.drawElementImage(face.el, 0, 0, face.width, face.height);
        ctx.restore();
      } else {
        face.el.style.transform = `matrix(${matrix.join(',')})`;
        face.el.style.opacity = String(labelOpacity);
      }
    },
  };
})();
