import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComplaintGenerationPrompt,
  buildComplaintRagQuery,
  buildDocxBytes,
  buildPdfFromImagePages,
  COMPLAINT_DISCLAIMER_BN,
  COMPLAINT_DISCLAIMER_EN,
  getComplaintDisclaimer,
  parseComplaintGeminiOutput,
  validateComplaintForm,
  validateComplaintServerPayload,
} from './complaintGenerator';

test('validateComplaintForm rejects empty and invalid required fields with clear messages', () => {
  const emptyResult = validateComplaintForm(
    {
      workplaceName: '   ',
      employeeName: '',
      designation: 'A',
      complaintType: '',
      incidentDescription: 'Too short',
      outputLanguage: 'en',
    },
    'en'
  );

  assert.equal(emptyResult.valid, false);
  assert.ok(emptyResult.errors.workplaceName);
  assert.ok(emptyResult.errors.employeeName);
  assert.ok(emptyResult.errors.designation);
  assert.ok(emptyResult.errors.complaintType);
  assert.ok(emptyResult.errors.incidentDescription);
});

test('validateComplaintForm returns localized Bangla validation errors and accepts valid inputs', () => {
  const bnInvalid = validateComplaintForm(
    {
      workplaceName: '',
      employeeName: '',
      designation: '',
      complaintType: '',
      incidentDescription: '',
      outputLanguage: 'bn',
    },
    'bn'
  );
  assert.equal(bnInvalid.valid, false);
  assert.match(bnInvalid.errors.workplaceName ?? '', /কর্মস্থল/);
  assert.match(bnInvalid.errors.incidentDescription ?? '', /বিবরণ/);

  const valid = validateComplaintForm(
    {
      workplaceName: 'Padma Textile Mills Ltd.',
      employeeName: 'Rahim Uddin',
      designation: 'Machine Operator',
      complaintType: 'unpaid_salary',
      incidentDescription:
        'My monthly wages for the last two months have not been disbursed despite repeated requests to HR.',
      outputLanguage: 'bn',
    },
    'bn'
  );

  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
  assert.equal(valid.sanitized?.complaintType, 'unpaid_salary');
  assert.equal(valid.sanitized?.outputLanguage, 'bn');
});

test('validateComplaintServerPayload rejects non-object bodies, invalid enums, and oversized descriptions', () => {
  assert.equal(validateComplaintServerPayload(null).valid, false);
  assert.equal(
    validateComplaintServerPayload({
      workplaceName: 'Acme Garments',
      employeeName: 'Karim',
      designation: 'Helper',
      complaintType: 'unknown_type',
      incidentDescription: 'Overtime was not paid for 40 hours last month.',
      outputLanguage: 'en',
    }).valid,
    false
  );

  assert.equal(
    validateComplaintServerPayload({
      workplaceName: 'Acme Garments',
      employeeName: 'Karim',
      designation: 'Helper',
      complaintType: 'unpaid_overtime',
      incidentDescription: 'a'.repeat(4001),
      outputLanguage: 'en',
    }).valid,
    false
  );

  const ok = validateComplaintServerPayload({
    workplaceName: '  Acme Garments\u0000 ',
    employeeName: 'Karim Mia',
    designation: 'Sewing Operator',
    complaintType: 'unpaid_overtime',
    incidentDescription: 'Worked 2 hours overtime daily for 3 weeks without overtime pay.',
    outputLanguage: 'en',
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.data.workplaceName, 'Acme Garments');
    assert.equal(ok.data.complaintType, 'unpaid_overtime');
  }
});

test('buildComplaintGenerationPrompt enforces zero-fabrication when no verified statutes exist and strict grounding when present', () => {
  const payload = {
    workplaceName: 'Bengal Knitwear',
    employeeName: 'Nasrin Akter',
    designation: 'Quality Inspector',
    complaintType: 'unpaid_salary' as const,
    incidentDescription:
      'My salary for September has not been paid yet after repeated follow-ups with accounts.',
    outputLanguage: 'en' as const,
  };

  const ungrounded = buildComplaintGenerationPrompt({
    payload,
    verifiedStatuteContext: '',
    hasVerifiedStatutes: false,
    todayFormatted: '29 November 2026',
  });
  assert.match(ungrounded.systemInstruction, /Omit specific section numbers entirely/i);
  assert.match(ungrounded.systemInstruction, /NEVER invent incident dates/i);
  assert.match(ungrounded.userPrompt, /Bengal Knitwear/);

  const grounded = buildComplaintGenerationPrompt({
    payload,
    verifiedStatuteContext: 'Chapter X · Section 123\nWages shall be paid before expiry of seventh day.',
    hasVerifiedStatutes: true,
    todayFormatted: '29 November 2026',
  });
  assert.match(grounded.systemInstruction, /ONLY the exact section numbers/i);
  assert.match(grounded.systemInstruction, /Section 123/);

  const ragQuery = buildComplaintRagQuery(payload);
  assert.match(ragQuery, /unpaid salary/i);
});

test('getComplaintDisclaimer returns exact English and Bangla translations', () => {
  assert.equal(getComplaintDisclaimer('en'), COMPLAINT_DISCLAIMER_EN);
  assert.equal(getComplaintDisclaimer('bn'), COMPLAINT_DISCLAIMER_BN);
});

test('buildDocxBytes builds a valid OOXML ZIP archive preserving UTF-8 Bangla Unicode and XML escaping', () => {
  const sampleLetter =
    'তারিখ: ২৯ নভেম্বর ২০২৬\n\nবরাবর,\nমানবসম্পদ বিভাগ & ব্যবস্থাপনা কর্তৃপক্ষ\n\nবিষয়: বকেয়া বেতন পরিশোধের আবেদন\n\nমহোদয়,\nআমি আপনার প্রতিষ্ঠানে কর্মরত একজন শ্রমিক।';

  const bytes = buildDocxBytes({
    letterText: sampleLetter,
    language: 'bn',
  });

  // PKZIP Local File Header magic bytes: PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  // EOCD magic signature near end of archive: PK\x05\x06
  const eocdOffset = bytes.length - 22;
  assert.equal(bytes[eocdOffset], 0x50);
  assert.equal(bytes[eocdOffset + 1], 0x4b);
  assert.equal(bytes[eocdOffset + 2], 0x05);
  assert.equal(bytes[eocdOffset + 3], 0x06);

  // Stored UTF-8 XML must contain properly escaped XML and intact Bangla text
  const decoded = new TextDecoder('utf-8').decode(bytes);
  assert.match(decoded, /word\/document\.xml/);
  assert.match(decoded, /Noto Sans Bengali/);
  assert.match(decoded, /বকেয়া বেতন পরিশোধের আবেদন/);
  assert.match(decoded, /মানবসম্পদ বিভাগ &amp; ব্যবস্থাপনা কর্তৃপক্ষ/);
  assert.match(decoded, new RegExp(COMPLAINT_DISCLAIMER_BN.slice(0, 20)));
});

test('buildPdfFromImagePages emits a valid PDF 1.4 structure with embedded image XObjects', () => {
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdfBytes = buildPdfFromImagePages([
    { jpegBytes: fakeJpeg, widthPx: 1240, heightPx: 1754 },
    { jpegBytes: fakeJpeg, widthPx: 1240, heightPx: 1754 },
  ]);

  const text = new TextDecoder('latin1').decode(pdfBytes);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.match(text, /\/Type \/Catalog/);
  assert.match(text, /\/Count 2/);
  assert.match(text, /\/Filter \/DCTDecode/);
  assert.ok(text.trimEnd().endsWith('%%EOF'));
});

test('parseComplaintGeminiOutput safely handles plain JSON, markdown fences, empty outputs, raw text fallback, and statute gating', () => {
  const valid = parseComplaintGeminiOutput({
    rawText: '```json\n{"letterText":"Date: 29 Nov 2026\\n\\nDear Sir","usedVerifiedSections":["Section 123",""]}\n```',
    hasVerifiedStatutes: true,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.reason, 'ok');
  assert.match(valid.letterText, /Date: 29 Nov 2026/);
  assert.deepEqual(valid.usedVerifiedSections, ['Section 123']);

  const validLetterProp = parseComplaintGeminiOutput({
    rawText: '{"letter":"Date: 29 Nov 2026\\n\\nDear Sir"}',
    hasVerifiedStatutes: false,
  });
  assert.equal(validLetterProp.ok, true);
  assert.match(validLetterProp.letterText, /Dear Sir/);

  const unverifiedStripped = parseComplaintGeminiOutput({
    rawText: '{"letterText":"Formal draft","usedVerifiedSections":["Section 999"]}',
    hasVerifiedStatutes: false,
  });
  assert.equal(unverifiedStripped.ok, true);
  assert.deepEqual(unverifiedStripped.usedVerifiedSections, []);

  // Plain text fallback (model returned raw text without JSON)
  const plainTextFallback = parseComplaintGeminiOutput({
    rawText: 'Date: 29 November 2026\n\nTo Whom It May Concern,\nThis is my formal complaint letter.',
    hasVerifiedStatutes: false,
  });
  assert.equal(plainTextFallback.ok, true);
  assert.equal(plainTextFallback.reason, 'raw_text_fallback');
  assert.match(plainTextFallback.letterText, /To Whom It May Concern/);

  assert.equal(
    parseComplaintGeminiOutput({ rawText: '   ', hasVerifiedStatutes: false }).reason,
    'empty_output'
  );
});
