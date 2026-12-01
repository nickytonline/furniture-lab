// Scene geometry: methods operate on the shared TableScene instance.
(() => {
  const { add } = window.Flatpack.math;
  const { threadPitch } = window.Flatpack.model;
  window.Flatpack.geometry = {
    face(points, color, line = true, normal = null) {
      this.faces.push({
        points,
        color,
        line,
        normal,
        kind: this.partKind,
        partIndex: this.partIndex,
      });
    },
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
    },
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
    },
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
    },
    // Demo-only hammer for HYLLBJÖRN back fasteners (not a packing-list part).
    hammer(t) {
      const zero = t([0, 0, 0]),
        normal = (n) => t(n).map((v, i) => v - zero[i]);
      // Wooden handle along +Z.
      const handleStart = this.faces.length;
      this.cylinder((p) => t(add(p, [0, 0, 36])), 5, 64);
      for (const face of this.faces.slice(handleStart)) face.color = 'wood-dark';
      // Steel head across X at the tip.
      this.cube((p) => t(add(p, [0, 0, 78])), 36, 14, 16);
      // Peen / face accents.
      this.faces.push({
        points: [t([-18, 0, 78]), t([18, 0, 78])],
        color: 'ink',
        stroke: true,
        weight: 1.2,
        normal: normal([0, 1, 0]),
        kind: this.partKind,
        partIndex: this.partIndex,
      });
    },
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
    },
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
    },
  };
})();
