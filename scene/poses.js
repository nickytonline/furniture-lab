// Scene poses: methods operate on the shared TableScene instance.
(() => {
  const {
    unitPhase: phase,
    unitSpan: span,
    clamp,
    smooth,
    camPass,
  } = window.Flatpack.timing;
  const { motionEase, mix, add, transform } = window.Flatpack.math;
  const {
    corners,
    boltInsertion,
    threadPitch,
    legHalf,
    legSide,
    boreHeight,
    floorPoint,
    assemblyOrigin,
    legRow,
    toolRestCenter,
  } = window.Flatpack.model;
  const timing = window.Flatpack.timing;
  window.Flatpack.poses = {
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
    },
  };
})();
