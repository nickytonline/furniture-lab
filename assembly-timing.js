// Shared progress landmarks (0–100) and wall-clock timing for both sequences.
// Classic scripts preserve direct file:// use without a build or module server.
(() => {
  const phase = Object.freeze({
    inventory: 0,
    flipped: 18,
    screwsFitted: 42,
    camsInserted: 56,
    groupedLegsFitted: 80,
    secondPairTurn: 86,
    secondPairFacing: 90,
    camsTightened: 96,
    complete: 100,
  });
  const span = Object.freeze({
    screw: 6,
    leg: 6,
    cam: 3,
    cameraTurn: 4,
    closingFrame: 2,
    camStagger: 1.2,
    camInsertion: 10.4,
  });
  // Convert through integer tenths to retain exact authored decimal fractions.
  const fraction = (values) =>
    Object.freeze(
      Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          name,
          (value * 10) / 1000,
        ]),
      ),
    );
  const legs = {
    individual: Object.freeze([56, 65, 74, 80]),
    grouped: Object.freeze([56, 62, 68, 74]),
  };
  const cams = {
    individual: Object.freeze([62, 71, 90, 93]),
    grouped: Object.freeze([80, 83, 90, 93]),
  };
  const legStarts = (individual) => legs[individual ? 'individual' : 'grouped'];
  const camStarts = (individual) => cams[individual ? 'individual' : 'grouped'];
  const unitPhase = fraction(phase),
    unitSpan = fraction(span);
  // Retain the original grouped arithmetic so sampled poses are bit-for-bit stable.
  const legStart = (index, individual) =>
    individual
      ? legStarts(true)[index] / 100
      : unitPhase.camsInserted + index * unitSpan.leg;
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const smooth = (value) => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };
  const camPass = Object.freeze({ engage: 0.15, drive: 0.7, withdraw: 0.85 });
  const camDrive = (progress) =>
    smooth((progress - camPass.engage) / camPass.drive);
  const tourAngle = (value) =>
    180 * smooth((value - phase.secondPairTurn) / span.cameraTurn) -
    90 * smooth((value - phase.camsTightened) / span.cameraTurn);
  const groupedTimeline = [
    [0, 0],
    [phase.flipped, 2800],
    [phase.screwsFitted, 17600],
    [phase.camsInserted, 21600],
    [phase.groupedLegsFitted, 33600],
    [83, 35100],
    [phase.secondPairTurn, 36600],
    [phase.secondPairFacing, 38400],
    [93, 39900],
    [phase.camsTightened, 41400],
    [phase.complete, 43900],
  ];
  const individualTimeline = [
    [0, 0],
    [phase.flipped, 2800],
    [phase.screwsFitted, 17600],
    [phase.camsInserted, 21600],
    [62, 24600],
    [65, 26100],
    [71, 29100],
    [74, 30600],
    [phase.groupedLegsFitted, 33600],
    [phase.secondPairTurn, 36600],
    [phase.secondPairFacing, 38400],
    [93, 39900],
    [phase.camsTightened, 41400],
    [phase.complete, 43900],
  ];

  function mapTimeline(value, individual, inverse = false) {
    const timeline = individual ? individualTimeline : groupedTimeline;
    const x = inverse ? 1 : 0,
      y = 1 - x;
    for (let i = 1; i < timeline.length; i++) {
      if (value <= timeline[i][x]) {
        const a = timeline[i - 1],
          b = timeline[i];
        return a[y] + (b[y] - a[y]) * clamp((value - a[x]) / (b[x] - a[x]));
      }
    }
    return timeline.at(-1)[y];
  }
  window.Flatpack = {
    timing: Object.freeze({
      phase,
      span,
      unitPhase,
      unitSpan,
      legStarts,
      camStarts,
      legStart,
      clamp,
      smooth,
      camPass,
      camDrive,
      tourAngle,
      mapTimeline,
      manualCamDuration: 900,
      minimumPlaybackDuration: 300,
    }),
  };
})();
