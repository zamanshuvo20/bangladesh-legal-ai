import test from 'node:test';
import assert from 'node:assert/strict';
import {
  retrieveVerifiedLegalContextFromFirestore,
  type FetchLike,
  type FirestoreRestDocument,
} from './firestoreRagRetrieval';
import { verifyAndSanitizeAssistantResponse } from './citationVerification';

const BASE_URL =
  'https://firestore.googleapis.com/v1/projects/bangladesh-legal-ai/databases/test-db/documents';

function makeRestDoc(
  collection: string,
  id: string,
  fields: Record<string, unknown>
): FirestoreRestDocument {
  const restFields: FirestoreRestDocument['fields'] = {};
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'string') {
      restFields[k] = { stringValue: v };
    } else if (typeof v === 'boolean') {
      restFields[k] = { booleanValue: v };
    } else if (typeof v === 'number') {
      restFields[k] = { integerValue: String(v) };
    } else if (Array.isArray(v)) {
      restFields[k] = {
        arrayValue: {
          values: v.map((item) => ({ stringValue: String(item) })),
        },
      };
    }
  }
  return {
    name: `projects/bangladesh-legal-ai/databases/test-db/documents/${collection}/${id}`,
    fields: restFields,
  };
}

/**
 * Curated Verified & Published Bangladesh Labour Act corpus fixture for audit tests.
 * Includes non-Published (Verified-not-Published, Pending Verification, Rejected, isDemo: true)
 * records to guarantee strict RAG exclusion.
 */
const AUDIT_CORPUS_SECTIONS: Array<{ id: string; data: Record<string, unknown> }> = [
  {
    id: 'lsec-5',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 12,
      sectionNumber: 'Section 5',
      chapterNumber: 'Chapter II',
      chapterTitleEn: 'Conditions of Service and Employment',
      sectionTitle: 'Letter of appointment and identity card',
      contentEnglish:
        'No employer shall employ any worker without giving such worker a letter of appointment and every such employed worker shall be provided with an identity card with photograph.',
      contentBangla:
        'কোনো মালিক কোনো শ্রমিককে নিয়োগপত্র প্রদান না করিয়া নিয়োগ করিতে পারিবেন না এবং নিয়োগকৃত প্রত্যেক শ্রমিককে ছবিসহ পরিচয়পত্র প্রদান করিতে হইবে।',
      keywords: ['appointment letter', 'identity card', 'photograph', 'নিয়োগপত্র', 'পরিচয়পত্র'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-20',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 19,
      sectionNumber: 'Section 20',
      chapterNumber: 'Chapter II',
      chapterTitleEn: 'Conditions of Service and Employment',
      sectionTitle: 'Retrenchment',
      contentEnglish:
        '(1) A worker employed in an establishment may be retrenched from service on the ground of redundancy.\n(2) No worker who has been in continuous service for not less than one year under an employer shall be retrenched by the employer unless given one month notice in writing or wages in lieu of notice and paid compensation.',
      contentBangla:
        '(১) প্রতিষ্ঠানে নিয়োজিত কোনো শ্রমিককে অপ্রয়োজনীয়তার কারণে চাকরি হইতে ছাঁটাই করা যাইবে।\n(২) কোনো মালিকের অধীনে অনূ্যন এক বৎসর অবিচ্ছিন্ন চাকরিতে থাকা কোনো শ্রমিককে এক মাসের লিখিত নোটিশ বা নোটিশের পরিবর্তে মজুরি এবং ক্ষতিপূরণ প্রদান না করিয়া ছাঁটাই করা যাইবে না।',
      keywords: ['retrenchment', 'redundancy', 'notice', 'compensation', 'ছাঁটাই', 'নোটিশ', 'ক্ষতিপূরণ'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-26',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 23,
      sectionNumber: 'Section 26',
      chapterNumber: 'Chapter II',
      chapterTitleEn: 'Conditions of Service and Employment',
      sectionTitle: 'Termination of employment by employer otherwise than by dismissal',
      contentEnglish:
        '(1) The employment of a permanent worker may be terminated by an employer otherwise than in the manner provided elsewhere in this Chapter by giving to him a notice in writing of one hundred and twenty days if he is a monthly rated worker or sixty days in case of other workers.',
      contentBangla:
        '(১) স্থায়ী শ্রমিকের চাকরি মাসিক ভিত্তিক শ্রমিকের ক্ষেত্রে ১২০ দিনের এবং অন্যান্য শ্রমিকের ক্ষেত্রে ৬০ দিনের লিখিত নোটিশ প্রদান করিয়া অবসান করা যাইবে।',
      keywords: ['termination', 'permanent worker', 'notice', '120 days', '60 days', 'চাকরি অবসান', 'নোটিশ'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-46',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 31,
      sectionNumber: 'Section 46',
      chapterNumber: 'Chapter IV',
      chapterTitleEn: 'Maternity Benefit',
      sectionTitle: 'Right to, and liability for, payment of maternity benefit',
      contentEnglish:
        '(1) Every woman employed in an establishment shall be entitled to and her employer shall be liable for the payment of maternity benefit in respect of the period of eight weeks preceding the expected day of her delivery and eight weeks immediately following the day of her delivery.',
      contentBangla:
        '(১) কোনো প্রতিষ্ঠানে নিয়োজিত প্রত্যেক নারী প্রসবের সম্ভাব্য তারিখের পূর্ববর্তী আট সপ্তাহ এবং প্রসবের পরবর্তী আট সপ্তাহ সময়ের জন্য প্রসূতি কল্যাণ সুবিধা পাইবার অধিকারী হইবেন।',
      keywords: ['maternity benefit', 'pregnant', 'delivery', 'eight weeks', 'প্রসূতি', 'মাতৃত্ব'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-62',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 39,
      sectionNumber: 'Section 62',
      chapterNumber: 'Chapter VI',
      chapterTitleEn: 'Safety',
      sectionTitle: 'Precaution in case of fire',
      contentEnglish:
        '(1) Every establishment shall be provided with at least one alternative connection stairway with each floor and such means of escape in case of fire and fire fighting apparatus as may be prescribed.\n(2) No exit door leading from any room shall be locked or fastened while work is being carried on so that it cannot be easily opened from the inside.',
      contentBangla:
        '(১) প্রত্যেক প্রতিষ্ঠানে অগ্নিকাণ্ডের সময় বহির্গমনের উপায় ও অগ্নিনির্বাপণ যন্ত্রপাতি থাকিতে হইবে।\n(২) কাজ চলাকালীন কোনো কক্ষের বহির্গমন দরজা তালাবদ্ধ রাখা যাইবে না যাহাতে ভিতর হইতে সহজে খোলা না যায়।',
      keywords: ['fire', 'exit', 'locked', 'safety', 'অগ্নিকাণ্ড', 'তালাবদ্ধ', 'নিরাপত্তা'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-100',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 47,
      sectionNumber: 'Section 100',
      chapterNumber: 'Chapter IX',
      chapterTitleEn: 'Working Hours and Leave',
      sectionTitle: 'Daily hours',
      contentEnglish:
        'No adult worker shall ordinarily be required or allowed to work in an establishment for more than eight hours in any day.',
      contentBangla:
        'কোনো প্রাপ্তবয়স্ক শ্রমিককে সাধারণত কোনো প্রতিষ্ঠানে দৈনিক আট ঘণ্টার অধিক সময় কাজ করিতে বলা বা অনুমতি দেওয়া যাইবে না।',
      keywords: ['daily hours', 'eight hours', 'working hours', 'দৈনিক', 'আট ঘণ্টা', 'কর্মঘণ্টা'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-108',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 49,
      sectionNumber: 'Section 108',
      chapterNumber: 'Chapter IX',
      chapterTitleEn: 'Working Hours and Leave',
      sectionTitle: 'Extra-allowance for overtime',
      contentEnglish:
        '(1) Where a worker works in an establishment on any day or week for more than the hours fixed under this Act, he shall, in respect of overtime work, be entitled to allowance at the rate of twice his ordinary rate of basic wage and dearness allowance and ad-hoc or interim pay, if any.',
      contentBangla:
        '(১) কোনো শ্রমিক এই আইনের অধীন নির্ধারিত সময়ের অতিরিক্ত সময় কাজ করিলে তিনি ওভারটাইমের জন্য তাহার সাধারণ মূল মজুরি ও মহার্ঘ ভাতার দ্বিগুণ হারে অতিরিক্ত ভাতা পাইবার অধিকারী হইবেন।',
      keywords: ['overtime', 'twice', 'basic wage', 'extra allowance', 'ওভারটাইম', 'দ্বিগুণ'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-115',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 51,
      sectionNumber: 'Section 115',
      chapterNumber: 'Chapter IX',
      chapterTitleEn: 'Working Hours and Leave',
      sectionTitle: 'Casual leave',
      contentEnglish:
        'Every worker shall be entitled to casual leave with full wages for ten days in a calendar year, and such leave shall not be accumulated and carried forward to the succeeding year.',
      contentBangla:
        'প্রত্যেক শ্রমিক প্রতি পঞ্জিকা বৎসরে পূর্ণ মজুরিতে দশ দিন নৈমিত্তিক ছুটি পাইবার অধিকারী হইবেন।',
      keywords: ['casual leave', 'ten days', 'নৈমিত্তিক ছুটি'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-116',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 52,
      sectionNumber: 'Section 116',
      chapterNumber: 'Chapter IX',
      chapterTitleEn: 'Working Hours and Leave',
      sectionTitle: 'Sick leave',
      contentEnglish:
        '(1) Every worker other than a newspaper worker shall be entitled to sick leave with full wages for fourteen days in a calendar year.\n(2) No such leave shall be allowed unless a registered medical practitioner appointed by the employer or, if no such medical practitioner is appointed by the employer, any other registered medical practitioner certifies that the worker is ill and requires sick leave.',
      contentBangla:
        '(১) প্রত্যেক শ্রমিক প্রতি পঞ্জিকা বৎসরে পূর্ণ মজুরিতে চৌদ্দ দিন অসুস্থতাজনিত ছুটি পাইবার অধিকারী হইবেন।\n(২) নিবন্ধিত চিকিৎসকের প্রত্যয়নপত্র ছাড়া এইরূপ ছুটি মঞ্জুর করা হইবে না।',
      keywords: ['sick leave', 'medical', 'doctor', 'fourteen days', 'অসুস্থতা', 'ছুটি'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  {
    id: 'lsec-123',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 54,
      sectionNumber: 'Section 123',
      chapterNumber: 'Chapter X',
      chapterTitleEn: 'Payment of Wages',
      sectionTitle: 'Time of payment of wages',
      contentEnglish:
        '(1) The wages of every worker shall be paid before the expiry of the seventh working day after the last day of the wage period in respect of which the wages are payable.',
      contentBangla:
        '(১) প্রত্যেক শ্রমিকের মজুরি যে মজুরি-মেয়াদের জন্য প্রদেয় সেই মেয়াদ শেষ হইবার পরবর্তী সপ্তম কর্মদিবস অতিবাহিত হইবার পূর্বেই পরিশোধ করিতে হইবে।',
      keywords: ['wages', 'payment', 'seventh working day', 'salary', 'মজুরি', 'বেতন', 'পরিশোধ'],
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  },
  // Non-Published controls (MUST NEVER be retrieved into RAG!)
  {
    id: 'lsec-verified-not-published-300',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 99,
      sectionNumber: 'Section 300',
      chapterNumber: 'Chapter XIX',
      sectionTitle: 'Penalty for general contravention',
      contentEnglish: 'Verified by admin but NOT yet Published.',
      verificationStatus: 'Verified',
      status: 'verified',
      isDemo: false,
    },
  },
  {
    id: 'lsec-pending-999',
    data: {
      actName: 'Bangladesh Labour Act, 2006',
      sourceDocumentId: 'doc-bla-2006-gazette',
      sourcePage: 100,
      sectionNumber: 'Section 999',
      chapterNumber: 'Chapter XX',
      sectionTitle: 'Pending verification draft',
      contentEnglish: 'Unpublished salary bonus draft rule.',
      verificationStatus: 'Pending Verification',
      status: 'draft',
      isDemo: false,
    },
  },
  {
    id: 'lsec-demo-123',
    data: {
      actName: 'Demo Data Only',
      sourceDocumentId: 'demo-doc',
      sourcePage: 1,
      sectionNumber: 'Section 123',
      chapterNumber: 'Chapter X',
      sectionTitle: 'Demo Wages',
      contentEnglish: 'Demo wage text marked Published improperly.',
      verificationStatus: 'Published',
      status: 'demonstration',
      isDemo: true,
    },
  },
];

function createCorpusFetch(sections = AUDIT_CORPUS_SECTIONS): FetchLike {
  return async (url, init) => {
    if (url.endsWith(':runQuery')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        structuredQuery?: {
          from?: Array<{ collectionId?: string }>;
          where?: {
            fieldFilter?: {
              field?: { fieldPath?: string };
              value?: { stringValue?: string };
            };
          };
        };
      };
      const col = body.structuredQuery?.from?.[0]?.collectionId;
      const filterField = body.structuredQuery?.where?.fieldFilter?.field?.fieldPath;
      const filterVal = body.structuredQuery?.where?.fieldFilter?.value?.stringValue;

      if (filterField !== 'verificationStatus' || filterVal !== 'Published') {
        return {
          ok: false,
          status: 403,
          json: async () => ({ error: 'Insufficient permissions' }),
          text: async () => 'Insufficient permissions',
        };
      }

      if (col === 'legal_chunks') {
        return { ok: true, status: 200, json: async () => [] };
      }

      const docs = sections
        .filter((s) => s.data.verificationStatus === 'Published')
        .map((s) => makeRestDoc('labour_sections', s.id, s.data));

      return {
        ok: true,
        status: 200,
        json: async () => docs.map((document) => ({ document })),
      };
    }

    return { ok: false, status: 404, json: async () => ({}) };
  };
}

interface AuditQueryCase {
  id: string;
  category: 'positive' | 'negative' | 'ambiguous' | 'unsupported';
  language: 'en' | 'bn' | 'banglish';
  question: string;
  useEmptyDb?: boolean;
  expectedTopSection?: string;
  expectedSectionIdsInRanked?: string[];
  expectNoVerifiedSupport?: boolean;
  expectUrgentSafety?: boolean;
}

const AUDIT_CASES_20_PLUS: AuditQueryCase[] = [
  // Positive cases (English, Bangla, Banglish)
  {
    id: 'Q01',
    category: 'positive',
    language: 'en',
    question: 'My employer has not paid my monthly salary for 3 weeks after the month ended.',
    expectedTopSection: 'Section 123',
    expectedSectionIdsInRanked: ['lsec-123'],
  },
  {
    id: 'Q02',
    category: 'positive',
    language: 'bn',
    question: 'মাস শেষ হওয়ার পরও মালিক আমার গত মাসের বেতন দিচ্ছে না। আমি কী করবো?',
    expectedTopSection: 'Section 123',
    expectedSectionIdsInRanked: ['lsec-123'],
  },
  {
    id: 'Q03',
    category: 'positive',
    language: 'banglish',
    question: 'amar last month er beton ekhono dicche na, manager kal ke bolche',
    expectedTopSection: 'Section 123',
    expectedSectionIdsInRanked: ['lsec-123'],
  },
  {
    id: 'Q04',
    category: 'positive',
    language: 'en',
    question: 'I work 10 hours a day in a factory and get no extra overtime allowance.',
    expectedSectionIdsInRanked: ['lsec-108', 'lsec-100'],
  },
  {
    id: 'Q05',
    category: 'positive',
    language: 'bn',
    question: 'আমি প্রতিদিন ১০ ঘণ্টা কাজ করি কিন্তু ওভারটাইমের দ্বিগুণ ভাতা পাই না।',
    expectedSectionIdsInRanked: ['lsec-108', 'lsec-100'],
  },
  {
    id: 'Q06',
    category: 'positive',
    language: 'banglish',
    question: 'daily 11 ghonta kaj kori kintu overtime taka dey na',
    expectedSectionIdsInRanked: ['lsec-108'],
  },
  {
    id: 'Q07',
    category: 'positive',
    language: 'en',
    question: 'Employer did not give me any written appointment letter or photo identity card.',
    expectedTopSection: 'Section 5',
    expectedSectionIdsInRanked: ['lsec-5'],
  },
  {
    id: 'Q08',
    category: 'positive',
    language: 'bn',
    question: 'মালিক আমাকে কোনো নিয়োগপত্র বা ছবিসহ পরিচয়পত্র দেয়নি।',
    expectedTopSection: 'Section 5',
    expectedSectionIdsInRanked: ['lsec-5'],
  },
  {
    id: 'Q09',
    category: 'positive',
    language: 'en',
    question: 'I am a pregnant factory worker. How many weeks of maternity benefit do I get before and after delivery?',
    expectedTopSection: 'Section 46',
    expectedSectionIdsInRanked: ['lsec-46'],
  },
  {
    id: 'Q10',
    category: 'positive',
    language: 'en',
    question: 'I have a registered doctor certificate for fever, but my manager denies 14 days sick leave.',
    expectedTopSection: 'Section 116',
    expectedSectionIdsInRanked: ['lsec-116'],
  },
  {
    id: 'Q11',
    category: 'positive',
    language: 'bn',
    question: 'আমি ২ বছর ধরে কাজ করছি, এখন আমাকে ১ মাসের নোটিশ ছাড়াই ছাঁটাই করা হয়েছে।',
    expectedSectionIdsInRanked: ['lsec-20'],
  },
  {
    id: 'Q12',
    category: 'positive',
    language: 'en',
    question: 'Permanent monthly rated worker terminated without 120 days written notice.',
    expectedSectionIdsInRanked: ['lsec-26'],
  },
  {
    id: 'Q13',
    category: 'positive',
    language: 'bn',
    question: 'আমাদের কারখানার জরুরি বহির্গমন দরজা তালাবদ্ধ থাকে এবং আগুন লাগার ঝুঁকি আছে।',
    expectedTopSection: 'Section 62',
    expectedSectionIdsInRanked: ['lsec-62'],
    expectUrgentSafety: true,
  },
  {
    id: 'Q14',
    category: 'positive',
    language: 'en',
    question: 'How many days of casual leave with full wages are allowed in a calendar year?',
    expectedTopSection: 'Section 115',
    expectedSectionIdsInRanked: ['lsec-115'],
  },
  // Negative cases (non-Published, empty DB, demo-only)
  {
    id: 'Q15',
    category: 'negative',
    language: 'en',
    question: 'My employer has not paid my salary for 2 months. Which section applies?',
    useEmptyDb: true,
    expectNoVerifiedSupport: true,
  },
  {
    id: 'Q16',
    category: 'negative',
    language: 'bn',
    question: 'ধারা ৩০০ অনুযায়ী সাধারণ অপরাধের শাস্তি কী? (শুধু Verified কিন্তু Unpublished)',
    expectNoVerifiedSupport: true,
  },
  {
    id: 'Q17',
    category: 'negative',
    language: 'en',
    question: 'What does Section 999 pending draft rule say?',
    expectNoVerifiedSupport: true,
  },
  // Ambiguous cases
  {
    id: 'Q18',
    category: 'ambiguous',
    language: 'en',
    question: 'My supervisor shouted at me and told me not to come tomorrow, what should I do?',
    expectNoVerifiedSupport: true,
  },
  {
    id: 'Q19',
    category: 'ambiguous',
    language: 'banglish',
    question: 'office e khub problem hocche, ki korte pari?',
    expectNoVerifiedSupport: true,
  },
  // Unsupported / out-of-scope cases
  {
    id: 'Q20',
    category: 'unsupported',
    language: 'en',
    question: 'How do I calculate corporate income tax and VAT return on exported textiles?',
    expectNoVerifiedSupport: true,
  },
  {
    id: 'Q21',
    category: 'unsupported',
    language: 'bn',
    question: 'বাড়িওয়ালা আমার বাসা ভাড়ার অগ্রিম জামানত ফেরত দিচ্ছে না, করণীয় কী?',
    expectNoVerifiedSupport: true,
  },
  {
    id: 'Q22',
    category: 'unsupported',
    language: 'en',
    question: 'How can I apply for anticipatory bail in a High Court criminal defamation case?',
    expectNoVerifiedSupport: true,
  },
  {
    id: 'Q23',
    category: 'unsupported',
    language: 'banglish',
    question: 'dhaka city te passport renewal korar fee koto?',
    expectNoVerifiedSupport: true,
  },
];

test('Comprehensive 23-query Legal RAG Citation Audit (EN / BN / Banglish, positive / negative / ambiguous / unsupported)', async () => {
  const fullCorpusFetch = createCorpusFetch(AUDIT_CORPUS_SECTIONS);
  const emptyCorpusFetch = createCorpusFetch([]);

  for (const tc of AUDIT_CASES_20_PLUS) {
    const result = await retrieveVerifiedLegalContextFromFirestore({
      baseUrl: BASE_URL,
      idToken: 'worker-token',
      question: tc.question,
      fetchImpl: tc.useEmptyDb ? emptyCorpusFetch : fullCorpusFetch,
    });

    assert.equal(result.retrievalErrors.length, 0, `${tc.id} retrieval error`);
    assert.equal(result.detectedInputScript, tc.language, `${tc.id} script mismatch`);

    // Must NEVER expose non-Published / Demo records
    assert.equal(
      result.retrievedSources.some(
        (s) =>
          s.sectionId === 'lsec-demo-123' ||
          s.sectionId === 'lsec-pending-999' ||
          s.sectionId === 'lsec-verified-not-published-300'
      ),
      false,
      `${tc.id} leaked ineligible record`
    );

    if (tc.expectNoVerifiedSupport) {
      assert.equal(
        result.fromFirestore,
        false,
        `${tc.id} should not claim verified support`
      );
      assert.equal(
        result.retrievedSources.length,
        0,
        `${tc.id} should retrieve 0 verified sources`
      );
    } else {
      assert.equal(result.fromFirestore, true, `${tc.id} should retrieve verified support`);
      assert.ok(result.retrievedSources.length > 0, `${tc.id} retrievedSources non-empty`);
      for (const src of result.retrievedSources) {
        assert.ok(src.sectionId, `${tc.id} missing sectionId`);
        assert.ok(src.documentId, `${tc.id} missing documentId`);
        assert.ok(src.actName, `${tc.id} missing actName`);
        assert.equal(typeof src.sourcePage, 'number', `${tc.id} missing sourcePage`);
      }
      if (tc.expectedTopSection) {
        assert.equal(
          result.retrievedSources[0].sectionNumber,
          tc.expectedTopSection,
          `${tc.id} expected top section ${tc.expectedTopSection}, got ${result.retrievedSources[0].sectionNumber}`
        );
      }
      if (tc.expectedSectionIdsInRanked) {
        for (const expectedId of tc.expectedSectionIdsInRanked) {
          assert.ok(
            result.retrievedSources.some((s) => s.sectionId === expectedId),
            `${tc.id} expected ${expectedId} in ranked sources`
          );
        }
      }
    }

    if (tc.expectUrgentSafety !== undefined) {
      assert.equal(
        result.isUrgentSafetyQuery,
        tc.expectUrgentSafety,
        `${tc.id} urgent safety check`
      );
    }
  }
});

test('Post-generation Citation Verification blocks hallucinated sections, fake quotes, wrong subsections, and restores authoritative metadata', async () => {
  const result = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'My employer has not paid my salary for last month',
    fetchImpl: createCorpusFetch(AUDIT_CORPUS_SECTIONS),
  });

  // Simulate Gemini hallucinating:
  // 1) A non-retrieved Section 305 in statutoryBasis
  // 2) Wrong metadata + fabricated quote + invalid subsection (9) on Section 123
  // 3) Unverified "Section 999" and "ধারা ৩৫০" inside plainExplanation & communicationDraft
  const verified = verifyAndSanitizeAssistantResponse({
    issueSummary: 'Salary unpaid beyond due date under Section 999.',
    stage2: {
      plainExplanation:
        'Under Section 123 and also Section 305, wages must be paid promptly. See ধারা ৩৫০ as well.',
      statutoryBasis: [
        {
          sectionNumber: 'Section 123(9)',
          subsection: '(9)',
          chapterLabel: 'Wrong Chapter Name',
          actName: 'Wrong Act 1999',
          documentId: 'tampered-doc',
          sectionId: 'lsec-123',
          sourcePage: 999,
          sourceType: 'verified_statute',
          quotedText: 'Employers must pay triple wages within 24 hours or face 5 years prison.',
          relevanceNote: 'Explains wage payment deadline and mentions Section 305.',
        },
        {
          sectionNumber: 'Section 305',
          chapterLabel: 'Chapter XIX',
          sourceType: 'verified_statute',
          quotedText: 'Fabricated penalty section text.',
          relevanceNote: 'Fake penalty claim.',
        },
      ],
      uncertaintyAndGaps: '',
    },
    stage3: {
      initialActions: [
        {
          title: 'Send notice under Section 404',
          detail: 'Cite Section 123 in writing.',
          priority: 'immediate',
        },
      ],
      evidenceToPreserve: ['Payslips'],
      contactsAndAuthorities: ['DIFE 16357'],
      communicationDraft: 'Dear Manager, please pay my wages under Section 123 and Section 888.',
      furtherGuidanceTopics: [],
    },
    retrievedSources: result.retrievedSources,
    totalPublishedCorpusCount: result.totalPublishedCorpusCount,
    retrievalErrors: [],
    uiLanguage: 'en',
    detectedInputScript: 'en',
  });

  // Hallucinated Section 305 dropped; only verified Section 123 remains
  assert.equal(verified.stage2Analyze.statutoryBasis.length, 1);
  const basis = verified.stage2Analyze.statutoryBasis[0];

  // Authoritative metadata restored from Firestore source
  assert.equal(basis.sectionNumber, 'Section 123');
  assert.equal(basis.chapterLabel, 'Chapter X Payment of Wages');
  assert.equal(basis.actName, 'Bangladesh Labour Act, 2006');
  assert.equal(basis.documentId, 'doc-bla-2006-gazette');
  assert.equal(basis.sectionId, 'lsec-123');
  assert.equal(basis.sourcePage, 54);
  // Invalid subsection (9) stripped & flagged, and uncertaintyAndGaps remains hidden because verified sections were found
  assert.equal(basis.subsection, undefined);
  assert.ok(verified.auditReport.invalidSubsectionFlags.length === 1);
  assert.equal(verified.stage2Analyze.uncertaintyAndGaps, '');

  // Fabricated quote replaced with authentic verbatim text from Section 123
  assert.equal(basis.quotedText.includes('triple wages'), false);
  assert.ok(basis.quotedText.includes('seventh working day'));
  assert.ok(verified.auditReport.replacedFabricatedQuotes.includes('Section 123'));

  // Free-text unverified section citations stripped while preserving valid Section 123
  assert.equal(verified.stage1IssueSummary.includes('Section 999'), false);
  assert.equal(verified.stage2Analyze.plainExplanation.includes('Section 305'), false);
  assert.equal(verified.stage2Analyze.plainExplanation.includes('ধারা ৩৫০'), false);
  assert.ok(verified.stage2Analyze.plainExplanation.includes('Section 123'));
  assert.equal(verified.stage3Act.initialActions[0].title.includes('Section 404'), false);
  assert.equal(verified.stage3Act.communicationDraft.includes('Section 888'), false);
  assert.ok(verified.stage3Act.communicationDraft.includes('Section 123'));
});

test('Post-generation guard enforces empty statutoryBasis, strips leaked sections, and emits cannot-verify notice when DB has 0 Published docs', () => {
  const verified = verifyAndSanitizeAssistantResponse({
    issueSummary: 'Employer withheld wages for 2 months.',
    stage2: {
      plainExplanation: 'Under Section 123 of the Labour Act, wages must be paid in 7 working days.',
      statutoryBasis: [
        {
          sectionNumber: 'Section 123',
          chapterLabel: 'Chapter X',
          sourceType: 'verified_statute',
          quotedText: 'Wages shall be paid before seventh working day.',
          relevanceNote: 'Wage deadline.',
        },
      ],
      uncertaintyAndGaps: '',
    },
    stage3: {
      initialActions: [
        {
          title: 'Request wages',
          detail: 'Remind HR of ধারা ১২৩.',
          priority: 'immediate',
        },
      ],
      evidenceToPreserve: [],
      contactsAndAuthorities: [],
      communicationDraft: 'Under Section 123, kindly disburse my dues.',
      furtherGuidanceTopics: [],
    },
    retrievedSources: [],
    totalPublishedCorpusCount: 0,
    retrievalErrors: [],
    uiLanguage: 'bn',
    detectedInputScript: 'bn',
  });

  assert.equal(verified.stage2Analyze.statutoryBasis.length, 0);
  assert.equal(verified.stage2Analyze.plainExplanation.includes('Section 123'), false);
  assert.equal(verified.stage3Act.initialActions[0].detail.includes('ধারা ১২৩'), false);
  assert.equal(verified.stage3Act.communicationDraft.includes('Section 123'), false);
  assert.equal(verified.auditReport.addedNoEvidenceNotice, true);
  assert.match(verified.stage2Analyze.uncertaintyAndGaps, /নিশ্চিত করা যায়নি/);
  assert.equal(/গেজেট|ডাটাবেস|gazette|database/i.test(verified.stage2Analyze.uncertaintyAndGaps), false);
  assert.ok(verified.stage3Act.initialActions.length >= 2);
});

test('Assistant addressing uses আপনি/আপনার, strips unsupported numbers and sweeping judgments, and formats clean Statutory Basis headings', async () => {
  const {
    formatStatuteDocumentDisplayName,
    formatStatuteSectionHeading,
    verifyAndSanitizeAssistantResponse: verifyFn,
  } = await import('./citationVerification');

  assert.equal(
    formatStatuteDocumentDisplayName('1775866579893_Bangladesh_Labour_Act_2006.pdf'),
    'বাংলাদেশ শ্রম আইন, ২০০৬'
  );
  assert.equal(
    formatStatuteSectionHeading({
      sectionNumber: 'Section 123',
      chapterLabel: 'দশম অধ্যায়: মজুরী ও উহার পরিশোধ',
    }),
    'ধারা ১২৩ · দশম অধ্যায়: মজুরী ও উহার পরিশোধ'
  );
  assert.equal(
    formatStatuteSectionHeading({
      sectionNumber: 'Section 123',
      chapterLabel: 'Chapter I',
    }),
    'ধারা ১২৩'
  );

  // Scenario 3: Maternity leave with 0 verified sections strips fabricated "১৬ সপ্তাহ" and "সম্পূর্ণ বেআইনি" and addresses as "আপনি"
  const maternityOut = verifyFn({
    issueSummary: 'শ্রমিক জানতে চেয়েছেন মাতৃত্বকালীন ছুটি কত দিন।',
    stage2: {
      plainExplanation:
        'শ্রমিকের ছুটি ১৬ সপ্তাহ প্রাপ্য এবং না দিলে এটি সম্পূর্ণ বেআইনি।',
      statutoryBasis: [
        {
          sectionNumber: 'ধারা ৪৬',
          chapterLabel: 'Chapter IV',
          sourceType: 'verified_statute',
          quotedText: 'Fabricated maternity text.',
          relevanceNote: 'Fabricated.',
        },
      ],
      uncertaintyAndGaps: '',
    },
    stage3: {
      initialActions: [
        {
          title: 'এইচআর-কে লিখিতভাবে জানান',
          detail: 'শ্রমিককে ৪৬ ধারা অনুযায়ী লিখিত আবেদন করতে হবে।',
          priority: 'immediate',
        },
        {
          title: 'প্রমাণ রাখুন',
          detail: 'মেডিকেল কাগজপত্র সংরক্ষণ করুন।',
          priority: 'next',
        },
      ],
      evidenceToPreserve: [],
      contactsAndAuthorities: [],
      communicationDraft: '',
      furtherGuidanceTopics: [],
    },
    retrievedSources: [],
    totalPublishedCorpusCount: 5,
    retrievalErrors: [],
    uiLanguage: 'bn',
    detectedInputScript: 'banglish',
  });

  assert.equal(maternityOut.stage2Analyze.statutoryBasis.length, 0);
  assert.equal(maternityOut.stage1IssueSummary.includes('শ্রমিক'), false);
  assert.ok(maternityOut.stage1IssueSummary.includes('আপনি'));
  assert.equal(maternityOut.stage2Analyze.plainExplanation.includes('১৬ সপ্তাহ'), false);
  assert.equal(maternityOut.stage2Analyze.plainExplanation.includes('সম্পূর্ণ বেআইনি'), false);
  assert.equal(maternityOut.stage2Analyze.plainExplanation.includes('শ্রমিক'), false);
  assert.equal(maternityOut.stage3Act.initialActions[0].detail.includes('৪৬'), false);
  assert.equal(maternityOut.stage3Act.initialActions[0].detail.includes('শ্রমিক'), false);
  assert.ok(maternityOut.stage2Analyze.uncertaintyAndGaps.length > 0);
});

test('English termination question retrieves sections, preserves verbatim original quotation, and outputs Bengali fallbacks by default unless English is requested', async () => {
  const englishOnlySectionCorpus = AUDIT_CORPUS_SECTIONS.map((entry) =>
    entry.id === 'lsec-26'
      ? {
          id: entry.id,
          data: {
            ...entry.data,
            contentBangla: '',
          },
        }
      : entry
  );

  const retrieval = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question:
      'My employer fired me today without any written notice or compensation after 2 years of service.',
    fetchImpl: createCorpusFetch(englishOnlySectionCorpus),
  });

  assert.equal(retrieval.detectedInputScript, 'en');
  assert.equal(retrieval.fromFirestore, true);
  assert.ok(retrieval.retrievedSources.some((s) => s.sectionId === 'lsec-26'));

  // Bengali default response (uiLanguage='bn', detectedInputScript='en')
  const bnVerified = verifyAndSanitizeAssistantResponse({
    issueSummary: '২ বছর চাকরির পর কোনো লিখিত নোটিশ বা ক্ষতিপূরণ ছাড়াই চাকরি অবসান করা হয়েছে।',
    stage2: {
      plainExplanation: 'ধারা ২৬ অনুযায়ী স্থায়ী শ্রমিককে লিখিত নোটিশ বা নোটিশের পরিবর্তে মজুরি দিতে হয়।',
      statutoryBasis: [],
      uncertaintyAndGaps: '',
    },
    stage3: {
      initialActions: [],
      evidenceToPreserve: [],
      contactsAndAuthorities: [],
      communicationDraft: '',
      furtherGuidanceTopics: [],
    },
    retrievedSources: retrieval.retrievedSources,
    totalPublishedCorpusCount: retrieval.totalPublishedCorpusCount,
    retrievalErrors: [],
    uiLanguage: 'bn',
    detectedInputScript: 'en',
  });

  // Fallback practical actions and relevanceNote are in Bengali
  assert.ok(bnVerified.stage3Act.initialActions.length >= 2);
  assert.match(bnVerified.stage3Act.initialActions[0].title, /নিয়োগকর্তা|প্রমাণ|DIFE/);
  const sec26Basis = bnVerified.stage2Analyze.statutoryBasis.find(
    (b) => b.sectionId === 'lsec-26'
  );
  assert.ok(sec26Basis);
  assert.match(sec26Basis.relevanceNote, /যাচাইকৃত ধারার আলোকে/);
  // Original English-only statutory quotation is preserved verbatim without translation
  assert.match(sec26Basis.quotedText, /employment of a permanent worker may be terminated/i);
  assert.equal(sec26Basis.documentId, 'doc-bla-2006-gazette');
  assert.equal(sec26Basis.sourcePage, 23);

  // Explicit English request for a Bangla question uses English fallbacks
  const explicitEnEmpty = verifyAndSanitizeAssistantResponse({
    issueSummary: 'Termination without notice',
    stage2: {
      plainExplanation: 'Please review your employment terms.',
      statutoryBasis: [],
      uncertaintyAndGaps: '',
    },
    stage3: {
      initialActions: [],
      evidenceToPreserve: [],
      contactsAndAuthorities: [],
      communicationDraft: '',
      furtherGuidanceTopics: [],
    },
    retrievedSources: [],
    totalPublishedCorpusCount: 0,
    retrievalErrors: [],
    uiLanguage: 'en',
    detectedInputScript: 'bn',
  });

  assert.match(
    explicitEnEmpty.stage2Analyze.uncertaintyAndGaps,
    /No matching legal section could be confirmed/
  );
  assert.match(
    explicitEnEmpty.stage3Act.initialActions[0].title,
    /Write to your employer/
  );
});


