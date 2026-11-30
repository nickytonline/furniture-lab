// Furniture dimensions and stable instance locations.
(() => {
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
  window.Flatpack.model = {
    corners,
    boltLength,
    boltInsertion,
    threadPitch,
    legHalf,
    legSide,
    boreHeight,
    floorPoint,
    assemblyOrigin,
    legRow,
    toolRestCenter,
  };
})();
