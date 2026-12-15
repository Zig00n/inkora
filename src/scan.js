// Kamera → Dokument: Blatt im Bild finden und gerade ziehen (crop), Hintergrund weiß und Schrift dunkler (enhance).
// Ohne Bibliothek: Helligkeitsschwelle (Otsu) → größte helle Fläche → 4 Ecken → perspektivisch entzerren.

const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

/** Ecken des Blatts (tl, tr, br, bl) in Pixeln des Bildes, oder null wenn kein klares Blatt zu sehen ist */
export function findPaper(img) {
  const { width: W, height: H, data } = img;
  const k = Math.max(1, Math.round(Math.max(W, H) / 320)), w = Math.floor(W / k), h = Math.floor(H / k);
  const g = new Uint8Array(w * h), hist = new Array(256).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = lum(data, ((y * k) * W + x * k) * 4) | 0; g[y * w + x] = v; hist[v]++; }
  // Otsu-Schwelle
  let sum = 0, sumB = 0, wB = 0, best = 0, th = 128;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = w * h - wB; if (!wF) break;
    sumB += i * hist[i];
    const m = sumB / wB - (sum - sumB) / wF, between = wB * wF * m * m;
    if (between > best) { best = between; th = i; }
  }
  // größte zusammenhängende helle Fläche
  const lab = new Int32Array(w * h), stack = [];
  let bestId = 0, bestN = 0, id = 0;
  for (let s = 0; s < w * h; s++) {
    if (lab[s] || g[s] <= th) continue;
    id++; let n = 0; stack.push(s); lab[s] = id;
    while (stack.length) {
      const p = stack.pop(); n++;
      const x = p % w, y = (p - x) / w;
      for (const q of [x > 0 && p - 1, x < w - 1 && p + 1, y > 0 && p - w, y < h - 1 && p + w]) if (q !== false && !lab[q] && g[q] > th) { lab[q] = id; stack.push(q); }
    }
    if (n > bestN) { bestN = n; bestId = id; }
  }
  if (bestN < w * h * 0.15 || bestN > w * h * 0.97) return null; // zu klein oder füllt das Bild schon
  // Ecken: Extreme von x+y und x−y
  let tl = [0, 0, Infinity], br = [0, 0, -Infinity], tr = [0, 0, -Infinity], bl = [0, 0, Infinity];
  for (let p = 0; p < w * h; p++) {
    if (lab[p] !== bestId) continue;
    const x = p % w, y = (p - x) / w;
    if (x + y < tl[2]) tl = [x, y, x + y];
    if (x + y > br[2]) br = [x, y, x + y];
    if (x - y > tr[2]) tr = [x, y, x - y];
    if (x - y < bl[2]) bl = [x, y, x - y];
  }
  const corners = [tl, tr, br, bl].map(([x, y]) => [(x + 0.5) * k, (y + 0.5) * k]);
  // Fläche des Vierecks muss zur hellen Fläche passen (sonst ist es kein Blatt, z. B. ein Fenster)
  const area = Math.abs(corners.reduce((a, [x, y], i) => { const [x2, y2] = corners[(i + 1) % 4]; return a + x * y2 - x2 * y; }, 0)) / 2;
  return area > bestN * k * k * 0.75 && area < bestN * k * k * 1.4 ? corners : null;
}

/** Homographie, die (0,0),(W,0),(W,H),(0,H) auf die vier Punkte abbildet → [h0..h7] */
function homography(W, H, pts) {
  const src = [[0, 0], [W, 0], [W, H], [0, H]], A = [];
  src.forEach(([u, v], i) => {
    const [x, y] = pts[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  });
  for (let c = 0; c < 8; c++) { // Gauß-Elimination
    let piv = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return A.map((row, i) => row[8] / row[i]);
}

/** Viereck aus dem Bild gerade ziehen (bilinear) → ImageData */
export function warp(img, corners, maxSide = 2200) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [tl, tr, br, bl] = corners;
  let W = Math.max(d(tl, tr), d(bl, br)), H = Math.max(d(tl, bl), d(tr, br));
  const f = Math.min(1, maxSide / Math.max(W, H)); W = Math.round(W * f); H = Math.round(H * f);
  const [a, b, c, e, g, hh, i, j] = homography(W, H, corners);
  const out = new ImageData(W, H), o = out.data, s = img.data, SW = img.width, SH = img.height;
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const z = i * u + j * v + 1, x = (a * u + b * v + c) / z, y = (e * u + g * v + hh) / z;
    const x0 = Math.max(0, Math.min(SW - 2, x | 0)), y0 = Math.max(0, Math.min(SH - 2, y | 0)), fx = x - x0, fy = y - y0;
    const p = (y0 * SW + x0) * 4, q = (v * W + u) * 4;
    for (let ch = 0; ch < 3; ch++) {
      const t = s[p + ch] * (1 - fx) + s[p + 4 + ch] * fx, bt = s[p + SW * 4 + ch] * (1 - fx) + s[p + SW * 4 + 4 + ch] * fx;
      o[q + ch] = t * (1 - fy) + bt * fy;
    }
    o[q + 3] = 255;
  }
  return out;
}

/** Papier weiß, Schrift dunkler: Helligkeit des Papiers je Bereich schätzen (gegen Schatten), dann Tonwerte spreizen */
export function enhance(img) {
  const { width: W, height: H, data } = img, T = Math.max(16, Math.round(Math.max(W, H) / 40));
  const gw = Math.ceil(W / T), gh = Math.ceil(H / T), bg = new Float32Array(gw * gh);
  for (let ty = 0; ty < gh; ty++) for (let tx = 0; tx < gw; tx++) {
    const vals = [];
    for (let y = ty * T; y < Math.min(H, ty * T + T); y += 3) for (let x = tx * T; x < Math.min(W, tx * T + T); x += 3) vals.push(lum(data, (y * W + x) * 4));
    vals.sort((p, q) => p - q);
    bg[ty * gw + tx] = Math.max(40, vals[Math.floor(vals.length * 0.9)] || 255); // 90 %: das Papier, nicht die Schrift
  }
  const at = (x, y) => bg[Math.max(0, Math.min(gh - 1, y)) * gw + Math.max(0, Math.min(gw - 1, x))];
  const LO = 0.35, HI = 0.86;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = x / T - 0.5, gy = y / T - 0.5, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const b = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    const i = (y * W + x) * 4;
    for (let ch = 0; ch < 3; ch++) {
      const t = Math.max(0, Math.min(1, (data[i + ch] / b - LO) / (HI - LO)));
      data[i + ch] = Math.pow(t, 1.5) * 255; // >1: Mitteltöne (Schrift) dunkler, Papier bleibt weiß
    }
  }
  return img;
}

/** Ganzer Ablauf auf einem Canvas → neues Canvas */
export function scanDocument(canvas, { crop = true, enhance: enh = true } = {}) {
  let img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const corners = crop && findPaper(img);
  if (corners) img = warp(img, corners);
  if (enh) enhance(img);
  const out = document.createElement('canvas');
  out.width = img.width; out.height = img.height;
  out.getContext('2d').putImageData(img, 0, 0);
  out.cropped = !!corners;
  return out;
}
