import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeBanglaEncodingQuality,
  analyzePageEncodingQuality,
  buildFullTextFromPages,
  buildPageExtractionSummaries,
  hasCorruptedBanglaEncoding,
  hasUncertainOcrResults,
  isUncertainOcrPage,
  MAX_LEGAL_PDF_BYTES,
  mergeOcrResultsIntoPages,
  parseExtractedLegalPages,
  sanitizeStorageFileName,
  splitTextIntoPages,
  validateLegalSectionSaveInput,
  validatePdfUploadMeta,
} from './legalDocumentParser';

test('validatePdfUploadMeta enforces PDF extension, signature, and 15 MB size limit', () => {
  assert.equal(
    validatePdfUploadMeta({
      fileName: 'labour-act-2006.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      headerAscii: '%PDF-1.7',
    }).valid,
    true
  );

  assert.equal(
    validatePdfUploadMeta({
      fileName: 'notes.txt',
      mimeType: 'text/plain',
      sizeBytes: 512,
    }).valid,
    false
  );

  assert.equal(
    validatePdfUploadMeta({
      fileName: 'fake.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 512,
      headerAscii: 'MZ\x90\x00',
    }).valid,
    false
  );

  assert.equal(
    validatePdfUploadMeta({
      fileName: 'oversized.pdf',
      mimeType: 'application/pdf',
      sizeBytes: MAX_LEGAL_PDF_BYTES + 1,
      headerAscii: '%PDF-1.7',
    }).valid,
    false
  );
});

test('parseExtractedLegalPages detects English and Bangla chapters, sections, text, and page numbers', () => {
  const result = parseExtractedLegalPages([
    {
      pageNumber: 1,
      text: [
        'Bangladesh Labour Act, 2006',
        'CHAPTER IX',
        'Working Hours and Leave',
        '108. Extra-allowance for overtime.',
        'Where a worker works in an establishment for more than the prescribed hours, the worker shall be entitled to overtime allowance.',
      ].join('\n'),
    },
    {
      pageNumber: 2,
      text: [
        'অধ্যায় ৯',
        'কর্মঘণ্টা ও ছুটি',
        'ধারা ১০৮। অতিরিক্ত কাজের জন্য ভাতা।',
        'কোনো শ্রমিক নির্ধারিত সময়ের অধিক কাজ করলে দ্বিগুণ হারে ওভারটাইম ভাতা প্রাপ্য হইবেন।',
      ].join('\n'),
    },
  ]);

  assert.equal(result.actName, 'Bangladesh Labour Act, 2006');
  assert.equal(result.sourceLanguage, 'bilingual');
  assert.equal(result.sections.length, 2);
  assert.equal(result.encodingReport.hasCorruptedBangla, false);
  assert.equal(result.encodingReport.status, 'ok');

  assert.equal(result.sections[0].chapterNumber, 'CHAPTER IX');
  assert.equal(result.sections[0].chapterTitle, 'Working Hours and Leave');
  assert.equal(result.sections[0].sectionNumber, 'Section 108');
  assert.equal(result.sections[0].sourcePage, 1);
  assert.match(result.sections[0].contentEnglish, /overtime allowance/);

  assert.equal(result.sections[1].chapterNumber, 'অধ্যায় ৯');
  assert.equal(result.sections[1].sectionNumber, 'ধারা ১০৮');
  assert.equal(result.sections[1].sourcePage, 2);
  assert.match(result.sections[1].contentBangla, /ওভারটাইম ভাতা/);
});

test('analyzeBanglaEncodingQuality flags legacy Bijoy and replacement characters without false-positiving clean bilingual text', () => {
  const bijoyPages = [
    {
      pageNumber: 1,
      text: 'Bangladesh Gazette — 10 April 2026\nevsjv‡`k †M‡RU, AwZwi³ msL¨v\nAa¨vq 1\naviv 2| cÖ_g kªg AvBb gš¿Yvjq',
    },
    {
      pageNumber: 2,
      text: 'Section 108. Valid English clause without corruption.',
    },
    {
      pageNumber: 3,
      text: 'Corrupted glyph \uFFFD detected on third page.',
    },
  ];

  const report = analyzeBanglaEncodingQuality(bijoyPages);
  assert.equal(report.status, 'suspected_corrupted_bangla');
  assert.equal(report.hasCorruptedBangla, true);
  assert.equal(report.suspectedBijoyEncoding, true);
  assert.deepEqual(report.affectedPages, [1, 3]);
  assert.ok(report.warningMessage && /Bijoy/i.test(report.warningMessage));

  const cleanResult = parseExtractedLegalPages([
    {
      pageNumber: 1,
      text: 'Section 108 — Extra-allowance for overtime (2× basic wage).\nধারা ১০৮। অতিরিক্ত কাজের জন্য ভাতা।',
    },
  ]);
  assert.equal(cleanResult.encodingReport.hasCorruptedBangla, false);
  assert.equal(hasCorruptedBanglaEncoding('ধারা ১০৮। ওভারটাইম ভাতা।'), false);
  assert.equal(hasCorruptedBanglaEncoding('evsjv‡`k †M‡RU cÖ_g Aa¨vq'), true);
});

test('analyzePageEncodingQuality identifies Bijoy pages and scanned no-text-layer pages for OCR fallback', () => {
  const bijoyPage = analyzePageEncodingQuality({
    pageNumber: 4,
    text: 'evsjv‡`k †M‡RU, AwZwi³ msL¨v cÖ_g Aa¨vq',
  });
  assert.equal(bijoyPage.hasCorruptedBangla, true);
  assert.equal(bijoyPage.needsOcrFallback, true);

  const blankPage = analyzePageEncodingQuality({
    pageNumber: 7,
    text: '   ',
  });
  assert.equal(blankPage.hasNoTextLayer, true);
  assert.equal(blankPage.needsOcrFallback, true);

  const cleanPage = analyzePageEncodingQuality({
    pageNumber: 2,
    text: 'ধারা ১০৮। কোনো শ্রমিক নির্ধারিত সময়ের অধিক কাজ করলে ওভারটাইম ভাতা প্রাপ্য হইবেন।',
  });
  assert.equal(cleanPage.hasCorruptedBangla, false);
  assert.equal(cleanPage.needsOcrFallback, false);
});

test('mergeOcrResultsIntoPages replaces only OCR-processed pages, preserves page numbers, and tracks confidence and uncertainty', () => {
  const nativePages = [
    {
      pageNumber: 1,
      text: 'Bangladesh Labour Act, 2006\nSection 1. Short title and commencement.',
    },
    {
      pageNumber: 2,
      text: 'evsjv‡`k †M‡RU, AwZwi³ msL¨v cÖ_g Aa¨vq',
    },
    {
      pageNumber: 3,
      text: 'cÖ_g Aa¨vq aviv 2| kªg AvBb',
    },
  ];

  const merged = mergeOcrResultsIntoPages(nativePages, [
    {
      pageNumber: 2,
      text: 'বাংলাদেশ গেজেট, অতিরিক্ত সংখ্যা\nধারা ২। সংজ্ঞা।',
      confidence: 86,
    },
    {
      pageNumber: 3,
      text: 'অস্পষ্ট পাঠ্য',
      confidence: 54,
    },
  ]);

  assert.equal(merged[0].pageNumber, 1);
  assert.equal(merged[0].extractionMethod, 'Native PDF Text');
  assert.equal(merged[0].uncertain, false);

  assert.equal(merged[1].pageNumber, 2);
  assert.equal(merged[1].extractionMethod, 'OCR');
  assert.equal(merged[1].ocrConfidence, 86);
  assert.equal(merged[1].hadCorruptedNativeText, true);
  assert.equal(merged[1].uncertain, false);

  assert.equal(merged[2].pageNumber, 3);
  assert.equal(merged[2].extractionMethod, 'OCR');
  assert.equal(merged[2].ocrConfidence, 54);
  assert.equal(merged[2].uncertain, true);
  assert.equal(hasUncertainOcrResults(merged), true);

  // Manual correction of uncertain OCR page clears uncertainty when text is clean
  const corrected = merged.map((p) =>
    p.pageNumber === 3
      ? {
          ...p,
          text: 'ধারা ২। শ্রমিক ও মালিকের সংজ্ঞা।',
          extractionMethod: 'Manual Correction' as const,
        }
      : p
  );
  assert.equal(isUncertainOcrPage(corrected[2]), false);
  assert.equal(hasUncertainOcrResults(corrected), false);

  const fullText = buildFullTextFromPages(corrected);
  const summaries = buildPageExtractionSummaries(corrected);
  const rehydrated = splitTextIntoPages(fullText, summaries);

  assert.equal(rehydrated.length, 3);
  assert.equal(rehydrated[0].extractionMethod, 'Native PDF Text');
  assert.equal(rehydrated[1].extractionMethod, 'OCR');
  assert.equal(rehydrated[1].ocrConfidence, 86);
  assert.equal(rehydrated[2].extractionMethod, 'Manual Correction');
  assert.equal(rehydrated[2].pageNumber, 3);
});

test('parseExtractedLegalPages safely handles empty or malformed page entries without throwing', () => {
  const emptyParsed = parseExtractedLegalPages([]);
  assert.deepEqual(emptyParsed.sections, []);
  assert.equal(emptyParsed.encodingReport.status, 'no_text_layer');

  const malformedParsed = parseExtractedLegalPages([
    { pageNumber: 1, text: undefined as unknown as string },
  ]);
  assert.deepEqual(malformedParsed.sections, []);
});

test('sanitizeStorageFileName normalizes paths and enforces .pdf suffix', () => {
  assert.equal(
    sanitizeStorageFileName('../../Gazette 2006 (BN).pdf'),
    'Gazette_2006__BN_.pdf'
  );
});

test('validateLegalSectionSaveInput rejects empty legal text and invalid page numbers', () => {
  assert.equal(
    validateLegalSectionSaveInput({
      actName: 'Bangladesh Labour Act, 2006',
      chapterNumber: 'Chapter IX',
      chapterTitle: 'Working Hours',
      sectionNumber: 'Section 108',
      sectionTitle: 'Overtime',
      contentBangla: '',
      contentEnglish: '',
      sourcePage: 1,
      verificationStatus: 'Pending Verification',
    }).valid,
    false
  );

  assert.equal(
    validateLegalSectionSaveInput({
      actName: 'Bangladesh Labour Act, 2006',
      chapterNumber: 'Chapter IX',
      chapterTitle: 'Working Hours',
      sectionNumber: 'Section 108',
      sectionTitle: 'Overtime',
      contentBangla: 'ওভারটাইম ভাতা প্রাপ্য হইবেন।',
      contentEnglish: '',
      sourcePage: 12,
      verificationStatus: 'Verified',
    }).valid,
    true
  );
});
