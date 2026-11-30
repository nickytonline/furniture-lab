/* Scene lifecycle, public state updates, and depth-ordered painting. */
(() => {
  const { clamp, unitPhase: phase } = window.Flatpack.timing;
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
      this.bindInteractions();
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas);
      this.resize();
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
    requestDraw() {
      this.build();
      this.prepareControls();
      if (this.native && this.labels.length) this.canvas.requestPaint();
      else this.draw();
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
        // Outline with its part so nearer solid objects still occlude it.
        if (selected) this.drawPartOutline(face.partIndex, 'success', 2.5);
      }
      ctx.globalAlpha = 1;
      this.drawPieceHover();
      this.drawPieceFocus();
      this.drawMagnifier();
    }
  }
  // Explicit method groups keep one scene state and a stable public API.
  const { geometry, poses, camera, controls, effects } = window.Flatpack;
  Object.assign(
    TableScene.prototype,
    geometry,
    poses,
    camera,
    controls,
    effects,
  );
  window.Flatpack.TableScene = TableScene;
  window.TableScene = TableScene;
})();
