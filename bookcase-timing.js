// HYLLBJÖRN progress landmarks (0–100) and playback timing.
(() => {
  const phase = Object.freeze({
    inventory: 0,
    prepared: 18,
    firstSide: 34,
    topFitted: 48,
    frameClosed: 62,
    backFitted: 76,
    shelvesFitted: 94,
    complete: 100,
  });
  const span = Object.freeze({
    prepare: 18,
    board: 5,
    cam: 3,
    back: 12,
    shelf: 3,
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
  // Wall-clock timeline (~18s full Assemble), not the old 42s crawl.
  const timeline = [
    [0, 0],
    [phase.prepared, 2800],
    [phase.firstSide, 5200],
    [phase.topFitted, 7800],
    [phase.frameClosed, 10500],
    [phase.backFitted, 13000],
    [phase.shelvesFitted, 16500],
    [phase.complete, 18000],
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
