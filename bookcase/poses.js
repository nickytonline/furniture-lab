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

      // Side panels: clearly left / right of the assembly footprint.
      const sideShiftY = -40 * explode;
      const leftSide = add(origin, [-sideOffset - sideGap, sideShiftY, height / 2]);
      const rightSide = add(origin, [sideOffset + sideGap, sideShiftY, height / 2]);
      placeBoard('side', 0, leftSide, thickness, depth, height, 0);
      placeBoard('side', 1, rightSide, thickness, depth, height, 1);

      // BILLY cam screws: shaft into the side-panel face hole, head proud on the
      // inner face — never through the outer face (AA-2289108 step 2).
      const screwGeom = (i) => {
        const side = i < 6 ? -1 : 1;
        const local = i % 6;
        const zRow = Math.floor(local / 2);
        const n = local % 2;
        const z = [boardZ.bottom, boardZ.fixed, boardZ.top][zRow];
        const panel = side < 0 ? leftSide : rightSide;
        const innerFaceX = panel[0] - side * (thickness / 2);
        const y = panel[1] + (n === 0 ? -1 : 1) * (depth * 0.28);
        const shaftIn = thickness * 0.7;
        const headProud = 10;
        const len = shaftIn + headProud;
        return { side, innerFaceX, y, z, shaftIn, headProud, len, half: len / 2 };
      };
      // Tip at the inner-face hole (not yet in the wood).
      const screwHover = (i) => {
        const g = screwGeom(i);
        return [g.innerFaceX - g.side * g.half, g.y, g.z];
      };
      // Tip short of the outer face; head remains proud inside the case.
      const screwHome = (i) => {
        const g = screwGeom(i);
        const tipX = g.innerFaceX + g.side * g.shaftIn;
        return [tipX - g.side * g.half, g.y, g.z];
      };
      const drawCamScrew = (center, side, angle, len, half) => {
        const t = axialX(center, side, angle);
        // Threaded shaft (tip half) + larger head on the inner/proud end.
        this.cylinder(
          (p) => t([p[0], p[1], p[2] - half * 0.25]),
          3.2,
          len * 0.7,
          null,
          true,
        );
        this.cylinder(
          (p) => t([p[0], p[1], p[2] + half - 2]),
          5.2,
          4,
          angle,
        );
      };

      // Structural boards: front row while exploded, then seat into the frame.
      const boards = [
        ['plinth', 2, boardZ.plinth, width - thickness * 2, 36, 2],
        ['bottom', 3, boardZ.bottom, width - thickness * 2, depth - 8, 3],
        ['fixed', 4, boardZ.fixed, width - thickness * 2, depth - 8, 4],
        ['top', 5, boardZ.top, width - thickness * 2, depth - 8, 5],
      ];
      const boardCenters = boards.map(([kind, index, z, w, d, label], i) => {
        const parked = [ox - 270 + i * 170, oy + 380, 18];
        const seated = [ox, oy, z];
        const center = mix(parked, seated, frame);
        placeBoard(kind, index, center, w, d, thickness, label);
        return { center, w, d };
      });

      // Cam locks sit in face holes of bottom / fixed / top (BILLY steps 4–5).
      const camH = 9;
      const camSeat = (i) => {
        const side = i < 6 ? -1 : 1;
        const local = i % 6;
        const zRow = Math.floor(local / 2);
        const n = local % 2;
        const board = boardCenters[zRow + 1];
        const ySpan = Math.max(24, board.d * 0.28);
        return [
          board.center[0] + side * (board.w / 2 - 16),
          board.center[1] + (n === 0 ? -1 : 1) * Math.min(ySpan, board.d / 2 - 18),
          // Recess so the cam lives in the hole, flush with the board face.
          board.center[2] + thickness / 2 - camH / 2,
        ];
      };

      // Back panel — painted behind shelves once the case is closed (see scene sort).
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

      // Cam screws: tray → hole → insert into face → then turn (BILLY step 2 / TIGERTASS).
      for (let i = 0; i < 12; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const parked = [ox - 200 + col * 48, oy - 360 - row * 55, 14 + row * 2];
        const g = screwGeom(i);
        const hover = screwHover(i);
        const home = screwHome(i);
        let approach = 0,
          insert = 0,
          drive = 0;
        if (i < activeScrew || a >= phase.prepared) {
          approach = insert = drive = 1;
        } else if (i === activeScrew) {
          approach = smooth(clamp(screwPass / 0.3));
          insert = smooth(clamp((screwPass - 0.3) / 0.15));
          drive = smooth(clamp((screwPass - 0.48) / 0.4));
        }
        const atHole = mix(parked, hover, approach);
        const sink = insert * 0.35 + drive * 0.65;
        const center = mix(atHole, home, sink);
        const angle = drive * Math.PI * 4;
        this.partKind = 'camscrew';
        this.partIndex = 11 + i;
        drawCamScrew(center, g.side, angle, g.len, g.half);
        if (this.labels[11 + i] && approach < 0.85) {
          const anchor = axialX(center, g.side)([0, 0, g.half]);
          this.partCaption(this.labels[11 + i], anchor);
        }
      }

      // Cam locks: tray → recess into board face hole → then quarter-turn.
      for (let i = 0; i < 12; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const parked = [ox + 40 + col * 48, oy - 360 - row * 55, 12 + row * 2];
        const seated = camSeat(i);
        let fit = 0,
          turn = 0;
        if (a >= phase.prepared) {
          if (i < activeCam || a >= phase.frameClosed) {
            fit = 1;
            turn = 1;
          } else if (i === activeCam) {
            fit = smooth(clamp(camPass / 0.28));
            turn = smooth(clamp((camPass - 0.35) / 0.5));
          } else {
            // Track the moving board — never a fixed grid in empty air.
            fit = smooth(clamp((frame - 0.05 - (i % 6) * 0.04) / 0.4));
          }
        }
        const center = mix(parked, seated, fit);
        const angle = turn * (Math.PI / 2);
        this.partKind = 'cam';
        this.partIndex = 23 + i;
        this.cylinder(transform(center, angle, 0), 7.5, camH, angle);
        if (this.labels[23 + i] && fit < 0.85) {
          const anchor = transform(center)([0, 0, camH / 2 + 2]);
          this.partCaption(this.labels[23 + i], anchor);
        }
      }

      // Dowels: into board edge holes (BILLY step 1) — half in wood, stub out.
      const dowelLen = 22;
      for (let i = 0; i < 8; i++) {
        const parked = [ox - 320 + (i % 4) * 36, oy - 480, 10];
        const board = boardCenters[i % 4];
        const side = i < 4 ? -1 : 1;
        const edgeX = board.center[0] + side * (board.w / 2);
        // Tip into the board; stub protrudes for the side-panel hole.
        const seated = [edgeX, board.center[1], board.center[2]];
        const fit = smooth(clamp((prep - i * 0.05) / 0.5));
        this.partKind = 'dowel';
        this.partIndex = 36 + i;
        this.cylinder(
          axialX(mix(parked, seated, fit), -side, 0),
          3.5,
          dowelLen,
        );
      }

      // Shelf pins: into side-panel face holes, head proud inside to hold shelves.
      for (let i = 0; i < 8; i++) {
        const shelf = Math.floor(i / 2);
        const side = i % 2 === 0 ? -1 : 1;
        const parked = [ox + 420, oy + 80 + shelf * 40, 8];
        const panel = side < 0 ? leftSide : rightSide;
        const innerFaceX = panel[0] - side * (thickness / 2);
        const shaftIn = thickness * 0.55;
        const headProud = 7;
        const pinLen = shaftIn + headProud;
        const tipX = innerFaceX + side * shaftIn;
        const seated = [
          tipX - side * (pinLen / 2),
          panel[1] + (i % 2 === 0 ? -depth * 0.25 : depth * 0.25),
          shelfHeights[shelf],
        ];
        const local = clamp((shelfT - shelf * 0.12) / 0.35);
        this.partKind = 'pin';
        this.partIndex = 44 + i;
        this.cylinder(
          axialX(mix(parked, seated, smooth(local)), side, 0),
          2.6,
          pinLen,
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
          const g = screwGeom(activeScrew);
          const insert = smooth(clamp((screwPass - 0.3) / 0.15));
          const drive = smooth(clamp((screwPass - 0.48) / 0.4));
          const withdraw = smooth(clamp((screwPass - 0.9) / 0.1));
          // Screwdriver only after the tip is in the face hole (TIGERTASS / BILLY).
          if (insert < 1) {
            toolTransform = transform(toolRest, 0.55, 0.15);
            opacity = 1 - insert * 0.15;
          } else {
            const home = screwHome(activeScrew);
            // Drive from inside the case onto the proud head.
            const head = [
              home[0] - g.side * (g.half + 2),
              home[1],
              home[2],
            ];
            const standOff = [head[0] - g.side * 70, head[1], head[2]];
            const engage = smooth(clamp((screwPass - 0.45) / 0.08));
            toolCenter = mix(standOff, head, engage);
            toolCenter = mix(toolCenter, standOff, withdraw);
            toolTransform = axialX(toolCenter, g.side, drive * Math.PI * 4);
            opacity = Math.max(engage, 1 - withdraw);
          }
        } else if (activeCam >= 0) {
          const seat = camSeat(activeCam);
          const fit = smooth(clamp(camPass / 0.28));
          const drive = smooth(clamp((camPass - 0.35) / 0.5));
          const withdraw = smooth(clamp((camPass - 0.88) / 0.12));
          // Wait until the cam is seated before engaging the driver.
          if (fit < 1) {
            toolTransform = transform(toolRest, 0.55, 0.15);
            opacity = 1;
          } else {
            const above = [seat[0], seat[1], seat[2] + 70];
            const tip = [seat[0], seat[1], seat[2] + 18];
            const engage = smooth(clamp((camPass - 0.3) / 0.1));
            const from =
              activeCam === 0
                ? mix(toolRest, above, engage)
                : mix(
                    camSeat(activeCam - 1).map((v, j) =>
                      j === 2 ? v + 70 : v,
                    ),
                    above,
                    engage,
                  );
            toolCenter = mix(from, tip, engage);
            toolCenter = mix(toolCenter, above, withdraw);
            toolTransform = transform(toolCenter, drive * (Math.PI / 2), 0);
            opacity = 1;
          }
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
