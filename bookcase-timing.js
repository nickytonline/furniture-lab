// HYLLBJÖRN progress landmarks (0–100) and playback timing.
(() => {
  const phase = Object.freeze({
    inventory: 0,
    prepared: 22,
    firstSide: 40,
    topFitted: 52,
    frameClosed: 68,
    backFitted: 82,
    shelvesFitted: 96,
    complete: 100,
  });
  const span = Object.freeze({
    prepare: 22,
    board: 6,
    cam: 4,
    back: 14,
    shelf: 3.5,
  });
  const fraction = (values) =>
    Object.freeze(
      Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          name,
          (value * 10) / 1000,
        ]),
      ),
    );
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const smooth = (value) => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };
  const timeline = [
    [0, 0],
    [phase.prepared, 8000],
    [phase.firstSide, 14000],
    [phase.topFitted, 18000],
    [phase.frameClosed, 24000],
    [phase.backFitted, 30000],
    [phase.shelvesFitted, 38000],
    [phase.complete, 42000],
  ];
  function mapTimeline(value, inverse = false) {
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
  window.Flatpack.bookcaseTiming = Object.freeze({
    phase,
    span,
    unitPhase: fraction(phase),
    unitSpan: fraction(span),
    clamp,
    smooth,
    mapTimeline,
    minimumPlaybackDuration: 300,
  });
})();
