/**
 * Lightweight local OCR for printed / marker-written truck labels.
 *
 * Scope is intentionally narrow: T-01 and T-02 on a light sheet of paper.
 * The recognizer runs fully in the browser (zero network / zero extra deps):
 *   1. grayscale + local adaptive threshold (robust to uneven lighting)
 *   2. connected-component segmentation
 *   3. structural glyph classification (T, dash, 0/O, 1/I, 2)
 *   4. sequence validation (T -> dash -> 0 -> 1/2) with geometry constraints
 *
 * The camera frame is drawn unmirrored, so CSS preview mirroring never flips
 * the pixels that are actually analysed.
 */

export type TruckLabelCode = 'T-01' | 'T-02';

export interface TruckLabelDetection {
  truckId: TruckLabelCode;
  raw: string;
  confidence: number;
}

export interface OcrGlyphDebug {
  kind: GlyphKind;
  score: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OcrCandidateDebug {
  code: string;
  glyphs: string;
  reason: string;
}

export interface TruckLabelDebug {
  width: number;
  height: number;
  /** Grayscale frame (debug only). */
  gray: ImageData | null;
  /** Adaptive-threshold mask of the pass that produced the best result (debug only). */
  binary: ImageData | null;
  pass: string;
  rawComponents: number;
  keptComponents: number;
  glyphs: OcrGlyphDebug[];
  candidates: OcrCandidateDebug[];
  rejectReason: string | null;
}

export interface TruckLabelAnalysis {
  detection: TruckLabelDetection | null;
  debug: TruckLabelDebug;
}

/**
 * 960 px keeps small labels readable when a phone camera delivers 720p/1080p.
 * The loop runs every ~180 ms, so the extra pixels are still cheap.
 */
const WORK_MAX_SIDE = 960;

/** Maps the usual OCR lookalikes and separators to the canonical T-01/T-02 form. */
export function normalizeTruckLabel(raw: string): TruckLabelCode | null {
  if (!raw) return null;
  const upper = raw
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, '-');

  // Normalize only lookalike characters that can appear in this code family.
  const compact = upper
    .replace(/[^A-Z0-9|]/g, '')
    .replace(/[OQ]/g, '0')
    .replace(/[IL|]/g, '1')
    .replace(/Z/g, '2');

  const match = compact.match(/T0([12])/);
  return match ? (`T-0${match[1]}` as TruckLabelCode) : null;
}

type GlyphKind = 'T' | 'DASH' | 'ZERO' | 'ONE' | 'TWO';

interface Glyph {
  kind: GlyphKind;
  score: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bw: number;
  bh: number;
  cx: number;
  cy: number;
}

interface RawComponent {
  pixels: number[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bw: number;
  bh: number;
  area: number;
  frameW: number;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** 5x7 coarse glyph templates (rows separated by /) for digit lookalike rejection. */
const flattenTemplate = (pattern: string) => pattern.replace(/\//g, '');
const TWO_TEMPLATES = [
  '#####/##.##/#..##/..###/.###./###../#####', // regular sans
  '#####/#####/##.##/..###/.###./#####/#####', // bold sans
  '.####/##..#/....#/....#/..##./.##../#####', // thin marker
  '####./#..##/#..##/...#./..##./.##../#####', // marker
  '####./##.##/#..##/...##/..##./###../#####', // marker
  '#####/#####/...##/..###/..##./.####/#####', // serif / rotated
  '.###./#####/.#.##/..##./.##../#####/#####', // rounded print
].map(flattenTemplate);
const OTHER_DIGIT_TEMPLATES = [
  '#####/#####/..###/..###/...##/#####/#####', // 3 sans
  '#####/#..##/....#/....#/....#/#..##/####.', // 3 marker
  '#####/#####/..###/.####/...##/#####/#####', // 3 rounded/bold
  '#####/#####/####./#####/...##/#####/#####', // 5 sans
  '#####/#####/...../####./...../#####/#####', // 5 thin
].map(flattenTemplate);

function gridSimilarity(flatGrid: string, flatTemplate: string): number {
  let intersection = 0;
  let union = 0;
  for (let i = 0; i < 35; i += 1) {
    const a = flatGrid.charCodeAt(i) === 35; // '#'
    const b = flatTemplate.charCodeAt(i) === 35;
    if (a && b) intersection += 1;
    if (a || b) union += 1;
  }
  return union > 0 ? intersection / union : 0;
}

function bandCoverage(
  mask: Uint8Array,
  bw: number,
  yStart: number,
  yEnd: number,
): { coverage: number; meanWidth: number } {
  const colsHit = new Uint8Array(bw);
  let widthSum = 0;
  const start = Math.max(0, yStart);
  const end = Math.min(mask.length / bw, yEnd);
  const rows = Math.max(1, end - start);
  for (let y = start; y < end; y += 1) {
    const offset = y * bw;
    let rowCount = 0;
    for (let x = 0; x < bw; x += 1) {
      if (mask[offset + x]) {
        rowCount += 1;
        colsHit[x] = 1;
      }
    }
    widthSum += rowCount;
  }
  let hit = 0;
  for (let x = 0; x < bw; x += 1) hit += colsHit[x];
  return {
    coverage: hit / Math.max(1, bw),
    meanWidth: widthSum / Math.max(1, rows * bw),
  };
}

function countHoles(mask: Uint8Array, bw: number, bh: number): { count: number; largest: number } {
  const pw = bw + 2;
  const ph = bh + 2;
  const grid = new Uint8Array(pw * ph);
  for (let y = 0; y < bh; y += 1) {
    const src = y * bw;
    const dst = (y + 1) * pw + 1;
    for (let x = 0; x < bw; x += 1) {
      if (mask[src + x]) grid[dst + x] = 1;
    }
  }

  const visited = new Uint8Array(pw * ph);
  const queue = new Int32Array(pw * ph);
  const flood = (start: number): number => {
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    let area = 0;
    while (head < tail) {
      const p = queue[head++];
      const px = p % pw;
      const py = (p - px) / pw;
      if (grid[p] === 0) area += 1;
      if (px > 0) {
        const n = p - 1;
        if (!visited[n] && grid[n] === 0) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (px < pw - 1) {
        const n = p + 1;
        if (!visited[n] && grid[n] === 0) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (py > 0) {
        const n = p - pw;
        if (!visited[n] && grid[n] === 0) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (py < ph - 1) {
        const n = p + pw;
        if (!visited[n] && grid[n] === 0) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    return area;
  };

  // Mark the exterior white region first (padding border is guaranteed white).
  flood(0);

  let count = 0;
  let largest = 0;
  for (let p = 0; p < grid.length; p += 1) {
    if (grid[p] === 0 && !visited[p]) {
      const area = flood(p);
      if (area >= Math.max(4, Math.round(bw * bh * 0.02))) {
        count += 1;
        largest = Math.max(largest, area);
      }
    }
  }
  return { count, largest };
}

/** 5x7 occupancy grid; optional horizontal shear helps rotated camera glyphs. */
function buildOccupancyGrid(
  mask: Uint8Array,
  bw: number,
  bh: number,
  shear = 0,
): string {
  const darkCount = new Float32Array(35);
  const totalCount = new Float32Array(35);
  for (let y = 0; y < bh; y += 1) {
    const gy = Math.min(6, Math.floor((y * 7 + 6) / bh));
    const shift = shear * (y - bh / 2);
    for (let x = 0; x < bw; x += 1) {
      const sx = x - shift;
      if (sx < 0 || sx >= bw) continue;
      const gx = Math.min(4, Math.floor((sx * 5 + 4) / bw));
      const cell = gy * 5 + gx;
      totalCount[cell] += 1;
      if (mask[y * bw + x]) darkCount[cell] += 1;
    }
  }
  let grid = '';
  for (let gy = 0; gy < 7; gy += 1) {
    if (gy > 0) grid += '/';
    for (let gx = 0; gx < 5; gx += 1) {
      const cell = gy * 5 + gx;
      grid += totalCount[cell] > 0 && darkCount[cell] / totalCount[cell] >= 0.08 ? '#' : '.';
    }
  }
  return grid;
}

function classifyComponent(comp: RawComponent): Glyph | null {
  const { bw, bh, area, pixels, x0, y0, x1, y1 } = comp;
  if (bw < 3 || bh < 1 || area < 3) return null;

  const mask = new Uint8Array(bw * bh);
  for (const p of pixels) {
    const x = (p % comp.frameW) - x0;
    const y = ((p - (p % comp.frameW)) / comp.frameW) - y0;
    if (x >= 0 && x < bw && y >= 0 && y < bh) mask[y * bw + x] = 1;
  }

  const aspect = bw / bh;
  const fill = area / (bw * bh);

  const rowCounts = new Int32Array(bh);
  const colCounts = new Int32Array(bw);
  for (let y = 0; y < bh; y += 1) {
    const offset = y * bw;
    for (let x = 0; x < bw; x += 1) {
      if (mask[offset + x]) {
        rowCounts[y] += 1;
        colCounts[x] += 1;
      }
    }
  }
  let maxRowWidth = 0;
  for (let y = 0; y < bh; y += 1) maxRowWidth = Math.max(maxRowWidth, rowCounts[y] / bw);
  let maxColHeight = 0;
  for (let x = 0; x < bw; x += 1) maxColHeight = Math.max(maxColHeight, colCounts[x] / bh);

  const topEnd = Math.max(2, Math.round(bh * 0.3));
  const bottomStart = Math.min(bh - 2, Math.round(bh * 0.7));
  const lowerStart = Math.min(bh - 2, Math.round(bh * 0.42));
  const top = bandCoverage(mask, bw, 0, topEnd);
  const bottom = bandCoverage(mask, bw, bottomStart, bh);
  const lower = bandCoverage(mask, bw, lowerStart, bh);

  // Vertical coverage on the left/right edges helps recognise a marker-drawn
  // zero whose loop is slightly open, while rejecting a "3" (no left edge).
  const leftLimit = Math.max(1, Math.round(bw * 0.32));
  const rightStart = Math.min(bw - 1, Math.round(bw * 0.68));
  let leftRows = 0;
  let rightRows = 0;
  for (let y = 0; y < bh; y += 1) {
    let leftHit = 0;
    let rightHit = 0;
    for (let x = 0; x < bw; x += 1) {
      if (!mask[y * bw + x]) continue;
      if (x < leftLimit) leftHit = 1;
      if (x >= rightStart) rightHit = 1;
    }
    leftRows += leftHit;
    rightRows += rightHit;
  }
  const leftCoverage = leftRows / Math.max(1, bh);
  const rightCoverage = rightRows / Math.max(1, bh);

  // Count dark runs per row in the middle band. A ring/zero has two runs
  // (left + right stroke), while a "2" or "1" mostly has one.
  let maxMiddleRuns = 0;
  let middleTwoRunRows = 0;
  const midStart = Math.floor(bh * 0.24);
  const midEnd = Math.ceil(bh * 0.76);
  for (let y = midStart; y < midEnd; y += 1) {
    let runs = 0;
    let inRun = false;
    for (let x = 0; x < bw; x += 1) {
      const isDark = mask[y * bw + x] === 1;
      if (isDark && !inRun) runs += 1;
      inRun = isDark;
    }
    if (runs > maxMiddleRuns) maxMiddleRuns = runs;
    if (runs >= 2) middleTwoRunRows += 1;
  }
  const middleTwoRunRatio = middleTwoRunRows / Math.max(1, midEnd - midStart);

  const topEndY = Math.max(2, Math.round(bh * 0.38));
  let topRowMax = 0;
  let topRowSum = 0;
  for (let y = 0; y < Math.min(bh, topEndY); y += 1) {
    if (rowCounts[y] > topRowMax) topRowMax = rowCounts[y];
    topRowSum += rowCounts[y];
  }
  let lowerRowMax = 0;
  let lowerRowSum = 0;
  let lowerRowCount = 0;
  for (let y = lowerStart; y < bh; y += 1) {
    if (rowCounts[y] > lowerRowMax) lowerRowMax = rowCounts[y];
    lowerRowSum += rowCounts[y];
    lowerRowCount += 1;
  }

  // Centre void helps detect rings / zeros even when the marker loop is slightly open.
  let centerDark = 0;
  let centerTotal = 0;
  const cx0 = Math.floor(bw * 0.28);
  const cx1 = Math.ceil(bw * 0.72);
  const cy0 = Math.floor(bh * 0.28);
  const cy1 = Math.ceil(bh * 0.72);
  for (let y = cy0; y < cy1; y += 1) {
    for (let x = cx0; x < cx1; x += 1) {
      centerTotal += 1;
      centerDark += mask[y * bw + x];
    }
  }
  const centerVoid = 1 - centerDark / Math.max(1, centerTotal);

  // Stem centroid for T: vertical lower stroke should sit near the centre.
  let stemXSum = 0;
  let stemPixels = 0;
  for (let y = lowerStart; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      if (mask[y * bw + x]) {
        stemXSum += x + 0.5;
        stemPixels += 1;
      }
    }
  }
  const stemCentroidX = stemPixels > 0 ? stemXSum / stemPixels / bw : 0.5;
  const holes = countHoles(mask, bw, bh);

  const base = { x0, y0, x1, y1, bw, bh, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };

  // Horizontal bar: hyphen / dash. Line-height validation happens at sequence level.
  // Small fragments are accepted too: a thin marker dash on a real camera can
  // break into two short bars, so let the T→dash→0→1/2 sequence validate them.
  const dashBySolidBar = aspect >= 1.35 && fill >= 0.3 && maxRowWidth >= 0.55;
  const dashByFragment =
    aspect >= 0.9 &&
    fill >= 0.16 &&
    maxRowWidth >= 0.5 &&
    bh <= Math.max(6, Math.round(bw * 0.35));
  if (dashBySolidBar || dashByFragment) {
    const score = clamp01(0.62 + (aspect - 1.35) * 0.08 + fill * 0.08);
    return { ...base, kind: 'DASH', score: Math.min(0.95, Math.max(0.5, score)) };
  }
  if (bh < 8) return null;

  // T: wide top bar + narrow centre stem (tolerates serif and heavy display fonts).
  const strongStem =
    lower.meanWidth <= 0.4 && top.meanWidth / Math.max(lower.meanWidth, 0.03) >= 1.65;
  const heavyStem =
    lower.meanWidth <= 0.56 &&
    top.meanWidth >= 0.58 &&
    top.meanWidth / Math.max(lower.meanWidth, 0.03) >= 1.55 &&
    bottom.coverage <= 0.78;
  const baselineT =
    aspect >= 0.52 &&
    aspect <= 1.4 &&
    top.coverage >= 0.62 &&
    top.meanWidth >= 0.28 &&
    (strongStem || heavyStem) &&
    stemCentroidX >= 0.26 &&
    stemCentroidX <= 0.74;
  // A small camera rotation lowers the top-band column coverage; the row-mass
  // ratio (wide top bar vs narrow stem) is rotation-tolerant. The aspect and
  // coverage floors keep a slanted digit "1" from being mistaken for a T.
  const topBandMean = topRowSum / Math.max(1, Math.min(bh, topEndY));
  const lowerBandMean = lowerRowSum / Math.max(1, lowerRowCount);
  const rotatedT =
    aspect >= 0.5 &&
    aspect <= 1.75 &&
    top.coverage >= 0.9 &&
    top.meanWidth >= 0.2 &&
    topRowMax / Math.max(1, bw) >= 0.5 &&
    lowerRowMax / Math.max(1, bw) <= 0.35 &&
    lower.meanWidth <= 0.3 &&
    topBandMean >= lowerBandMean * 1.7 &&
    bottom.coverage <= 0.42 &&
    stemCentroidX >= 0.18 &&
    stemCentroidX <= 0.82;
  if (baselineT) {
    const topCovScore = clamp01((top.coverage - 0.55) / 0.4);
    const topWidthScore = clamp01((top.meanWidth - 0.26) / 0.3);
    const stemScore = clamp01((0.42 - lower.meanWidth) / 0.28);
    const ratioScore = clamp01((top.meanWidth / Math.max(lower.meanWidth, 0.03) - 1.55) / 2);
    const centroidScore = clamp01(1 - Math.abs(stemCentroidX - 0.5) / 0.3);
    const score = clamp01(
      topCovScore * 0.25 + topWidthScore * 0.25 + stemScore * 0.25 + ratioScore * 0.15 + centroidScore * 0.1,
    );
    if (score >= 0.42) return { ...base, kind: 'T', score: Math.max(0.55, score) };
  }
  if (rotatedT) return { ...base, kind: 'T', score: 0.62 };

  // One / I / l: narrow vertical stroke, or a serif "1" whose stem spans
  // (nearly) the full glyph height. Checked before zero so serif ones aren't
  // mistaken for open-centre rings.
  const narrowOne = aspect <= 0.55;
  const oneByThinStem =
    holes.count === 0 &&
    aspect <= 1.0 &&
    lower.meanWidth <= (narrowOne ? 0.58 : 0.38) &&
    lowerRowMax / Math.max(1, bw) <= (narrowOne ? 0.65 : 0.5) &&
    maxMiddleRuns <= 1 &&
    middleTwoRunRatio <= 0.2 &&
    top.meanWidth <= 0.8 &&
    top.coverage <= 0.95 &&
    (aspect <= 0.62 || (bottom.meanWidth <= 0.32 && bottom.coverage <= 0.82));
  // A slightly rotated/skewed serif "1" can show two runs in the middle rows
  // because its flag is sheared away from the stem; the narrow lower stem and
  // low bottom coverage separate it from a "2" or an open "0" loop.
  const oneBySlantedStem =
    holes.count === 0 &&
    aspect >= 0.28 &&
    aspect <= 0.9 &&
    maxMiddleRuns <= 2 &&
    lower.meanWidth <= 0.45 &&
    lowerRowMax / Math.max(1, bw) <= 0.55 &&
    top.meanWidth <= 0.62 &&
    top.coverage <= 0.9 &&
    bottom.meanWidth <= 0.45 &&
    bottom.coverage <= 0.55;
  if (
    ((holes.count === 0 &&
      aspect <= 0.95 &&
      top.meanWidth <= 0.85 &&
      lower.meanWidth <= 0.85 &&
      ((aspect <= 0.56 && maxColHeight >= 0.6) ||
        (aspect <= 0.42 && maxColHeight >= 0.45 && lower.meanWidth <= 0.45) ||
        (maxColHeight >= 0.93 && aspect <= 0.95 && top.coverage <= 0.85))) ||
      oneByThinStem ||
      oneBySlantedStem)
  ) {
    const score = clamp01(0.62 + (0.56 - Math.min(aspect, 0.56)) * 0.45 + (maxColHeight - 0.6) * 0.2);
    return { ...base, kind: 'ONE', score: Math.min(0.95, 0.65 + score * 0.3) };
  }

  // Zero / O: a closed ring, or an almost-closed marker loop with a clear
  // centre void and two runs (left + right stroke) in the middle rows.
  if (aspect >= 0.36 && aspect <= 1.22) {
    const ringByHole = holes.count >= 1 && holes.largest >= Math.max(4, bw * bh * 0.02);
    const ringByCoverage =
      holes.count === 0 &&
      centerVoid >= 0.25 &&
      maxMiddleRuns >= 2 &&
      middleTwoRunRatio >= 0.55 &&
      top.coverage >= 0.35 &&
      bottom.coverage >= 0.35 &&
      leftCoverage >= 0.5 &&
      rightCoverage >= 0.5 &&
      maxRowWidth >= 0.45;
    if (ringByHole || ringByCoverage) return { ...base, kind: 'ZERO', score: ringByHole ? 0.9 : 0.74 };
  }

  // Two: top curve + diagonal + strong bottom bar, no enclosed hole.
  if (
    aspect >= 0.32 &&
    aspect <= 1.25 &&
    holes.count === 0 &&
    top.coverage >= 0.48 &&
    bottom.coverage >= 0.55 &&
    bottom.meanWidth >= 0.22 &&
    maxRowWidth >= 0.52 &&
    centerVoid >= 0.08 &&
    centerVoid <= 0.97
  ) {
    let bestTwo = 0;
    for (const shear of [0, -0.18, 0.18, -0.34, 0.34]) {
      const flatGrid = buildOccupancyGrid(mask, bw, bh, shear).replace(/\//g, '');
      let twoAtShear = 0;
      for (const tpl of TWO_TEMPLATES) twoAtShear = Math.max(twoAtShear, gridSimilarity(flatGrid, tpl));
      let otherAtShear = 0;
      for (const tpl of OTHER_DIGIT_TEMPLATES) {
        otherAtShear = Math.max(otherAtShear, gridSimilarity(flatGrid, tpl));
      }
      if (twoAtShear >= 0.74 && twoAtShear + 0.005 >= otherAtShear) {
        bestTwo = Math.max(bestTwo, twoAtShear);
      }
    }
    const looksLikeTwo = bestTwo >= 0.74;
    const bottomScore = clamp01((bottom.coverage - 0.5) / 0.4);
    const bottomWidthScore = clamp01((bottom.meanWidth - 0.2) / 0.36);
    const topScore = clamp01((top.coverage - 0.42) / 0.48);
    const score = clamp01(bottomScore * 0.4 + bottomWidthScore * 0.35 + topScore * 0.25);
    if (looksLikeTwo && score >= 0.36) return { ...base, kind: 'TWO', score: Math.max(0.56, score) };
  }

  return null;
}

interface ThresholdPass {
  name: string;
  contrast: number;
  minDelta: number;
}

const THRESHOLD_PASSES: ThresholdPass[] = [
  { name: 'normal', contrast: 0.14, minDelta: 15 },
  { name: 'sensitive', contrast: 0.085, minDelta: 9 },
];

interface PassResult {
  name: string;
  detection: TruckLabelDetection | null;
  rawComponents: number;
  keptComponents: number;
  glyphs: Glyph[];
  candidates: OcrCandidateDebug[];
  rejectReason: string | null;
  dark: Uint8Array;
}

function detectFromBinary(
  dark: Uint8Array,
  w: number,
  h: number,
  collectDebug: boolean,
): PassResult {
  // 3) Connected components (4-connectivity) on dark strokes.
  const raw: RawComponent[] = [];
  const stack = new Int32Array(w * h);
  let rawComponents = 0;
  for (let idx = 0; idx < w * h; idx += 1) {
    if (dark[idx] !== 1) continue;
    rawComponents += 1;
    let sp = 0;
    stack[sp++] = idx;
    dark[idx] = 2;
    const pixels: number[] = [];
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    while (sp > 0) {
      const p = stack[--sp];
      pixels.push(p);
      const px = p % w;
      const py = (p - px) / w;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (px > 0 && dark[p - 1] === 1) {
        dark[p - 1] = 2;
        stack[sp++] = p - 1;
      }
      if (px < w - 1 && dark[p + 1] === 1) {
        dark[p + 1] = 2;
        stack[sp++] = p + 1;
      }
      if (py > 0 && dark[p - w] === 1) {
        dark[p - w] = 2;
        stack[sp++] = p - w;
      }
      if (py < h - 1 && dark[p + w] === 1) {
        dark[p + w] = 2;
        stack[sp++] = p + w;
      }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const area = pixels.length;
    const aspect = bw / bh;
    const isFlatBar = aspect >= 1.25 && bh >= 1 && bw >= 4 && area >= 3;
    const isGlyph = bh >= 8 && bw >= 3 && area >= 10;
    if (
      (isFlatBar || isGlyph) &&
      bw <= w * 0.65 &&
      bh <= h * 0.9 &&
      area <= w * h * 0.25
    ) {
      raw.push({
        pixels,
        x0: minX,
        y0: minY,
        x1: maxX,
        y1: maxY,
        bw,
        bh,
        area,
        frameW: w,
      });
    }
  }

  // Keep the most substantial components to bound runtime on noisy frames.
  if (raw.length > 180) raw.sort((a, b) => b.area - a.area).splice(180);

  const glyphs: Glyph[] = [];
  for (const comp of raw) {
    const glyph = classifyComponent(comp);
    if (glyph) glyphs.push(glyph);
  }
  if (glyphs.length > 1) glyphs.sort((a, b) => a.cx - b.cx);

  const candidates: OcrCandidateDebug[] = [];
  const addCandidate = (candidate: OcrCandidateDebug) => {
    if (!collectDebug) return;
    if (candidates.length >= 18) candidates.shift();
    candidates.push(candidate);
  };

  let best: { detection: TruckLabelDetection; score: number } | null = null;
  let rejectReason: string | null = null;

  if (glyphs.length < 4) {
    rejectReason = `Hanya ${glyphs.length} glyph terklasifikasi (butuh T, -, 0, 1/2)`;
  } else {
    // 4) Find T -> DASH -> ZERO -> ONE/TWO sequences with measured geometry.
    const cap = Math.min(glyphs.length, 40);
    for (let ti = 0; ti < cap; ti += 1) {
      const t = glyphs[ti];
      if (t.kind !== 'T') continue;
      for (let di = ti + 1; di < Math.min(glyphs.length, ti + 9); di += 1) {
        const dash = glyphs[di];
        if (dash.kind !== 'DASH') continue;
        const gapTD = dash.x0 - t.x1;
        if (gapTD < -t.bh * 0.25 || gapTD > t.bh * 1.65) continue;
        for (let zi = di + 1; zi < Math.min(glyphs.length, di + 9); zi += 1) {
          const zero = glyphs[zi];
          if (zero.kind !== 'ZERO') continue;
          const gapDZ = zero.x0 - dash.x1;
          if (gapDZ < -zero.bh * 0.25 || gapDZ > zero.bh * 1.6) continue;
          for (let oi = zi + 1; oi < Math.min(glyphs.length, zi + 9); oi += 1) {
            const one = glyphs[oi];
            if (one.kind !== 'ONE' && one.kind !== 'TWO') continue;
            const gapZO = one.x0 - zero.x1;

            const digit = one.kind === 'ONE' ? '1' : '2';
            const truckId = `T-0${digit}` as TruckLabelCode;
            const glyphSeq = `T→-→0→${one.kind === 'ONE' ? '1' : '2'}`;
            let reason = '';

            if (gapZO < -zero.bh * 0.25 || gapZO > zero.bh * 1.85) {
              reason = `jarak 0–digit ${Math.round(gapZO)}px`;
            }

            const heights = [t.bh, zero.bh, one.bh];
            const maxH = Math.max(...heights);
            const minH = Math.min(...heights);
            if (!reason && (minH < 7 || maxH / minH > 1.9)) {
              reason = `rasio tinggi ${(maxH / Math.max(1, minH)).toFixed(2)}`;
            }

            const baseH = maxH;
            if (!reason && (dash.bh > baseH * 0.6 || dash.bw > baseH * 2.6)) {
              reason = `dash ${dash.bw}×${dash.bh}px terlalu besar`;
            }

            const lineCy = (t.cy + zero.cy + one.cy) / 3;
            if (!reason) {
              const maxOff = Math.max(
                Math.abs(t.cy - lineCy),
                Math.abs(zero.cy - lineCy),
                Math.abs(one.cy - lineCy),
              );
              const dashOff = Math.abs(dash.cy - lineCy);
              if (maxOff > baseH * 0.4 || dashOff > baseH * 0.6) {
                reason = `garis tidak sejajar (offset ${Math.round(Math.max(maxOff, dashOff))}px)`;
              }
            }

            if (!reason) {
              const span = one.x1 - t.x0;
              if (span > baseH * 7.0 || span < baseH * 1.2) {
                reason = `span ${Math.round(span)}px vs tinggi ${baseH}px`;
              }
            }

            const geometryScore = clamp01(
              1 - (maxH / Math.max(1, minH) - 1) * 0.85 - (Math.abs(dash.cy - lineCy) / Math.max(baseH, 1)) * 0.75,
            );
            const confidence = clamp01(
              (t.score * 0.28 + dash.score * 0.16 + zero.score * 0.28 + one.score * 0.28) *
                (0.73 + geometryScore * 0.27),
            );
            if (!reason && confidence < 0.5) {
              reason = `confidence ${confidence.toFixed(2)} rendah`;
            }

            if (reason) {
              addCandidate({ code: truckId, glyphs: glyphSeq, reason });
              continue;
            }

            addCandidate({ code: truckId, glyphs: glyphSeq, reason: `lolos (${confidence.toFixed(2)})` });
            const detection: TruckLabelDetection = {
              truckId,
              raw: truckId,
              confidence,
            };
            if (!best || confidence > best.score) best = { detection, score: confidence };
          }
        }
      }
    }
    if (!best && collectDebug && candidates.length === 0) {
      // The distance pre-filters above reject a sequence before it can become
      // a candidate; surface one ordered T→DASH→ZERO→digit combination so the
      // Debug OCR panel can still show why the geometry filter stopped it.
      fallback: for (let ti = 0; ti < cap; ti += 1) {
        const t = glyphs[ti];
        if (t.kind !== 'T') continue;
        for (let di = ti + 1; di < Math.min(glyphs.length, ti + 13); di += 1) {
          const dash = glyphs[di];
          if (dash.kind !== 'DASH') continue;
          const gapTD = dash.x0 - t.x1;
          for (let zi = di + 1; zi < Math.min(glyphs.length, di + 13); zi += 1) {
            const zero = glyphs[zi];
            if (zero.kind !== 'ZERO') continue;
            const gapDZ = zero.x0 - dash.x1;
            for (let oi = zi + 1; oi < Math.min(glyphs.length, zi + 13); oi += 1) {
              const one = glyphs[oi];
              if (one.kind !== 'ONE' && one.kind !== 'TWO') continue;
              const digit = one.kind === 'ONE' ? '1' : '2';
              const reason =
                gapTD < -t.bh * 0.25 || gapTD > t.bh * 1.65
                  ? `jarak T–- ${Math.round(gapTD)}px (prefilter)`
                  : `jarak -–0 ${Math.round(gapDZ)}px (prefilter)`;
              addCandidate({
                code: `T-0${digit}`,
                glyphs: `T→-→0→${digit}`,
                reason,
              });
              break fallback;
            }
          }
        }
      }
    }
    if (!best) {
      rejectReason = candidates.length
        ? `Semua kandidat ditolak filter geometri (${candidates.length} kandidat)`
        : 'Urutan T→-→0→1/2 tidak ditemukan';
    }
  }

  return {
    name: '',
    detection: best?.detection ?? null,
    rawComponents,
    keptComponents: raw.length,
    glyphs,
    candidates,
    rejectReason,
    dark,
  };
}

function analyzeTruckLabel(
  image: ImageData,
  options: { debug?: boolean } = {},
): TruckLabelAnalysis {
  const collectDebug = !!options.debug;
  const w = image.width;
  const h = image.height;
  const emptyDebug: TruckLabelDebug = {
    width: w,
    height: h,
    gray: null,
    binary: null,
    pass: 'none',
    rawComponents: 0,
    keptComponents: 0,
    glyphs: [],
    candidates: [],
    rejectReason: w < 80 || h < 60 ? 'Frame terlalu kecil' : null,
  };
  if (w < 80 || h < 60) return { detection: null, debug: emptyDebug };

  const n = w * h;
  const rgba = image.data;

  // 1) Grayscale
  const gray = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }

  // 2) Integral image for local adaptive threshold.
  const iw = w + 1;
  const integral = new Uint32Array(iw * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let rowSum = 0;
    const rowOffset = y * w;
    const prevRow = y * iw;
    const curRow = (y + 1) * iw;
    for (let x = 0; x < w; x += 1) {
      rowSum += gray[rowOffset + x];
      integral[curRow + x + 1] = integral[prevRow + x + 1] + rowSum;
    }
  }

  const radius = Math.max(10, Math.round(Math.min(w, h) / 16));
  const passes: PassResult[] = [];

  for (const pass of THRESHOLD_PASSES) {
    const dark = new Uint8Array(n);
    for (let y = 0; y < h; y += 1) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(h - 1, y + radius);
      const rowOffset = y * w;
      for (let x = 0; x < w; x += 1) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(w - 1, x + radius);
        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum =
          integral[(y1 + 1) * iw + (x1 + 1)] -
          integral[y0 * iw + (x1 + 1)] -
          integral[(y1 + 1) * iw + x0] +
          integral[y0 * iw + x0];
        const mean = sum / area;
        const threshold = mean - Math.max(pass.minDelta, mean * pass.contrast);
        if (gray[rowOffset + x] < threshold) dark[rowOffset + x] = 1;
      }
    }
    const result = detectFromBinary(dark, w, h, collectDebug);
    result.name = pass.name;
    passes.push(result);
  }

  // Prefer a confirmed detection; otherwise show the pass that saw the most glyphs.
  let chosen: PassResult | null = null;
  for (const pass of passes) {
    if (!pass.detection) continue;
    if (!chosen || !chosen.detection || pass.detection.confidence > chosen.detection.confidence) {
      chosen = pass;
    }
  }
  if (!chosen) {
    for (const pass of passes) {
      if (!chosen || pass.glyphs.length > chosen.glyphs.length) chosen = pass;
    }
  }
  chosen = chosen ?? passes[0];

  let grayImage: ImageData | null = null;
  let binaryImage: ImageData | null = null;
  if (collectDebug) {
    const grayRgba = new Uint8ClampedArray(n * 4);
    const binaryRgba = new Uint8ClampedArray(n * 4);
    for (let i = 0, p = 0; i < n; i += 1, p += 4) {
      const g = gray[i];
      grayRgba[p] = g;
      grayRgba[p + 1] = g;
      grayRgba[p + 2] = g;
      grayRgba[p + 3] = 255;
      const binary = chosen.dark[i] ? 0 : 255;
      binaryRgba[p] = binary;
      binaryRgba[p + 1] = binary;
      binaryRgba[p + 2] = binary;
      binaryRgba[p + 3] = 255;
    }
    grayImage = new ImageData(grayRgba, w, h);
    binaryImage = new ImageData(binaryRgba, w, h);
  }

  const debugGlyphs: OcrGlyphDebug[] = chosen.glyphs.slice(0, 24).map((glyph) => ({
    kind: glyph.kind,
    score: Number(glyph.score.toFixed(2)),
    x: glyph.x0,
    y: glyph.y0,
    w: glyph.bw,
    h: glyph.bh,
  }));

  return {
    detection: chosen.detection,
    debug: {
      width: w,
      height: h,
      gray: grayImage,
      binary: binaryImage,
      pass: chosen.name,
      rawComponents: chosen.rawComponents,
      keptComponents: chosen.keptComponents,
      glyphs: debugGlyphs,
      candidates: chosen.candidates,
      rejectReason: chosen.detection ? null : chosen.rejectReason,
    },
  };
}

/** Recognizes T-01/T-02 from a pre-scaled ImageData (useful for tests). */
export function recognizeTruckLabel(image: ImageData): TruckLabelDetection | null {
  return analyzeTruckLabel(image).detection;
}

/** Same as recognizeTruckLabel, plus frame/glyph diagnostics for the Debug OCR panel. */
export function recognizeTruckLabelWithDebug(image: ImageData): TruckLabelAnalysis {
  return analyzeTruckLabel(image, { debug: true });
}

/** Draws the current raw video frame (unmirrored) and runs local label OCR. */
export function recognizeTruckLabelFromVideo(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): TruckLabelDetection | null {
  const analysis = recognizeTruckLabelFromVideoWithDebug(video, canvas, ctx, false);
  return analysis?.detection ?? null;
}

/**
 * Video-frame variant used by the optional Debug OCR panel.
 * Passing includeDebug=false keeps the fast path allocation-free (no ImageData copies).
 */
export function recognizeTruckLabelFromVideoWithDebug(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  includeDebug = true,
): TruckLabelAnalysis | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || video.readyState < 2) return null;

  const scale = Math.min(1, WORK_MAX_SIDE / Math.max(vw, vh));
  const w = Math.max(80, Math.round(vw * scale));
  const h = Math.max(60, Math.round(vh * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.drawImage(video, 0, 0, w, h);
  const frame = ctx.getImageData(0, 0, w, h);
  return analyzeTruckLabel(frame, { debug: includeDebug });
}
