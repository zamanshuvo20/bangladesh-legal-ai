import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { ExtractedPdfPage } from '../types/legal';
import {
  asciiToBnDigits,
  bnToAsciiDigits,
  computeSourcePagesApproved,
  parseRulesOrAmendmentPages,
} from './rulesParser.ts';
import {
  parseExtractedLegalPages,
  UNCERTAIN_OCR_CONFIDENCE_THRESHOLD,
  validatePdfUploadMeta,
} from './legalDocumentParser.ts';
import { detectSuspiciousOcrIssues } from './ocrCalibration.ts';

test('bnToAsciiDigits and asciiToBnDigits convert U+09E6-09EF accurately', () => {
  assert.equal(bnToAsciiDigits('০১২৩৪৫৬৭৮৯ক'), '0123456789ক');
  assert.equal(asciiToBnDigits('501ক'), '৫০১ক');
});

test('Rules parser extracts Bangla rules, danda/double-danda/period terminators, suffix rules (৫ক, ১২খ), sub-rule/clause/sub-clause, and never labels ধারা', () => {
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 1,
      extractionMethod: 'Manual Correction',
      text: [
        'প্রথম অধ্যায়',
        'প্রারম্ভিক',
        '১। সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।— (১) এই বিধিমালা বাংলাদেশ শ্রম বিধিমালা, ২০১৫ নামে অভিহিত হইবে।',
        '(ক) ইহা অবিলম্বে কার্যকর হইবে;',
        '(অ) সকল কারখানায় প্রযোজ্য হইবে;',
        '(i) অস্থায়ী শ্রমিকের ক্ষেত্রেও প্রযোজ্য।',
        '২॥ সংজ্ঞা।— (১) বিষয় বা প্রসঙ্গের পরিপন্থী কোনো কিছু না থাকিলে এই বিধিমালায়—',
        '3. প্রয়োগ ও পরিধি।- শ্রমিক কল্যাণ সংক্রান্ত বিধান।',
        '৪। সাধারণ শর্তাবলী।— কর্মঘণ্টা নির্ধারণ।',
        '৫। নিয়োগপত্র।— প্রত্যেক শ্রমিককে লিখিত নিয়োগপত্র দিতে হইবে।',
        '৫ক। পরিচয়পত্র প্রদান।— (১) ছবি যুক্ত পরিচয়পত্র দিতে হইবে।',
        '৬। সার্ভিস বই।— মালিক সার্ভিস বই সংরক্ষণ করিবেন।',
        'বিধি ১২খ। বিশেষ রেজিস্টার।— কারখানায় নির্ধারিত রেজিস্টার থাকিবে।',
      ].join('\n'),
    },
  ];

  const res = parseRulesOrAmendmentPages(pages, {
    documentType: 'Rules',
    fallbackTitle: 'বাংলাদেশ শ্রম বিধিমালা, ২০১৫',
  });

  assert.equal(res.documentType, 'Rules');
  assert.equal(res.totalCandidates, 8);
  assert.equal(res.candidates[0].ruleLabel, 'বিধি ১');
  assert.equal(res.candidates[0].ruleNumberRaw, '১');
  assert.equal(res.candidates[0].ruleNumberNormalized, '1');
  assert.equal(res.candidates[0].sourcePagesApproved, true);
  assert.equal(
    res.candidates.some((c) => c.ruleLabel.includes('ধারা')),
    false
  );

  // Verify sub-rule (১), clause (ক), sub-clause (অ)/(i)
  const kinds = res.candidates[0].structureItems.map((s) => `${s.kind}:${s.marker}`);
  assert.deepEqual(kinds, [
    'sub_rule:(১)',
    'clause:(ক)',
    'sub_clause:(অ)',
    'sub_clause:(i)',
  ]);

  // Verify danda / double-danda / period equivalence
  assert.equal(res.candidates[1].ruleNumberNormalized, '2');
  assert.equal(res.candidates[2].ruleNumberNormalized, '3');

  // Verify ৫ক sits validly between ৫ and ৬ without out-of-order warning
  assert.equal(res.candidates[5].ruleNumberRaw, '৫ক');
  assert.equal(res.candidates[5].ruleNumberNormalized, '5ক');
  assert.equal(res.sequenceSummary.outOfOrder.length, 0);

  // Verify "বিধি ১২খ" prefix form
  assert.equal(res.candidates[7].ruleLabel, 'বিধি ১২খ');
  assert.equal(res.candidates[7].ruleNumberNormalized, '12খ');

  // Verify gap between 6 and 12খ (missing 7–11) reported without inventing rules
  assert.equal(res.sequenceSummary.gaps.length, 1);
  assert.equal(res.sequenceSummary.gaps[0].missingFrom, 7);
  assert.equal(res.sequenceSummary.gaps[0].missingTo, 11);
  assert.equal(
    res.candidates.some((c) => c.ruleNumberNormalized === '7'),
    false
  );
});

test('Rules parser supports configurable numeric upper bound beyond Act 1..450 limit and mixed digits warning', () => {
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 1,
      extractionMethod: 'OCR',
      text: [
        '৪৯৫। বিবিধ বিধান।— নির্ধারিত ফরম পূরণ করিতে হইবে।',
        '4৯৬। মিশ্র সংখ্যার বিধি।— সতর্কতা প্রদর্শন করিবে।',
      ].join('\n'),
    },
  ];

  const res = parseRulesOrAmendmentPages(pages, {
    documentType: 'Rules',
    maxRuleNumber: 600,
  });

  assert.equal(res.totalCandidates, 2);
  assert.equal(res.candidates[0].numericValue, 495);
  assert.equal(res.candidates[0].numberConfidence, 'high');
  assert.equal(res.candidates[0].sourcePagesApproved, false);

  assert.equal(res.candidates[1].ruleNumberRaw, '4৯৬');
  assert.equal(res.candidates[1].ruleNumberNormalized, '496');
  assert.equal(res.candidates[1].numberConfidence, 'medium');
  assert.ok(
    res.candidates[1].warnings.some((w) => /Mixed Bengali\/ASCII/i.test(w))
  );
});

test('Rules parser carries open rule across page breaks, strips repeating headers/footers for parsing only, and preserves unmodified OCR text with ZWJ/ZWNJ', () => {
  const textWithZwj = 'মহিলা\u200Dশ্রমিকের প্রসূতিকালীন ছুটি নির্ধারণ\u200C করা হইবে।';
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 10,
      extractionMethod: 'Manual Correction',
      text: [
        'বাংলাদেশ গেজেট, অতিরিক্ত',
        '৯। প্রসূতি কল্যাণ সুবিধা।— (১) প্রত্যেক মহিলা শ্রমিক সুবিধা প্রাপ্য হইবেন।',
        textWithZwj,
        'পৃষ্ঠা ১০',
      ].join('\n'),
    },
    {
      pageNumber: 11,
      extractionMethod: 'OCR',
      text: [
        'বাংলাদেশ গেজেট, অতিরিক্ত',
        '(২) দ্বিতীয় পৃষ্ঠায় এই বিধির অবশিষ্ট অংশ চলমান থাকিবে।',
        'পৃষ্ঠা ১১',
      ].join('\n'),
    },
  ];

  const res = parseRulesOrAmendmentPages(pages, { documentType: 'Rules' });
  assert.equal(res.totalCandidates, 1);
  assert.equal(res.candidates[0].pageStart, 10);
  assert.equal(res.candidates[0].pageEnd, 11);
  assert.deepEqual(res.candidates[0].sourcePageNumbers, [10, 11]);
  // Stored OCR text is copied unmodified (ZWJ/ZWNJ preserved!)
  assert.ok(res.candidates[0].text.includes(textWithZwj));
  // Header & footer lines excluded for parsing spans
  assert.equal(res.strippedHeaderFooterLinesCount >= 4, true);
  assert.equal(res.candidates[0].text.includes('পৃষ্ঠা ১১'), false);
  // Page 11 is still OCR, so sourcePagesApproved must be false live
  assert.equal(res.candidates[0].sourcePagesApproved, false);
});

test('Schedules, Forms, and Tables become separate typed blocks and out-of-sequence numbers inside a schedule are NOT parsed as rules', () => {
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 20,
      extractionMethod: 'Manual Correction',
      text: [
        '১। প্রারম্ভিক বিধি।— প্রথম বিধি।',
        'ক্রমিক | বিবরণ | পরিমাণ',
        '১ | ন্যূনতম মজুরি | ৮০০০ টাকা',
        '২ | যাতায়াত ভাতা | ১২০০ টাকা',
        '২। পরবর্তী বিধি।— টেবিলের পরের বিধি।',
      ].join('\n'),
    },
    {
      pageNumber: 55,
      extractionMethod: 'OCR',
      text: [
        'প্রথম তফসিল [বিধি ১০ দ্রষ্টব্য]',
        '৯৯। তফসিলের অভ্যন্তরীণ ধাপ।— ইহা কোনো স্বতন্ত্র বিধি নহে।',
        '৩। আরেকটি তফসিল আইটেম।— সতর্কতা ছাড়া।',
        'ফরম-১ [বিধি ৫ দ্রষ্টব্য]',
        '১। আবেদনকারীর নাম।— ক খ গ।',
      ].join('\n'),
    },
  ];

  const res = parseRulesOrAmendmentPages(pages, { documentType: 'Rules' });
  // Only Rules 1 and 2 outside blocks become rule candidates
  assert.equal(res.totalCandidates, 2);
  assert.deepEqual(
    res.candidates.map((c) => c.ruleNumberNormalized),
    ['1', '2']
  );

  // Typed blocks: table, schedule, form
  assert.equal(res.blocks.length, 3);
  assert.equal(res.blocks[0].blockType, 'table');
  assert.ok(res.blocks[0].rawText.includes('ক্রমিক | বিবরণ | পরিমাণ'));
  assert.equal(res.blocks[1].blockType, 'schedule');
  assert.ok(res.blocks[1].rawText.includes('৯৯। তফসিলের অভ্যন্তরীণ ধাপ'));
  assert.equal(res.blocks[2].blockType, 'form');
  assert.ok(res.blocks[2].rawText.includes('১। আবেদনকারীর নাম'));

  // Out-of-sequence 99 inside schedule must not appear as outOfOrder or candidate or unattached
  assert.equal(res.sequenceSummary.outOfOrder.length, 0);
  assert.equal(res.unattachedNumberedLines.length, 0);
});

test('False-positive control handles duplicates, out-of-sequence rules, OCR-corrupted token 4oo৮ without auto-correction, unattached numbered lines, and garbage input', () => {
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 5,
      extractionMethod: 'OCR',
      text: [
        '১। প্রথম বিধি।— মূল শর্তাবলী।',
        '২। দ্বিতীয় বিধি।— অতিরিক্ত শর্ত।',
        '২। পুনরাবৃত্ত দ্বিতীয় বিধি।— ডুপ্লিকেট নম্বর।',
        '১০। দশম বিধি।— হঠাৎ দশ নম্বরে ঝাঁপ।',
        '৪। চতুর্থ বিধি।— দশের পরে চার নম্বর।',
        '4oo৮। অস্পষ্ট নম্বরযুক্ত বিধি।— কারখানার নিরাপত্তা।',
        '৮। এই লাইনে ড্যাশ শিরোনাম প্যাটার্ন নাই।',
      ].join('\n'),
    },
  ];

  const res = parseRulesOrAmendmentPages(pages, { documentType: 'Rules' });
  assert.equal(res.totalCandidates, 6);

  // Duplicate 2 detected
  assert.equal(res.sequenceSummary.duplicates.length, 1);
  assert.equal(res.sequenceSummary.duplicates[0].ruleNumberNormalized, '2');

  // Gap (3..9) + Out-of-order (4 after 10) detected
  assert.ok(res.sequenceSummary.gaps.length >= 1);
  assert.equal(res.sequenceSummary.outOfOrder.length, 1);
  assert.equal(res.sequenceSummary.outOfOrder[0].numericValue, 4);

  // OCR-corrupted "4oo৮" NOT auto-corrected; retains raw & gets low confidence + warning
  const corrupted = res.candidates.find((c) => c.ruleNumberRaw === '4oo৮');
  assert.ok(corrupted);
  assert.equal(corrupted.ruleNumberNormalized, '4oo8');
  assert.equal(corrupted.numericValue, null);
  assert.equal(corrupted.numberConfidence, 'low');
  assert.equal(corrupted.confidence, 'low');
  assert.ok(
    corrupted.warnings.some((w) => /not auto-corrected/i.test(w))
  );

  // Bare numbered line without "।—" / "বিধি N" goes to unattachedNumberedLines
  assert.equal(res.unattachedNumberedLines.length, 1);
  assert.equal(res.unattachedNumberedLines[0].tokenNormalized, '8');

  // Garbage input must give zero candidates cleanly without crashing
  const garbage = parseRulesOrAmendmentPages(
    [
      {
        pageNumber: 1,
        text: '@@@ ### $$$ ??? ~~~ random OCR garbage !@# 00000 %%%',
      },
    ],
    { documentType: 'Rules' }
  );
  assert.equal(garbage.totalCandidates, 0);
  assert.deepEqual(garbage.candidates, []);
});

test('Amendment mode detects amending instructions without modifying base rules and handles 0 candidates cleanly', () => {
  const amendmentPages: ExtractedPdfPage[] = [
    {
      pageNumber: 1,
      extractionMethod: 'Manual Correction',
      text: [
        '২। বাংলাদেশ শ্রম বিধিমালা, ২০১৫ এর বিধি ১২ এর সংশোধন।—',
        'উপরি-উক্ত বিধিমালার বিধি ১২ এর উপ-বিধি (১) এর পরিবর্তে নিম্নরূপ উপ-বিধি (১) প্রতিস্থাপিত হইবে, যথা:—',
        '৩। বিধি ২৫ক সন্নিবেশিত ও বিধি ৩০ বিলুপ্ত হইবে।',
      ].join('\n'),
    },
  ];

  const res = parseRulesOrAmendmentPages(amendmentPages, {
    documentType: 'Amendment',
    fallbackTitle: 'বাংলাদেশ শ্রম (সংশোধন) বিধিমালা, ২০২৫',
  });

  assert.equal(res.documentType, 'Amendment');
  assert.equal(res.totalCandidates, 2);
  assert.equal(res.candidates[0].type, 'amendment_instruction');
  assert.equal(res.candidates[0].targetRule, 'বিধি ১২');
  assert.ok(res.candidates[0].instructionText?.includes('প্রতিস্থাপিত'));
  assert.equal(res.candidates[0].sourcePagesApproved, true);

  assert.equal(res.candidates[1].type, 'amendment_instruction');
  assert.equal(res.candidates[1].targetRule, 'বিধি ২৫ক');

  // Empty / non-matching Amendment doc returns explicit manual review message
  const emptyAmendment = parseRulesOrAmendmentPages(
    [
      {
        pageNumber: 1,
        text: 'কেবল একটি সাধারণ সূচিপত্র পৃষ্ঠা যেখানে কোনো আইনি বিধান নাই।',
      },
    ],
    { documentType: 'Amendment' }
  );
  assert.equal(emptyAmendment.totalCandidates, 0);
  assert.equal(
    emptyAmendment.emptyMessage,
    '0 candidates: manual review required'
  );
});

test('Regression: Act parser output, OCR flags/threshold, and PDF/SHA-256 validation remain unchanged', () => {
  const actResult = parseExtractedLegalPages(
    [
      {
        pageNumber: 1,
        text: [
          'Bangladesh Labour Act, 2006',
          'CHAPTER IX',
          'Working Hours and Leave',
          '108. Extra-allowance for overtime.',
          'Where a worker works beyond prescribed hours, overtime allowance applies.',
        ].join('\n'),
      },
    ],
    { documentType: 'Act' }
  );
  assert.equal(actResult.actName, 'Bangladesh Labour Act, 2006');
  assert.equal(actResult.sections.length, 1);
  assert.equal(actResult.sections[0].sectionNumber, 'Section 108');
  assert.equal(UNCERTAIN_OCR_CONFIDENCE_THRESHOLD, 75);
  assert.equal(
    validatePdfUploadMeta({
      fileName: 'act.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      headerAscii: '%PDF-1.7',
    }).valid,
    true
  );
  const flags = detectSuspiciousOcrIssues({
    text: 'ধারা ১০৮। শ্রমিকের অধিকার ও কল্যাণ।',
  });
  assert.equal(flags.length, 0);
});

test('Purity & Zero-Firestore-Write guarantee: rulesParser has no Firestore/network imports and never mutates input pages', () => {
  const parserPath = path.resolve(process.cwd(), 'src/utils/rulesParser.ts');
  const source = fs.readFileSync(parserPath, 'utf8');
  assert.equal(/firestore|firebase|apiClient|\bfetch\(/i.test(source), false);

  const pageObj: ExtractedPdfPage = Object.freeze({
    pageNumber: 1,
    extractionMethod: 'OCR',
    text: '১। শিরোনাম।— পরীক্ষামূলক পাঠ্য।\n(১) উপ-বিধি।',
  });
  const frozenPages = Object.freeze([pageObj]) as unknown as ExtractedPdfPage[];
  const parsed = parseRulesOrAmendmentPages(frozenPages, {
    documentType: 'Rules',
  });
  assert.equal(parsed.totalCandidates, 1);
  assert.equal(parsed.candidates[0].sourcePagesApproved, false);
  assert.equal(
    computeSourcePagesApproved([1], new Map([[1, pageObj]])),
    false
  );

  // Verify Preview handler in LegalDocumentManager invokes no Firestore write callbacks
  const managerPath = path.resolve(
    process.cwd(),
    'src/components/LegalDocumentManager.tsx'
  );
  const managerSrc = fs.readFileSync(managerPath, 'utf8');
  const previewFnMatch = managerSrc.match(
    /const handlePreviewCandidateSectionsReadOnly = \(\) => \{[\s\S]*?\n  \};/
  );
  assert.ok(previewFnMatch, 'handlePreviewCandidateSectionsReadOnly must exist');
  const previewBody = previewFnMatch[0];
  assert.equal(
    /onUpdateDocumentRecord|onCreateDocumentRecord|onSaveExtractedSections|onUpdateLabourSection|onDeleteDocumentRecord|verificationStatus/i.test(
      previewBody
    ),
    false
  );
});

test('Phase 3A: schedule containment enforces maxScheduleBlockPages (default 15, configurable) and surfaces rule-like lines inside schedule without parsing them as rules', () => {
  const longSchedulePages: ExtractedPdfPage[] = [];
  for (let p = 1; p <= 17; p += 1) {
    longSchedulePages.push({
      pageNumber: p,
      extractionMethod: 'OCR',
      text:
        p === 1
          ? [
              'প্রথম তফসিল [বিধি ১০ দ্রষ্টব্য]',
              'শিল্প কারখানার দীর্ঘ তালিকা ও সারণি',
              '৯৯। তফসিলের ভেতরের একটি বিধি-সদৃশ শিরোনাম।— ইহা বিধি হিসাবে পার্স হইবে না।',
            ].join('\n')
          : p === 5
          ? '105. Embedded rule-like heading inside schedule.— Must remain isolated.'
          : `সারণি পাতা ${p} — কলাম ক | কলাম খ`,
    });
  }

  const resDefault = parseRulesOrAmendmentPages(longSchedulePages, {
    documentType: 'Rules',
    fallbackTitle: 'Synthetic Long Schedule Fixture',
  });

  // Zero rules parsed from inside the 17-page schedule block
  assert.equal(resDefault.totalCandidates, 0);
  assert.equal(resDefault.blocks.length, 1);
  assert.equal(resDefault.blocks[0].pageStart, 1);
  assert.equal(resDefault.blocks[0].pageEnd, 17);

  // Warning emitted for > 15 pages AND for rule-like lines inside schedule
  assert.ok(
    resDefault.blocks[0].warnings.some((w) => /max 15/i.test(w)),
    'Expected block warning for exceeding default 15-page threshold'
  );
  assert.ok(
    resDefault.warnings.some((w) => /max 15/i.test(w)),
    'Expected document warning for exceeding default 15-page threshold'
  );
  assert.equal(resDefault.ruleLikeLinesInsideSchedule.length, 2);
  assert.equal(resDefault.blocks[0].ruleLikeLines?.length, 2);
  assert.ok(
    resDefault.warnings.some((w) => /rule-like lines inside schedule/i.test(w)),
    'Expected warning naming rule-like lines inside schedule'
  );

  // Configurable threshold >= 17 suppresses only the page-span warning, still reports rule-like lines
  const resCustomLimit = parseRulesOrAmendmentPages(longSchedulePages, {
    documentType: 'Rules',
    maxScheduleBlockPages: 20,
  });
  assert.equal(
    resCustomLimit.blocks[0].warnings.some((w) => /spans \d+ pages/i.test(w)),
    false
  );
  assert.equal(resCustomLimit.ruleLikeLinesInsideSchedule.length, 2);
});

test('Phase 3A: Amendment mode also isolates rule-like lines inside schedule blocks and checks maxScheduleBlockPages', () => {
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 1,
      extractionMethod: 'Manual Correction',
      text: [
        '১। মূল বিধিমালার বিধি ৫ এর সংশোধন।— উক্ত বিধির শব্দ প্রতিস্থাপিত হইবে।',
        'ফরম-ক [বিধি ১২ দ্রষ্টব্য]',
        '৪। ফরমের নির্দেশিকা।— ফরমের ভেতরে থাকা বিধি-সদৃশ লাইন।',
      ].join('\n'),
    },
    {
      pageNumber: 2,
      extractionMethod: 'Manual Correction',
      text: 'ফরম-ক চলমান অংশ পৃষ্ঠা ২',
    },
    {
      pageNumber: 3,
      extractionMethod: 'Manual Correction',
      text: 'ফরম-ক চলমান অংশ পৃষ্ঠা ৩',
    },
  ];

  const res = parseRulesOrAmendmentPages(pages, {
    documentType: 'Amendment',
    maxScheduleBlockPages: 2,
  });

  assert.equal(res.totalCandidates, 1);
  assert.equal(res.candidates[0].ruleNumberNormalized, '1');
  assert.equal(res.blocks.length, 1);
  assert.equal(res.blocks[0].blockType, 'form');
  assert.equal(res.ruleLikeLinesInsideSchedule.length, 1);
  assert.equal(res.ruleLikeLinesInsideSchedule[0].tokenNormalized, '4');
  assert.ok(res.blocks[0].warnings.some((w) => /max 2/i.test(w)));
  assert.ok(
    res.blocks[0].warnings.some((w) => /rule-like lines inside schedule/i.test(w))
  );
});

