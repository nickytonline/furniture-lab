// HYLLBJÖRN dimensions and layout (illustrative BILLY-scale).
(() => {
  const width = 400,
    depth = 140,
    height = 720,
    thickness = 16;
  const shelfCount = 4;
  const origin = [0, 80, 0];
  const boardZ = {
    plinth: thickness / 2 + 8,
    bottom: 48,
    fixed: height * 0.48,
    top: height - thickness / 2,
  };
  const shelfHeights = [0.22, 0.35, 0.62, 0.78].map((t) => t * height);
  window.Flatpack.bookcaseModel = Object.freeze({
    width,
    depth,
    height,
    thickness,
    shelfCount,
    origin,
    boardZ,
    shelfHeights,
    sideOffset: width / 2 - thickness / 2,
    partCount: 86,
  });
})();
