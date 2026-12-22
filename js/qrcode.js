/*
 * Quick Tap — Self-contained pure-JS QR Code generator (ISO/IEC 18004)
 * Supports Byte mode (UTF-8), Versions 1-10, Error Correction L & M.
 * Renders crisp, scannable QR codes onto HTML5 Canvas with zero external deps.
 */
(function (global) {
  'use strict';

  // GF(256) tables with primitive polynomial 0x11d
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
      const next = new Uint8Array(poly.length + 1);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      res.copyWithin(0, 1);
      res[ecCount - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  // Version tables (V1..V10) for EC level L (1) and M (0)
  // Each entry: [totalCodewords, ecPerBlock, numBlocksG1, dataPerBlockG1, numBlocksG2, dataPerBlockG2]
  const VERSION_SPECS = {
    M: [
      null,
      [26, 10, 1, 16, 0, 0],     // V1
      [44, 16, 1, 28, 0, 0],     // V2
      [70, 26, 1, 44, 0, 0],     // V3
      [100, 18, 2, 32, 0, 0],    // V4
      [134, 24, 2, 43, 0, 0],    // V5
      [172, 16, 4, 27, 0, 0],    // V6
      [196, 18, 4, 31, 0, 0],    // V7
      [242, 22, 2, 38, 2, 39],   // V8
      [292, 22, 3, 36, 2, 37],   // V9
      [346, 26, 4, 43, 1, 44],   // V10
      [404, 30, 1, 50, 4, 51],   // V11
      [466, 22, 6, 36, 2, 37],   // V12
    ],
    L: [
      null,
      [26, 7, 1, 19, 0, 0],      // V1
      [44, 10, 1, 34, 0, 0],     // V2
      [70, 15, 1, 55, 0, 0],     // V3
      [100, 20, 1, 80, 0, 0],    // V4
      [134, 26, 1, 108, 0, 0],   // V5
      [172, 18, 2, 68, 0, 0],    // V6
      [196, 20, 2, 78, 0, 0],    // V7
      [242, 24, 2, 97, 0, 0],    // V8
      [292, 30, 2, 116, 0, 0],   // V9
      [346, 18, 2, 68, 2, 69],   // V10
      [404, 20, 4, 81, 0, 0],    // V11
      [466, 24, 2, 92, 2, 93],   // V12
    ],
  };

  const ALIGN_POS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
    [6, 30, 54],
    [6, 32, 58],
  ];

  // EC level indicator bits: L = 01 (1), M = 00 (0)
  const EC_FORMAT_BITS = { L: 1, M: 0 };

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c < 0xd800 || c >= 0xe000)
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      else {
        i++;
        c = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        out.push(
          0xf0 | (c >> 18),
          0x80 | ((c >> 12) & 0x3f),
          0x80 | ((c >> 6) & 0x3f),
          0x80 | (c & 0x3f)
        );
      }
    }
    return out;
  }

  function dataCapacityBytes(spec) {
    return spec[2] * spec[3] + spec[4] * spec[5];
  }

  function pickVersion(byteLen, ecLevel) {
    const table = VERSION_SPECS[ecLevel];
    for (let v = 1; v <= 12; v++) {
      const capBits = dataCapacityBytes(table[v]) * 8;
      const countBits = v <= 9 ? 8 : 16;
      const needed = 4 + countBits + byteLen * 8;
      if (needed <= capBits) return v;
    }
    return -1;
  }

  function encodeData(bytes, version, ecLevel) {
    const spec = VERSION_SPECS[ecLevel][version];
    const dataCap = dataCapacityBytes(spec);
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    // Byte mode indicator: 0100
    pushBits(0b0100, 4);
    // Character count
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    // Payload bytes
    for (const b of bytes) pushBits(b, 8);
    // Terminator (up to 4 zeros)
    const remaining = dataCap * 8 - bits.length;
    pushBits(0, Math.min(4, Math.max(0, remaining)));
    // Align to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = new Uint8Array(dataCap);
    for (let i = 0; i < bits.length / 8; i++) {
      let val = 0;
      for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
      dataCodewords[i] = val;
    }
    const pads = [0xec, 0x11];
    for (let i = bits.length / 8, p = 0; i < dataCap; i++, p++) {
      dataCodewords[i] = pads[p & 1];
    }

    // Split into blocks and compute RS ECC
    const [, ecPerBlock, g1Count, g1Len, g2Count, g2Len] = spec;
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < g1Count; i++) {
      const blk = dataCodewords.slice(offset, offset + g1Len);
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
      offset += g1Len;
    }
    for (let i = 0; i < g2Count; i++) {
      const blk = dataCodewords.slice(offset, offset + g2Len);
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
      offset += g2Len;
    }

    // Interleave data codewords then ECC codewords
    const out = [];
    const maxDataLen = Math.max(g1Len, g2Len);
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) {
        if (i < blk.length) out.push(blk[i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const blk of ecBlocks) out.push(blk[i]);
    }
    return new Uint8Array(out);
  }

  function makeFormatBits(ecLevel, mask) {
    const data = (EC_FORMAT_BITS[ecLevel] << 3) | mask;
    let rem = data << 10;
    for (let i = 4; i >= 0; i--) {
      if ((rem >>> (i + 10)) & 1) rem ^= 0x537 << i;
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function makeVersionBits(version) {
    let rem = version << 12;
    for (let i = 5; i >= 0; i--) {
      if ((rem >>> (i + 12)) & 1) rem ^= 0x1f25 << i;
    }
    return (version << 12) | rem;
  }

  function buildMatrix(version) {
    const size = version * 4 + 17;
    const mod = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, val) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      mod[r][c] = val ? 1 : 0;
      isFunc[r][c] = 1;
    };

    const drawFinder = (top, left) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = top + dr;
          const c = left + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFunc(r, c, inOuter && (onBorder || inCore));
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const bit = i % 2 === 0 ? 1 : 0;
      if (!isFunc[6][i]) setFunc(6, i, bit);
      if (!isFunc[i][6]) setFunc(i, 6, bit);
    }

    // Alignment patterns
    const pos = ALIGN_POS[version];
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) {
          continue;
        }
        const cr = pos[i];
        const cc = pos[j];
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(cr + dr, cc + dc, dist !== 1);
          }
        }
      }
    }

    // Dark module
    setFunc(size - 8, 8, 1);

    // Reserve format info cells
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        if (!isFunc[8][i]) setFunc(8, i, 0);
        if (!isFunc[i][8]) setFunc(i, 8, 0);
      }
    }
    for (let i = 0; i < 8; i++) {
      if (!isFunc[8][size - 1 - i]) setFunc(8, size - 1 - i, 0);
      if (!isFunc[size - 1 - i][8]) setFunc(size - 1 - i, 8, 0);
    }

    // Version info for V7+
    if (version >= 7) {
      const vbits = makeVersionBits(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vbits >>> i) & 1;
        const a = Math.floor(i / 3);
        const b = size - 11 + (i % 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    return { size, mod, isFunc };
  }

  function placeData(mod, isFunc, codewords) {
    const size = mod.length;
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let up = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < size; step++) {
        const r = up ? size - 1 - step : step;
        for (let k = 0; k < 2; k++) {
          const c = right - k;
          if (!isFunc[r][c]) {
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            mod[r][c] = bit;
          }
        }
      }
      up = !up;
    }
  }

  function maskFn(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function applyMask(baseMod, isFunc, mask) {
    const size = baseMod.length;
    const out = baseMod.map((row) => row.slice());
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && maskFn(mask, r, c)) out[r][c] ^= 1;
      }
    }
    return out;
  }

  function writeFormatBits(mod, ecLevel, mask) {
    const size = mod.length;
    const bits = makeFormatBits(ecLevel, mask);
    // Around top-left finder: bit 14 (MSB) at (8,0) .. bit 0 (LSB) at (0,8)
    for (let i = 0; i <= 5; i++) mod[8][i] = (bits >>> (14 - i)) & 1;
    mod[8][7] = (bits >>> 8) & 1;
    mod[8][8] = (bits >>> 7) & 1;
    mod[7][8] = (bits >>> 6) & 1;
    for (let r = 0; r <= 5; r++) mod[r][8] = (bits >>> r) & 1;
    // Bottom-left finder: bit 14 (MSB) at (size-1,8) .. bit 8 at (size-7,8)
    for (let i = 0; i < 7; i++) mod[size - 1 - i][8] = (bits >>> (14 - i)) & 1;
    // Top-right finder: bit 7 at (8,size-8) .. bit 0 (LSB) at (8,size-1)
    for (let i = 0; i < 8; i++) mod[8][size - 8 + i] = (bits >>> (7 - i)) & 1;
    mod[size - 8][8] = 1;
  }

  function penaltyScore(mod) {
    const size = mod.length;
    let score = 0;

    // Rule 1: runs of 5+
    const checkRun = (len) => (len >= 5 ? len - 2 : 0);
    for (let r = 0; r < size; r++) {
      let runR = 1, runC = 1;
      for (let c = 1; c < size; c++) {
        if (mod[r][c] === mod[r][c - 1]) runR++;
        else { score += checkRun(runR); runR = 1; }
        if (mod[c][r] === mod[c - 1][r]) runC++;
        else { score += checkRun(runC); runC = 1; }
      }
      score += checkRun(runR) + checkRun(runC);
    }

    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = mod[r][c];
        if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    // Rule 3: finder-like patterns
    const pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c <= size - 11; c++) {
        let m1r = true, m2r = true, m1c = true, m2c = true;
        for (let k = 0; k < 11; k++) {
          if (mod[r][c + k] !== pat1[k]) m1r = false;
          if (mod[r][c + k] !== pat2[k]) m2r = false;
          if (mod[c + k][r] !== pat1[k]) m1c = false;
          if (mod[c + k][r] !== pat2[k]) m2c = false;
        }
        if (m1r || m2r) score += 40;
        if (m1c || m2c) score += 40;
      }
    }

    // Rule 4: dark ratio
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) dark += mod[r][c];
    }
    const pct = (dark * 100) / (size * size);
    const fivePct = Math.floor(Math.abs(pct - 50) / 5);
    score += fivePct * 10;

    return score;
  }

  function generate(text, options) {
    const ecLevel = options && options.ecLevel === 'L' ? 'L' : 'M';
    const bytes = toUtf8Bytes(String(text || ''));
    let chosenEc = ecLevel;
    let version = pickVersion(bytes.length, chosenEc);
    if (version < 0 && chosenEc === 'M') {
      chosenEc = 'L';
      version = pickVersion(bytes.length, chosenEc);
    }
    if (version < 0) {
      throw new Error('QR payload too long (max ~360 bytes offline).');
    }

    const codewords = encodeData(bytes, version, chosenEc);
    const { size, mod, isFunc } = buildMatrix(version);
    placeData(mod, isFunc, codewords);

    let bestMask = 0;
    let bestScore = Infinity;
    let bestMatrix = null;
    for (let mask = 0; mask < 8; mask++) {
      const m = applyMask(mod, isFunc, mask);
      writeFormatBits(m, chosenEc, mask);
      const s = penaltyScore(m);
      if (s < bestScore) {
        bestScore = s;
        bestMask = mask;
        bestMatrix = m;
      }
    }
    return { size, modules: bestMatrix, version, mask: bestMask, ecLevel: chosenEc };
  }

  function renderToCanvas(canvas, text, opts) {
    const options = opts || {};
    const sizePx = options.size || 240;
    const quiet = options.margin !== undefined ? options.margin : 4;
    const fg = options.dark || '#000000';
    const bg = options.light || '#ffffff';
    const rounded = Boolean(options.rounded);

    const qr = generate(text, options);
    const total = qr.size + quiet * 2;
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = sizePx * dpr;
    canvas.height = sizePx * dpr;
    canvas.style.width = sizePx + 'px';
    canvas.style.height = sizePx + 'px';

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, sizePx, sizePx);

    const scale = sizePx / total;
    ctx.fillStyle = fg;

    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (!qr.modules[r][c]) continue;
        const x = (c + quiet) * scale;
        const y = (r + quiet) * scale;
        if (rounded && scale >= 4) {
          const rad = scale * 0.22;
          const w = scale + 0.15;
          ctx.beginPath();
          ctx.moveTo(x + rad, y);
          ctx.arcTo(x + w, y, x + w, y + w, rad);
          ctx.arcTo(x + w, y + w, x, y + w, rad);
          ctx.arcTo(x, y + w, x, y, rad);
          ctx.arcTo(x, y, x + w, y, rad);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(x + scale) - Math.floor(x), Math.ceil(y + scale) - Math.floor(y));
        }
      }
    }
    return qr;
  }

  global.QuickTapQR = { generate, renderToCanvas };
})(window);
