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
  // Tip a +Z shaft toward ±world X, then roll around that shaft.
  // Use this for sideways driving — transform(yaw, pitch=π/2) spins around
  // vertical instead of turning like a screwdriver.
  function axialX(center, tipSign, roll = 0) {
    const c = Math.cos(roll),
      s = Math.sin(roll);
    return (p) => {
      const x = p[0] * c - p[1] * s;
      const y = p[0] * s + p[1] * c;
      const z = p[2];
      return tipSign < 0
        ? [center[0] + z, center[1] + y, center[2] - x]
        : [center[0] - z, center[1] - y, center[2] - x];
    };
  }
  // Canvas-safe hex twins. Used when CSS still surfaces unresolved oklch()
  // (Safari Canvas2D rejects oklch fillStyle → black silhouettes).
  const THEME_COLOR_FALLBACKS = {
    ink: '#2a2f38',
    rule: '#d4cfc4',
    wood: '#e2c48a',
    'wood-side': '#c9a36a',
    'wood-dark': '#b08958',
    grain: '#c4a574',
    metal: '#a8b0bc',
    'metal-light': '#d8dde4',
    'metal-dark': '#6b7380',
    hole: '#4a3f32',
    accent: '#3b5bdb',
    shadow: 'rgba(80, 70, 55, 0.08)',
    success: '#2f6b4f',
    'found-outline': '#3d9a5f',
    focus: '#2a3f8f',
    white: '#faf9f6',
  };
  function isUsableCssColor(value) {
    return Boolean(
      value &&
        value !== 'rgba(0, 0, 0, 0)' &&
        !value.startsWith('oklch(') &&
        !value.startsWith('color('),
    );
  }
  // Resolve theme tokens to rgb()/hex so Canvas2D fillStyle works on Safari.
  function readThemeColors(keys = Object.keys(THEME_COLOR_FALLBACKS)) {
    const rootStyle = getComputedStyle(document.documentElement);
    let probe = null;
    try {
      const el = document.createElement('span');
      if (el && typeof el.setAttribute === 'function' && el.style) {
        el.setAttribute('aria-hidden', 'true');
        el.style.cssText =
          'position:absolute;left:-9999px;top:0;width:1px;height:1px;pointer-events:none;';
        if (typeof document.documentElement.append === 'function') {
          document.documentElement.append(el);
        } else if (typeof document.body?.appendChild === 'function') {
          document.body.appendChild(el);
        }
        probe = el;
      }
    } catch {
      probe = null;
    }
    const colors = {};
    for (const key of keys) {
      let value = '';
      if (probe) {
        probe.style.backgroundColor = '';
        probe.style.color = `var(--color-${key})`;
        value = getComputedStyle(probe).color || '';
        if (!isUsableCssColor(value) || key === 'shadow') {
          probe.style.color = '';
          probe.style.backgroundColor = `var(--color-${key})`;
          value = getComputedStyle(probe).backgroundColor || '';
        }
      }
      if (!isUsableCssColor(value)) {
        value = rootStyle.getPropertyValue(`--color-${key}-fallback`).trim();
      }
      if (!isUsableCssColor(value)) {
        value = rootStyle.getPropertyValue(`--color-${key}`).trim();
      }
      if (!isUsableCssColor(value)) {
        value = THEME_COLOR_FALLBACKS[key] || '#c4a574';
      }
      colors[key] = value;
    }
    if (probe && typeof probe.remove === 'function') probe.remove();
    return colors;
  }
  window.Flatpack.math = { motionEase, mix, add, mul, transform, axialX };
  window.Flatpack.readThemeColors = readThemeColors;
})();
