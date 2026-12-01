import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMetadataOnlyDocumentUpdate,
  detectActNameFromPages,
  executeWithDocumentTypeRulesTolerance,
  isFirestorePermissionDeniedError,
  isValidLegalDocumentType,
  LEGAL_DOCUMENT_TYPES,
  parseExtractedLegalPages,
  suggestUnconfirmedTitleFromFileName,
  validateLegalDocumentUploadMeta,
  validatePdfUploadMeta,
} from './legalDocumentParser.ts';

test('Phase 1 (a): buildMetadataOnlyDocumentUpdate yields metadata-only payload and validates title/type', () => {
  const validWithType = buildMetadataOnlyDocumentUpdate({
    actName: '  Bangladesh Labour Rules, 2015  ',
    documentType: 'Rules',
  });
  assert.equal(validWithType.valid, true);
  if (validWithType.valid) {
    assert.deepEqual(validWithType.data, {
      actName: 'Bangladesh Labour Rules, 2015',
      documentType: 'Rules',
    });
    assert.deepEqual(Object.keys(validWithType.data).sort(), [
      'actName',
      'documentType',
    ]);
    assert.equal('extractedText' in validWithType.data, false);
    assert.equal('verificationStatus' in validWithType.data, false);
    assert.equal('fileSha256' in validWithType.data, false);
    assert.equal('pages' in validWithType.data, false);
  }

  // Legacy document where documentType remains unset
  const legacyNoType = buildMetadataOnlyDocumentUpdate({
    actName: 'Legacy Gazette Document',
    documentType: '',
  });
  assert.equal(legacyNoType.valid, true);
  if (legacyNoType.valid) {
    assert.deepEqual(legacyNoType.data, {
      actName: 'Legacy Gazette Document',
    });
    assert.equal('documentType' in legacyNoType.data, false);
  }

  assert.equal(
    buildMetadataOnlyDocumentUpdate({ actName: 'A', documentType: 'Act' }).valid,
    false
  );
  assert.equal(
    buildMetadataOnlyDocumentUpdate({
      actName: 'X'.repeat(201),
      documentType: 'Act',
    }).valid,
    false
  );
  assert.equal(
    buildMetadataOnlyDocumentUpdate({
      actName: 'Valid Title',
      documentType: 'InvalidType',
    }).valid,
    false
  );
});

test('Phase 1 (b): upload validation and parser never silently fall back to Bangladesh Labour Act, 2006', () => {
  assert.deepEqual(LEGAL_DOCUMENT_TYPES, ['Act', 'Rules', 'Amendment']);
  assert.equal(isValidLegalDocumentType('Act'), true);
  assert.equal(isValidLegalDocumentType('Rules'), true);
  assert.equal(isValidLegalDocumentType('Amendment'), true);
  assert.equal(isValidLegalDocumentType(undefined), false);
  assert.equal(isValidLegalDocumentType('Regulation'), false);

  assert.equal(
    validateLegalDocumentUploadMeta({ title: '', documentType: 'Rules' }).valid,
    false
  );
  assert.equal(
    validateLegalDocumentUploadMeta({
      title: 'Bangladesh Labour Rules, 2015',
      documentType: '',
    }).valid,
    false
  );
  assert.equal(
    validateLegalDocumentUploadMeta({
      title: 'Bangladesh Labour Rules, 2015',
      documentType: 'Rules',
    }).valid,
    true
  );

  // Filename suggestion is purely a display helper, never a silent default Act name
  assert.equal(
    suggestUnconfirmedTitleFromFileName('Bangladesh_Labour_Rules-2015.pdf'),
    'Bangladesh Labour Rules 2015'
  );
  assert.equal(suggestUnconfirmedTitleFromFileName('scan_01.pdf'), 'scan 01');

  assert.equal(detectActNameFromPages([]), '');
  assert.equal(
    detectActNameFromPages([], {
      fallbackTitle: 'Admin Confirmed Rules 2015',
      documentType: 'Rules',
    }),
    'Admin Confirmed Rules 2015'
  );

  const emptyParsed = parseExtractedLegalPages([]);
  assert.equal(emptyParsed.actName, '');
});

test('Phase 1 (c): preamble citation guard prevents extracting parent Act name for Rules and Amendments', () => {
  // Bangla Rules citing parent Bangladesh Labour Act, 2006 with Rules title
  const bnRulesWithTitle = [
    {
      pageNumber: 1,
      text: [
        'গণপ্রজাতন্ত্রী বাংলাদেশ সরকার',
        'শ্রম ও কর্মসংস্থান মন্ত্রণালয়',
        'বাংলাদেশ শ্রম বিধিমালা, ২০১৫',
        'যেহেতু বাংলাদেশ শ্রম আইন, ২০০৬ (২০০৬ সনের ৪২ নং আইন) এর ধারা ৩৫১ এ প্রদত্ত ক্ষমতাবলে সরকার এই বিধিমালা প্রণয়ন করিল।',
      ].join('\n'),
    },
  ];
  assert.equal(
    detectActNameFromPages(bnRulesWithTitle, {
      documentType: 'Rules',
      fallbackTitle: 'বাংলাদেশ শ্রম বিধিমালা, ২০১৫',
    }),
    'বাংলাদেশ শ্রম বিধিমালা, ২০১৫'
  );

  // Bangla Rules preamble citing parent Act WITHOUT explicit Rules heading
  const bnRulesPreambleOnly = [
    {
      pageNumber: 1,
      text: 'বাংলাদেশ শ্রম আইন, ২০০৬ (২০০৬ সনের ৪২ নং আইন) এর ধারা ৩৫১ এর প্রদত্ত ক্ষমতাবলে সরকার নিম্নরূপ বিধি প্রণয়ন করিল।',
    },
  ];
  assert.equal(
    detectActNameFromPages(bnRulesPreambleOnly, {
      documentType: 'Rules',
      fallbackTitle: 'Custom Rules 2015',
    }),
    'Custom Rules 2015'
  );
  assert.equal(
    detectActNameFromPages(bnRulesPreambleOnly, { documentType: 'Rules' }),
    ''
  );
  // Even without documentType, preamble guard blocks parent Act citation
  assert.equal(detectActNameFromPages(bnRulesPreambleOnly), '');

  // English Rules preamble citing Bangladesh Labour Act, 2006
  const enRulesPages = [
    {
      pageNumber: 1,
      text: [
        'Bangladesh Labour Rules, 2015',
        'S.R.O. No. 291-Law/2015.—In exercise of the powers conferred by section 351 of the Bangladesh Labour Act, 2006 (Act No. XLII of 2006), the Government makes the following rules:',
      ].join('\n'),
    },
  ];
  assert.equal(
    detectActNameFromPages(enRulesPages, { documentType: 'Rules' }),
    'Bangladesh Labour Rules, 2015'
  );

  const enRulesPreambleOnly = [
    {
      pageNumber: 1,
      text: 'In exercise of the powers conferred by section 351 of the Bangladesh Labour Act, 2006, the Government hereby issues these rules.',
    },
  ];
  assert.equal(
    detectActNameFromPages(enRulesPreambleOnly, { documentType: 'Rules' }),
    ''
  );
  assert.equal(detectActNameFromPages(enRulesPreambleOnly), '');

  // Bangla & English Amendment preambles
  const bnAmendmentPages = [
    {
      pageNumber: 1,
      text: [
        'বাংলাদেশ শ্রম (সংশোধন) আইন, ২০১৮',
        'যেহেতু বাংলাদেশ শ্রম আইন, ২০০৬ (২০০৬ সনের ৪২ নং আইন) এর অধিকতর সংশোধনকল্পে বিধান প্রণয়ন সমীচীন ও প্রয়োজনীয়;',
      ].join('\n'),
    },
  ];
  assert.equal(
    detectActNameFromPages(bnAmendmentPages, { documentType: 'Amendment' }),
    'বাংলাদেশ শ্রম (সংশোধন) আইন, ২০১৮'
  );

  const enAmendmentPreambleOnly = [
    {
      pageNumber: 1,
      text: 'An Act further to amend the Bangladesh Labour Act, 2006 (Act No. XLII of 2006).',
    },
  ];
  assert.equal(
    detectActNameFromPages(enAmendmentPreambleOnly, {
      documentType: 'Amendment',
      fallbackTitle: 'Labour Amendment Ordinance, 2025',
    }),
    'Labour Amendment Ordinance, 2025'
  );
  assert.equal(detectActNameFromPages(enAmendmentPreambleOnly), '');
});

test('Phase 1 (d): genuine Act detection still works for Bangla and English Acts', () => {
  const bnActPages = [
    {
      pageNumber: 1,
      text: [
        'বাংলাদেশ শ্রম আইন, ২০০৬',
        '(২০০৬ সনের ৪২ নং আইন)',
        '১। সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।',
      ].join('\n'),
    },
  ];
  assert.equal(
    detectActNameFromPages(bnActPages, { documentType: 'Act' }),
    'বাংলাদেশ শ্রম আইন, ২০০৬'
  );

  const enActPages = [
    {
      pageNumber: 1,
      text: [
        'Bangladesh Labour Act, 2006',
        'CHAPTER I',
        'Preliminary',
        '1. Short title, extent and commencement.',
      ].join('\n'),
    },
  ];
  assert.equal(
    detectActNameFromPages(enActPages, { documentType: 'Act' }),
    'Bangladesh Labour Act, 2006'
  );
});

test('Phase 1 (e): existing PDF validation invariants remain unchanged', () => {
  assert.equal(
    validatePdfUploadMeta({
      fileName: 'rules-2015.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      headerAscii: '%PDF-1.6',
    }).valid,
    true
  );
  assert.equal(
    validatePdfUploadMeta({
      fileName: 'rules-2015.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      headerAscii: 'NOTPDF',
    }).valid,
    false
  );
});

test('Phase 1 (f): executeWithDocumentTypeRulesTolerance handles undeployed firestore.rules cleanly', async () => {
  assert.equal(
    isFirestorePermissionDeniedError({ code: 'permission-denied' }),
    true
  );
  assert.equal(
    isFirestorePermissionDeniedError(
      new Error('Missing or insufficient permissions.')
    ),
    true
  );
  assert.equal(
    isFirestorePermissionDeniedError({ code: 'unavailable' }),
    false
  );

  // 1. Live rules allow documentType -> single call, fallbackUsed = false
  const calls1: Array<Record<string, unknown>> = [];
  const res1 = await executeWithDocumentTypeRulesTolerance({
    payload: { actName: 'Bangladesh Labour Rules, 2015', documentType: 'Rules' },
    writeFn: async (p) => {
      calls1.push(p);
      return 'doc-1';
    },
  });
  assert.equal(res1.result, 'doc-1');
  assert.equal(res1.documentTypeFallbackUsed, false);
  assert.equal(calls1.length, 1);
  assert.equal(calls1[0].documentType, 'Rules');

  // 2. Undeployed rules reject documentType -> retries once without documentType
  const calls2: Array<Record<string, unknown>> = [];
  const res2 = await executeWithDocumentTypeRulesTolerance({
    payload: {
      actName: 'Bangladesh Labour Rules, 2015',
      documentType: 'Rules',
      verificationStatus: 'Pending Verification',
    },
    writeFn: async (p) => {
      calls2.push(p);
      if ('documentType' in p) {
        throw Object.assign(new Error('Missing or insufficient permissions.'), {
          code: 'permission-denied',
        });
      }
      return 'doc-2';
    },
  });
  assert.equal(res2.result, 'doc-2');
  assert.equal(res2.documentTypeFallbackUsed, true);
  assert.equal(calls2.length, 2);
  assert.equal('documentType' in calls2[1], false);
  assert.equal(calls2[1].actName, 'Bangladesh Labour Rules, 2015');
  assert.equal(calls2[1].verificationStatus, 'Pending Verification');

  // 3. Real non-admin permission denial still fails on retry
  await assert.rejects(
    () =>
      executeWithDocumentTypeRulesTolerance({
        payload: { actName: 'Test', documentType: 'Act' },
        writeFn: async () => {
          throw Object.assign(new Error('Missing or insufficient permissions.'), {
            code: 'permission-denied',
          });
        },
      }),
    /insufficient permissions/
  );

  // 4. Non-permission error does not retry
  let calls4 = 0;
  await assert.rejects(
    () =>
      executeWithDocumentTypeRulesTolerance({
        payload: { actName: 'Test', documentType: 'Act' },
        writeFn: async () => {
          calls4 += 1;
          throw Object.assign(new Error('Network unavailable'), {
            code: 'unavailable',
          });
        },
      }),
    /Network unavailable/
  );
  assert.equal(calls4, 1);
});
