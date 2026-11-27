import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptiveThresholdBradley,
  denoiseGrayscaleEdgePreserving,
  detectTableStructureFromBinary,
  enhanceContrastPercentile,
  estimateSkewAngleDegrees,
  preprocessGrayscaleForBengaliOcr,
  rgbaToGrayscale,
  rotateGrayscaleBilinear,
} from './imagePreprocessing';

test('rgbaToGrayscale converts RGBA pixels to Rec.601 grayscale', () => {
  const rgba = new Uint8ClampedArray([
    255, 255, 255, 255, // white
    0, 0, 0, 255,       // black
    200, 100, 50, 255,  // midtone
  ]);
  const gray = rgbaToGrayscale(rgba, 3, 1);
  assert.equal(gray[0], 255);
  assert.equal(gray[1], 0);
  assert.equal(gray[2], Math.round(0.299 * 200 + 0.587 * 100 + 0.114 * 50));
});

test('enhanceContrastPercentile stretches faint Gazette contrast while keeping blank pages clean', () => {
  const width = 20;
  const height = 20;
  const faint = new Uint8Array(width * height).fill(210); // off-white paper
  // Draw faint ink stroke (val 120)
  for (let x = 2; x < 18; x += 1) {
    faint[5 * width + x] = 120;
  }
  const stretched = enhanceContrastPercentile(faint, width, height);
  assert.ok(stretched[5 * width + 5] < 30, 'faint ink should darken strongly');
  assert.equal(stretched[0], 255, 'paper background should stretch to 255');

  // Uniform blank page should stay pure white without amplifying grain
  const blank = new Uint8Array(width * height).fill(240);
  const blankOut = enhanceContrastPercentile(blank, width, height);
  assert.equal(blankOut[0], 255);
});

test('denoiseGrayscaleEdgePreserving removes isolated 1px speckles while preserving horizontal strokes', () => {
  const width = 12;
  const height = 12;
  const gray = new Uint8Array(width * height).fill(255);
  // Horizontal matra line at y=3
  for (let x = 2; x <= 9; x += 1) {
    gray[3 * width + x] = 30;
  }
  // Isolated 1px speckle at (6, 8)
  gray[8 * width + 6] = 20;

  const denoised = denoiseGrayscaleEdgePreserving(gray, width, height);
  assert.equal(denoised[3 * width + 5], 30, 'stroke pixel must stay intact');
  assert.ok(denoised[8 * width + 6] > 230, 'isolated 1px speckle must be removed');
});

test('estimateSkewAngleDegrees detects skewed horizontal text lines and rotateGrayscaleBilinear deskews them', () => {
  const width = 240;
  const height = 240;
  const gray = new Uint8Array(width * height).fill(255);

  // Draw several horizontal lines tilted by +2.0 degrees
  const trueAngleRad = (2.0 * Math.PI) / 180;
  for (const baseY of [50, 80, 110, 140, 170]) {
    for (let x = 30; x < 210; x += 1) {
      const y = Math.round(baseY + (x - width / 2) * Math.tan(trueAngleRad));
      if (y >= 1 && y < height - 1) {
        gray[y * width + x] = 20;
        gray[(y + 1) * width + x] = 20;
      }
    }
  }

  const estimated = estimateSkewAngleDegrees(gray, width, height);
  assert.ok(
    Math.abs(estimated - -2.0) <= 0.6,
    `expected deskew correction near -2.0 deg, got ${estimated}`
  );

  const deskewed = rotateGrayscaleBilinear(gray, width, height, estimated);
  const residual = estimateSkewAngleDegrees(deskewed, width, height);
  assert.ok(
    Math.abs(residual) <= 0.5,
    `residual skew after deskewing should be near 0, got ${residual}`
  );
});

test('adaptiveThresholdBradley binarizes unevenly lit document pages cleanly', () => {
  const width = 60;
  const height = 40;
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      // Illumination gradient from 230 on left to 130 on right
      const bg = Math.round(230 - (x / width) * 100);
      const isText = y >= 15 && y <= 18 && x >= 8 && x <= 52;
      gray[y * width + x] = isText ? bg - 75 : bg;
    }
  }
  const binary = adaptiveThresholdBradley(gray, width, height, 10, 0.14);
  assert.equal(binary[16 * width + 12], 0, 'bright-side ink should be 0');
  assert.equal(binary[16 * width + 48], 0, 'shaded-side ink should be 0');
  assert.equal(binary[2 * width + 12], 255, 'bright-side background should be 255');
  assert.equal(binary[2 * width + 48], 255, 'shaded-side background should be 255');
});

test('preprocessGrayscaleForBengaliOcr produces clean binary output and detects ruled/columnar tables', () => {
  const width = 300;
  const height = 260;
  const gray = new Uint8Array(width * height).fill(255);

  // Draw a ruled 3-column, 5-row table
  const hYs = [30, 70, 110, 150, 190, 230];
  const vXs = [20, 80, 180, 280];
  for (const hy of hYs) {
    for (let x = 20; x <= 280; x += 1) {
      gray[hy * width + x] = 0;
      gray[(hy + 1) * width + x] = 0;
    }
  }
  for (const vx of vXs) {
    for (let y = 30; y <= 230; y += 1) {
      gray[y * width + vx] = 0;
      gray[y * width + vx + 1] = 0;
    }
  }
  // Add cell ink inside rows
  for (let r = 0; r < hYs.length - 1; r += 1) {
    const cy = hYs[r] + 18;
    for (let x = 35; x <= 60; x += 1) gray[cy * width + x] = 0;
    for (let x = 95; x <= 165; x += 1) gray[cy * width + x] = 0;
    for (let x = 195; x <= 265; x += 1) gray[cy * width + x] = 0;
  }

  const prep = preprocessGrayscaleForBengaliOcr(gray, width, height);
  const table = detectTableStructureFromBinary(
    prep.binaryGray,
    prep.width,
    prep.height
  );

  assert.equal(table.hasTable, true);
  assert.equal(table.tableType, 'ruled');
  assert.equal(table.rowBands.length, 5);
  assert.equal(table.columns.length, 3);
});
