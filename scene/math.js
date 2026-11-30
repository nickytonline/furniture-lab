// Pure vector, easing, and rigid-transform helpers.
(() => {
  const { clamp } = window.Flatpack.timing;
  const motionEase = (n) => {
    const t = clamp(n);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const mul = (a, n) => a.map((v) => v * n);
  function transform(center, yaw = 0, pitch = 0) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    return (p) => {
      const x = p[0] * cp + p[2] * sp,
        h = -p[0] * sp + p[2] * cp;
      return [
        center[0] + x * c - p[1] * s,
        center[1] + x * s + p[1] * c,
        center[2] + h,
      ];
    };
  }
  window.Flatpack.math = { motionEase, mix, add, mul, transform };
})();
