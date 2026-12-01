// HYLLBJÖRN assembly poses derived from progress (reversible).
(() => {
  const { clamp, smooth } = window.Flatpack.bookcaseTiming;
  const phase = window.Flatpack.bookcaseTiming.unitPhase;
  const { mix, add, transform, axialX } = window.Flatpack.math;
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
      const explode = 1 - frame;
      const sideGap = 280 * explode;
      const toolRest = [ox - 420, oy - 420, 16];

      // Label CSS under #furniture-hyllbjorn is 44×28 — keep control() in sync.
      const labelW = 44,
        labelH = 28;
      const placeBoard = (kind, index, center, w, d, h, labelIndex) => {
        this.partKind = kind;
        this.partIndex = index;
        const t = transform(center, 0, 0);
        this.cube(t, w, d, h);
        if (labelIndex == null || !this.labels[labelIndex]) return;
        if (kind === 'side') {
          // Inner face mid-height so the tag sits on the panel, not the thin top.
          const inward = center[0] < ox ? 1 : -1;
          this.control(
            this.labels[labelIndex],
            t,
            [(inward * w) / 2 + inward * 0.4, -labelW / 2, -labelH / 2],
            [0, 1, 0],
            [0, 0, 1],
            labelW,
            labelH,
          );
          return;
        }
        if (kind === 'back') {
          this.control(
            this.labels[labelIndex],
            t,
            [-labelW / 2, d / 2 + 0.4, -labelH / 2],
            [1, 0, 0],
            [0, 0, 1],
            labelW,
            labelH,
          );
          return;
        }
        // Horizontal boards / shelves: centered on the upper face.
        this.control(
          this.labels[labelIndex],
          t,
          [-labelW / 2, -labelH / 2, h / 2 + 0.4],
          [1, 0, 0],
          [0, 1, 0],
          labelW,
          labelH,
        );
      };

      const screwSeat = (i) => {
        const side = i < 6 ? -1 : 1;
        const local = i % 6;
        const zRow = Math.floor(local / 2);
        const n = local % 2;
        const z = [boardZ.bottom, boardZ.fixed, boardZ.top][zRow];
        return [
          ox +
            side * (sideOffset - thickness / 2 - 2) +
            side * sideGap * explode * 0.15,
          oy + (n === 0 ? -1 : 1) * (depth * 0.28),
          z,
        ];
      };

      const camSeat = (i) => {
        const side = i < 6 ? -1 : 1;
        const local = i % 6;
        const zRow = Math.floor(local / 2);
        const n = local % 2;
        const z = [boardZ.bottom, boardZ.fixed, boardZ.top][zRow];
        return [
          ox + side * (sideOffset - thickness - 12) * (1 - 0.55 * explode),
          oy + (n === 0 ? -1 : 1) * (depth * 0.28),
          z - 2,
        ];
      };

      // Side panels: clearly left / right of the assembly footprint.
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
        placeBoard(kind, index, mix(parked, seated, frame), w, d, thickness, label);
      });

      // Back panel.
      {
        const parked = [ox - 420, oy - 220, height * 0.45];
        const seated = [ox, oy - depth / 2 + 4, height / 2];
        placeBoard(
          'back',
          6,
          mix(parked, seated, backT),
          width - thickness * 2 - 4,
          4,
          height - 24,
          6,
        );
      }

      // Shelves.
      shelfHeights.forEach((z, i) => {
        const parked = [ox + 360, oy + 120 + i * 95, 22];
        const seated = [ox, oy, z];
        const local = clamp((shelfT - i * 0.12) / 0.4);
        placeBoard(
          'shelf',
          7 + i,
          mix(parked, seated, smooth(local)),
          width - thickness * 2 - 6,
          depth - 16,
          thickness,
          7 + i,
        );
      });

      // Which fastener the screwdriver is working right now (derived from progress).
      let activeScrew = -1;
      let screwPass = 0;
      // Start as soon as Assemble leaves 0 so the first screw is not skipped
      // (a previous 0.02 gate jumped activeScrew past index 0).
      if (a > 0 && a < phase.prepared) {
        const t = a / phase.prepared;
        activeScrew = Math.min(11, Math.floor(t * 12));
        screwPass = clamp(t * 12 - activeScrew);
      }
      let activeCam = -1;
      let camPass = 0;
      if (a >= phase.prepared && a < phase.frameClosed) {
        const t = (a - phase.prepared) / (phase.frameClosed - phase.prepared);
        activeCam = Math.min(11, Math.floor(t * 12));
        camPass = clamp(t * 12 - activeCam);
      }

      // Cam screws: tray → side panel, with driver seat/drive when active.
      for (let i = 0; i < 12; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const parked = [ox - 200 + col * 48, oy - 360 - row * 55, 14 + row * 2];
        const seated = screwSeat(i);
        const tipSign = i < 6 ? -1 : 1;
        let fit;
        if (i < activeScrew || (i === activeScrew && screwPass > 0.35))
          fit = 1;
        else if (i === activeScrew)
          fit = smooth(clamp((screwPass - 0.12) / 0.28));
        else fit = 0;
        // After prep, keep screws seated even as the frame closes.
        if (a >= phase.prepared) fit = 1;
        const center = mix(parked, seated, fit);
        const drive =
          i === activeScrew
            ? smooth(clamp((screwPass - 0.4) / 0.45))
            : a >= phase.prepared
              ? 1
              : 0;
        // Roll around the screw shaft (±X into the side), not yaw around Z.
        const angle = drive * Math.PI * 4;
        this.partKind = 'camscrew';
        this.partIndex = 11 + i;
        const t = axialX(center, tipSign, angle);
        this.cylinder(t, 4.5, 30, 0, true);
        // Camera-facing captions while loose; hide once seated so boards stay readable.
        if (this.labels[11 + i] && fit < 0.85) {
          const anchor = axialX(center, tipSign)([0, 0, -15]);
          this.partCaption(this.labels[11 + i], anchor);
        }
      }

      // Cam locks: tray → boards, then quarter-turn while the driver is on them.
      for (let i = 0; i < 12; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const parked = [ox + 40 + col * 48, oy - 360 - row * 55, 12 + row * 2];
        const seated = camSeat(i);
        let fit = 0;
        if (a >= phase.prepared) {
          if (i < activeCam || (i === activeCam && camPass > 0.25)) fit = 1;
          else if (i === activeCam) fit = smooth(clamp(camPass / 0.25));
          else if (a >= phase.frameClosed) fit = 1;
          else fit = smooth(clamp((frame - 0.05 - (i % 6) * 0.04) / 0.4));
        }
        const center = mix(parked, seated, fit);
        const turn =
          i < activeCam || a >= phase.frameClosed
            ? 1
            : i === activeCam
              ? smooth(clamp((camPass - 0.35) / 0.5))
              : 0;
        const angle = turn * (Math.PI / 2);
        this.partKind = 'cam';
        this.partIndex = 23 + i;
        const t = transform(center, angle, 0);
        this.cylinder(t, 8, 10, Math.PI / 2);
        if (this.labels[23 + i] && fit < 0.85) {
          const anchor = transform(center)([0, 0, -8]);
          this.partCaption(this.labels[23 + i], anchor);
        }
      }

      // Dowels: tray into board ends during prep (hand-pushed, no driver).
      for (let i = 0; i < 8; i++) {
        const parked = [ox - 320 + (i % 4) * 36, oy - 480, 10];
        const board = boards[i % 4];
        const seated = [
          ox + (i < 4 ? -1 : 1) * (width / 2 - thickness),
          oy,
          board[2],
        ];
        const fit = smooth(clamp((prep - i * 0.05) / 0.5));
        this.partKind = 'dowel';
        this.partIndex = 36 + i;
        this.cylinder(
          transform(mix(parked, seated, fit * 0.85), 0, Math.PI / 2),
          3.5,
          22,
        );
      }

      // Shelf pins with the shelf stage.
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
        this.partKind = 'pin';
        this.partIndex = 44 + i;
        this.cylinder(
          transform(mix(parked, seated, smooth(local)), 0, Math.PI / 2),
          2.8,
          14,
        );
      }

      // Screwdriver: rest on tray, then approach → seat → drive → withdraw.
      {
        this.partKind = 'screwdriver';
        this.partIndex = 35;
        let toolCenter = toolRest.slice();
        let toolTransform = null;
        let opacity = 1;

        if (activeScrew >= 0) {
          const seat = screwSeat(activeScrew);
          const tipSign = activeScrew < 6 ? -1 : 1;
          const approach = smooth(clamp(screwPass / 0.2));
          const engage = smooth(clamp((screwPass - 0.28) / 0.12));
          const drive = smooth(clamp((screwPass - 0.4) / 0.45));
          const withdraw = smooth(clamp((screwPass - 0.88) / 0.12));
          // Approach from inside the case along ±X, tip into the side panel.
          const above = [seat[0] - tipSign * 90, seat[1], seat[2]];
          const tip = [seat[0] - tipSign * 28, seat[1], seat[2]];
          toolCenter = mix(toolRest, mix(above, tip, engage), approach);
          toolCenter = mix(toolCenter, above, withdraw);
          // Roll around the shaft (into the side), not yaw around vertical.
          toolTransform = axialX(toolCenter, tipSign, drive * Math.PI * 4);
          opacity = Math.max(approach, 1 - withdraw * 0.2);
        } else if (activeCam >= 0) {
          const seat = camSeat(activeCam);
          const approach = smooth(clamp(camPass / 0.2));
          const engage = smooth(clamp((camPass - 0.25) / 0.12));
          const drive = smooth(clamp((camPass - 0.35) / 0.5));
          const withdraw = smooth(clamp((camPass - 0.88) / 0.12));
          const above = [seat[0], seat[1], seat[2] + 70];
          const tip = [seat[0], seat[1], seat[2] + 18];
          const from =
            activeCam === 0
              ? mix(toolRest, above, approach)
              : mix(
                  camSeat(activeCam - 1).map((v, j) => (j === 2 ? v + 70 : v)),
                  above,
                  approach,
                );
          toolCenter = mix(from, tip, engage);
          toolCenter = mix(toolCenter, above, withdraw);
          // Shaft is vertical here; yaw is the correct screwdriver turn axis.
          toolTransform = transform(toolCenter, drive * (Math.PI / 2), 0);
          opacity = 1;
        } else if (a >= phase.frameClosed && a < phase.shelvesFitted) {
          toolCenter = toolRest;
          toolTransform = transform(toolCenter, 0.55, 0.15);
          opacity = 1;
        } else if (a >= phase.shelvesFitted) {
          opacity = 1 - clamp((a - phase.shelvesFitted) / 0.05);
          toolCenter = mix(
            toolRest,
            [toolRest[0], toolRest[1], -40],
            1 - opacity,
          );
          toolTransform = transform(toolCenter, 0.55, 0.15);
        } else {
          toolTransform = transform(toolCenter, 0.55, 0.15);
        }

        if (opacity > 0.02) {
          const start = this.faces.length;
          this.screwdriver(toolTransform);
          if (this.labels[35] && activeScrew < 0 && activeCam < 0) {
            const anchor = toolTransform([0, 0, -50]);
            this.partCaption(this.labels[35], anchor);
          } else if (this.labels[35]) {
            this.checkboxControl(
              this.labels[35],
              toolTransform,
              [-8, -8, 100],
              [1, 0, 0],
              [0, 1, 0],
              16,
              16,
            );
          }
          for (const face of this.faces.slice(start)) face.opacity = opacity;
        }
      }
    },
  };
})();
