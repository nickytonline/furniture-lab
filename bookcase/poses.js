// HYLLBJÖRN assembly poses derived from progress (reversible).
(() => {
  const { clamp, smooth } = window.Flatpack.bookcaseTiming;
  const phase = window.Flatpack.bookcaseTiming.unitPhase;
  const { mix, add, transform } = window.Flatpack.math;
  const {
    width,
    depth,
    height,
    thickness,
    origin,
    boardZ,
    shelfHeights,
    sideOffset,
  } = window.Flatpack.bookcaseModel;

  window.Flatpack.bookcasePoses = {
    build() {
      this.faces = [];
      this.shadows = [];
      const a = this.amount;
      const prep = smooth(a / phase.prepared);
      const frame = smooth(
        (a - phase.prepared) / (phase.frameClosed - phase.prepared),
      );
      const backT = smooth(
        (a - phase.frameClosed) / (phase.backFitted - phase.frameClosed),
      );
      const shelfT = smooth(
        (a - phase.backFitted) / (phase.shelvesFitted - phase.backFitted),
      );
      this.elevation = 0.48;
      this.verticalScale = Math.sqrt(2 * (0.86 ** 2 - this.elevation ** 2));

      const explode = 1 - frame;
      const ox = origin[0],
        oy = origin[1];

      const placeBoard = (kind, index, center, w, d, h, labelIndex) => {
        this.partKind = kind;
        this.partIndex = index;
        const t = transform(center, 0, 0);
        this.cube(t, w, d, h);
        if (labelIndex != null && this.labels[labelIndex]) {
          this.control(
            this.labels[labelIndex],
            t,
            [-28, -14, h / 2 + 0.4],
            [1, 0, 0],
            [0, 1, 0],
            56,
            28,
          );
        }
      };

      // Side panels — slide in from left/right while framing.
      const sideGap = 120 * explode;
      placeBoard(
        'side',
        0,
        add(origin, [-sideOffset - sideGap, 0, height / 2]),
        thickness,
        depth,
        height,
        0,
      );
      placeBoard(
        'side',
        1,
        add(origin, [sideOffset + sideGap, 0, height / 2]),
        thickness,
        depth,
        height,
        1,
      );

      // Horizontal boards — rise from a front row into place.
      const boards = [
        ['plinth', 2, boardZ.plinth, width - thickness * 2, 36, 2],
        ['bottom', 3, boardZ.bottom, width - thickness * 2, depth - 8, 3],
        ['fixed', 4, boardZ.fixed, width - thickness * 2, depth - 8, 4],
        ['top', 5, boardZ.top, width - thickness * 2, depth - 8, 5],
      ];
      boards.forEach(([kind, index, z, w, d, label], i) => {
        const parked = [ox - 160 + i * 95, oy + 220, 24 + i * 8];
        const seated = [ox, oy, z];
        const center = mix(parked, seated, clamp(prep * 0.35 + frame * 0.65));
        placeBoard(kind, index, center, w, d, thickness, label);
      });

      // Back panel — slides down the rear groove after the frame closes.
      {
        const parked = [ox, oy - depth / 2 - 40, height * 0.55];
        const seated = [ox, oy - depth / 2 + 4, height / 2];
        const center = mix(parked, seated, backT);
        placeBoard(
          'back',
          6,
          center,
          width - thickness * 2 - 4,
          4,
          height - 24,
          6,
        );
      }

      // Adjustable shelves.
      shelfHeights.forEach((z, i) => {
        const parked = [ox + (i - 1.5) * 90, oy + 400, 30];
        const seated = [ox, oy, z];
        const local = clamp((shelfT - i * 0.18) / 0.35);
        const center = mix(parked, seated, smooth(local));
        placeBoard(
          'shelf',
          7 + i,
          center,
          width - thickness * 2 - 6,
          depth - 16,
          thickness,
          7 + i,
        );
      });

      // Cam screws (visual metal stubs on inner side faces once prepared).
      if (a >= phase.prepared * 0.4) {
        const show = smooth((a - phase.prepared * 0.4) / (phase.prepared * 0.6));
        for (let s = 0; s < 2; s++) {
          const x =
            (s === 0 ? -1 : 1) * (sideOffset - thickness / 2 - 2) +
            (s === 0 ? -1 : 1) * sideGap * (1 - frame);
          [boardZ.bottom, boardZ.fixed, boardZ.top].forEach((z, row) => {
            for (let n = 0; n < 2; n++) {
              const idx = s * 6 + row * 2 + n;
              this.partKind = 'camscrew';
              this.partIndex = 11 + idx;
              const y = (n === 0 ? -1 : 1) * (depth * 0.28);
              const t = transform([x, oy + y, z], 0, Math.PI / 2);
              this.cylinder(t, 3.2 * show + 0.01, 28);
              if (this.labels[11 + idx]) {
                this.control(
                  this.labels[11 + idx],
                  transform([x, oy + y, z + 18], 0, 0),
                  [-16, -8, 0],
                  [1, 0, 0],
                  [0, 1, 0],
                  32,
                  16,
                );
              }
            }
          });
        }
      }

      // Cam locks appear as boards seat.
      if (a >= phase.firstSide) {
        const show = smooth((a - phase.firstSide) / (phase.frameClosed - phase.firstSide));
        for (let i = 0; i < 12; i++) {
          this.partKind = 'cam';
          this.partIndex = 23 + i;
          const side = i < 6 ? -1 : 1;
          const row = Math.floor((i % 6) / 2);
          const n = i % 2;
          const z = [boardZ.bottom, boardZ.fixed, boardZ.top][row];
          const x = side * (sideOffset - thickness - 10) * (0.3 + 0.7 * frame);
          const y = (n === 0 ? -1 : 1) * (depth * 0.28);
          const t = transform([ox + x, oy + y, z - 2], 0, 0);
          this.cylinder(t, 7 * show + 0.01, 8);
          if (this.labels[23 + i]) {
            this.control(
              this.labels[23 + i],
              t,
              [-14, -7, 5],
              [1, 0, 0],
              [0, 1, 0],
              28,
              14,
            );
          }
        }
      }

      // Screwdriver rest.
      {
        this.partKind = 'screwdriver';
        this.partIndex = 35;
        const parked = [ox - 280, oy - 200, 12];
        const hidden = [ox - 280, oy - 200, -40];
        const center = mix(parked, hidden, clamp((a - phase.shelvesFitted) / 0.04));
        const t = transform(center, 0.4, 0.2);
        this.cylinder(t, 4, 90);
        if (this.labels[35]) {
          this.control(
            this.labels[35],
            t,
            [-20, -8, 50],
            [1, 0, 0],
            [0, 1, 0],
            40,
            16,
          );
        }
      }
    },
  };
})();
