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
      // Keep prep and frame sequential so mid-scrub is not a collapsed pile.
      const prep = smooth(a / phase.prepared);
      const frame = smooth(
        clamp((a - phase.prepared) / (phase.frameClosed - phase.prepared)),
      );
      const backT = smooth(
        clamp((a - phase.frameClosed) / (phase.backFitted - phase.frameClosed)),
      );
      const shelfT = smooth(
        clamp((a - phase.backFitted) / (phase.shelvesFitted - phase.backFitted)),
      );
      this.elevation = 0.5;
      this.verticalScale = Math.sqrt(2 * (0.86 ** 2 - this.elevation ** 2));

      const ox = origin[0],
        oy = origin[1];
      // Wide explode while inventory/prep; only close during frame stage.
      const explode = 1 - frame;

      const placeBoard = (kind, index, center, w, d, h, labelIndex, yaw = 0) => {
        this.partKind = kind;
        this.partIndex = index;
        const t = transform(center, yaw, 0);
        this.cube(t, w, d, h);
        if (labelIndex != null && this.labels[labelIndex]) {
          this.control(
            this.labels[labelIndex],
            t,
            [-28, -14, h / 2 + 0.5],
            [1, 0, 0],
            [0, 1, 0],
            56,
            28,
          );
        }
      };

      const placeCylinder = (
        kind,
        index,
        center,
        radius,
        length,
        labelIndex,
        yaw = 0,
        pitch = 0,
      ) => {
        this.partKind = kind;
        this.partIndex = index;
        const t = transform(center, yaw, pitch);
        this.cylinder(t, radius, length);
        if (labelIndex != null && this.labels[labelIndex]) {
          this.control(
            this.labels[labelIndex],
            t,
            [-18, -9, length / 2 + 2],
            [1, 0, 0],
            [0, 1, 0],
            36,
            18,
          );
        }
      };

      // Side panels: clearly left / right of the assembly footprint.
      const sideGap = 280 * explode;
      placeBoard(
        'side',
        0,
        add(origin, [-sideOffset - sideGap, -40 * explode, height / 2]),
        thickness,
        depth,
        height,
        0,
      );
      placeBoard(
        'side',
        1,
        add(origin, [sideOffset + sideGap, -40 * explode, height / 2]),
        thickness,
        depth,
        height,
        1,
      );

      // Structural boards: front row while exploded, then seat into the frame.
      const boards = [
        ['plinth', 2, boardZ.plinth, width - thickness * 2, 36, 2],
        ['bottom', 3, boardZ.bottom, width - thickness * 2, depth - 8, 3],
        ['fixed', 4, boardZ.fixed, width - thickness * 2, depth - 8, 4],
        ['top', 5, boardZ.top, width - thickness * 2, depth - 8, 5],
      ];
      boards.forEach(([kind, index, z, w, d, label], i) => {
        const parked = [ox - 270 + i * 170, oy + 380, 18];
        const seated = [ox, oy, z];
        // Prep only nudges; seating happens in the frame stage.
        const t = clamp(frame);
        const center = mix(parked, seated, t);
        placeBoard(kind, index, center, w, d, thickness, label);
      });

      // Back panel: parked to the rear-left, then slides into the groove.
      {
        const parked = [ox - 420, oy - 220, height * 0.45];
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

      // Shelves: right-hand row until the shelf stage.
      shelfHeights.forEach((z, i) => {
        const parked = [ox + 360, oy + 120 + i * 95, 22];
        const seated = [ox, oy, z];
        const local = clamp((shelfT - i * 0.12) / 0.4);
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

      // Hardware tray (always visible until late assembly): cam screws + cams.
      const hardwareLift = 1 - clamp((a - phase.frameClosed) / 0.15);
      for (let i = 0; i < 12; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const parked = [
          ox - 200 + col * 48,
          oy - 360 - row * 55,
          14 + row * 2,
        ];
        const side = i < 6 ? -1 : 1;
        const local = i % 6;
        const zRow = Math.floor(local / 2);
        const n = local % 2;
        const z = [boardZ.bottom, boardZ.fixed, boardZ.top][zRow];
        const seated = [
          ox +
            side * (sideOffset - thickness / 2 - 2) +
            side * sideGap * explode * 0.15,
          oy + (n === 0 ? -1 : 1) * (depth * 0.28),
          z,
        ];
        const fit = smooth(clamp((prep - 0.15 - i * 0.04) / 0.55));
        const center = mix(parked, seated, fit * (0.35 + 0.65 * (1 - explode)));
        placeCylinder(
          'camscrew',
          11 + i,
          center,
          4.5,
          30,
          11 + i,
          0,
          Math.PI / 2,
        );
      }

      for (let i = 0; i < 12; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const parked = [
          ox + 40 + col * 48,
          oy - 360 - row * 55,
          12 + row * 2,
        ];
        const side = i < 6 ? -1 : 1;
        const local = i % 6;
        const zRow = Math.floor(local / 2);
        const n = local % 2;
        const z = [boardZ.bottom, boardZ.fixed, boardZ.top][zRow];
        const seated = [
          ox + side * (sideOffset - thickness - 12) * (1 - 0.55 * explode),
          oy + (n === 0 ? -1 : 1) * (depth * 0.28),
          z - 2,
        ];
        const fit = smooth(
          clamp((frame - 0.2 - (i % 6) * 0.06) / 0.55),
        );
        const center = mix(parked, seated, fit);
        placeCylinder('cam', 23 + i, center, 8, 10, 23 + i, 0, 0);
      }

      // Representative dowels on the hardware tray (inventory has 16).
      for (let i = 0; i < 8; i++) {
        const parked = [ox - 320 + (i % 4) * 36, oy - 480, 10];
        const board = boards[i % 4];
        const seated = [
          ox + (i < 4 ? -1 : 1) * (width / 2 - thickness),
          oy,
          board[2],
        ];
        const fit = smooth(clamp((prep - i * 0.05) / 0.5));
        const center = mix(parked, seated, fit * 0.85);
        placeCylinder('dowel', 36 + i, center, 3.5, 22, null, 0, Math.PI / 2);
      }

      // Shelf pins appear with the shelf stage.
      for (let i = 0; i < 8; i++) {
        const shelf = Math.floor(i / 2);
        const side = i % 2 === 0 ? -1 : 1;
        const parked = [ox + 420, oy + 80 + shelf * 40, 8];
        const seated = [
          ox + side * (sideOffset - thickness),
          oy + (i % 2 === 0 ? -depth * 0.25 : depth * 0.25),
          shelfHeights[shelf],
        ];
        const local = clamp((shelfT - shelf * 0.12) / 0.35);
        const center = mix(parked, seated, smooth(local));
        placeCylinder('pin', 44 + i, center, 2.8, 14, null, 0, Math.PI / 2);
      }

      // Screwdriver on the tray; fades after shelves seat.
      {
        const parked = [ox - 420, oy - 420, 16];
        const hidden = [ox - 420, oy - 420, -50];
        const center = mix(
          parked,
          hidden,
          clamp((a - phase.shelvesFitted) / 0.05) * hardwareLift,
        );
        this.partKind = 'screwdriver';
        this.partIndex = 35;
        const t = transform(center, 0.55, 0.15);
        this.cylinder(t, 5, 100);
        if (this.labels[35]) {
          this.control(
            this.labels[35],
            t,
            [-22, -10, 55],
            [1, 0, 0],
            [0, 1, 0],
            44,
            18,
          );
        }
      }
    },
  };
})();
