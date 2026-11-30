// Scene effects: methods operate on the shared TableScene instance.
(() => {
  const { clamp, smooth } = window.Flatpack.timing;
  window.Flatpack.effects = {
    bindInteractions() {
      const { canvas, labels, camButtons } = this;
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
    },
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
    },
    setMagnifier(enabled) {
      this.magnifierEnabled = enabled;
      this.magnifierDismissed = false;
      this.requestDraw();
    },
    queueHoverDraw() {
      if (this.hoverFrame !== null) return;
      this.hoverFrame = requestAnimationFrame(() => {
        this.hoverFrame = null;
        if (this.native && this.labels.length) this.canvas.requestPaint();
        else this.draw();
      });
    },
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
    },
    drawPieceFocus() {
      if (
        this.focusedPart === null ||
        this.focusedElement?.disabled ||
        this.focusedElement?.matches?.(':focus-visible') === false
      )
        return;
      this.drawPartOutline(this.focusedPart, 'focus', 2.5);
    },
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
    },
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
    },
  };
})();
