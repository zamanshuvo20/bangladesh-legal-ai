import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeBanglaEncodingQuality,
  analyzePageEncodingQuality,
  buildFullTextFromPages,
  buildPageExtractionSummaries,
  buildSamplePagesDiagnosticReport,
  detectExtractedTextTruncation,
  extractSubsectionsFromSectionText,
  FIRESTORE_EXTRACTED_TEXT_CHAR_LIMIT,
  FIRESTORE_PARENT_PREVIEW_CHAR_LIMIT,
  FIRESTORE_PARENT_PREVIEW_UTF8_BYTE_LIMIT,
  hasCorruptedBanglaEncoding,
  hasUncertainOcrResults,
  isUncertainOcrPage,
  MAX_LEGAL_PDF_BYTES,
  mergeOcrResultsIntoPages,
  mergePersistedSubcollectionPages,
  parseExtractedLegalPages,
  sanitizeStorageFileName,
  splitTextIntoPages,
  truncateTextSafelyForFirestoreParent,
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

test('parseExtractedLegalPages detects Bangla chapters 1 through 21 (including Chapters 13-21 ordinals and numeric forms)', () => {
  const chapters = [
    'প্রথম অধ্যায়',
    'দ্বিতীয় অধ্যায়',
    'তৃতীয় অধ্যায়',
    'চতুর্থ অধ্যায়',
    'পঞ্চম অধ্যায়',
    'ষষ্ঠ অধ্যায়',
    'সপ্তম অধ্যায়',
    'অষ্টম অধ্যায়',
    'নবম অধ্যায়',
    'দশম অধ্যায়',
    'একাদশ অধ্যায়',
    'দ্বাদশ অধ্যায়',
    'ত্রয়োদশ অধ্যায়',
    'চতুর্দশ অধ্যায়',
    'পঞ্চদশ অধ্যায়',
    'ষোড়শ অধ্যায়',
    'সপ্তদশ অধ্যায়',
    'অষ্টাদশ অধ্যায়',
    'ঊনবিংশ অধ্যায়',
    'বিংশ অধ্যায়',
    'একবিংশ অধ্যায়',
  ];

  const text = chapters
    .map(
      (ch, idx) =>
        `${ch}\nঅধ্যায়ের শিরোনাম ${idx + 1}\nধারা ${idx + 1}। পরীক্ষামূলক ধারা শিরোনাম।\nএই ধারার অধীন শ্রমিকের প্রাপ্য অধিকার প্রযোজ্য হইবে।`
    )
    .join('\n\n');

  const parsed = parseExtractedLegalPages([{ pageNumber: 1, text }]);
  assert.equal(parsed.sections.length, 21);
  assert.equal(parsed.sections[0].chapterNumber, 'প্রথম অধ্যায়');
  assert.equal(parsed.sections[12].chapterNumber, 'ত্রয়োদশ অধ্যায়');
  assert.equal(parsed.sections[20].chapterNumber, 'একবিংশ অধ্যায়');

  // Also test numeric ordinal form e.g. ১৩শ অধ্যায়
  const numericParsed = parseExtractedLegalPages([
    {
      pageNumber: 90,
      text: '১৩শ অধ্যায়\nট্রেড ইউনিয়ন ও শিল্প সম্পর্ক\n১৭৬। ট্রেড ইউনিয়ন সংক্রান্ত অধিকার।—(১) প্রত্যেক শ্রমিকের সংঘ গঠনের অধিকার থাকিবে।',
    },
  ]);
  assert.equal(numericParsed.sections.length, 1);
  assert.equal(numericParsed.sections[0].chapterNumber, '১৩শ অধ্যায়');
  assert.equal(numericParsed.sections[0].sectionNumber, 'ধারা ১৭৬');
});

test('parseExtractedLegalPages detects Gazette inline sections (including ৷ and 162[১২৪ক।), subsections, ignores cross-references/year/. and | list items, and flags out-of-order sections', () => {
  const ocrPageText = [
    '১। সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।—(১) এই আইন বাংলাদেশ শ্রম আইন, ২০০৬ নামে অভিহিত হইবে।',
    '(২) ইহা সমগ্র বাংলাদেশে প্রযোজ্য হইবে।',
    '(ক) কারখানা ও প্রতিষ্ঠানে কার্যকর হইবে।',
    'ধারা ২(৪৫) এ বর্ণিত সংজ্ঞা প্রযোজ্য হইবে।',
    '২ক। কতিপয় সংজ্ঞা . শ্রমিক ও মালিক সংক্রান্ত বিধান।',
    'কোনো ব্যক্তি মজুরির বিনিময়ে নিয়োজিত হইলে শ্রমিক গণ্য হইবেন।',
    '২০০৬। সালে প্রণীত এই বিধান কার্যকর থাকিবে।',
    '১৭ ৷ অতিরিক্ত কর্মঘণ্টা ও ভাতা।',
    'ধারা ১২১ এর অধীন দায়িত্ব নির্ধারিত হইবে।',
    '১৮. সাপ্তাহিক ছুটি সংক্রান্ত তালিকা আইটেম',
    '১৯| ক্ষতিপূরণ সংক্রান্ত তালিকা আইটেম',
    '162[১২৪ক। নির্ধারিত সময়ের মধ্যে মজুরি পরিশোধ।',
    'মালিক মজুরি পরিশোধ না করিলে মহাপরিদর্শক বরাবর আবেদন করা যাইবে।',
    '১২০। পূর্বের ক্রমবহির্ভূত ধারা পরীক্ষামূলক পাঠ্য।',
    'এই ধারাটি ক্রম অনুযায়ী ১২৪ক এর পূর্বে আসার কথা ছিল।',
  ].join('\n');

  const parsed = parseExtractedLegalPages([{ pageNumber: 3, text: ocrPageText }]);
  assert.equal(parsed.sections.length, 5);
  assert.equal(parsed.sections[0].chapterNumber, '');
  assert.equal(parsed.sections[0].chapterTitle, '');
  assert.equal(parsed.sections[0].sectionNumber, 'ধারা ১');
  assert.equal(parsed.sections[0].sectionTitle, 'সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।');
  assert.match(parsed.sections[0].contentBangla, /\(১\) এই আইন/);
  assert.equal(parsed.sections[0].subsections?.length, 3);
  assert.equal(parsed.sections[0].subsections?.[0].marker, '(১)');
  assert.equal(parsed.sections[0].subsections?.[2].marker, '(ক)');

  // Cross-references and '.'/'|' list items and years must NOT become sections
  assert.equal(
    parsed.sections.some((s) =>
      ['ধারা ২০০৬', 'ধারা ২', 'ধারা ১৮', 'ধারা ১৯', 'ধারা ১২১'].includes(
        s.sectionNumber
      )
    ),
    false
  );
  assert.equal(parsed.sections[1].sectionNumber, 'ধারা ২ক');
  assert.equal(parsed.sections[2].sectionNumber, 'ধারা ১৭');
  assert.equal(parsed.sections[3].sectionNumber, 'ধারা ১২৪ক');
  assert.equal(parsed.sections[4].sectionNumber, 'ধারা ১২০');
  assert.equal(parsed.sections[4].isOutOfOrder, true);
  assert.ok(parsed.sections[4].orderWarning);
  assert.equal(parsed.outOfOrderWarnings.length, 1);

  const standaloneSubsecs = extractSubsectionsFromSectionText(
    '(১) প্রথম উপধারা।\n(২) দ্বিতীয় উপধারা।'
  );
  assert.equal(standaloneSubsecs.length, 2);
});

test('detectExtractedTextTruncation and splitTextIntoPages preserve trailing pages when Firestore 400k limit truncates text', () => {
  const summaries = Array.from({ length: 172 }, (_, i) => ({
    pageNumber: i + 1,
    extractionMethod: (i === 0 ? 'Native PDF Text' : 'OCR') as 'Native PDF Text' | 'OCR',
    ocrConfidence: i === 0 ? undefined : 85,
    rawOcrConfidence: i === 0 ? undefined : 87,
    uncertain: false,
  }));

  // Simulate extractedText capped before pages 150-172 and reaching 400,000 chars
  const partialPagesText = Array.from({ length: 149 }, (_, i) =>
    `--- Page ${i + 1} ---\nধারা ${i + 1}। বাংলাদেশ শ্রম আইন পাঠ্য।`
  )
    .join('\n\n')
    .padEnd(FIRESTORE_EXTRACTED_TEXT_CHAR_LIMIT, ' ');

  const report = detectExtractedTextTruncation({
    fullText: partialPagesText,
    expectedPageCount: 172,
    pageExtractions: summaries,
  });

  assert.equal(report.isTruncated, true);
  assert.equal(report.missingPageNumbers.length, 23);
  assert.equal(report.missingPageNumbers[0], 150);
  assert.equal(report.missingPageNumbers[22], 172);
  assert.ok(report.warningMessage?.includes('400,000'));

  // Rehydration must preserve all 172 page slots instead of silently dropping pages 150-172
  const rehydrated = splitTextIntoPages(partialPagesText, summaries);
  assert.equal(rehydrated.length, 172);
  assert.equal(rehydrated[171].pageNumber, 172);
  assert.equal(rehydrated[171].extractionMethod, 'OCR');
});

test('buildSamplePagesDiagnosticReport audits beginning, first OCR, middle, and end pages read-only', () => {
  const pages = Array.from({ length: 172 }, (_, i) => ({
    pageNumber: i + 1,
    extractionMethod: (i === 0 ? 'Native PDF Text' : 'OCR') as 'Native PDF Text' | 'OCR',
    rawOcrConfidence: i === 0 ? undefined : 87,
    ocrConfidence: i === 0 ? undefined : 22,
    textCoverageRatio: 1.0,
    uncertain: i !== 0,
    text:
      i === 0
        ? 'Bangladesh Labour Act, 2006 — Cover Page'
        : `অষ্টম অধ্যায়\nধারা ${i + 10}। শ্রমিকের নিরাপত্তা বিধান।\n(১) কারখানায় নিরাপত্তা ব্যবস্থা থাকিবে।`,
  }));

  const diag = buildSamplePagesDiagnosticReport(pages, 'Bangladesh Labour Act, 2006');
  assert.equal(diag.totalPages, 172);
  assert.deepEqual(
    diag.samples.map((s) => s.position),
    ['beginning', 'first_ocr', 'middle', 'end']
  );
  assert.equal(diag.samples[0].pageNumber, 1);
  assert.equal(diag.samples[1].pageNumber, 2);
  assert.equal(diag.samples[2].pageNumber, 87);
  assert.equal(diag.samples[3].pageNumber, 172);
  assert.equal(diag.samples[1].recalibratedConfidence, 87);
  assert.equal(diag.samples[1].recalibratedUncertain, false);
  assert.equal(diag.samples[1].detectedSectionsCount, 1);
  assert.equal(diag.samples[1].detectedSubsectionsCount, 1);
});

test('truncateTextSafelyForFirestoreParent bounds multi-byte Bangla text safely under Firestore 1 MiB & 400k char limits', () => {
  const banglaPage = (n: number) =>
    `--- Page ${n} ---\n` + 'বাংলাদেশ শ্রম আইন ২০০৬ ধারা ও বিধান। '.repeat(80);
  const full172 = Array.from({ length: 172 }, (_, idx) => banglaPage(idx + 1)).join('\n\n');

  const truncated = truncateTextSafelyForFirestoreParent(full172);
  assert.equal(truncated.wasTruncated, true);
  assert.ok(truncated.previewText.length <= FIRESTORE_PARENT_PREVIEW_CHAR_LIMIT);
  assert.ok(truncated.utf8ByteLength <= FIRESTORE_PARENT_PREVIEW_UTF8_BYTE_LIMIT);
  assert.ok(truncated.previewText.startsWith('--- Page 1 ---'));
});

test('mergePersistedSubcollectionPages and detectExtractedTextTruncation resolve 172-page persistence without overwriting existing pages', () => {
  const parentBase = Array.from({ length: 172 }, (_, idx) => ({
    pageNumber: idx + 1,
    text: idx < 93 ? `Existing page ${idx + 1} text` : '',
    extractionMethod: 'OCR' as const,
    originalOcrText: idx < 93 ? `Existing page ${idx + 1} text` : undefined,
  }));

  const subcollectionBackfill = Array.from({ length: 79 }, (_, idx) => ({
    pageNumber: 94 + idx,
    text: `Backfilled page ${94 + idx} Bangla text`,
    extractionMethod: 'OCR' as const,
  }));

  const merged = mergePersistedSubcollectionPages(parentBase, subcollectionBackfill);
  assert.equal(merged.length, 172);
  assert.equal(merged[0].text, 'Existing page 1 text');
  assert.equal(merged[92].text, 'Existing page 93 text');
  assert.equal(merged[93].text, 'Backfilled page 94 Bangla text');
  assert.equal(merged[171].text, 'Backfilled page 172 Bangla text');

  const report = detectExtractedTextTruncation({
    fullText: '--- Page 1 ---\nShort parent preview',
    expectedPageCount: 172,
    pages: merged,
    pageStorageMode: 'subcollection_pages',
    persistedPageCount: 172,
  });

  assert.equal(report.hasSubcollectionPages, true);
  assert.equal(report.isTruncated, false);
  assert.equal(report.missingPageNumbers.length, 0);
  assert.equal(report.parsedPageCount, 172);
});

test('parseExtractedLegalPages detects Section/ধারা AND Rule/বিধি headings across punctuation and ZWJ artifacts', () => {
  const mixedDocPages = [
    {
      pageNumber: 1,
      text: [
        'Bangladesh Labour Rules, 2015',
        'CHAPTER II',
        'Employment Conditions',
        'Rule 15: Application for Leave',
        'Every worker seeking casual or earned leave shall submit a written application.',
        'Rule-16(1) Medical leave certificate shall be submitted within reasonable time.',
        '\u200Bবিধি ১৮ঃ মাতৃত্বকালীন ছুটির নোটিশ',
        'গর্ভবতী নারী শ্রমিক প্রসবের পূর্বেই লিখিতভাবে নিয়োগকর্তাকে অবহিত করিবেন।',
        'ধারা-১২৩: মজুরি পরিশোধের সময়',
        'প্রতিষ্ঠানের শ্রমিকের মজুরি সপ্তম কর্মদিবসের মধ্যে পরিশোধ করিতে হইবে।',
        '১৪ নং বিধি। পরিচয়পত্র প্রদান',
        'প্রত্যেক শ্রমিককে ছবিসহ পরিচয়পত্র সরবরাহ করিতে হইবে।',
      ].join('\n'),
    },
  ];

  const parsed = parseExtractedLegalPages(mixedDocPages);
  assert.equal(parsed.sections.length, 5);
  assert.equal(parsed.sections[0].sectionNumber, 'Rule 15');
  assert.equal(parsed.sections[1].sectionNumber, 'Rule 16');
  assert.equal(parsed.sections[2].sectionNumber, 'বিধি ১৮');
  assert.equal(parsed.sections[3].sectionNumber, 'ধারা ১২৩');
  assert.equal(parsed.sections[4].sectionNumber, 'বিধি ১৪');
});


