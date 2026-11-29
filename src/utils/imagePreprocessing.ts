export interface PreprocessedImageResult {
  binaryGray: Uint8Array;
  width: number;
  height: number;
  skewAngleDegrees: number;
}

export interface TableRegionBand {
  yStart: number;
  yEnd: number;
}

export interface TableColumnBounds {
  xStart: number;
  xEnd: number;
}

export interface TableDetectionResult {
  hasTable: boolean;
  tableType: 'ruled' | 'columnar' | 'none';
  rowBands: TableRegionBand[];
  columns: TableColumnBounds[];
  tableBounds?: {
    xStart: number;
    yStart: number;
    xEnd: number;
    yEnd: number;
  };
}

/**
 * Converts an RGBA pixel buffer into a Rec.601 grayscale buffer (0..255).
 */
export function rgbaToGrayscale(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const total = Math.max(0, Math.floor(width) * Math.floor(height));
  const gray = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const idx = i * 4;
    const r = rgba[idx] ?? 255;
    const g = rgba[idx + 1] ?? 255;
    const b = rgba[idx + 2] ?? 255;
    gray[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  return gray;
}

/**
 * Writes a grayscale buffer (0..255) back into an RGBA pixel array.
 */
export function grayscaleToRgba(
  gray: Uint8Array,
  width: number,
  height: number
): Uint8ClampedArray {
  const total = Math.max(0, Math.floor(width) * Math.floor(height));
  const rgba = new Uint8ClampedArray(total * 4);
  for (let i = 0; i < total; i += 1) {
    const v = gray[i] ?? 255;
    const idx = i * 4;
    rgba[idx] = v;
    rgba[idx + 1] = v;
    rgba[idx + 2] = v;
    rgba[idx + 3] = 255;
  }
  return rgba;
}

/**
 * Percentile-based contrast stretching so faded Gazette ink darkens cleanly
 * while off-white paper maps toward 255. Blank pages remain pure white.
 */
export function enhanceContrastPercentile(
  gray: Uint8Array,
  width: number,
  height: number,
  lowPct = 0.01,
  highPct = 0.99
): Uint8Array {
  const total = Math.min(gray.length, width * height);
  const out = new Uint8Array(total);
  if (total === 0) return out;

  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i += 1) {
    hist[gray[i]] += 1;
  }

  const lowTarget = Math.max(1, Math.floor(total * lowPct));
  const highTarget = Math.min(total, Math.ceil(total * highPct));

  let cumulative = 0;
  let lowVal = 0;
  for (let v = 0; v < 256; v += 1) {
    cumulative += hist[v];
    if (cumulative >= lowTarget) {
      lowVal = v;
      break;
    }
  }

  cumulative = 0;
  let highVal = 255;
  for (let v = 0; v < 256; v += 1) {
    cumulative += hist[v];
    if (cumulative >= highTarget) {
      highVal = v;
      break;
    }
  }

  // If the page is essentially uniform/blank, return clean white without amplifying noise
  if (highVal - lowVal < 12) {
    if (lowVal > 200) {
      out.fill(255);
    } else {
      out.set(gray.subarray(0, total));
    }
    return out;
  }

  const range = highVal - lowVal;
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v += 1) {
    if (v <= lowVal) {
      lut[v] = 0;
    } else if (v >= highVal) {
      lut[v] = 255;
    } else {
      const normalized = (v - lowVal) / range;
      // Gentle gamma (1.08) deepens dark ink strokes slightly without clipping anti-aliased matras
      lut[v] = Math.round(Math.pow(normalized, 1.08) * 255);
    }
  }

  for (let i = 0; i < total; i += 1) {
    out[i] = lut[gray[i]];
  }
  return out;
}

/**
 * Edge-preserving impulse denoiser for grayscale text images.
 * Removes isolated salt-and-pepper speckles while preserving thin Bengali matras,
 * bindus (ং, ঃ, ঁ), and nukta dots (ড়, ঢ়, য়).
 */
export function denoiseGrayscaleEdgePreserving(
  gray: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(gray.length);
  out.set(gray);
  if (width < 3 || height < 3) return out;

  for (let y = 1; y < height - 1; y += 1) {
    const rowOffset = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const idx = rowOffset + x;
      const center = gray[idx];

      // Only inspect pixels that deviate noticeably from local bright or dark neighborhoods
      let brightNeighbors = 0;
      let darkNeighbors = 0;
      let neighborSum = 0;

      for (let dy = -1; dy <= 1; dy += 1) {
        const nRow = (y + dy) * width;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nv = gray[nRow + x + dx];
          neighborSum += nv;
          if (nv >= 205) brightNeighbors += 1;
          else if (nv <= 120) darkNeighbors += 1;
        }
      }

      // Isolated 1px dark speckle completely surrounded by white paper
      if (center < 150 && brightNeighbors === 8) {
        out[idx] = Math.round(neighborSum / 8);
      } else if (center > 190 && darkNeighbors >= 7) {
        // 1px bright pinhole inside solid ink stroke
        out[idx] = Math.round(neighborSum / 8);
      }
    }
  }

  return out;
}

/**
 * Estimates page skew angle in degrees (-maxAngle..+maxAngle) by maximizing
 * horizontal projection profile variance (Bengali headline matra + line alignment).
 */
export function estimateSkewAngleDegrees(
  gray: Uint8Array,
  width: number,
  height: number,
  maxAngle = 3.5
): number {
  if (width < 40 || height < 40) return 0;

  // Downsample to ~360px wide for fast, accurate skew sweep
  const targetWidth = Math.min(360, width);
  const scale = targetWidth / width;
  const dsW = Math.max(20, Math.round(width * scale));
  const dsH = Math.max(20, Math.round(height * scale));
  const binary = new Uint8Array(dsW * dsH);

  let inkCount = 0;
  for (let y = 0; y < dsH; y += 1) {
    const srcY = Math.min(height - 1, Math.floor(y / scale));
    const srcRow = srcY * width;
    const dstRow = y * dsW;
    for (let x = 0; x < dsW; x += 1) {
      const srcX = Math.min(width - 1, Math.floor(x / scale));
      if (gray[srcRow + srcX] < 175) {
        binary[dstRow + x] = 1;
        inkCount += 1;
      }
    }
  }

  if (inkCount < 25) return 0;

  const cx = dsW / 2;
  const cy = dsH / 2;

  const scoreAngle = (deg: number): number => {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const rowCounts = new Float64Array(dsH);

    for (let y = 0; y < dsH; y += 1) {
      const dy = y - cy;
      const srcRow = y * dsW;
      for (let x = 0; x < dsW; x += 1) {
        if (binary[srcRow + x] === 0) continue;
        const rotY = Math.round((x - cx) * sinA + dy * cosA + cy);
        if (rotY >= 0 && rotY < dsH) {
          rowCounts[rotY] += 1;
        }
      }
    }

    let sumSq = 0;
    for (let y = 0; y < dsH; y += 1) {
      sumSq += rowCounts[y] * rowCounts[y];
    }
    return sumSq;
  };

  const zeroScore = scoreAngle(0);
  let bestAngle = 0;
  let bestScore = zeroScore;

  // Coarse search
  for (let angle = -maxAngle; angle <= maxAngle + 1e-6; angle += 0.5) {
    const rounded = Math.round(angle * 100) / 100;
    const score = scoreAngle(rounded);
    if (score > bestScore) {
      bestScore = score;
      bestAngle = rounded;
    }
  }

  // Fine search around coarse winner
  const fineStart = Math.max(-maxAngle, bestAngle - 0.6);
  const fineEnd = Math.min(maxAngle, bestAngle + 0.6);
  for (let angle = fineStart; angle <= fineEnd + 1e-6; angle += 0.15) {
    const rounded = Math.round(angle * 100) / 100;
    const score = scoreAngle(rounded);
    if (score > bestScore) {
      bestScore = score;
      bestAngle = rounded;
    }
  }

  if (Math.abs(bestAngle) < 0.25 || bestScore <= zeroScore * 1.025) {
    return 0;
  }

  return Math.round(bestAngle * 100) / 100;
}

/**
 * Rotates a grayscale image around its center using bilinear interpolation
 * with white (255) fill for out-of-bounds margins.
 */
export function rotateGrayscaleBilinear(
  gray: Uint8Array,
  width: number,
  height: number,
  angleDeg: number
): Uint8Array {
  if (Math.abs(angleDeg) < 0.05) {
    const copy = new Uint8Array(gray.length);
    copy.set(gray);
    return copy;
  }

  const out = new Uint8Array(width * height);
  out.fill(255);

  // Inverse mapping: rotate output coordinates by -angleDeg to sample source
  const rad = (-angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const cx = width / 2;
  const cy = height / 2;

  for (let y = 0; y < height; y += 1) {
    const dy = y - cy;
    const dstRow = y * width;
    for (let x = 0; x < width; x += 1) {
      const dx = x - cx;
      const sx = dx * cosA - dy * sinA + cx;
      const sy = dx * sinA + dy * cosA + cy;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      if (x0 < 0 || x0 >= width - 1 || y0 < 0 || y0 >= height - 1) {
        continue;
      }

      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = y0 * width + x0;
      const p00 = gray[i00];
      const p10 = gray[i00 + 1];
      const p01 = gray[i00 + width];
      const p11 = gray[i00 + width + 1];

      const top = p00 + (p10 - p00) * fx;
      const bottom = p01 + (p11 - p01) * fx;
      out[dstRow + x] = Math.round(top + (bottom - top) * fy);
    }
  }

  return out;
}

/**
 * Bradley-Roth integral-image adaptive thresholding.
 * Handles uneven scan illumination and shadows while guarding clean white margins.
 */
export function adaptiveThresholdBradley(
  gray: Uint8Array,
  width: number,
  height: number,
  windowRadius?: number,
  t = 0.14
): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(total);
  if (total === 0) return out;

  const radius =
    typeof windowRadius === 'number' && windowRadius >= 3
      ? Math.round(windowRadius)
      : Math.max(12, Math.round(Math.min(width, height) * 0.012));

  // 2D integral image (size (width+1)*(height+1) avoids boundary branches)
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));

  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    const srcOffset = (y - 1) * width;
    const curIntRow = y * stride;
    const prevIntRow = (y - 1) * stride;
    for (let x = 1; x <= width; x += 1) {
      rowSum += gray[srcOffset + x - 1];
      integral[curIntRow + x] = integral[prevIntRow + x] + rowSum;
    }
  }

  const thresholdFactor = 1 - t;

  for (let y = 0; y < height; y += 1) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(height - 1, y + radius);
    const rowOffset = y * width;
    const topIntRow = y1 * stride;
    const botIntRow = (y2 + 1) * stride;

    for (let x = 0; x < width; x += 1) {
      const val = gray[rowOffset + x];
      // Fast white-paper margin guard + dark-ink guard
      if (val >= 225) {
        out[rowOffset + x] = 255;
        continue;
      }
      if (val <= 55) {
        out[rowOffset + x] = 0;
        continue;
      }

      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(width - 1, x + radius);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);

      const sum =
        integral[botIntRow + x2 + 1] -
        integral[topIntRow + x2 + 1] -
        integral[botIntRow + x1] +
        integral[topIntRow + x1];

      out[rowOffset + x] = val * count < sum * thresholdFactor ? 0 : 255;
    }
  }

  return out;
}

/**
 * Removes isolated 1-pixel binary foreground speckles without affecting strokes.
 */
export function despeckleBinaryImage(
  binary: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(binary.length);
  out.set(binary);
  if (width < 3 || height < 3) return out;

  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const idx = row + x;
      if (binary[idx] !== 0) continue;

      let fgNeighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const nRow = (y + dy) * width;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          if (binary[nRow + x + dx] === 0) {
            fgNeighbors += 1;
          }
        }
      }
      if (fgNeighbors === 0) {
        out[idx] = 255;
      }
    }
  }
  return out;
}

/**
 * Full Bengali-optimized preprocessing pipeline:
 * Contrast enhancement -> Edge-preserving denoising -> Deskew -> Adaptive thresholding -> Binary despeckle.
 */
export function preprocessGrayscaleForBengaliOcr(
  gray: Uint8Array,
  width: number,
  height: number
): PreprocessedImageResult {
  const contrasted = enhanceContrastPercentile(gray, width, height);
  const denoised = denoiseGrayscaleEdgePreserving(contrasted, width, height);
  const skewAngleDegrees = estimateSkewAngleDegrees(denoised, width, height);
  const deskewed =
    skewAngleDegrees !== 0
      ? rotateGrayscaleBilinear(denoised, width, height, skewAngleDegrees)
      : denoised;
  const binaryRaw = adaptiveThresholdBradley(deskewed, width, height);
  const binaryGray = despeckleBinaryImage(binaryRaw, width, height);

  return {
    binaryGray,
    width,
    height,
    skewAngleDegrees,
  };
}

function mergeNearbyLines(positions: number[], maxGap: number): number[] {
  if (positions.length === 0) return [];
  const merged: number[] = [];
  let start = positions[0];
  let prev = positions[0];
  for (let i = 1; i < positions.length; i += 1) {
    if (positions[i] - prev <= maxGap) {
      prev = positions[i];
    } else {
      merged.push(Math.round((start + prev) / 2));
      start = positions[i];
      prev = positions[i];
    }
  }
  merged.push(Math.round((start + prev) / 2));
  return merged;
}

/**
 * Detects ruled or multi-column tabular layouts (e.g., Gazette Schedule tables
 * with serial numbers 22-47 and occupational disease columns).
 */
export function detectTableStructureFromBinary(
  binaryGray: Uint8Array,
  width: number,
  height: number
): TableDetectionResult {
  if (width < 120 || height < 120) {
    return { hasTable: false, tableType: 'none', rowBands: [], columns: [] };
  }

  const rowInkCounts = new Uint32Array(height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let count = 0;
    for (let x = 0; x < width; x += 1) {
      if (binaryGray[row + x] === 0) count += 1;
    }
    rowInkCounts[y] = count;
  }

  // 1. Check for horizontal ruling lines (dense contiguous horizontal runs spanning >= 52% of width)
  const hLineCandidates: number[] = [];
  const hRuleThreshold = Math.round(width * 0.52);
  const minContiguousRun = Math.round(width * 0.3);
  for (let y = 0; y < height; y += 1) {
    if (rowInkCounts[y] >= hRuleThreshold) {
      const row = y * width;
      let run = 0;
      let maxRun = 0;
      for (let x = 0; x < width; x += 1) {
        if (binaryGray[row + x] === 0) {
          run += 1;
          if (run > maxRun) maxRun = run;
        } else {
          run = 0;
        }
      }
      if (maxRun >= minContiguousRun) {
        hLineCandidates.push(y);
      }
    }
  }
  const hLines = mergeNearbyLines(hLineCandidates, Math.max(4, Math.round(height * 0.004)));

  if (hLines.length >= 4) {
    const tableYStart = hLines[0];
    const tableYEnd = hLines[hLines.length - 1];
    const tableHeight = tableYEnd - tableYStart;

    if (tableHeight >= height * 0.15) {
      // Detect vertical ruling lines spanning at least 45% of the table height
      const vRuleThreshold = Math.round(tableHeight * 0.45);
      const vLineCandidates: number[] = [];
      for (let x = 0; x < width; x += 1) {
        let count = 0;
        for (let y = tableYStart; y <= tableYEnd; y += 1) {
          if (binaryGray[y * width + x] === 0) count += 1;
        }
        if (count >= vRuleThreshold) {
          vLineCandidates.push(x);
        }
      }
      const vLines = mergeNearbyLines(
        vLineCandidates,
        Math.max(4, Math.round(width * 0.006))
      );

      // Build column bounds from vertical rules (walking past thick border ink) or whitespace gutters
      let columns: TableColumnBounds[] = [];
      if (vLines.length >= 3) {
        const vInkThreshold = Math.round(tableHeight * 0.35);
        for (let i = 0; i < vLines.length - 1; i += 1) {
          let xStart = vLines[i] + 1;
          while (xStart < vLines[i + 1] - 4) {
            let colInk = 0;
            for (let y = tableYStart; y <= tableYEnd; y += 1) {
              if (binaryGray[y * width + xStart] === 0) colInk += 1;
            }
            if (colInk < vInkThreshold) break;
            xStart += 1;
          }
          let xEnd = vLines[i + 1] - 1;
          while (xEnd > xStart + 4) {
            let colInk = 0;
            for (let y = tableYStart; y <= tableYEnd; y += 1) {
              if (binaryGray[y * width + xEnd] === 0) colInk += 1;
            }
            if (colInk < vInkThreshold) break;
            xEnd -= 1;
          }
          xStart += 1;
          xEnd -= 1;
          if (xEnd - xStart >= 20) {
            columns.push({ xStart, xEnd });
          }
        }
      }

      if (columns.length < 2) {
        // Fallback: detect vertical gutters inside the ruled horizontal region
        columns = detectColumnGuttersInBand(
          binaryGray,
          width,
          tableYStart,
          tableYEnd
        );
      }

      const rowBands: TableRegionBand[] = [];
      const hClearThreshold = Math.round(width * 0.35);
      for (let i = 0; i < hLines.length - 1; i += 1) {
        let yStart = hLines[i] + 1;
        while (yStart < hLines[i + 1] - 4 && rowInkCounts[yStart] >= hClearThreshold) {
          yStart += 1;
        }
        let yEnd = hLines[i + 1] - 1;
        while (yEnd > yStart + 4 && rowInkCounts[yEnd] >= hClearThreshold) {
          yEnd -= 1;
        }
        yStart += 1;
        yEnd -= 1;
        if (yEnd - yStart >= 12) {
          rowBands.push({ yStart, yEnd });
        }
      }

      if (rowBands.length >= 3 && columns.length >= 2) {
        return {
          hasTable: true,
          tableType: 'ruled',
          rowBands,
          columns,
          tableBounds: {
            xStart: columns[0].xStart,
            yStart: tableYStart,
            xEnd: columns[columns.length - 1].xEnd,
            yEnd: tableYEnd,
          },
        };
      }
    }
  }

  // 2. Borderless / semi-ruled columnar table detection:
  // Find horizontal text bands and check for consistent vertical whitespace gutters across >= 5 rows
  const textBands: TableRegionBand[] = [];
  const minRowInk = Math.max(6, Math.round(width * 0.005));
  const minBandHeight = Math.max(8, Math.round(height * 0.004));
  const maxLineGap = Math.max(4, Math.round(height * 0.003));

  let inBand = false;
  let bandStart = 0;
  let gapCount = 0;
  for (let y = 0; y < height; y += 1) {
    if (rowInkCounts[y] >= minRowInk) {
      if (!inBand) {
        inBand = true;
        bandStart = y;
      }
      gapCount = 0;
    } else if (inBand) {
      gapCount += 1;
      if (gapCount > maxLineGap) {
        const bandEnd = y - gapCount;
        if (bandEnd - bandStart >= minBandHeight) {
          textBands.push({ yStart: bandStart, yEnd: bandEnd });
        }
        inBand = false;
      }
    }
  }
  if (inBand && height - 1 - bandStart >= minBandHeight) {
    textBands.push({ yStart: bandStart, yEnd: height - 1 });
  }

  if (textBands.length >= 5) {
    const regionStart = textBands[0].yStart;
    const regionEnd = textBands[textBands.length - 1].yEnd;
    const columns = detectColumnGuttersInBand(
      binaryGray,
      width,
      regionStart,
      regionEnd
    );

    if (columns.length >= 2 && columns.length <= 6) {
      const totalSpan = Math.max(
        1,
        columns[columns.length - 1].xEnd - columns[0].xStart
      );
      const firstColRatio = (columns[0].xEnd - columns[0].xStart) / totalSpan;
      const lastColRatio =
        (columns[columns.length - 1].xEnd - columns[columns.length - 1].xStart) /
        totalSpan;
      // Guard against indented single-column legal prose (narrow left section/clause numbers + wide right prose)
      const looksLikeIndentedProse =
        columns.length === 2 && firstColRatio < 0.14 && lastColRatio > 0.68;

      if (!looksLikeIndentedProse) {
        // Verify a strong majority of text bands have ink in >= 2 columns
        let multiColRows = 0;
        for (const band of textBands) {
          let nonEmptyCols = 0;
          for (const col of columns) {
            if (bandHasInk(binaryGray, width, col.xStart, col.xEnd, band.yStart, band.yEnd)) {
              nonEmptyCols += 1;
            }
          }
          if (nonEmptyCols >= 2) multiColRows += 1;
        }

        const requiredMultiColRatio = columns.length >= 3 ? 0.6 : 0.72;
        if (multiColRows >= Math.max(5, Math.floor(textBands.length * requiredMultiColRatio))) {
          return {
            hasTable: true,
            tableType: 'columnar',
            rowBands: textBands,
            columns,
            tableBounds: {
              xStart: columns[0].xStart,
              yStart: regionStart,
              xEnd: columns[columns.length - 1].xEnd,
              yEnd: regionEnd,
            },
          };
        }
      }
    }
  }

  return { hasTable: false, tableType: 'none', rowBands: [], columns: [] };
}

function bandHasInk(
  binaryGray: Uint8Array,
  width: number,
  xStart: number,
  xEnd: number,
  yStart: number,
  yEnd: number
): boolean {
  let count = 0;
  for (let y = yStart; y <= yEnd; y += 1) {
    const row = y * width;
    for (let x = xStart; x <= xEnd; x += 1) {
      if (binaryGray[row + x] === 0) {
        count += 1;
        if (count >= 8) return true;
      }
    }
  }
  return false;
}

function detectColumnGuttersInBand(
  binaryGray: Uint8Array,
  width: number,
  yStart: number,
  yEnd: number
): TableColumnBounds[] {
  const bandHeight = Math.max(1, yEnd - yStart + 1);
  const colInk = new Uint32Array(width);
  let activeMinX = width;
  let activeMaxX = 0;

  for (let x = 0; x < width; x += 1) {
    let count = 0;
    for (let y = yStart; y <= yEnd; y += 1) {
      if (binaryGray[y * width + x] === 0) count += 1;
    }
    colInk[x] = count;
    if (count > 0) {
      if (x < activeMinX) activeMinX = x;
      if (x > activeMaxX) activeMaxX = x;
    }
  }

  if (activeMaxX <= activeMinX) return [];

  // Gutter threshold: almost zero ink across the entire vertical slice (< 1.5% of rows)
  const gutterMaxInk = Math.max(1, Math.floor(bandHeight * 0.015));
  const minGutterWidth = Math.max(22, Math.round(width * 0.022));
  const gutters: Array<{ start: number; end: number }> = [];

  let inGutter = false;
  let gStart = 0;
  for (let x = activeMinX; x <= activeMaxX; x += 1) {
    if (colInk[x] <= gutterMaxInk) {
      if (!inGutter) {
        inGutter = true;
        gStart = x;
      }
    } else if (inGutter) {
      const gEnd = x - 1;
      if (gEnd - gStart + 1 >= minGutterWidth) {
        gutters.push({ start: gStart, end: gEnd });
      }
      inGutter = false;
    }
  }

  if (gutters.length === 0) return [];

  const columns: TableColumnBounds[] = [];
  let cursor = activeMinX;
  for (const g of gutters) {
    const splitMid = Math.round((g.start + g.end) / 2);
    if (splitMid - cursor >= 20) {
      columns.push({ xStart: cursor, xEnd: splitMid - 1 });
    }
    cursor = splitMid + 1;
  }
  if (activeMaxX - cursor >= 20) {
    columns.push({ xStart: cursor, xEnd: activeMaxX });
  }

  return columns;
}

export interface PageTextRegion {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  type: 'heading' | 'paragraph' | 'column';
}

/**
 * Segments a page into distinct text regions (headings, paragraphs, multi-column blocks)
 * sorted in natural reading order.
 */
export function detectPageTextRegions(
  binaryGray: Uint8Array,
  width: number,
  height: number
): PageTextRegion[] {
  if (width < 100 || height < 100) {
    return [{ x0: 0, y0: 0, x1: width - 1, y1: height - 1, type: 'paragraph' }];
  }

  const rowInkCounts = new Uint32Array(height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let count = 0;
    for (let x = 0; x < width; x += 1) {
      if (binaryGray[row + x] === 0) count += 1;
    }
    rowInkCounts[y] = count;
  }

  const minRowInk = Math.max(5, Math.round(width * 0.004));
  const minBandHeight = Math.max(12, Math.round(height * 0.006));
  const maxLineGap = Math.max(6, Math.round(height * 0.004));

  const bands: Array<{ yStart: number; yEnd: number }> = [];
  let inBand = false;
  let bandStart = 0;
  let gapCount = 0;

  for (let y = 0; y < height; y += 1) {
    if (rowInkCounts[y] >= minRowInk) {
      if (!inBand) {
        inBand = true;
        bandStart = y;
      }
      gapCount = 0;
    } else if (inBand) {
      gapCount += 1;
      if (gapCount > maxLineGap) {
        const bandEnd = y - gapCount;
        if (bandEnd - bandStart >= minBandHeight) {
          bands.push({ yStart: bandStart, yEnd: bandEnd });
        }
        inBand = false;
      }
    }
  }
  if (inBand && height - 1 - bandStart >= minBandHeight) {
    bands.push({ yStart: bandStart, yEnd: height - 1 });
  }

  const regions: PageTextRegion[] = [];
  for (const b of bands) {
    // Find active horizontal bounds within this band
    let minX = width;
    let maxX = 0;
    for (let y = b.yStart; y <= b.yEnd; y += 1) {
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        if (binaryGray[row + x] === 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }

    if (maxX <= minX) continue;

    const bandH = b.yEnd - b.yStart;
    const isHeading = bandH <= 35 && (maxX - minX) < width * 0.7;

    regions.push({
      x0: Math.max(0, minX - 4),
      y0: Math.max(0, b.yStart - 2),
      x1: Math.min(width - 1, maxX + 4),
      y1: Math.min(height - 1, b.yEnd + 2),
      type: isHeading ? 'heading' : 'paragraph',
    });
  }

  if (regions.length === 0) {
    return [{ x0: 0, y0: 0, x1: width - 1, y1: height - 1, type: 'paragraph' }];
  }

  return regions;
}

/**
 * Analyzes whether significant ink regions on the page lack recognized text,
 * scaling ink-to-character density quadratically with render DPI (72–600 DPI).
 */
export function analyzePageTextCoverage(
  binaryGray: Uint8Array,
  width: number,
  height: number,
  recognizedText: string,
  options?: { dpi?: number }
): {
  coverageRatio: number;
  missingRegionsCount: number;
  hasCoverageGap: boolean;
  missingZoneIndices: number[];
} {
  if (width < 100 || height < 100) {
    return {
      coverageRatio: 1.0,
      missingRegionsCount: 0,
      hasCoverageGap: false,
      missingZoneIndices: [],
    };
  }

  const textNorm = (recognizedText || '').replace(/\s+/g, '').toLowerCase();
  const rawWordCount = (recognizedText || '').trim().split(/\s+/).filter(Boolean).length;

  // Infer DPI from page width (~8.27in standard legal/A4 width) when omitted
  const effectiveDpi =
    typeof options?.dpi === 'number' && Number.isFinite(options.dpi)
      ? Math.max(72, Math.min(600, options.dpi))
      : Math.max(110, Math.min(450, Math.round(width / 8.2)));

  // 1. Compute total page ink and 3x3 grid zone ink distribution
  const cellW = Math.max(1, Math.round(width / 3));
  const cellH = Math.max(1, Math.round(height / 3));
  const zoneInks = new Array(9).fill(0);
  let totalInk = 0;

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const rIdx = Math.min(2, Math.floor(y / cellH));
    for (let x = 0; x < width; x += 1) {
      if (binaryGray[row + x] === 0) {
        totalInk += 1;
        const cIdx = Math.min(2, Math.floor(x / cellW));
        zoneInks[rIdx * 3 + cIdx] += 1;
      }
    }
  }

  // Blank or near-blank threshold scales with DPI squared
  const dpiScale = effectiveDpi / 150;
  const blankInkThreshold = Math.round(120 * dpiScale * dpiScale);
  if (totalInk < blankInkThreshold) {
    return {
      coverageRatio: 1.0,
      missingRegionsCount: 0,
      hasCoverageGap: false,
      missingZoneIndices: [],
    };
  }

  // 2. DPI-aware expected character yield: ~55 ink px/char at 150 DPI -> ~344 ink px/char at 375 DPI
  const expectedInkPerChar = Math.max(45, 55 * dpiScale * dpiScale);
  const expectedMinChars = Math.max(10, Math.round(totalInk / expectedInkPerChar));
  const actualChars = textNorm.length;
  const globalYieldRatio = expectedMinChars > 0 ? actualChars / expectedMinChars : 1.0;

  // 3. Inspect 3x3 zones with meaningful ink when total yield is deficient
  let missingZonesCount = 0;
  let zoneCoveredInk = 0;
  const missingZoneIndices: number[] = [];

  for (let z = 0; z < 9; z += 1) {
    const zInk = zoneInks[z];
    if (zInk < totalInk * 0.04) {
      zoneCoveredInk += zInk;
      continue;
    }

    const isEdgeZone = z === 2 || z === 5 || z === 6 || z === 7 || z === 8;
    const yieldThreshold = isEdgeZone ? 0.52 : 0.4;

    if (globalYieldRatio < yieldThreshold && rawWordCount < Math.max(12, Math.round(expectedMinChars * 0.08))) {
      missingZonesCount += 1;
      missingZoneIndices.push(z);
    } else {
      zoneCoveredInk += zInk;
    }
  }

  const coverageRatio =
    totalInk > 0
      ? Math.max(0, Math.min(1.0, Math.min(zoneCoveredInk / totalInk, globalYieldRatio * 1.35)))
      : 1.0;
  const meaningfulInkThreshold = Math.round(1500 * dpiScale * dpiScale);
  const hasCoverageGap =
    coverageRatio < 0.65 ||
    missingZonesCount >= 2 ||
    (globalYieldRatio < 0.45 && totalInk > meaningfulInkThreshold);

  return {
    coverageRatio: Number(coverageRatio.toFixed(2)),
    missingRegionsCount: missingZonesCount,
    hasCoverageGap,
    missingZoneIndices,
  };
}
