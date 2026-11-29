import {
  buildDocxBytes,
  buildPdfFromImagePages,
  getComplaintDisclaimer,
  type ComplaintLanguage,
  type PdfImagePage,
} from './complaintGenerator';

function sanitizeDownloadBaseName(employeeName?: string): string {
  const cleaned = (employeeName ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const dateTag = new Date().toISOString().slice(0, 10);
  return cleaned
    ? `complaint-letter-${cleaned}-${dateTag}`
    : `complaint-letter-${dateTag}`;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyComplaintLetter(letterText: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(letterText);
    return;
  }

  const fallbackArea = document.createElement('textarea');
  fallbackArea.value = letterText;
  fallbackArea.setAttribute('readonly', 'true');
  fallbackArea.style.position = 'fixed';
  fallbackArea.style.opacity = '0';
  document.body.appendChild(fallbackArea);
  fallbackArea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(fallbackArea);
  if (!ok) {
    throw new Error('Clipboard copy is unavailable in this browser.');
  }
}

export function downloadComplaintDocx(params: {
  letterText: string;
  language: ComplaintLanguage;
  employeeName?: string;
}): void {
  const bytes = buildDocxBytes({
    letterText: params.letterText,
    language: params.language,
  });
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const baseName = sanitizeDownloadBaseName(params.employeeName);
  triggerBlobDownload(blob, `${baseName}.docx`);
}

function splitWordToFit(
  ctx: CanvasRenderingContext2D,
  word: string,
  maxWidth: number
): string[] {
  if (ctx.measureText(word).width <= maxWidth) {
    return [word];
  }
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locales?: string | string[],
        options?: { granularity?: 'grapheme' | 'word' | 'sentence' }
      ) => { segment(input: string): Iterable<{ segment: string }> };
    }
  ).Segmenter;
  const segments = SegmenterCtor
    ? Array.from(
        new SegmenterCtor('bn', { granularity: 'grapheme' }).segment(word),
        (s) => s.segment
      )
    : Array.from(word);

  const chunks: string[] = [];
  let current = '';
  for (const seg of segments) {
    const candidate = current + seg;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      chunks.push(current);
      current = seg;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function wrapParagraphLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const trimmedEnd = text.replace(/\s+$/, '');
  if (!trimmedEnd) return [''];

  const words = trimmedEnd.split(/(\s+)/);
  const lines: string[] = [];
  let currentLine = '';

  for (const token of words) {
    if (!token) continue;
    const candidate = currentLine + token;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else if (currentLine.trim().length > 0) {
      lines.push(currentLine.trimEnd());
      const nextToken = token.trimStart();
      if (ctx.measureText(nextToken).width <= maxWidth) {
        currentLine = nextToken;
      } else {
        const splitPieces = splitWordToFit(ctx, nextToken, maxWidth);
        lines.push(...splitPieces.slice(0, -1));
        currentLine = splitPieces[splitPieces.length - 1] ?? '';
      }
    } else {
      const splitPieces = splitWordToFit(ctx, token, maxWidth);
      lines.push(...splitPieces.slice(0, -1));
      currentLine = splitPieces[splitPieces.length - 1] ?? '';
    }
  }

  if (currentLine.trim().length > 0 || lines.length === 0) {
    lines.push(currentLine.trimEnd());
  }

  return lines;
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error('Failed to encode PDF page canvas.'));
        }
      },
      'image/jpeg',
      0.92
    );
  });
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Renders the complaint letter onto high-DPI A4 HTML5 Canvas pages using loaded
 * web fonts ("Noto Sans Bengali" + "Plus Jakarta Sans") so Bangla Unicode
 * conjuncts and matras render accurately, then packages them into a valid PDF.
 */
export async function downloadComplaintPdf(params: {
  letterText: string;
  language: ComplaintLanguage;
  employeeName?: string;
}): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  // A4 at ~150 DPI
  const pageWidth = 1240;
  const pageHeight = 1754;
  const marginX = 120;
  const marginTop = 120;
  const marginBottom = 135;
  const maxTextWidth = pageWidth - marginX * 2;
  const bodyLineHeight = 40;
  const blankLineHeight = 22;

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = pageWidth;
  measureCanvas.height = pageHeight;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Canvas 2D context is unavailable for PDF generation.');
  }

  const fontStack =
    params.language === 'bn'
      ? '"Noto Sans Bengali", "Plus Jakarta Sans", sans-serif'
      : '"Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';

  const bodyFont = `400 25px ${fontStack}`;
  const boldFont = `700 26px ${fontStack}`;
  const footerFont = `400 18px ${fontStack}`;

  interface RenderLine {
    text: string;
    bold: boolean;
    blank: boolean;
  }

  const rawLines = params.letterText.replace(/\r\n/g, '\n').split('\n');
  const wrappedLines: RenderLine[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      wrappedLines.push({ text: '', bold: false, blank: true });
      continue;
    }
    const isSubject =
      /^subject\s*:/i.test(trimmed) || /^বিষয়\s*[:ঃ]/.test(trimmed);
    mCtx.font = isSubject ? boldFont : bodyFont;
    const subLines = wrapParagraphLines(mCtx, rawLine, maxTextWidth);
    for (const sl of subLines) {
      wrappedLines.push({ text: sl, bold: isSubject, blank: false });
    }
  }

  const disclaimer = getComplaintDisclaimer(params.language);
  mCtx.font = footerFont;
  const disclaimerLines = wrapParagraphLines(mCtx, disclaimer, maxTextWidth);

  const pages: PdfImagePage[] = [];
  let lineIndex = 0;

  while (lineIndex < wrappedLines.length || pages.length === 0) {
    const canvas = document.createElement('canvas');
    canvas.width = pageWidth;
    canvas.height = pageHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable for PDF page.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageWidth, pageHeight);

    // Subtle formal top rule
    ctx.fillStyle = '#0F2942';
    ctx.fillRect(marginX, 72, maxTextWidth, 4);

    let y = marginTop;
    const maxBodyY = pageHeight - marginBottom - disclaimerLines.length * 26 - 24;

    while (lineIndex < wrappedLines.length) {
      const item = wrappedLines[lineIndex];
      const step = item.blank ? blankLineHeight : bodyLineHeight;
      if (y + step > maxBodyY && y > marginTop) {
        break;
      }
      if (!item.blank) {
        ctx.font = item.bold ? boldFont : bodyFont;
        ctx.fillStyle = '#0F172A';
        ctx.fillText(item.text, marginX, y);
      }
      y += step;
      lineIndex += 1;
    }

    // Disclaimer & page number footer
    const footerRuleY = pageHeight - marginBottom - disclaimerLines.length * 24;
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(marginX, footerRuleY);
    ctx.lineTo(pageWidth - marginX, footerRuleY);
    ctx.stroke();

    ctx.font = footerFont;
    ctx.fillStyle = '#475569';
    let fy = footerRuleY + 26;
    for (const dl of disclaimerLines) {
      ctx.fillText(dl, marginX, fy);
      fy += 24;
    }

    const pageNumText = `${pages.length + 1}`;
    ctx.fillText(pageNumText, pageWidth - marginX - 18, pageHeight - 48);

    const jpegBytes = await canvasToJpegBytes(canvas);
    pages.push({
      jpegBytes,
      widthPx: pageWidth,
      heightPx: pageHeight,
    });
  }

  const pdfBytes = buildPdfFromImagePages(pages);
  const arrayBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
  const baseName = sanitizeDownloadBaseName(params.employeeName);
  triggerBlobDownload(blob, `${baseName}.pdf`);
}
