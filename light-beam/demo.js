// The opening scene: a small still life with known shapes, so the light works before any photo is opened.
window.demoScene = (W = 780, H = 520) => {
  const T = 2 * Scene3D.TAN, len = Math.hypot, max = Math.max, c = Math.cos(.6), s = Math.sin(.6);
  const cp = Math.cos(.3), sp = Math.sin(.3), eye = [.05, .95, -.95]; // the viewer stands back and looks slightly down
  // [distance to surface, colour]
  const things = [
    [(x, y, z) => y + 1, [150, 84, 62]], [(x, y, z) => 4.6 - z, [92, 128, 134]], [(x, y, z) => x + 2.15, [116, 146, 140]],
    [(x, y, z) => len(x + .62, y + .42, z - 3) - .58, [226, 122, 52]],
    [(x, y, z) => { const a = (x - .62) * c - (z - 3.65) * s, b = (x - .62) * s + (z - 3.65) * c; return len(max(Math.abs(a) - .5, 0), max(Math.abs(y + .3) - .7, 0), max(Math.abs(b) - .42, 0)); }, [232, 214, 178]],
    [(x, y, z) => { const a = len(x - 1.28, z - 2.75) - .27, b = Math.abs(y + .62) - .38; return Math.min(max(a, b), 0) + len(max(a, 0), max(b, 0)); }, [74, 132, 84]],
    [(x, y, z) => len(len(x - .28, z - 2.35) - .3, y + .88) - .12, [214, 92, 110]],
    [(x, y, z) => len(x + 1.45, y + .76, z - 2.5) - .24, [240, 226, 206]]
  ];
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), im = g.createImageData(W, H), q = new Float32Array(W * H);
  const all = (x, y, z) => { let d = 1e9, k = 0; for (let i = 0; i < things.length; i++) { const v = things[i][0](x, y, z); if (v < d) { d = v; k = i; } } return [d, k]; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const X = ((i + .5) / W - .5) * T, Y = (.5 - (j + .5) / H) * T * H / W, l = len(X, Y, 1); let t = 1.2, k = 0; const DX = X, DY = Y * cp - sp, DZ = cp + Y * sp;
    for (let n = 0; n < 60; n++) { const r = all(eye[0] + DX * t, eye[1] + DY * t, eye[2] + DZ * t); k = r[1]; t += r[0] / l; if (r[0] < .0015) break; }
    const x = eye[0] + DX * t, y = eye[1] + DY * t, z = eye[2] + DZ * t, e = .002, d0 = all(x, y, z)[0], f = things[k][0], n = [f(x + e, y, z) - f(x, y, z), f(x, y + e, z) - f(x, y, z), f(x, y, z + e) - f(x, y, z)], L = len(...n) || 1;
    let ao = 1; for (const h of [.08, .22]) ao -= max(0, h - all(x + n[0] / L * h, y + n[1] / L * h, z + n[2] / L * h)[0] + d0) * .9;
    let v = (.78 + .22 * n[1] / L) * max(.35, ao); if (!k) v *= (Math.abs((x * 2.2 + 50) % 1 - .5) > .485 ? .62 : 1) * (.94 + .1 * Math.sin(Math.floor(x * 2.2 + 50) * 2.4) + .03 * Math.sin(z * 9 + Math.sin(x * 40) * 1.5));
    const p = j * W + i; q[p] = 1 / t; things[k][1].forEach((a, b) => { im.data[p * 4 + b] = a * v; }); im.data[p * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0); let a = 1e9, b = 0; for (const v of q) { if (v < a) a = v; if (v > b) b = v; }
  return { canvas: cv, est: { w: W, h: H, d: q }, far: b / a };
};
