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
      // BILLY-like join: boards seat in the clear while sides stay wide, then
      // sides close onto proud cam screws (no wood/wood volume phasing).
      const boardSeat = smooth(clamp(frame / 0.4));
      const sideClose = smooth(clamp((frame - 0.35) / 0.45));
      const camStage = smooth(clamp((frame - 0.55) / 0.4));
      const sideGap = 420 * (1 - sideClose);
      // Inventory: sides lie flat and clear of the hardware tray; they stand
      // before cam-screw driving (first ~15% of prep), then close in frame.
      const sideStand = smooth(clamp(a / (phase.prepared * 0.15)));
      const sidePitch = (Math.PI / 2) * (1 - sideStand);
      // Screwdriver above the tray pile, same isometric rest as TIGERTASS.
      const toolRest = [ox - 80, oy - 380, 110];
      const toolRestPose = (center = toolRest) =>
        transform(center, -Math.PI / 5, Math.PI / 2);

      // Label CSS under #furniture-hyllbjorn is 44×28 — keep control() in sync.
      const labelW = 44,
        labelH = 28;
      const placeBoard = (
        kind,
        index,
        center,
        w,
        d,
        h,
        labelIndex,
        yaw = 0,
        pitch = 0,
      ) => {
        this.partKind = kind;
        this.partIndex = index;
        const t = transform(center, yaw, pitch);
        this.cube(t, w, d, h);
        if (labelIndex == null || !this.labels[labelIndex]) return;
        if (kind === 'side') {
          const inward = center[0] < ox ? 1 : -1;
          if (pitch > 0.2) {
            // Flat on the floor: tag on the upward face.
            this.control(
              this.labels[labelIndex],
              t,
              [-labelW / 2, -labelH / 2, h / 2 + 0.4],
              [1, 0, 0],
              [0, 1, 0],
              labelW,
              labelH,
            );
            return;
          }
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

      // Side panels: flat + clear of hardware at start; stand; then close.
      const sideShiftY = -60 * (1 - sideClose);
      const leftFlat = [ox - 820, oy + 420, thickness / 2 + 4];
      const rightFlat = [ox + 820, oy + 420, thickness / 2 + 4];
      const leftUpright = add(origin, [
        -sideOffset - sideGap,
        sideShiftY,
        height / 2,
      ]);
      const rightUpright = add(origin, [
        sideOffset + sideGap,
        sideShiftY,
        height / 2,
      ]);
      const leftSide = mix(leftFlat, leftUpright, sideStand);
      const rightSide = mix(rightFlat, rightUpright, sideStand);
      placeBoard(
        'side',
        0,
        leftSide,
        thickness,
        depth,
        height,
        0,
        0,
        sidePitch,
      );
      placeBoard(
        'side',
        1,
        rightSide,
        thickness,
        depth,
        height,
        1,
        0,
        sidePitch,
      );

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
      // Full screw while approaching; head-only once seated so the shaft stays
      // inside the hole (TIGERTASS clips buried metal — proud head remains).
      const drawCamScrew = (center, side, angle, len, half, headOnly = false) => {
        const t = axialX(center, side, angle);
        if (!headOnly) {
          this.cylinder(
            (p) => t([p[0], p[1], p[2] - half * 0.25]),
            3.2,
            len * 0.7,
            null,
            true,
          );
        }
        this.cylinder(
          (p) => t([p[0], p[1], p[2] + half - 2]),
          5.2,
          4,
          angle,
        );
      };

      // Structural boards: spaced explode (not stacked), then seat before sides close.
      const boards = [
        ['plinth', 2, boardZ.plinth, width - thickness * 2, 36, 2],
        ['bottom', 3, boardZ.bottom, width - thickness * 2, depth - 8, 3],
        ['fixed', 4, boardZ.fixed, width - thickness * 2, depth - 8, 4],
        ['top', 5, boardZ.top, width - thickness * 2, depth - 8, 5],
      ];
      const boardCenters = boards.map(([kind, index, z, w, d, label], i) => {
        const parked = [
          ox - 720 + i * 400,
          oy + 680 + (i % 2) * 90,
          36 + i * 28,
        ];
        const seated = [ox, oy, z];
        const center = mix(parked, seated, boardSeat);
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

      // Back panel slides into the rear groove after the frame is closed (BILLY §8).
      {
        const parked = [ox - 560, oy - 320, height * 0.45];
        const groove = [ox, oy - depth / 2 + 4, height / 2];
        // Approach from behind the groove, then slide forward into it.
        const slide = smooth(clamp((backT - 0.15) / 0.7));
        const approach = smooth(clamp(backT / 0.2));
        const start = [groove[0], groove[1] - 120, groove[2]];
        placeBoard(
          'back',
          6,
          mix(parked, mix(start, groove, slide), approach),
          width - thickness * 2 - 4,
          4,
          height - 24,
          6,
        );
      }

      // Shelves — widely spaced explode, then lowered onto pins (BILLY final).
      shelfHeights.forEach((z, i) => {
        const parked = [
          ox + 700 + (i % 2) * 60,
          oy - 40 + i * 210,
          48 + i * 24,
        ];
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

      // During back nailing, turn the case so the rear faces the camera.
      if (a >= phase.frameClosed) {
        const backSpan = phase.backFitted - phase.frameClosed;
        const tBack = clamp((a - phase.frameClosed) / backSpan);
        if (a < phase.backFitted) {
          this.yaw = Math.PI * smooth(clamp(tBack / 0.28));
        } else {
          const tShelf = clamp(
            (a - phase.backFitted) /
              Math.max(1e-6, phase.shelvesFitted - phase.backFitted),
          );
          this.yaw = Math.PI * (1 - smooth(clamp(tShelf / 0.4)));
        }
      }

      // Fastener passes. Prep = dowels then cam screws (BILLY §1–2).
      let activeScrew = -1;
      let screwPass = 0;
      // Dowels finish first (~30% of prep), then screws — seat before drive.
      const screwWindow = 0.28;
      if (a > phase.prepared * screwWindow && a < phase.prepared) {
        const t =
          (a - phase.prepared * screwWindow) /
          (phase.prepared * (1 - screwWindow));
        activeScrew = Math.min(11, Math.floor(t * 12));
        screwPass = clamp(t * 12 - activeScrew);
      }
      // Cams only after sides have closed onto the boards (BILLY §4–5 / §7).
      let activeCam = -1;
      let camPass = 0;
      if (a >= phase.prepared && a < phase.frameClosed && camStage > 0.02) {
        const camT = camStage;
        activeCam = Math.min(11, Math.floor(camT * 12));
        camPass = clamp(camT * 12 - activeCam);
      }

      // Cam screws: tray → hole → insert → drive. Proud heads always remain.
      const buryJointHardware = a >= phase.frameClosed;
      for (let i = 0; i < 12; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const parked = [
          ox - 280 + col * 52,
          oy - 280 - row * 58,
          16 + row * 2,
        ];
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
        if (sink >= 0.999) {
          // Explicit proud head on the inner face — never vanish after driving.
          const headCenter = [
            g.innerFaceX - g.side * (g.headProud * 0.4),
            g.y,
            g.z,
          ];
          this.cylinder(axialX(headCenter, g.side, angle), 5.4, 5, angle);
        } else {
          drawCamScrew(center, g.side, angle, g.len, g.half, false);
        }
        if (this.labels[11 + i] && approach < 0.85) {
          const anchor = axialX(center, g.side)([0, 0, g.half]);
          this.partCaption(this.labels[11 + i], anchor);
        }
      }

      // Cam locks: seat in hole, then quarter-turn to lock (BILLY / TIGERTASS).
      // Rotate the body only — slot is local 0 — so locked ≠ unlocked visually.
      for (let i = 0; i < 12; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const parked = [ox + 40 + col * 56, oy - 420 - row * 58, 14 + row * 2];
        const seated = camSeat(i);
        let fit = 0,
          turn = 0;
        if (a >= phase.frameClosed) {
          fit = 1;
          turn = 1;
        } else if (i < activeCam) {
          fit = 1;
          turn = 1;
        } else if (i === activeCam) {
          fit = smooth(clamp(camPass / 0.28));
          turn = smooth(clamp((camPass - 0.35) / 0.5));
        }
        const center = mix(parked, seated, fit);
        const angle = turn * (Math.PI / 2);
        this.partKind = 'cam';
        this.partIndex = 23 + i;
        this.cylinder(transform(center, angle, 0), 7.5, camH, 0);
        if (this.labels[23 + i] && fit < 0.85) {
          const anchor = transform(center)([0, 0, camH / 2 + 2]);
          this.partCaption(this.labels[23 + i], anchor);
        }
      }

      // Dowels first (BILLY §1): 16 total — 2 per board end × 4 boards × 2 sides.
      const dowelLen = 22;
      const dowelPhase = smooth(clamp(a / (phase.prepared * screwWindow)));
      for (let i = 0; i < 16; i++) {
        if (buryJointHardware) break;
        const boardIdx = i % 4;
        const slot = Math.floor(i / 4);
        const side = slot < 2 ? -1 : 1;
        const yOff =
          (slot % 2 === 0 ? -1 : 1) * (boardCenters[boardIdx].d * 0.28);
        const parked = [
          ox - 360 + (i % 8) * 34,
          oy - 520 - Math.floor(i / 8) * 40,
          12,
        ];
        const board = boardCenters[boardIdx];
        const edgeX = board.center[0] + side * (board.w / 2);
        const seated = [edgeX, board.center[1] + yOff, board.center[2]];
        const fit = smooth(clamp((dowelPhase - i * 0.04) / 0.4));
        this.partKind = 'dowel';
        this.partIndex = 36 + i;
        const center = mix(parked, seated, fit);
        this.cylinder(axialX(center, -side, 0), 3.5, dowelLen);
        if (this.labels[36 + i] && fit < 0.85) {
          this.partCaption(this.labels[36 + i], center);
        }
      }

      // Shelf pins: into upright side faces before shelves land; proud heads stay.
      const pinPhase = smooth(
        clamp(
          (a - phase.frameClosed) /
            Math.max(1e-6, phase.backFitted - phase.frameClosed),
        ),
      );
      for (let i = 0; i < 16; i++) {
        const shelf = Math.floor(i / 4);
        const slot = i % 4;
        const side = slot < 2 ? -1 : 1;
        const yOff = (slot % 2 === 0 ? -1 : 1) * (depth * 0.25);
        const parked = [
          ox + 200 + (i % 8) * 28,
          oy - 520 - Math.floor(i / 8) * 40,
          10,
        ];
        // Seat into the upright panel pose so pins never phase through flat wood.
        const panel = side < 0 ? leftUpright : rightUpright;
        const livePanel = side < 0 ? leftSide : rightSide;
        const usePanel = sideStand > 0.95 ? livePanel : panel;
        const innerFaceX = usePanel[0] - side * (thickness / 2);
        const shaftIn = thickness * 0.5;
        const headProud = 8;
        const pinLen = shaftIn + headProud;
        const tipX = innerFaceX + side * shaftIn;
        const seated = [
          tipX - side * (pinLen / 2),
          usePanel[1] + yOff,
          shelfHeights[shelf],
        ];
        const local = clamp((pinPhase - shelf * 0.08) / 0.35);
        const fit = sideStand > 0.95 ? smooth(local) : 0;
        this.partKind = 'pin';
        this.partIndex = 52 + i;
        const center = mix(parked, seated, fit);
        if (fit > 0.92) {
          const headCenter = [
            innerFaceX - side * (headProud / 2),
            seated[1],
            seated[2],
          ];
          this.cylinder(axialX(headCenter, side, 0), 2.9, headProud);
        } else {
          this.cylinder(axialX(center, side, 0), 2.6, pinLen);
          if (this.labels[52 + i] && fit < 0.85) {
            this.partCaption(this.labels[52 + i], center);
          }
        }
      }

      // Back fasteners + hammer: turn case, then nail each fastener (teleport).
      let activeNail = -1;
      let nailPass = 0;
      if (a >= phase.frameClosed && a < phase.backFitted) {
        const tBack =
          (a - phase.frameClosed) /
          Math.max(1e-6, phase.backFitted - phase.frameClosed);
        if (tBack > 0.3) {
          const nailT = (tBack - 0.3) / 0.7;
          activeNail = Math.min(17, Math.floor(nailT * 18));
          nailPass = clamp(nailT * 18 - activeNail);
        }
      }
      const nailSeat = (i) => {
        const row = Math.floor(i / 6);
        const col = i % 6;
        const z =
          row === 0 ? boardZ.top : row === 1 ? boardZ.fixed : boardZ.bottom;
        return [
          ox - width * 0.32 + col * ((width * 0.64) / 5),
          oy - depth / 2 - 2,
          z,
        ];
      };
      for (let i = 0; i < 18; i++) {
        const parked = [
          ox - 120 + (i % 9) * 28,
          oy - 560 - Math.floor(i / 9) * 34,
          8,
        ];
        let fit = 0;
        let drive = 0;
        if (a >= phase.backFitted) {
          fit = drive = 1;
        } else if (i < activeNail) {
          fit = drive = 1;
        } else if (i === activeNail) {
          fit = smooth(clamp(nailPass / 0.35));
          drive = smooth(clamp((nailPass - 0.35) / 0.5));
        }
        const hover = [
          nailSeat(i)[0],
          nailSeat(i)[1] - 28,
          nailSeat(i)[2],
        ];
        const atHole = mix(parked, hover, fit);
        const sink = fit * 0.35 + drive * 0.65;
        const center = mix(atHole, nailSeat(i), sink);
        this.partKind = 'fastener';
        this.partIndex = 68 + i;
        // Nail along −Y into the back face.
        this.cylinder(transform(center, Math.PI / 2, Math.PI / 2), 1.5, 12);
        if (this.labels[68 + i] && fit < 0.85) {
          this.partCaption(this.labels[68 + i], center);
        }
      }

      // Hammer appears for back nails only (demo tool — not packing-list).
      {
        this.partKind = 'hammer';
        this.partIndex = 86;
        let opacity = 0;
        let toolTransform = null;
        if (activeNail >= 0) {
          const seat = nailSeat(activeNail);
          const strike = [seat[0], seat[1] - 8, seat[2]];
          const standOff = [seat[0], seat[1] - 70, seat[2] + 20];
          const from =
            activeNail === 0
              ? standOff
              : [
                  nailSeat(activeNail - 1)[0],
                  nailSeat(activeNail - 1)[1] - 70,
                  nailSeat(activeNail - 1)[2] + 20,
                ];
          const travel = smooth(clamp(nailPass / 0.3));
          const engage = smooth(clamp((nailPass - 0.3) / 0.2));
          const withdraw = smooth(clamp((nailPass - 0.85) / 0.15));
          let toolCenter = mix(from, mix(standOff, strike, engage), travel);
          const toward =
            activeNail < 17
              ? [
                  nailSeat(activeNail + 1)[0],
                  nailSeat(activeNail + 1)[1] - 70,
                  nailSeat(activeNail + 1)[2] + 20,
                ]
              : standOff;
          toolCenter = mix(toolCenter, toward, withdraw);
          // Swing: tip toward the back (−Y).
          toolTransform = transform(
            toolCenter,
            Math.PI / 2,
            -Math.PI / 2 + engage * 0.35,
          );
          opacity = activeNail === 0 ? Math.max(engage, 1 - withdraw * 0.2) : 1;
        } else if (a <= 0.001) {
          // Rest above the fastener tray at inventory, same isometric language.
          toolTransform = transform(
            [ox + 40, oy - 500, 100],
            -Math.PI / 5,
            Math.PI / 2,
          );
          opacity = 1;
        }
        if (opacity > 0.02 && toolTransform) {
          const start = this.faces.length;
          this.hammer(toolTransform);
          for (const face of this.faces.slice(start)) face.opacity = opacity;
        }
      }

      const screwHead = (i) => {
        const g = screwGeom(i);
        const home = screwHome(i);
        return [home[0] - g.side * (g.half + 2), home[1], home[2]];
      };
      const screwStandOff = (i) => {
        const g = screwGeom(i);
        const head = screwHead(i);
        return [head[0] - g.side * 55, head[1], head[2]];
      };

      // Screwdriver: tray only at rest; after first use appear at the next fastener
      // (TIGERTASS — never return to the tray between screws).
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
          const head = screwHead(activeScrew);
          const standOff = screwStandOff(activeScrew);
          const from =
            activeScrew === 0
              ? standOff
              : screwStandOff(activeScrew - 1);
          // First screw: hidden until tip is in the wood. Later screws: stay
          // visible and reappear at the next stand-off (no tray return).
          if (activeScrew === 0 && insert < 1) {
            opacity = 0;
            toolTransform = axialX(standOff, g.side, 0);
          } else {
            const travel = smooth(clamp(screwPass / 0.28));
            const engage = smooth(clamp((screwPass - 0.28) / 0.14));
            toolCenter = mix(from, mix(standOff, head, engage), travel);
            const toward =
              activeScrew < 11
                ? screwStandOff(activeScrew + 1)
                : standOff;
            toolCenter = mix(toolCenter, toward, withdraw);
            toolTransform = axialX(
              toolCenter,
              g.side,
              drive * Math.PI * 4,
            );
            opacity =
              activeScrew === 0
                ? Math.max(engage, 1 - withdraw * 0.2)
                : 1;
          }
        } else if (activeCam >= 0) {
          const seat = camSeat(activeCam);
          const fit = smooth(clamp(camPass / 0.28));
          const drive = smooth(clamp((camPass - 0.35) / 0.5));
          const withdraw = smooth(clamp((camPass - 0.88) / 0.12));
          const above = [seat[0], seat[1], seat[2] + 55];
          const tip = [seat[0], seat[1], seat[2] + 16];
          const from =
            activeCam === 0
              ? above
              : [
                  camSeat(activeCam - 1)[0],
                  camSeat(activeCam - 1)[1],
                  camSeat(activeCam - 1)[2] + 55,
                ];
          if (fit < 1 && activeCam === 0) {
            // First cam: wait until seated, then appear at the work site.
            opacity = 0;
            toolTransform = transform(above, 0, 0);
          } else if (fit < 1) {
            toolCenter = from;
            toolTransform = transform(toolCenter, 0, 0);
            opacity = 1;
          } else {
            const engage = smooth(clamp((camPass - 0.3) / 0.1));
            toolCenter = mix(from, mix(above, tip, engage), 1);
            const toward =
              activeCam < 11
                ? [
                    camSeat(activeCam + 1)[0],
                    camSeat(activeCam + 1)[1],
                    camSeat(activeCam + 1)[2] + 55,
                  ]
                : above;
            toolCenter = mix(toolCenter, toward, withdraw);
            toolTransform = transform(toolCenter, drive * (Math.PI / 2), 0);
            opacity = 1;
          }
        } else if (a <= 0 || a < phase.prepared * screwWindow) {
          // Inventory / dowel prep only — horizontal on the tray.
          toolTransform = toolRestPose();
          opacity = 1;
        } else if (a >= phase.shelvesFitted) {
          opacity = 1 - clamp((a - phase.shelvesFitted) / 0.05);
          toolTransform = toolRestPose(
            mix(toolRest, [toolRest[0], toolRest[1], -40], 1 - opacity),
          );
        } else {
          // Between fastener groups: stay hidden (TIGERTASS hides between phases).
          opacity = 0;
          toolTransform = toolRestPose();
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
