/* HTML-in-canvas furniture: rigid parts, orbit camera, and slotted cam locks. */
(() => {
  const timing = window.Flatpack.timing;
  const { unitPhase: phase, unitSpan: span, clamp, smooth, camPass } = timing;
  const motionEase = (n) => {
    const t = clamp(n);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const mul = (a, n) => a.map((v) => v * n);
  // Start at the top/back corner in the assembly view, then fit the near leg
  // of that pair. Keep each leg, screw, and cam assigned to the same joint.
  const corners = [
    [170, -120],
    [-170, -120],
    [170, 120],
    [-170, 120],
  ];
  const boltLength = 62,
    boltInsertion = 19,
    threadPitch = 4.5;
  const legHalf = 200,
    legSide = 32,
    boreHeight = legHalf - (boltLength - boltInsertion - 2);
  const floorPoint = (x, y, h) => [
    (x / 0.86 + y / 0.72) / 2,
    (y / 0.72 - x / 0.86) / 2,
    h,
  ];
  const assemblyOrigin = floorPoint(-300, 450, 0);
  const legRow = (i) => 60 + i * 180;
  const toolRestCenter = floorPoint(-280, -570, 11);
  const framingEnvelopes = new Map();
  function transform(center, yaw = 0, pitch = 0) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    return (p) => {
      const x = p[0] * cp + p[2] * sp,
        h = -p[0] * sp + p[2] * cp;
      return [
        center[0] + x * c - p[1] * s,
        center[1] + x * s + p[1] * c,
        center[2] + h,
      ];
    };
  }
  class TableScene {
    constructor(
      canvas,
      {
        labels = [],
        camButtons = [],
        amount = 0,
        zoom = 1,
        sequential = false,
      } = {},
    ) {
      Object.assign(this, {
        canvas,
        labels,
        camButtons,
        amount,
        zoom,
        sequential,
        yaw: 0,
        framingYaw: 0,
        camTurns: [0, 0, 0, 0],
        camTool: null,
        showLabels: true,
      });
      this.ctx = canvas.getContext('2d');
      this.focusedPart = null;
      this.hoveredPart = null;
      this.hoveredPoint = null;
      this.magnifierDismissed = false;
      this.magnifierEnabled = false;
      this.hoverFrame = null;
      this.native =
        typeof this.ctx.drawElementImage === 'function' &&
        typeof canvas.requestPaint === 'function';
      canvas.dataset.native = String(this.native);
      const style = getComputedStyle(document.documentElement);
      this.colors = Object.fromEntries(
        [
          'ink',
          'rule',
          'wood',
          'wood-side',
          'wood-dark',
          'grain',
          'metal',
          'metal-light',
          'metal-dark',
          'hole',
          'accent',
          'shadow',
          'success',
          'found-outline',
          'focus',
          'white',
        ].map((k) => [k, style.getPropertyValue(`--color-${k}`).trim()]),
      );
      if (this.native && labels.length)
        canvas.addEventListener('paint', () => this.draw());
      else if (labels.length) {
        document.getElementById('support-note').hidden = false;
        for (const child of Array.from(canvas.children))
          canvas.parentElement.append(child);
      }
      const hover = (event) => {
        const face =
          event.buttons || event.pointerType === 'touch'
            ? null
            : this.pick(event);
        const control = face ? this.partControl(face.partIndex) : null;
        canvas.style.cursor =
          control && !control.disabled ? 'pointer' : 'default';
        const part = face?.partIndex ?? null;
        const changed = part !== this.hoveredPart,
          rect = canvas.getBoundingClientRect();
        this.hoveredPoint =
          event.buttons || event.pointerType === 'touch'
            ? null
            : [event.clientX - rect.left, event.clientY - rect.top];
        if (changed) this.magnifierDismissed = false;
        this.hoveredPart = part;
        if (changed || this.magnifierEnabled) this.queueHoverDraw();
      };
      const leave = () => {
        this.hoveredPart = null;
        this.hoveredPoint = null;
        this.queueHoverDraw();
      };
      for (const [index, el] of [...labels, ...camButtons].entries()) {
        el.addEventListener('change', () => this.requestDraw());
        el.addEventListener('focusin', (event) => {
          this.focusedElement = event.target;
          this.focusedPart =
            index < labels.length ? index : 9 + index - labels.length;
          this.magnifierDismissed = false;
          this.requestDraw();
        });
        el.addEventListener('focusout', () => {
          this.focusedElement = null;
          this.focusedPart = null;
          this.requestDraw();
        });
        if (!this.native) {
          el.addEventListener('pointermove', hover);
          el.addEventListener('pointerleave', leave);
        }
      }
      // Canvas surface picking complements the real native checkbox hit regions.
      // Only handle clicks whose target is the canvas, avoiding a second toggle
      // when Chrome has already delivered the event to a drawn HTML control.
      canvas.addEventListener('pointerdown', (event) => {
        this.pointerStart = [event.clientX, event.clientY];
      });
      canvas.addEventListener('click', (event) => {
        if (
          event.target !== canvas ||
          !this.pointerStart ||
          Math.hypot(
            event.clientX - this.pointerStart[0],
            event.clientY - this.pointerStart[1],
          ) > 6
        )
          return;
        const face = this.pick(event);
        if (!face) return;
        const control = this.partControl(face.partIndex);
        if (control && !control.disabled) {
          control.focus({ preventScroll: true });
          control.click();
        }
      });
      canvas.addEventListener('pointermove', hover);
      canvas.addEventListener('pointerleave', leave);
      canvas.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          this.magnifierDismissed = true;
          this.requestDraw();
        }
      });
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas);
      this.resize();
    }
    partControl(part) {
      const cam =
        part >= 9 && part <= 12 && this.amount >= phase.groupedLegsFitted
          ? this.camButtons[part - 9]
          : null;
      return cam && !cam.disabled
        ? cam
        : this.labels[part]?.querySelector('input');
    }
    pick(event) {
      const rect = this.canvas.getBoundingClientRect(),
        point = [event.clientX - rect.left, event.clientY - rect.top];
      for (let index = this.faces.length - 1; index >= 0; index--) {
        // Labels share the checkbox's interaction target, including captions
        // that sit outside the solid part (such as B1–B4 below the screws).
        const face = this.faces[index];
        if (face.stroke || face.partIndex === undefined) continue;
        const polygon = face.points.map((p) => this.project(p));
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
          const a = polygon[i],
            b = polygon[j];
          if (
            a[1] > point[1] !== b[1] > point[1] &&
            point[0] <
              ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
          )
            inside = !inside;
        }
        if (inside) return face;
      }
      return null;
    }
    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.width = r.width;
      this.height = r.height;
      this.dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.round(r.width * this.dpr);
      this.canvas.height = Math.round(r.height * this.dpr);
      this.requestDraw();
    }
    setAmount(a) {
      this.amount = clamp(a);
      this.requestDraw();
    }
    setFrame(a, turns, degrees = null, camTool = null) {
      this.amount = clamp(a);
      this.camTurns = turns.map(clamp);
      this.camTool = camTool;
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
    setCamTurns(turns, camTool = null) {
      this.camTurns = turns.map(clamp);
      this.camTool = camTool;
      this.requestDraw();
    }
    setMagnifier(enabled) {
      this.magnifierEnabled = enabled;
      this.magnifierDismissed = false;
      this.requestDraw();
    }
    queueHoverDraw() {
      if (this.hoverFrame !== null) return;
      this.hoverFrame = requestAnimationFrame(() => {
        this.hoverFrame = null;
        if (this.native && this.labels.length) this.canvas.requestPaint();
        else this.draw();
      });
    }
    requestDraw() {
      this.build();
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
      if (this.native && this.labels.length) this.canvas.requestPaint();
      else this.draw();
    }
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
    }
    project(p) {
      const q = this.raw(p);
      return [this.ox + q[0] * this.scale, this.oy + q[1] * this.scale];
    }
    face(points, color, line = true, normal = null) {
      this.faces.push({
        points,
        color,
        line,
        normal,
        kind: this.partKind,
        partIndex: this.partIndex,
      });
    }
    cube(t, w, d, h) {
      const x = w / 2,
        z = d / 2,
        y = h / 2,
        bevel = Math.min(3, h / 5);
      const ring = [
        [-x + bevel, -z],
        [x - bevel, -z],
        [x, -z + bevel],
        [x, z - bevel],
        [x - bevel, z],
        [-x + bevel, z],
        [-x, z - bevel],
        [-x, -z + bevel],
      ];
      const zero = t([0, 0, 0]);
      const normal = (n) => t(n).map((v, i) => v - zero[i]);
      this.face(
        ring.map(([a, b]) => t([a, b, y])),
        'wood',
        true,
        normal([0, 0, 1]),
      );
      this.face(
        ring.map(([a, b]) => t([a, b, -y])),
        'wood-dark',
        true,
        normal([0, 0, -1]),
      );
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length],
          n = normal([b[1] - a[1], a[0] - b[0], 0]);
        const tone =
          i % 2 ? 'wood' : i === 0 || i === 4 ? 'wood-side' : 'wood-dark';
        this.face(
          [t([...a, -y]), t([...b, -y]), t([...b, y]), t([...a, y])],
          tone,
          true,
          n,
        );
      });
      // Sparse grain on the broad faces gives each solid part a wood surface.
      for (let zline = -z + 12; zline < z - 8; zline += 16) {
        const points = [];
        for (let px = -x + 7; px < x - 6; px += 8)
          points.push(
            t([px, zline + Math.sin(px / 33 + zline) * 0.6, y + 0.1]),
          );
        this.faces.push({
          points,
          color: 'grain',
          stroke: true,
          weight: 0.5,
          normal: normal([0, 0, 1]),
          kind: this.partKind,
          partIndex: this.partIndex,
        });
      }
      if (this.amount < 0.2) {
        const footprint = ring.map(([a, b]) => t([a, b, -y]));
        this.shadows.push(footprint.map((p) => [p[0] + 6, p[1] + 6, 0]));
      }
    }
    cylinder(t, radius, length, slot = null, threaded = false) {
      const ring = (h, r = radius) =>
        Array.from({ length: 32 }, (_, i) =>
          t([
            Math.cos((i * Math.PI) / 16) * r,
            Math.sin((i * Math.PI) / 16) * r,
            h,
          ]),
        );
      const bottom = ring(-length / 2),
        top = ring(length / 2),
        zero = t([0, 0, 0]);
      const normal = (n) => t(n).map((v, i) => v - zero[i]);
      for (let i = 0; i < 32; i++)
        this.face(
          [bottom[i], bottom[(i + 1) % 32], top[(i + 1) % 32], top[i]],
          i < 8 ? 'metal-light' : i < 20 ? 'metal' : 'metal-dark',
          false,
          normal([
            Math.cos(((i + 0.5) * Math.PI) / 16),
            Math.sin(((i + 0.5) * Math.PI) / 16),
            0,
          ]),
        );
      this.face(top, 'metal-light', true, normal([0, 0, 1]));
      this.face(bottom, 'metal-dark', true, normal([0, 0, -1]));
      if (threaded)
        for (let h = -length / 2 + 3; h < length / 2 - 3; h += threadPitch) {
          const points = ring(h);
          for (let j = 0; j < 32; j++)
            this.faces.push({
              points: [points[j], points[(j + 1) % 32]],
              color: 'metal-dark',
              stroke: true,
              weight: 0.7,
              normal: normal([
                Math.cos(((j + 0.5) * Math.PI) / 16),
                Math.sin(((j + 0.5) * Math.PI) / 16),
                0,
              ]),
              kind: this.partKind,
              partIndex: this.partIndex,
            });
        }
      if (slot !== null) {
        const a = [
          Math.cos(slot) * radius * 0.7,
          Math.sin(slot) * radius * 0.7,
          length / 2 + 0.15,
        ];
        const b = [-a[0], -a[1], a[2]];
        this.faces.push({
          points: [t(a), t(b)],
          color: 'ink',
          stroke: true,
          weight: 3,
          kind: this.partKind,
          partIndex: this.partIndex,
        });
      }
    }
    screwdriver(t) {
      // Flat blade, steel shaft, and a blue handle with visible rotating grips.
      const zero = t([0, 0, 0]),
        normal = (n) => t(n).map((v, i) => v - zero[i]);
      const blade = [
        [-5, -1, 0],
        [5, -1, 0],
        [5, 1, 0],
        [-5, 1, 0],
        [-3, -1, 10],
        [3, -1, 10],
        [3, 1, 10],
        [-3, 1, 10],
      ];
      for (const [indices, n] of [
        [
          [0, 3, 2, 1],
          [0, 0, -1],
        ],
        [
          [4, 5, 6, 7],
          [0, 0, 1],
        ],
        [
          [0, 1, 5, 4],
          [0, -1, 0],
        ],
        [
          [1, 2, 6, 5],
          [1, 0, 0.2],
        ],
        [
          [2, 3, 7, 6],
          [0, 1, 0],
        ],
        [
          [3, 0, 4, 7],
          [-1, 0, 0.2],
        ],
      ]) {
        this.face(
          indices.map((i) => t(blade[i])),
          'metal-light',
          true,
          normal(n),
        );
      }
      this.cylinder((p) => t(add(p, [0, 0, 42])), 2.5, 64);
      this.cylinder((p) => t(add(p, [0, 0, 76])), 8, 4);
      const start = this.faces.length;
      this.cylinder((p) => t(add(p, [0, 0, 103])), 11, 50);
      for (const face of this.faces.slice(start)) face.color = 'accent';
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4,
          n = [Math.cos(angle), Math.sin(angle), 0];
        this.faces.push({
          points: [
            t([n[0] * 11.1, n[1] * 11.1, 85]),
            t([n[0] * 11.1, n[1] * 11.1, 121]),
          ],
          color: 'ink',
          stroke: true,
          weight: 1.5,
          normal: normal(n),
          kind: this.partKind,
          partIndex: this.partIndex,
        });
      }
    }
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
    }
    disk(t, r, color, normal = null) {
      this.face(
        Array.from({ length: 32 }, (_, i) =>
          t([
            Math.cos((i * Math.PI) / 16) * r,
            Math.sin((i * Math.PI) / 16) * r,
            0,
          ]),
        ),
        color,
        false,
        normal,
      );
      this.faces.at(-1).decal = true;
    }
    camBarrel(t, bottom, top, mouth) {
      if (bottom >= top - 0.0001) return;
      const zero = t([0, 0, 0]),
        normal = (n) => t(n).map((v, i) => v - zero[i]);
      const point = (angle, r, z) =>
        t([Math.cos(angle) * r, Math.sin(angle) * r, z]);
      const lip = top - 4,
        opening = 0.85;
      // A hollow C-shaped barrel receives the connector through its side.
      // Keep a solid slotted lid, with real inner walls visible in the opening.
      for (let i = 0; i < 32; i++) {
        const a = mouth + opening + (i * (Math.PI * 2 - 2 * opening)) / 32,
          b = mouth + opening + ((i + 1) * (Math.PI * 2 - 2 * opening)) / 32,
          m = (a + b) / 2;
        this.face(
          [
            point(a, 18, bottom),
            point(b, 18, bottom),
            point(b, 18, top),
            point(a, 18, top),
          ],
          'metal',
          false,
          normal([Math.cos(m), Math.sin(m), 0]),
        );
        if (bottom < lip) {
          this.face(
            [
              point(a, 13, bottom),
              point(a, 13, lip),
              point(b, 13, lip),
              point(b, 13, bottom),
            ],
            'metal-dark',
            false,
            normal([-Math.cos(m), -Math.sin(m), 0]),
          );
          this.faces.at(-1).pocket = true;
        }
        this.face(
          [
            point(a, 13, bottom),
            point(b, 13, bottom),
            point(b, 18, bottom),
            point(a, 18, bottom),
          ],
          'metal-dark',
          false,
          normal([0, 0, -1]),
        );
      }
      for (let i = 0; i < 10; i++) {
        const a = mouth - opening + (i * 2 * opening) / 10,
          b = mouth - opening + ((i + 1) * 2 * opening) / 10,
          m = (a + b) / 2;
        this.face(
          [
            point(a, 18, Math.max(bottom, lip)),
            point(b, 18, Math.max(bottom, lip)),
            point(b, 18, top),
            point(a, 18, top),
          ],
          'metal-light',
          false,
          normal([Math.cos(m), Math.sin(m), 0]),
        );
      }
      if (bottom < lip)
        for (const [angle, side] of [
          [mouth - opening, 1],
          [mouth + opening, -1],
        ]) {
          this.face(
            [
              point(angle, 13, bottom),
              point(angle, 18, bottom),
              point(angle, 18, lip),
              point(angle, 13, lip),
            ],
            'metal-dark',
            false,
            normal([-Math.sin(angle) * side, Math.cos(angle) * side, 0]),
          );
        }
    }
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
    }
    checkboxControl(...args) {
      const before = this.faces.length;
      this.control(...args);
      if (this.faces.length > before) this.faces.at(-1).controlOnly = true;
    }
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
    }
    build() {
      this.faces = [];
      this.shadows = [];
      this.camInsertion = [];
      this.camFacing = [];
      const a = this.amount,
        flip = smooth(a / phase.flipped),
        finish = smooth((a - phase.camsTightened) / span.cameraTurn);
      this.elevation = 0.52;
      this.verticalScale = Math.sqrt(2 * (0.86 ** 2 - this.elevation ** 2));
      // Assemble on the tabletop's upper surface, with its underside facing up.
      // The final operation turns the complete rigid table over as one object.
      const turn = finish * Math.PI,
        c = Math.cos(turn),
        sn = Math.sin(turn);
      const pivot = legHalf + 10;
      const clearance = Math.max(
        0,
        230 * Math.abs(sn) + pivot * Math.abs(c) - pivot,
      );
      const world = (p) => [
        assemblyOrigin[0] +
          (p[0] - assemblyOrigin[0]) * c +
          (p[2] - pivot) * sn,
        p[1],
        pivot -
          (p[0] - assemblyOrigin[0]) * sn +
          (p[2] - pivot) * c +
          clearance,
      ];
      const wrap = (t) => (p) => world(t(p));
      const visible = (t, n) => {
        const o = t([0, 0, 0]);
        return this.raw(t(n).map((v, i) => v - o[i]))[2] > 0;
      };
      this.partKind = 'tabletop';
      this.partIndex = 0;
      // Flip over the original floor position; bring the fittings and legs here.
      // Lift by the board's rotated half-height so its edges clear the floor.
      const topCenter = add(assemblyOrigin, [
        0,
        0,
        230 * Math.sin(flip * Math.PI) +
          10 * Math.abs(Math.cos(flip * Math.PI)),
      ]);
      // Start square to the assembly axes so both sides have matching slopes.
      const tt = wrap(transform(topCenter, 0, Math.PI * flip));
      this.cube(tt, 460, 340, 20);
      const topSide = visible(tt, [0, 0, 1]) ? 1 : -1;
      // Let the printed label rotate with its face during the initial flip.
      // Reorienting it whenever its screen X axis changes sign causes a sudden
      // half-turn while the broad face is still fully visible.
      const labelReference =
        a > 0 && a < phase.flipped
          ? transform(topCenter, 0, topSide > 0 ? 0 : Math.PI)
          : tt;
      const topOrigin = labelReference([0, 0, 0]),
        topRight = labelReference([1, 0, 0]),
        readDirection =
          this.raw(topRight.map((v, i) => v - topOrigin[i]))[0] >= 0 ? 1 : -1;
      // Keep the same native label alive as the board passes edge-on. The
      // usual small-face cutoff briefly removes it and invalidates hit geometry.
      const labelScale = topSide < 0 ? 1.25 : 1.7;
      const labelWidth = 64 * labelScale,
        labelHeight = 56 * labelScale;
      this.control(
        this.labels[0],
        tt,
        [
          (-readDirection * labelWidth) / 2,
          (-readDirection * topSide * labelHeight) / 2,
          topSide * 10.2,
        ],
        [readDirection, 0, 0],
        [0, readDirection * topSide, 0],
        labelWidth,
        labelHeight,
        true,
        [0, 0, topSide * 10.2],
        0,
      );
      // Four sockets remain visible on the underside while the bolts approach.
      if (flip > 0.5 && visible(tt, [0, 0, -1]))
        for (const [x, y] of corners)
          this.disk((p) => tt([x + p[0], y + p[1], -10.12]), 7, 'hole');
      this.topInFront = visible(tt, [0, 0, 1]);
      for (let i = 0; i < 4; i++) {
        const [cx, cz] = corners[i],
          sign = cz < 0 ? 1 : -1;
        // One tool fits the four bolts in sequence: lift, align, insert, drive.
        const boltT = clamp((a - phase.flipped - i * span.screw) / span.screw),
          approach = smooth((boltT - 0.12) / 0.2);
        const insert = smooth((boltT - 0.32) / 0.12),
          screw = smooth((boltT - 0.54) / 0.32);
        // Each next slot matches the driver's previous ending angle, so the
        // driver can travel between screws without spinning in the air.
        const screwAngle =
          ((i + screw) * Math.PI * 2 * (boltInsertion - 1)) / threadPitch;
        const legStart = timing.legStart(i, this.sequential);
        const legT = clamp((a - legStart) / span.leg),
          lift = motionEase(legT / 0.28),
          turnLeg = motionEase((legT - 0.16) / 0.3);
        const travel = motionEase((legT - 0.38) / 0.38),
          lower = motionEase((legT - 0.7) / 0.22),
          seat = motionEase((legT - 0.92) / 0.08);
        const cams = clamp(
          (a - phase.screwsFitted - i * span.camStagger) / span.camInsertion,
        );
        // Far corners go first, leaving a clear approach for each near leg.
        // Blend lifting/turning and travel/lowering without a high fly-over.
        const legStartPoint = floorPoint(380, legRow(i), legSide),
          legTarget = add(assemblyOrigin, [-cx, cz, legHalf + 100]);
        let legCenter = mix(legStartPoint, legTarget, travel);
        if (i >= 2) {
          // Reach the second pair around the outside of the attached first
          // pair. A continuous curve keeps the lower layout collision-free.
          const outsideX = Math.max(legStartPoint[0], assemblyOrigin[0] + 350);
          const first = [outsideX, legStartPoint[1], 0],
            second = add(assemblyOrigin, [350, cz + 240, 0]),
            t = travel,
            u = 1 - t;
          legCenter = legStartPoint.map(
            (v, k) =>
              u * u * u * v +
              3 * u * u * t * first[k] +
              3 * u * t * t * second[k] +
              t * t * t * legTarget[k],
          );
        }
        legCenter[2] =
          legSide + (300 - legSide) * lift - 60 * lower - 20 * seat;
        const lt = wrap(
          transform(
            legCenter,
            (-Math.PI / 5 + (sign < 0 ? Math.PI : 0)) * (1 - turnLeg),
            Math.PI / 2 + (Math.PI / 2) * turnLeg,
          ),
        );
        this.partKind = 'leg';
        this.partIndex = 5 + i;
        this.cube(lt, legSide * 2, legSide * 2, legHalf * 2);
        // The axial bore receives the bolt; the transverse bore receives the cam.
        if (seat < 0.999 && visible(lt, [0, 0, 1]))
          this.disk((p) => lt([p[0], p[1], legHalf + 0.15]), 13, 'hole');
        const side = visible(lt, [0, 1, 0]) ? 1 : -1;
        const legOrigin = lt([0, 0, 0]),
          legAlong = lt([0, 0, 1]),
          legDirection =
            this.raw(legAlong.map((v, j) => v - legOrigin[j]))[0] < -0.01
              ? -1
              : 1;
        this.control(
          this.labels[5 + i],
          lt,
          [
            -legDirection * side * 28,
            side * (legSide + 0.2),
            legDirection > 0 ? -195 : 35,
          ],
          [0, 0, legDirection],
          [side * legDirection, 0, 0],
          230,
          56,
          true,
          [0, side * (legSide + 0.2), 0],
        );
        const bore = (p) =>
          lt([p[0], sign * (legSide + 0.15), boreHeight + p[1]]);
        if (visible(lt, [0, sign, 0]) && cams < 0.999)
          this.disk(bore, 18.5, 'hole');
        // Seat the tip 1 mm inside its socket before the screwdriver turns it.
        // Clip only the shaft inside wood: the exposed segment shortens continuously.
        const bc = mix(
          floorPoint(-450 + i * 120, -300, 70),
          add(assemblyOrigin, [-cx, cz, 70]),
          approach,
        );
        bc[2] =
          31 +
          39 * smooth(boltT / 0.12) -
          20 * insert -
          (boltInsertion - 1) * screw;
        const bottom = bc[2] - 31,
          top = bc[2] + 31;
        const exposedBottom = boltT >= 0.32 ? Math.max(20, bottom) : bottom;
        const exposedTop =
          travel >= 0.999 ? Math.min(top, legCenter[2] - legHalf) : top;
        this.partKind = 'bolt';
        this.partIndex = 1 + i;
        if (exposedTop > exposedBottom + 0.001) {
          // End the shaft beneath the head. Coplanar shaft/head caps swap paint
          // order as rotation changes floating-point depth, making the top flicker.
          const shaftTop = Math.min(exposedTop, top - 4);
          if (shaftTop > exposedBottom + 0.001) {
            const exposed = wrap(
              transform(
                [bc[0], bc[1], (exposedBottom + shaftTop) / 2],
                screwAngle,
              ),
            );
            this.cylinder(exposed, 6, shaftTop - exposedBottom, null, true);
          }
          // Rotating slot and head give the thread rotation a visible reference.
          if (exposedTop >= top - 0.01)
            this.cylinder(
              wrap(transform([bc[0], bc[1], top - 2], screwAngle)),
              12,
              4,
              0,
            );
        }
        const driving = boltT > 0.32 && boltT < 1;
        if (driving && exposedTop >= top - 0.01)
          this.checkboxControl(
            this.labels[1 + i],
            wrap(transform([bc[0], bc[1], top + 0.3], screwAngle)),
            [-8, -8, 0],
            [1, 0, 0],
            [0, 1, 0],
            16,
            16,
          );
        if (!driving && exposedTop >= top - 0.01) {
          // A camera-facing caption sits below the whole screw, leaving its
          // head and slot clear and keeping the text upright during orbiting.
          const anchor = wrap(transform(bc))([0, 0, -31]);
          this.partCaption(this.labels[1 + i], anchor);
        }
        // Let the first screw reach its socket before introducing the driver.
        if (
          a >= phase.flipped + i * span.screw &&
          a < phase.flipped + (i + 1) * span.screw &&
          (i > 0 || insert === 1)
        ) {
          const [previousX, previousY] = corners[Math.max(0, i - 1)];
          const toolCenter = mix(
            add(assemblyOrigin, [-previousX, previousY, 151]),
            add(assemblyOrigin, [-cx, cz, 151]),
            smooth(boltT / 0.32),
          );
          const engage = smooth((boltT - 0.44) / 0.1),
            withdraw = smooth((boltT - 0.9) / 0.1);
          toolCenter[2] = 151 + (top + 0.15 - 151) * engage * (1 - withdraw);
          const toolAngle = screwAngle;
          this.partKind = 'screwdriver';
          this.partIndex = 13;
          const start = this.faces.length;
          const toolTransform = wrap(transform(toolCenter, toolAngle));
          this.screwdriver(toolTransform);
          const opacity = (i === 0 ? engage : 1) * (i === 3 ? 1 - withdraw : 1);
          this.screwdriverCheckbox(toolTransform, opacity);
          for (const face of this.faces.slice(start)) face.opacity = opacity;
        }
        const camDepth = 38,
          front = camDepth / 2;
        const target = lt([0, sign * (legSide - front), boreHeight]),
          approachCam = lt([0, sign * (legSide + front + 16), boreHeight]);
        const floorCam = floorPoint(-450 + i * 120, -80, 18);
        // Pre-fit cams into the loose legs, then carry them rigidly with the legs.
        // Approach each side bore from outside before sliding axially into it.
        // Travel beside the loose legs at bore height, then approach the side
        // opening. A low side route clears the other legs without flying over them.
        const lane = floorPoint(80, -80, 40),
          beside = floorPoint(80, legRow(i) + 40, 40);
        let cc;
        if (cams < 0.2) cc = mix(floorCam, lane, smooth(cams / 0.2));
        else if (cams < 0.45)
          cc = mix(lane, beside, smooth((cams - 0.2) / 0.25));
        else if (cams < 0.8)
          cc = mix(beside, approachCam, smooth((cams - 0.45) / 0.35));
        else cc = mix(approachCam, target, smooth((cams - 0.8) / 0.2));
        const legZero = lt([0, 0, 0]),
          tilt = (Math.PI / 2) * (1 - smooth(cams / 0.55));
        const ct = (p) => {
          const v = p[1] * Math.cos(tilt) - p[2] * Math.sin(tilt),
            w = p[1] * Math.sin(tilt) + p[2] * Math.cos(tilt);
          return add(
            cc,
            lt([p[0], sign * w, -sign * v]).map(
              (value, j) => value - legZero[j],
            ),
          );
        };
        this.partKind = 'cam';
        this.partIndex = 9 + i;
        this.camInsertion[i] = cams >= 0.8;
        const zero = ct([0, 0, 0]),
          normal = ct([0, 0, 1]).map((v, j) => v - zero[j]);
        this.camFacing[i] = this.raw(normal)[2] > 0;
        // Clip the portion enclosed by the bore, keeping the outer slotted face.
        // No opacity or final-frame geometry swap is involved in insertion.
        const insertion = smooth((cams - 0.8) / 0.2);
        const barrelBottom = Math.max(
          -front,
          front - (1 - insertion) * (camDepth + 16),
        );
        const mouth =
          -Math.PI +
          ((sign * Math.PI) / 2) * smooth(cams / 0.55) +
          this.camTurns[i] * Math.PI;
        this.camBarrel(ct, barrelBottom, front, mouth);
        const faceTransform = (p) =>
          ct([p[0], p[1], front + 0.15 + (p[2] || 0)]);
        this.face(
          Array.from({ length: 32 }, (_, j) =>
            faceTransform([
              Math.cos((j * Math.PI) / 16) * 18,
              Math.sin((j * Math.PI) / 16) * 18,
              0,
            ]),
          ),
          'metal-light',
          true,
          normal,
        );
        this.faces.at(-1).decal = true;
        const slot = mouth + Math.PI / 2;
        this.faces.push({
          points: [
            faceTransform([Math.cos(slot) * 12, Math.sin(slot) * 12, 0.2]),
            faceTransform([-Math.cos(slot) * 12, -Math.sin(slot) * 12, 0.2]),
          ],
          color:
            this.camTurns[i] > 0 && this.camTurns[i] < 1 ? 'accent' : 'ink',
          stroke: true,
          weight: 2.8,
          normal,
          kind: 'cam',
          partIndex: 9 + i,
        });
        if (cams < 0.8) this.partCaption(this.labels[9 + i], zero);
        if (
          a >= phase.groupedLegsFitted &&
          this.camButtons[i] &&
          !this.camButtons[i].disabled
        )
          this.control(
            this.camButtons[i],
            ct,
            [-21, -21, front + 0.3],
            [1, 0, 0],
            [0, 1, 0],
            42,
            42,
            true,
            [0, 0, front + 0.3],
          );
        else if (cams >= 0.8)
          this.checkboxControl(
            this.labels[9 + i],
            ct,
            [-16, -16, front + 0.3],
            [1, 0, 0],
            [0, 1, 0],
            32,
            32,
            true,
            [0, 0, front + 0.3],
          );
        if (
          this.camTool?.index === i &&
          legT >= 1 - 1e-8 &&
          a <= phase.camsTightened
        ) {
          const progress = this.camTool.progress;
          const engage = smooth(progress / camPass.engage),
            withdraw = smooth((progress - camPass.withdraw) / camPass.engage);
          const offset = 45 * (1 - engage + withdraw),
            c = Math.cos(slot),
            s = Math.sin(slot);
          this.partKind = 'screwdriver';
          this.partIndex = 13;
          const start = this.faces.length;
          const toolTransform = (p) =>
            ct([
              p[0] * c - p[1] * s,
              p[0] * s + p[1] * c,
              front + 0.35 + offset + p[2],
            ]);
          this.screwdriver(toolTransform);
          this.screwdriverCheckbox(toolTransform, engage * (1 - withdraw));
          for (const face of this.faces.slice(start)) {
            face.opacity = engage * (1 - withdraw);
            face.camOwner = i;
          }
        }
      }
      // The resting pose belongs only to inventory. After the tabletop screws,
      // leave the tool hidden until a cam actually needs tightening.
      if (a < phase.flipped) {
        this.partKind = 'screwdriver';
        this.partIndex = 13;
        const rest = transform(toolRestCenter, -Math.PI / 5, Math.PI / 2);
        const start = this.faces.length;
        this.screwdriver(rest);
        const opacity = 1 - smooth((a - 0.16) / 0.02);
        for (const face of this.faces.slice(start)) face.opacity = opacity;
        const side = visible(rest, [0, 1, 0]) ? 1 : -1;
        this.control(
          this.labels[13],
          rest,
          [-side * 9, side * 11.2, 82],
          [0, 0, 1],
          [side, 0, 0],
          42,
          18,
          true,
          [0, side * 11.2, 103],
        );
        if (this.faces.at(-1)?.el === this.labels[13])
          this.faces.at(-1).opacity = opacity;
      }
    }
    getFramingEnvelope() {
      if (framingEnvelopes.has(this.sequential))
        return framingEnvelopes.get(this.sequential);
      // Sample the same rigid transforms with cheap bounding solids once.
      // No DOM, drawable snapshots, picking, or paint callbacks are involved.
      const probe = Object.assign(Object.create(TableScene.prototype), {
        labels: [],
        camButtons: [],
        showLabels: false,
        camTurns: [0, 0, 0, 0],
        camTool: null,
        yaw: 0,
        sequential: this.sequential,
      });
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
    }
    drawPartOutline(part, color, width = 2, gap = 2) {
      const view = [
        this.sequential,
        this.amount,
        this.yaw,
        this.scale,
        this.ox,
        this.oy,
        this.dpr,
        ...this.camTurns,
        this.camTool?.index,
        this.camTool?.progress,
      ].join(',');
      if (this.outlineView !== view) {
        this.outlineView = view;
        this.outlineCache = new Map();
      }
      const key = `${part}:${color}:${width}:${gap}`,
        cached = this.outlineCache.get(key);
      if (cached) {
        this.ctx.drawImage(cached.image, ...cached.bounds);
        return;
      }
      const polygons = this.faces
        .filter((f) => f.partIndex === part && !f.el && !f.stroke)
        .map((f) => f.points.map((p) => this.project(p)));
      const points = polygons.flat();
      if (points.length < 3) return;
      const padding = gap + width + 2,
        left = Math.floor(Math.min(...points.map((p) => p[0])) - padding),
        top = Math.floor(Math.min(...points.map((p) => p[1])) - padding);
      const w = Math.ceil(
          (Math.max(...points.map((p) => p[0])) + padding - left) * this.dpr,
        ),
        h = Math.ceil(
          (Math.max(...points.map((p) => p[1])) + padding - top) * this.dpr,
        );
      this.outlineMask ??= document.createElement('canvas');
      this.outlineRing = document.createElement('canvas');
      for (const canvas of [this.outlineMask, this.outlineRing]) {
        canvas.width = w;
        canvas.height = h;
      }
      const mask = this.outlineMask.getContext('2d'),
        ring = this.outlineRing.getContext('2d');
      mask.setTransform(
        this.dpr,
        0,
        0,
        this.dpr,
        -left * this.dpr,
        -top * this.dpr,
      );
      mask.fillStyle = '#fff';
      for (const polygon of polygons) {
        mask.beginPath();
        polygon.forEach((p, i) => (i ? mask.lineTo(...p) : mask.moveTo(...p)));
        mask.closePath();
        mask.fill();
      }
      // Checked, focus, and hover share the same silhouette, gap, and width.
      // Interaction changes only its color, at every zoom/DPR.
      const expand = (radius) => {
        ring.drawImage(this.outlineMask, 0, 0);
        for (let i = 0; i < 16; i++) {
          const angle = (i * Math.PI) / 8;
          ring.drawImage(
            this.outlineMask,
            Math.cos(angle) * radius * this.dpr,
            Math.sin(angle) * radius * this.dpr,
          );
        }
      };
      expand(gap + width);
      ring.globalCompositeOperation = 'destination-out';
      expand(gap);
      ring.globalCompositeOperation = 'source-in';
      ring.fillStyle =
        color === 'success' ? this.colors['found-outline'] : this.colors[color];
      ring.fillRect(0, 0, w, h);
      const bounds = [left, top, w / this.dpr, h / this.dpr];
      this.outlineCache.set(key, { image: this.outlineRing, bounds });
      this.ctx.drawImage(this.outlineRing, ...bounds);
    }
    drawPieceFocus() {
      if (
        this.focusedPart === null ||
        this.focusedElement?.disabled ||
        this.focusedElement?.matches?.(':focus-visible') === false
      )
        return;
      this.drawPartOutline(this.focusedPart, 'focus', 2.5);
    }
    drawPieceHover() {
      if (!this.hoveredPoint) return;
      // Re-pick under a stationary pointer while parts move or the view rotates.
      const rect = this.canvas.getBoundingClientRect();
      this.hoveredPart =
        this.pick({
          clientX: this.hoveredPoint[0] + rect.left,
          clientY: this.hoveredPoint[1] + rect.top,
        })?.partIndex ?? null;
      const control = this.partControl(this.hoveredPart);
      if (!control || control.disabled) return;
      if (
        this.hoveredPart === this.focusedPart &&
        this.focusedElement?.matches?.(':focus-visible') !== false
      )
        return;
      this.drawPartOutline(this.hoveredPart, 'accent', 2.5);
    }
    drawMagnifier() {
      this.magnifier = null;
      if (!this.magnifierEnabled || this.magnifierDismissed) {
        this.lensState = null;
        return;
      }
      // Mouse clicks leave controls focused, but must not pull the lens away
      // from the pointer. Only keyboard-visible focus provides a fallback.
      const focused =
        this.focusedElement?.matches?.(':focus-visible') === false
          ? null
          : this.focusedPart;
      const part = this.hoveredPart ?? focused;
      const points =
        part !== null
          ? this.faces
              .filter(
                (f) =>
                  f.partIndex === part &&
                  !f.el &&
                  !f.stroke &&
                  (f.opacity ?? 1) > 0.01,
              )
              .flatMap((f) => f.points.map((p) => this.project(p)))
          : [];
      const now = performance.now(),
        elapsed = Math.min(64, Math.max(16, now - (this.lensTime ?? now)));
      this.lensTime = now;
      const active = Boolean(this.hoveredPoint) || points.length > 0;
      if (active) {
        const left = Math.min(...points.map((p) => p[0])),
          right = Math.max(...points.map((p) => p[0]));
        const top = Math.min(...points.map((p) => p[1])),
          bottom = Math.max(...points.map((p) => p[1]));
        this.lensState = {
          part,
          center: this.hoveredPoint ?? [(left + right) / 2, (top + bottom) / 2],
          amount: this.lensState?.amount ?? 0,
        };
      }
      if (!this.lensState) return;
      this.lensState.amount = matchMedia('(prefers-reduced-motion: reduce)')
        .matches
        ? active
          ? 1
          : 0
        : clamp(this.lensState.amount + ((active ? 1 : -1) * elapsed) / 120);
      if (!this.lensState.amount) {
        this.lensState = null;
        return;
      }
      const opacity = smooth(this.lensState.amount),
        source = this.lensState.center;
      const radius = Math.min(117, this.width * 0.3, this.height / 2),
        diameter = radius * 2;
      if (radius < 24) return;
      const zoom = 1 + 2 * opacity;
      const center = source;
      const sourceSize = diameter / zoom,
        ctx = this.ctx;
      // Copy pixels once: the lens must not redraw native HTML controls and
      // accidentally move their single browser-managed hit region.
      this.lensCanvas ??= document.createElement('canvas');
      if (this.lensCanvas.width !== this.canvas.width)
        this.lensCanvas.width = this.canvas.width;
      if (this.lensCanvas.height !== this.canvas.height)
        this.lensCanvas.height = this.canvas.height;
      const copy = this.lensCanvas.getContext('2d');
      copy.clearRect(0, 0, this.lensCanvas.width, this.lensCanvas.height);
      copy.drawImage(this.canvas, 0, 0);
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.arc(...center, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = this.colors.white;
      ctx.fillRect(center[0] - radius, center[1] - radius, diameter, diameter);
      ctx.drawImage(
        this.lensCanvas,
        (source[0] - sourceSize / 2) * this.dpr,
        (source[1] - sourceSize / 2) * this.dpr,
        sourceSize * this.dpr,
        sourceSize * this.dpr,
        center[0] - radius,
        center[1] - radius,
        diameter,
        diameter,
      );
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.arc(...center, radius, 0, Math.PI * 2);
      ctx.strokeStyle = this.colors.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      this.magnifier = { part: this.lensState.part, center, radius, zoom };
      if (this.lensState.amount !== (active ? 1 : 0)) this.queueHoverDraw();
    }
    draw() {
      if (!this.width || !this.height) return;
      if (!this.faces) this.build();
      this.faces = this.faces.filter(
        (f) => !f.normal || this.raw(f.normal)[2] > 0.001,
      );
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
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);
      for (const shadow of this.shadows) {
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
      const owner = (f) =>
        f.camOwner !== undefined
          ? 5 + f.camOwner
          : f.kind === 'cam' && this.camInsertion[f.partIndex - 9]
            ? f.partIndex - 4
            : f.partIndex;
      const partDepth = new Map();
      for (const f of this.faces) {
        if (!partDepth.has(owner(f))) partDepth.set(owner(f), []);
        partDepth.get(owner(f)).push(...f.points.map((p) => this.raw(p)[2]));
      }
      for (const [part, values] of partDepth)
        partDepth.set(part, (Math.min(...values) + Math.max(...values)) / 2);
      this.faces.sort((a, b) => {
        // Once raised, the solid tabletop is above every other part. Painting
        // it last prevents large-face centroid sorting exposing hidden joints.
        if (
          this.amount >= phase.flipped &&
          (a.kind === 'tabletop') !== (b.kind === 'tabletop')
        )
          return (a.kind === 'tabletop' ? 1 : -1) * (this.topInFront ? 1 : -1);
        if (owner(a) !== owner(b))
          return partDepth.get(owner(a)) - partDepth.get(owner(b));
        if ((a.camOwner !== undefined) !== (b.camOwner !== undefined)) {
          const tool = a.camOwner !== undefined ? a : b;
          return (
            (a.camOwner !== undefined ? 1 : -1) *
            (this.camFacing[tool.camOwner] ? 1 : -1)
          );
        }
        if (a.partIndex !== b.partIndex) {
          const cam = a.kind === 'cam' ? a : b;
          return (
            (a.kind === 'cam' ? 1 : -1) *
            (this.camFacing[cam.partIndex - 9] ? 1 : -1)
          );
        }
        if (Boolean(a.el) !== Boolean(b.el)) return a.el ? 1 : -1;
        if (Boolean(a.decal || a.stroke) !== Boolean(b.decal || b.stroke))
          return a.decal || a.stroke ? 1 : -1;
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
          const o = this.project(face.o),
            p = this.project(face.p),
            q = this.project(face.q);
          const matrix = [
            p[0] - o[0],
            p[1] - o[1],
            q[0] - o[0],
            q[1] - o[1],
            ...o,
          ];
          // Keep label text in its drawable snapshot at all times. Suppress
          // only the composited pixels for hidden text or working surfaces.
          // Transparent controls retain native hit geometry and keyboard access;
          // focus, hover, and checked outlines are painted independently below.
          const labelOpacity =
            face.controlOnly ||
            (!this.showLabels && this.labels.includes(face.el))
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
        // Outline with its part so nearer solid objects still occlude it.
        if (selected) this.drawPartOutline(face.partIndex, 'success', 2.5);
      }
      ctx.globalAlpha = 1;
      this.drawPieceHover();
      this.drawPieceFocus();
      this.drawMagnifier();
    }
  }
  window.TableScene = TableScene;
})();
