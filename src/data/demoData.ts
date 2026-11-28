import type {
  ActChapter,
  ChatSessionSummary,
  FaqItem,
  LegalDocumentRecord,
  PageExtractionSummary,
  SystemActivityItem,
} from '../types/legal';

export const LEGAL_DISCLAIMER_EN =
  'Legal Disclaimer: Bangladesh Legal AI provides general legal information and practical guidance based on the Bangladesh Labour Act, 2006 to help workers and employees understand their rights. It is not formal legal advice or a substitute for a qualified advocate or official Bangladesh Gazette texts. For formal legal proceedings, consult a qualified lawyer, the Department of Inspection for Factories and Establishments (DIFE), or National Legal Aid Services (16430).';

export const LEGAL_DISCLAIMER_BN =
  'আইনি সতর্কবার্তা: বাংলাদেশ লিগ্যাল এআই শ্রমিক ও কর্মীদের বাংলাদেশ শ্রম আইন, ২০০৬ সম্পর্কে সাধারণ তথ্য ও বাস্তবিক দিকনির্দেশনা প্রদানের জন্য তৈরি। এটি কোনো আনুষ্ঠানিক আইনি পরামর্শ নয় এবং সরকারি গেজেট বা অভিজ্ঞ আইনজীবীর বিকল্প নয়। আনুষ্ঠানিক আইনি পদক্ষেপের জন্য আইনজীবী, কলকারখানা ও প্রতিষ্ঠান পরিদর্শন অধিদপ্তর (DIFE) অথবা জাতীয় আইনগত সহায়তা কেন্দ্র (১৬৪৩০)-এর পরামর্শ নিন।';

export const DEMO_FAQS: FaqItem[] = [
  {
    id: 'faq-01',
    category: 'Employment & Contracts',
    questionEn: 'Is an employer required to provide a written appointment letter and identity card?',
    questionBn: 'নিয়োগকর্তা কি লিখিত নিয়োগপত্র ও পরিচয়পত্র প্রদান করতে বাধ্য?',
    answerEn:
      'Demonstration Summary: Under the framework of the Bangladesh Labour Act, 2006, an employer engaging a worker is expected to issue a written appointment letter and an identity card containing essential employment details before or at commencement of work. Replace this summary with verified statutory wording once official legal gazettes are imported.',
    answerBn:
      'নমুনা সারসংক্ষেপ: বাংলাদেশ শ্রম আইন, ২০০৬-এর কাঠামো অনুযায়ী, কোনো শ্রমিক নিয়োগের ক্ষেত্রে নিয়োগকর্তার লিখিত নিয়োগপত্র এবং ছবিসহ পরিচয়পত্র প্রদান করার বিধান রয়েছে। চূড়ান্ত যাচাইকৃত গেজেট নথি যুক্ত হলে এখানে মূল আইনি পাঠ প্রদর্শিত হবে।',
    legalReference: 'Bangladesh Labour Act, 2006 · Chapter II, Section 5 (Demonstration Reference)',
    updatedAt: '2026-10-12',
    isDemo: true,
  },
  {
    id: 'faq-02',
    category: 'Wages & Overtime',
    questionEn: 'When must monthly wages be paid, and how is overtime compensated?',
    questionBn: 'মাসিক মজুরি কখন পরিশোধ করতে হয় এবং ওভারটাইম ভাতা কীভাবে হিসাব করা হয়?',
    answerEn:
      'Demonstration Summary: Wage payment timelines are structured around fixed wage periods (not exceeding one month) with payment shortly after the period closes. Overtime work beyond standard daily or weekly limits is generally calculated at an enhanced rate of basic wages and dearness allowance. Consult an enrolled legal aid officer for case-specific wage calculations.',
    answerBn:
      'নমুনা সারসংক্ষেপ: নির্ধারিত মজুরি সময়কাল (সর্বোচ্চ এক মাস) শেষ হওয়ার পর নির্দিষ্ট কর্মদিবসের মধ্যে মজুরি পরিশোধের নিয়ম রয়েছে। নির্ধারিত কর্মঘণ্টার অতিরিক্ত কাজের জন্য মূল মজুরি ও মহার্ঘ ভাতার ভিত্তিতে দ্বিগুণ হারে ওভারটাইম হিসাবের কাঠামো আইনে উল্লেখ আছে।',
    legalReference: 'Bangladesh Labour Act, 2006 · Chapter X, Section 123 & Chapter IX, Section 108 (Demonstration Reference)',
    updatedAt: '2026-10-18',
    isDemo: true,
  },
  {
    id: 'faq-03',
    category: 'Leave & Holidays',
    questionEn: 'What types of leave (casual, sick, and annual earned leave) apply to workers?',
    questionBn: 'শ্রমিকদের জন্য নৈমিত্তিক, অসুস্থতাজনিত এবং বাৎসরিক অর্জিত ছুটির নিয়ম কী?',
    answerEn:
      'Demonstration Summary: The Act distinguishes between casual leave with full wages, sick leave subject to medical certification, festival holidays, and annual earned leave accrued based on days worked over the preceding twelve months. Exact entitlements depend on establishment category and length of continuous service.',
    answerBn:
      'নমুনা সারসংক্ষেপ: শ্রম আইনে পূর্ণ মজুরিসহ নৈমিত্তিক ছুটি, চিকিৎসা সনদের ভিত্তিতে অসুস্থতাজনিত ছুটি, উৎসব ছুটি এবং পূর্ববর্তী ১২ মাসের কর্মদিবসের ভিত্তিতে বাৎসরিক অর্জিত ছুটির পৃথক কাঠামো রয়েছে।',
    legalReference: 'Bangladesh Labour Act, 2006 · Chapter IX, Sections 115–117 (Demonstration Reference)',
    updatedAt: '2026-10-24',
    isDemo: true,
  },
  {
    id: 'faq-04',
    category: 'Maternity & Welfare',
    questionEn: 'How does maternity leave and benefit protection work for female workers?',
    questionBn: 'নারী শ্রমিকদের প্রসূতি কল্যাণ ছুটি ও ভাতা সুরক্ষা কীভাবে কাজ করে?',
    answerEn:
      'Demonstration Summary: Eligible female workers who meet the qualifying continuous service threshold prior to expected delivery are protected against dismissal during maternity periods and entitled to paid maternity leave before and after childbirth. Official notice procedures to the employer apply.',
    answerBn:
      'নমুনা সারসংক্ষেপ: নির্ধারিত ন্যূনতম সময়কাল নিরবচ্ছিন্নভাবে কর্মরত নারী শ্রমিকেরা প্রসবের পূর্বে ও পরে নির্ধারিত সপ্তাহের বেতনসহ প্রসূতি ছুটি ও ভাতা পাওয়ার অধিকারী এবং এ সময় চাকরিচ্যুতি থেকে সুরক্ষা পান।',
    legalReference: 'Bangladesh Labour Act, 2006 · Chapter IV, Sections 45–50 (Demonstration Reference)',
    updatedAt: '2026-11-02',
    isDemo: true,
  },
  {
    id: 'faq-05',
    category: 'Termination & Gratuity',
    questionEn: 'What notice or compensation applies in cases of termination or retrenchment?',
    questionBn: 'চাকরি অবসান বা ছাঁটাইয়ের ক্ষেত্রে নোটিশ ও ক্ষতিপূরণের নিয়ম কী?',
    answerEn:
      'Demonstration Summary: Depending on whether separation is classified as retrenchment, discharge, dismissal for misconduct, or termination simpliciter, distinct written notice periods, wages in lieu of notice, and service-year compensation rules apply. Workers may seek review through labour court or legal aid clinics.',
    answerBn:
      'নমুনা সারসংক্ষেপ: ছাঁটাই, অব্যাহতি, অসদাচরণের দায়ে বরখাস্ত বা সাধারণ অবসান—কোন প্রক্রিয়ায় চাকরি শেষ হয়েছে তার ওপর ভিত্তি করে লিখিত নোটিশের সময়সীমা ও চাকরিকালীন ক্ষতিপূরণ নির্ধারিত হয়।',
    legalReference: 'Bangladesh Labour Act, 2006 · Chapter II, Sections 20, 22, 26 (Demonstration Reference)',
    updatedAt: '2026-11-08',
    isDemo: true,
  },
  {
    id: 'faq-06',
    category: 'Workplace Safety',
    questionEn: 'What workplace safety, ventilation, and first-aid duties must factories maintain?',
    questionBn: 'কারখানায় কর্মক্ষেত্রের নিরাপত্তা, বায়ুচলাচল ও প্রাথমিক চিকিৎসার কী কী দায়িত্ব রয়েছে?',
    answerEn:
      'Demonstration Summary: Establishments must maintain clean, ventilated workrooms, safe machinery fencing, clear fire exits, drinking water, and equipped first-aid boxes proportional to workforce size, along with safety committees where statutory thresholds are met.',
    answerBn:
      'নমুনা সারসংক্ষেপ: কারখানা ও প্রতিষ্ঠানে পরিচ্ছন্নতা, পর্যাপ্ত বায়ুচলাচল, যন্ত্রপাতির সুরক্ষা বেষ্টনী, জরুরি বহির্গমন পথ, বিশুদ্ধ পানীয় জল এবং শ্রমিক সংখ্যার অনুপাতে প্রাথমিক চিকিৎসা বক্স সংরক্ষণ বাধ্যতামূলক।',
    legalReference: 'Bangladesh Labour Act, 2006 · Chapters V & VI, Sections 51–88 (Demonstration Reference)',
    updatedAt: '2026-11-11',
    isDemo: true,
  },
];

export const DEMO_CHAPTERS: ActChapter[] = [
  {
    id: 'ch-02',
    chapterNumber: 'Chapter II',
    titleEn: 'Conditions of Service and Employment',
    titleBn: 'চাকরির শর্তাবলি ও নিয়োগ',
    summaryEn:
      'Covers worker classification, appointment letters, service books, termination, retrenchment, and grievance procedures.',
    summaryBn:
      'শ্রমিক শ্রেণিবিন্যাস, নিয়োগপত্র, সার্ভিস বই, ছাঁটাই, চাকরি অবসান এবং অভিযোগ নিষ্পত্তি প্রক্রিয়া অন্তর্ভুক্ত।',
    isDemo: true,
    sections: [
      {
        id: 'sec-5',
        chapterId: 'ch-02',
        sectionNumber: 'Section 5',
        titleEn: 'Letter of Appointment and Identity Card (Demonstration Excerpt)',
        titleBn: 'নিয়োগপত্র ও পরিচয়পত্র (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] No employer shall employ any worker without giving such worker a letter of appointment, and every such employed worker shall be provided with an identity card bearing their photograph. Authentic statutory text from the Bangladesh Gazette must be loaded into Firestore before production reliance.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] কোনো মালিক কোনো শ্রমিককে নিয়োগপত্র প্রদান ব্যতীত নিয়োগ করিবেন না এবং নিয়োগপ্রাপ্ত প্রত্যেক শ্রমিককে ছবিসহ পরিচয়পত্র প্রদান করিতে হইবে। চূড়ান্ত ব্যবহারের পূর্বে যাচাইকৃত সরকারি গেজেট পাঠ্য যুক্ত করতে হবে।',
        keywords: ['appointment letter', 'identity card', 'employer', 'worker', 'নিয়োগপত্র', 'পরিচয়পত্র'],
        isDemo: true,
      },
      {
        id: 'sec-20',
        chapterId: 'ch-02',
        sectionNumber: 'Section 20',
        titleEn: 'Retrenchment (Demonstration Excerpt)',
        titleBn: 'ছাঁটাই (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] A worker employed in any establishment may be retrenched on the ground of redundancy, provided that a permanent worker with continuous service of not less than one year receives statutory written notice (or wages in lieu of notice) and compensation calculated for each completed year of service.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] কোনো প্রতিষ্ঠানে কর্মরত শ্রমিককে উদ্বৃত্ততার কারণে ছাঁটাই করা যাইবে, তবে ন্যূনতম এক বছর নিরবচ্ছিন্ন চাকরিসম্পন্ন স্থায়ী শ্রমিককে নির্ধারিত লিখিত নোটিশ (বা নোটিশের পরিবর্তে মজুরি) এবং প্রতি পূর্ণ বছরের জন্য ক্ষতিপূরণ প্রদান করিতে হইবে।',
        keywords: ['retrenchment', 'redundancy', 'notice', 'compensation', 'ছাঁটাই', 'ক্ষতিপূরণ'],
        isDemo: true,
      },
      {
        id: 'sec-26',
        chapterId: 'ch-02',
        sectionNumber: 'Section 26',
        titleEn: 'Termination of Employment by Employer Otherwise Than by Dismissal (Demonstration Excerpt)',
        titleBn: 'বরখাস্ত ব্যতীত মালিক কর্তৃক চাকরির অবসান (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] Employment of a permanent worker may be terminated by the employer otherwise than for misconduct by giving written notice (120 days for monthly rated workers or 60 days for other workers, or wages in lieu thereof) together with applicable service-length compensation.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] অসদাচরণ ব্যতীত অন্য কোনো কারণে স্থায়ী শ্রমিকের চাকরি অবসানের ক্ষেত্রে মাসিক হারের শ্রমিকের জন্য লিখিত নোটিশ (বা নোটিশের পরিবর্তে মজুরি) এবং চাকরিকালীন প্রাপ্য ক্ষতিপূরণ পরিশোধের কাঠামো প্রযোজ্য হয়।',
        keywords: ['termination', 'written notice', 'permanent worker', 'compensation', 'চাকরি অবসান', 'নোটিশ'],
        isDemo: true,
      },
    ],
  },
  {
    id: 'ch-04',
    chapterNumber: 'Chapter IV',
    titleEn: 'Maternity Benefit',
    titleBn: 'প্রসূতি কল্যাণ সুবিধা',
    summaryEn:
      'Establishes eligibility, leave duration, benefit calculation, and job protection for female workers during maternity.',
    summaryBn:
      'নারী শ্রমিকদের প্রসূতি ছুটির সময়সীমা, ভাতার হিসাব এবং চাকরি সুরক্ষার নিয়মাবলি।',
    isDemo: true,
    sections: [
      {
        id: 'sec-45',
        chapterId: 'ch-04',
        sectionNumber: 'Section 45',
        titleEn: 'Employment of Women Prohibited During Certain Period (Demonstration Excerpt)',
        titleBn: 'নির্দিষ্ট সময়ে নারী শ্রমিক নিয়োগ নিষিদ্ধ (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] No employer shall knowingly employ a woman in an establishment during the eight weeks immediately following the day of her delivery, and no woman shall work in any establishment during those eight weeks.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] কোনো মালিক জানিয়া-শুনিয়া কোনো নারীকে তাঁহার সন্তান প্রসবের অব্যবহিত পরবর্তী আট সপ্তাহের মধ্যে কোনো প্রতিষ্ঠানে কাজে নিয়োগ করিবেন না এবং কোনো নারী উক্ত সময়ে কাজ করিবেন না।',
        keywords: ['maternity', 'delivery', 'eight weeks', 'female worker', 'প্রসূতি', 'নারী শ্রমিক'],
        isDemo: true,
      },
      {
        id: 'sec-46',
        chapterId: 'ch-04',
        sectionNumber: 'Section 46',
        titleEn: 'Right to, and Liability for, Payment of Maternity Benefit (Demonstration Excerpt)',
        titleBn: 'প্রসূতি কল্যাণ সুবিধা প্রাপ্তির অধিকার (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] Every woman employed in an establishment shall be entitled to, and her employer shall be liable for, the payment of maternity benefit for the statutory period preceding and following childbirth, subject to qualifying service of at least six months prior to the date of delivery.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] সন্তান প্রসবের তারিখের পূর্বে ন্যূনতম ছয় মাস প্রতিষ্ঠানে কর্মরত প্রত্যেক নারী শ্রমিক প্রসবের পূর্ববর্তী ও পরবর্তী নির্ধারিত সময়ের জন্য প্রসূতি কল্যাণ সুবিধা পাওয়ার অধিকারী হইবেন।',
        keywords: ['maternity benefit', 'six months', 'childbirth', 'প্রসূতি ভাতা', 'সন্তান প্রসব'],
        isDemo: true,
      },
    ],
  },
  {
    id: 'ch-09',
    chapterNumber: 'Chapter IX',
    titleEn: 'Working Hours and Leave',
    titleBn: 'কর্মঘণ্টা ও ছুটি',
    summaryEn:
      'Regulates daily and weekly working hours, overtime allowances, weekly holidays, casual leave, sick leave, and annual earned leave.',
    summaryBn:
      'দৈনিক ও সাপ্তাহিক কর্মঘণ্টা, ওভারটাইম ভাতা, সাপ্তাহিক ছুটি, নৈমিত্তিক ছুটি ও বাৎসরিক অর্জিত ছুটি নির্ধারণ করে।',
    isDemo: true,
    sections: [
      {
        id: 'sec-100',
        chapterId: 'ch-09',
        sectionNumber: 'Section 100',
        titleEn: 'Daily Hours (Demonstration Excerpt)',
        titleBn: 'দৈনিক কর্মঘণ্টা (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] No adult worker shall ordinarily be required or allowed to work in an establishment for more than eight hours in any day, subject to overtime rules and statutory maximum limits under Section 108.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] প্রাপ্তবয়স্ক কোনো শ্রমিককে সাধারণত কোনো প্রতিষ্ঠানে দৈনিক আট ঘণ্টার অধিক সময় কাজ করিতে বলা বা অনুমতি দেওয়া যাইবে না, তবে ওভারটাইম সংক্রান্ত শর্তাবলি প্রযোজ্য হইবে।',
        keywords: ['daily hours', 'eight hours', 'adult worker', 'overtime', 'দৈনিক কর্মঘণ্টা', 'আট ঘণ্টা'],
        isDemo: true,
      },
      {
        id: 'sec-108',
        chapterId: 'ch-09',
        sectionNumber: 'Section 108',
        titleEn: 'Extra-Allowance for Overtime (Demonstration Excerpt)',
        titleBn: 'ওভারটাইমের জন্য অতিরিক্ত ভাতা (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] Where a worker works in an establishment for more hours than the statutory daily or weekly standard hours, the worker shall be entitled in respect of overtime work to an allowance at the rate of twice their ordinary rate of basic wage and dearness allowance and ad-hoc or interim pay, if any.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] কোনো শ্রমিক নির্ধারিত দৈনিক বা সাপ্তাহিক কর্মঘণ্টার অতিরিক্ত সময় কাজ করিলে তিনি ওভারটাইম কাজের জন্য মূল মজুরি ও মহার্ঘ ভাতার সাধারণ হারের দ্বিগুণ হারে অতিরিক্ত ভাতা পাইবেন।',
        keywords: ['overtime', 'twice', 'basic wage', 'extra allowance', 'ওভারটাইম', 'দ্বিগুণ ভাতা'],
        isDemo: true,
      },
      {
        id: 'sec-115',
        chapterId: 'ch-09',
        sectionNumber: 'Section 115 & 116',
        titleEn: 'Casual Leave and Sick Leave (Demonstration Excerpt)',
        titleBn: 'নৈমিত্তিক ও অসুস্থতাজনিত ছুটি (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] Every worker is generally entitled to ten days of casual leave with full wages in a calendar year (non-cumulative) and fourteen days of sick leave on full average wages in a calendar year upon certification by a registered medical practitioner.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] প্রত্যেক শ্রমিক প্রতি পঞ্জিকা বর্ষে পূর্ণ মজুরিসহ ১০ দিন নৈমিত্তিক ছুটি এবং নিবন্ধিত চিকিৎসকের সনদ সাপেক্ষে পূর্ণ গড় মজুরিতে ১৪ দিন অসুস্থতাজনিত ছুটি ভোগের অধিকারী হইবেন।',
        keywords: ['casual leave', 'sick leave', 'medical', 'ten days', 'নৈমিত্তিক ছুটি', 'অসুস্থতা ছুটি'],
        isDemo: true,
      },
    ],
  },
  {
    id: 'ch-10',
    chapterNumber: 'Chapter X',
    titleEn: 'Wages and Payment',
    titleBn: 'মজুরি ও পরিশোধ',
    summaryEn:
      'Defines wage periods, timely payment deadlines, permissible deductions, and claims arising out of unpaid wages.',
    summaryBn:
      'মজুরির সময়কাল, পরিশোধের সময়সীমা, অনুমোদিত কর্তন এবং বকেয়া মজুরি দাবির প্রক্রিয়া।',
    isDemo: true,
    sections: [
      {
        id: 'sec-123',
        chapterId: 'ch-10',
        sectionNumber: 'Section 123',
        titleEn: 'Time of Payment of Wages (Demonstration Excerpt)',
        titleBn: 'মজুরি পরিশোধের সময় (নমুনা পাঠ্য)',
        bodyEn:
          '[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] The wages of every worker shall be paid before the expiry of the seventh working day after the last day of the wage period in respect of which the wages are payable. Where employment is terminated by the employer, all wages payable shall be paid within thirty working days from the date of termination.',
        bodyBn:
          '[নমুনা পাঠ্য — সরকারি গেজেট নয়] প্রত্যেক শ্রমিকের মজুরি সংশ্লিষ্ট মজুরি-সময়কাল শেষ হইবার পরবর্তী সপ্তম কর্মদিবস অতিবাহিত হইবার পূর্বেই পরিশোধ করিতে হইবে।',
        keywords: ['wages', 'seventh working day', 'payment', 'wage period', 'মজুরি', 'সপ্তম কর্মদিবস'],
        isDemo: true,
      },
    ],
  },
];

export const DEMO_CHAT_SESSIONS: ChatSessionSummary[] = [
  {
    id: 'session-101',
    title: 'Unpaid overtime for 10-hour factory shifts',
    language: 'en',
    updatedAt: 'Sample Guide',
    messageCount: 2,
    messages: [
      {
        id: 'm-101',
        role: 'user',
        language: 'en',
        timestamp: 'Sample',
        text: 'I work 10 hours a day for 5 days a week at a garment factory, but my employer pays the normal hourly rate without extra overtime.',
      },
      {
        id: 'm-102',
        role: 'assistant',
        language: 'en',
        timestamp: 'Sample',
        text: 'Normal adult daily working hours are 8 hours (Section 100), and hours beyond statutory limits generally qualify for double-rate overtime allowance (Section 108).',
        structured: {
          detectedLanguage: 'en',
          isUrgentSafety: false,
          stage1Understand: {
            issueSummary:
              'Potential underpayment of overtime wages for 2 extra hours per day beyond the standard 8-hour workday.',
            clarifyingQuestions: [
              'Do you have an attendance card, time-punch record, or salary slip showing your daily hours and basic wage?',
              'Are you paid monthly or on a piece-rate basis?',
            ],
          },
          stage2Analyze: {
            plainExplanation:
              'Under the Bangladesh Labour Act, 2006 framework, an adult worker ordinarily works up to 8 hours per day. Any overtime beyond standard daily or weekly hours should be paid at twice the ordinary hourly rate of basic wage plus dearness/ad-hoc allowance, not at your regular single rate.',
            statutoryBasis: [
              {
                sectionNumber: 'Section 100',
                chapterLabel: 'Chapter IX: Working Hours and Leave',
                sourceType: 'demonstration_excerpt',
                quotedText:
                  'No adult worker shall ordinarily be required or allowed to work in an establishment for more than eight hours in any day, subject to overtime rules and statutory maximum limits under Section 108.',
                relevanceNote:
                  'Sets the baseline 8-hour daily limit so you can identify which hours count as overtime.',
              },
              {
                sectionNumber: 'Section 108',
                chapterLabel: 'Chapter IX: Working Hours and Leave',
                sourceType: 'demonstration_excerpt',
                quotedText:
                  'Where a worker works in an establishment for more hours than the statutory daily or weekly standard hours, the worker shall be entitled in respect of overtime work to an allowance at the rate of twice their ordinary rate of basic wage and dearness allowance and ad-hoc or interim pay, if any.',
                relevanceNote:
                  'Requires overtime hours to be compensated at 2x the ordinary basic-wage hourly rate.',
              },
            ],
            uncertaintyAndGaps:
              'This preview uses demonstration excerpts until verified Gazette sections are published in your workspace. Exact payable amounts depend on your basic wage breakdown and verified attendance logs.',
          },
          stage3Act: {
            initialActions: [
              {
                title: '1. Save proof of hours and pay',
                detail:
                  'Take clear photos of your factory ID card, attendance/punch card, overtime sheet, and salary slips or bKash/bank transfer records before raising the issue.',
                priority: 'immediate',
              },
              {
                title: '2. Ask HR or Accounts politely in writing',
                detail:
                  'Request an itemized breakdown of your regular hours versus overtime hours and ask them to adjust the double-rate overtime difference on the next wage cycle.',
                priority: 'next',
              },
              {
                title: '3. Contact DIFE or Labour Legal Aid if refused',
                detail:
                  'If management refuses or ignores your written request, you can file a complaint with the Department of Inspection for Factories and Establishments (DIFE) or seek free assistance via National Legal Aid (16430).',
                priority: 'next',
              },
            ],
            evidenceToPreserve: [
              'Appointment letter and worker ID card',
              'Daily attendance / punch card photos or shift roster',
              'Monthly payslips or mobile banking/bank wage receipts',
            ],
            contactsAndAuthorities: [
              'Factory HR / Welfare Officer or Accounts Department',
              'Department of Inspection for Factories and Establishments (DIFE) district office / helpline 16357',
              'National Legal Aid Services Organization (NLASO) toll-free helpline: 16430',
            ],
            communicationDraft:
              'Subject: Request for Overtime Wage Breakdown\n\nDear Sir/Madam,\nI worked 10 hours daily over the past week, which includes 2 hours of daily overtime beyond the standard 8-hour workday. Kindly review my attendance records and ensure overtime allowance is calculated at the statutory double rate under Section 108 on my upcoming wage sheet. Thank you.',
            furtherGuidanceTopics: [
              'What if my employer refuses or threatens me?',
              'How to calculate my exact hourly overtime rate',
              'How to submit a complaint to DIFE',
            ],
          },
          isDemoGrounded: true,
          disclaimer: LEGAL_DISCLAIMER_EN,
        },
        citations: [
          {
            sectionNumber: 'Section 100',
            chapterLabel: 'Chapter IX: Working Hours and Leave',
            note: 'Standard 8-hour daily limit (Demonstration Excerpt)',
            isDemoReference: true,
          },
          {
            sectionNumber: 'Section 108',
            chapterLabel: 'Chapter IX: Working Hours and Leave',
            note: 'Double-rate overtime allowance formula (Demonstration Excerpt)',
            isDemoReference: true,
          },
        ],
        disclaimer: LEGAL_DISCLAIMER_EN,
      },
    ],
  },
  {
    id: 'session-102',
    title: 'বকেয়া মজুরি পরিশোধের সময়সীমা (Unpaid salary timeline)',
    language: 'bn',
    updatedAt: 'Sample Guide',
    messageCount: 2,
    messages: [
      {
        id: 'm-103',
        role: 'user',
        language: 'bn',
        timestamp: 'Sample',
        text: 'মাস শেষ হওয়ার পরও মালিক আমার বেতন আটকে রেখেছে এবং চাকরি থেকে বাদ দিয়েছে। আমি কী করবো?',
      },
      {
        id: 'm-104',
        role: 'assistant',
        language: 'bn',
        timestamp: 'Sample',
        text: 'বাংলাদেশ শ্রম আইন, ২০০৬ অনুযায়ী নিয়মিত মজুরি ৭ কর্মদিবসের মধ্যে এবং চাকরি অবসানের ক্ষেত্রে ৩০ কর্মদিবসের মধ্যে সকল প্রাপ্য পরিশোধ করতে হয়।',
        structured: {
          detectedLanguage: 'bn',
          isUrgentSafety: false,
          stage1Understand: {
            issueSummary:
              'বকেয়া মাসিক মজুরি আটকে রাখা এবং সম্ভাব্য নোটিশবিহীন চাকরি অবসান সংক্রান্ত বিরোধ।',
            clarifyingQuestions: [
              'আপনি উক্ত প্রতিষ্ঠানে কত দিন বা কত বছর ধরে স্থায়ীভাবে কাজ করছেন?',
              'মালিক কি আপনাকে কোনো লিখিত অবসানপত্র বা নোটিশ দিয়েছেন?',
            ],
          },
          stage2Analyze: {
            plainExplanation:
              'সাধারণ মাসিক মজুরি মাস শেষ হওয়ার পরবর্তী ৭ কর্মদিবসের মধ্যে পরিশোধ করা বাধ্যতামূলক। আর মালিক যদি অসদাচরণ ছাড়া চাকরি অবসান ঘটান, তবে স্থায়ী শ্রমিককে লিখিত নোটিশ (অথবা নোটিশের বদলে মজুরি) ও চাকরিকালীন ক্ষতিপূরণসহ ৩০ কর্মদিবসের মধ্যে সকল বকেয়া পরিশোধ করতে হয়।',
            statutoryBasis: [
              {
                sectionNumber: 'Section 123',
                chapterLabel: 'Chapter X: Wages and Payment',
                sourceType: 'demonstration_excerpt',
                quotedText:
                  'প্রত্যেক শ্রমিকের মজুরি সংশ্লিষ্ট মজুরি-সময়কাল শেষ হইবার পরবর্তী সপ্তম কর্মদিবস অতিবাহিত হইবার পূর্বেই পরিশোধ করিতে হইবে।',
                relevanceNote:
                  'নিয়মিত বেতন ও চাকরি অবসানের পর প্রাপ্য পরিশোধের সময়সীমা নির্ধারণ করে।',
              },
              {
                sectionNumber: 'Section 26',
                chapterLabel: 'Chapter II: Conditions of Service and Employment',
                sourceType: 'demonstration_excerpt',
                quotedText:
                  'অসদাচরণ ব্যতীত অন্য কোনো কারণে স্থায়ী শ্রমিকের চাকরি অবসানের ক্ষেত্রে লিখিত নোটিশ (বা নোটিশের পরিবর্তে মজুরি) এবং চাকরিকালীন প্রাপ্য ক্ষতিপূরণ প্রযোজ্য।',
                relevanceNote:
                  'লিখিত নোটিশ বা নোটিশ পে ছাড়া হঠাৎ চাকরি অবসান করা হয়েছে কি না তা যাচাই করতে সহায়তা করে।',
              },
            ],
            uncertaintyAndGaps:
              'আপনি স্থায়ী না অস্থায়ী শ্রমিক এবং চাকরির বয়স কত—তা জানা গেলে ক্ষতিপূরণের সঠিক হিসাব নিশ্চিত করা যাবে।',
          },
          stage3Act: {
            initialActions: [
              {
                title: '১. কাজের প্রমাণ ও বকেয়ার হিসাব সংরক্ষণ করুন',
                detail:
                  'নিয়োগপত্র, আইডি কার্ড, হাজিরা খাতা বা কার্ডের ছবি, আগের বেতন স্লিপ এবং মালিক/সুপারভাইজারের সাথে মেসেজ সংরক্ষণ করুন।',
                priority: 'immediate',
              },
              {
                title: '২. মালিক বা এইচআর বরাবর লিখিত দাবি জানান',
                detail:
                  'বকেয়া বেতন ও প্রাপ্য সুবিধার তারিখ উল্লেখ করে একটি সংক্ষিপ্ত লিখিত আবেদন বা মেসেজ পাঠান এবং কপি রাখুন।',
                priority: 'next',
              },
              {
                title: '৩. সাড়া না পেলে DIFE বা সরকারি লিগ্যাল এইডে যোগাযোগ করুন',
                detail:
                  'মালিক অস্বীকার করলে কলকারখানা ও প্রতিষ্ঠান পরিদর্শন অধিদপ্তর (DIFE: ১৬৩৫৭) অথবা জাতীয় আইনগত সহায়তা হেল্পলাইন (১৬৪৩০)-এ অভিযোগ জানান।',
                priority: 'next',
              },
            ],
            evidenceToPreserve: [
              'নিয়োগপত্র / সার্ভিস বই / প্রতিষ্ঠানের পরিচয়পত্র',
              'পূর্ববর্তী মাসের বেতন রসিদ বা ব্যাংক/বিকাশ লেনদেন',
              'চাকরি অবসান বা কথা বলার লিখিত মেসেজ বা সাক্ষী সহকর্মীর তথ্য',
            ],
            contactsAndAuthorities: [
              'প্রতিষ্ঠানের মানবসম্পদ (HR) বা ব্যবস্থাপনা কর্তৃপক্ষ',
              'কলকারখানা ও প্রতিষ্ঠান পরিদর্শন অধিদপ্তর (DIFE) — হেল্পলাইন ১৬৩৫৭',
              'জাতীয় আইনগত সহায়তা কেন্দ্র (লিগ্যাল এইড) — টোল-ফ্রি ১৬৪৩০',
            ],
            communicationDraft:
              'বিষয়: বকেয়া মজুরি ও প্রাপ্য পাওনা পরিশোধের আবেদন।\n\nজনাব,\nআমি আপনার প্রতিষ্ঠানে কর্মরত ছিলাম। আমার বিগত মাসের বকেয়া মজুরি এবং চাকরি অবসানজনিত প্রাপ্য পাওনা শ্রম আইন অনুযায়ী নির্ধারিত সময়ের মধ্যে পরিশোধ করার জন্য বিনীত অনুরোধ জানাচ্ছি।',
            furtherGuidanceTopics: [
              'মালিক লিখিত আবেদন না নিলে কী করবো?',
              'শ্রম আদালতে বকেয়া বেতনের অভিযোগ করার নিয়ম',
            ],
          },
          isDemoGrounded: true,
          disclaimer: LEGAL_DISCLAIMER_BN,
        },
        citations: [
          {
            sectionNumber: 'Section 123',
            chapterLabel: 'Chapter X: Wages and Payment',
            note: 'Time of payment of wages (Demonstration Excerpt)',
            isDemoReference: true,
          },
        ],
        disclaimer: LEGAL_DISCLAIMER_BN,
      },
    ],
  },
];

export const DEMO_ACTIVITY_LOGS: SystemActivityItem[] = [
  {
    id: 'act-01',
    actor: 'System Administrator (Demo)',
    actorRole: 'admin',
    action: 'Loaded demonstration chapter package',
    target: 'Chapter IX · Working Hours and Leave',
    timestamp: '2026-11-22 10:05',
    category: 'document',
    isDemo: true,
  },
  {
    id: 'act-02',
    actor: 'System Administrator (Demo)',
    actorRole: 'admin',
    action: 'Published worker FAQ guidance',
    target: 'Wages & Overtime · Section 108',
    timestamp: '2026-11-20 15:30',
    category: 'faq',
    isDemo: true,
  },
];

const DOC_A_PAGE_SUMMARIES: PageExtractionSummary[] = [
  {
    pageNumber: 1,
    extractionMethod: 'Native PDF Text',
    ocrConfidence: 92,
    rawOcrConfidence: 92,
    uncertain: false,
    verificationStatus: 'Pending Verification',
    visualVerificationState: 'persisted_metadata_only',
  },
  {
    pageNumber: 2,
    extractionMethod: 'Native PDF Text',
    ocrConfidence: 90,
    rawOcrConfidence: 90,
    uncertain: false,
    verificationStatus: 'Pending Verification',
    visualVerificationState: 'persisted_metadata_only',
  },
  {
    pageNumber: 3,
    extractionMethod: 'OCR',
    ocrConfidence: 47,
    rawOcrConfidence: 89,
    ocrMode: 'ben_first',
    dpi: 375,
    uncertain: true,
    suspiciousFlagCount: 5,
    uncertainReason:
      'Calibrated OCR quality (47%) is below 75% threshold. Missing text coverage gap detected near bottom and right edges.',
    completenessWarning:
      'Coverage gap detected: text missing in bottom/right edge zones. Multi-pass retry performed. Status remains Pending Verification.',
    textCoverageRatio: 0.58,
    verificationStatus: 'Pending Verification',
    visualVerificationState: 'persisted_metadata_only',
  },
  {
    pageNumber: 4,
    extractionMethod: 'Native PDF Text',
    ocrConfidence: 88,
    rawOcrConfidence: 88,
    uncertain: false,
    verificationStatus: 'Pending Verification',
    visualVerificationState: 'persisted_metadata_only',
  },
  {
    pageNumber: 5,
    extractionMethod: 'Native PDF Text',
    ocrConfidence: 86,
    rawOcrConfidence: 86,
    uncertain: false,
    verificationStatus: 'Pending Verification',
    visualVerificationState: 'persisted_metadata_only',
  },
  {
    pageNumber: 6,
    extractionMethod: 'OCR',
    ocrConfidence: 72,
    rawOcrConfidence: 82,
    ocrMode: 'ben_eng',
    dpi: 375,
    uncertain: true,
    suspiciousFlagCount: 2,
    uncertainReason:
      'Calibrated OCR quality (72%) is below 75% threshold. Discrepancy confirmed: Actual stored calibrated confidence is 72%. Validate final signature and official gazette seal against original page.',
    completenessWarning:
      'Faint ink density on final statutory sign-off block. Requires side-by-side comparison before manual sign-off.',
    textCoverageRatio: 0.74,
    verificationStatus: 'Pending Verification',
    visualVerificationState: 'persisted_metadata_only',
  },
];

function buildDocBPageSummaries(): PageExtractionSummary[] {
  const pages: PageExtractionSummary[] = [];
  for (let p = 1; p <= 47; p += 1) {
    const isMandatory = p === 1 || p === 5 || p === 9 || p === 42 || p === 47;
    let rawOcr = 88;
    let calibrated = 85;
    let uncertain = false;
    let suspiciousCount = 0;
    let reason: string | undefined;
    let completenessWarning: string | undefined;
    let coverageRatio = 0.92;

    if (p === 1) {
      rawOcr = 88;
      calibrated = 76;
      reason =
        'Official Gazette heading and Labour Act amendment title: validate complex Bengali typography against original page.';
    } else if (p === 5) {
      rawOcr = 87;
      calibrated = 47;
      uncertain = true;
      suspiciousCount = 5;
      reason =
        'Calibrated OCR quality (47%) below 75%. Multiple legal paragraphs omitted in initial pass; recovered via multi-pass region retry.';
      completenessWarning =
        'OCR text completeness issue: 3 legal paragraphs were missing in initial pass. Multi-pass retry merged. Visual comparison required before sign-off.';
      coverageRatio = 0.54;
    } else if (p === 9) {
      rawOcr = 91;
      calibrated = 84;
      reason =
        'Section 17 substantive amendments: validate legal wording and sub-clause cross-references against original Gazette.';
    } else if (p === 14) {
      rawOcr = 83;
      calibrated = 68;
      uncertain = true;
      suspiciousCount = 3;
      reason =
        'Calibrated OCR quality (68%) below 75%. Low word confidence on indented legal proviso clauses.';
      coverageRatio = 0.71;
    } else if (p === 18) {
      rawOcr = 85;
      calibrated = 71;
      uncertain = true;
      suspiciousCount = 2;
      reason =
        'Calibrated OCR quality (71%) below 75%. Mixed numeral script anomaly detected on statutory cross-references.';
      coverageRatio = 0.73;
    } else if (p === 24) {
      rawOcr = 81;
      calibrated = 66;
      uncertain = true;
      suspiciousCount = 4;
      reason =
        'Calibrated OCR quality (66%) below 75%. Faded ink density in central column and suspicious section numeral.';
      coverageRatio = 0.69;
    } else if (p === 32) {
      rawOcr = 84;
      calibrated = 69;
      uncertain = true;
      suspiciousCount = 3;
      reason =
        'Calibrated OCR quality (69%) below 75%. Broken Bengali matras in multi-column sub-rules.';
      coverageRatio = 0.7;
    } else if (p === 37) {
      rawOcr = 86;
      calibrated = 73;
      uncertain = true;
      suspiciousCount = 2;
      reason =
        'Calibrated OCR quality (73%) below 75%. Right-edge continuation text margin anomaly.';
      coverageRatio = 0.74;
    } else if (p === 42) {
      rawOcr = 71;
      calibrated = 58;
      uncertain = true;
      suspiciousCount = 4;
      reason =
        'Calibrated OCR quality (58%) below 75%. Schedule 1 occupational diseases ruled table with serial numbers ২২–৪৭.';
      completenessWarning =
        'Ruled table layout: serial numbers ২২–৪৭ and disease classifications require column alignment check.';
      coverageRatio = 0.65;
    } else if (p === 47) {
      rawOcr = 89;
      calibrated = 81;
      reason =
        'Concluding Gazette authentication and Ministry official sign-off block: statutory seal validation required.';
    } else {
      rawOcr = 86 + (p % 8);
      calibrated = 78 + (p % 14);
      coverageRatio = 0.88 + (p % 5) * 0.02;
    }

    pages.push({
      pageNumber: p,
      extractionMethod: 'OCR',
      ocrConfidence: calibrated,
      rawOcrConfidence: rawOcr,
      ocrMode: p === 42 ? 'table_aware' : 'ben_first',
      dpi: 375,
      uncertain,
      suspiciousFlagCount: suspiciousCount,
      uncertainReason: reason,
      completenessWarning,
      textCoverageRatio: coverageRatio,
      verificationStatus: 'Pending Verification',
      visualVerificationState: 'persisted_metadata_only',
      isMandatoryReview: isMandatory,
    });
  }
  return pages;
}

const DOC_B_PAGE_SUMMARIES = buildDocBPageSummaries();

function generateDocAText(): string {
  return [
    '--- Page 1 ---\nবাংলাদেশ গেজেট, অতিরিক্ত, ১০ এপ্রিল ২০২৬\nআইন, বিচার ও সংসদ বিষয়ক মন্ত্রণালয়\nবাংলাদেশ শ্রম আইন, ২০০৬ (সংশোধিত পাঠ্য সারসংক্ষেপ)',
    '--- Page 2 ---\nঅধ্যায় ১ · প্রাথমিক\n১। সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।—(১) এই আইন বাংলাদেশ শ্রম আইন, ২০০৬ নামে অভিহিত হইবে।\n(২) ইহা অবিলম্বে কার্যকর হইবে এবং সমগ্র বাংলাদেশের সকল শিল্প ও বাণিজ্যিক প্রতিষ্ঠানে প্রযোজ্য হইবে।',
    '--- Page 3 ---\nঅধ্যায় ২ · চাকরির শর্তাবলি ও নিয়োগ\n৫। নিয়োগপত্র ও পরিচয়পত্র।—কোনো মালিক কোনো শ্রমিককে নিয়োগপত্র প্রদান ব্যতীত নিয়োগ করিবেন না এবং প্রত্যেক শ্রমিককে ছবিসহ পরিচয়পত্র প্রদান করিতে হইবে।\n(ক) স্থায়ী শ্রমিকের ক্ষেত্রে সার্ভিস বই বাধ্যতামূলক সংরক্ষণ করিতে হইবে।\n(খ) অস্থায়ী বা শিক্ষানবিস শ্রমিকের চুক্তির স্পষ্ট শর্তাদি উল্লেখ থাকিবে।\n[অনুচ্ছেদ ৩(গ) ও প্রদেয় সুযোগ-সুবিধা multi-pass retry দ্বারা উদ্ধারকৃত]',
    '--- Page 4 ---\nঅধ্যায় ৪ · প্রসূতি কল্যাণ সুবিধা\n৪৫। নির্দিষ্ট সময়ে নারী শ্রমিক নিয়োগ নিষিদ্ধ।—কোনো মালিক সন্তান প্রসবের পরবর্তী আট সপ্তাহের মধ্যে কোনো নারীকে কাজে নিয়োগ করিবেন না।\n৪৬। প্রসূতি কল্যাণ সুবিধা প্রাপ্তির অধিকার।—ন্যূনতম ছয় মাস প্রতিষ্ঠানে কর্মরত প্রত্যেক নারী শ্রমিক এই সুবিধা পাওয়ার অধিকারী হইবেন।',
    '--- Page 5 ---\nঅধ্যায় ৯ · কর্মঘণ্টা ও ছুটি\n১০০। দৈনিক কর্মঘণ্টা।—প্রাপ্তবয়স্ক কোনো শ্রমিককে দৈনিক আট ঘণ্টার অধিক সময় প্রতিষ্ঠানে কাজ করিতে বলা যাইবে না।\n১০২। সাপ্তাহিক কর্মঘণ্টা।—সাধারণ ক্ষেত্রে কোনো প্রতিষ্ঠানে সপ্তাহে আটচল্লিশ ঘণ্টার অধিক সময় কাজ করিতে বলা যাইবে না।',
    '--- Page 6 ---\n১০৮। অতিরিক্ত কাজের জন্য অতিরিক্ত ভাতা।—স্বাভাবিক কর্মঘণ্টার অতিরিক্ত কাজের ক্ষেত্রে সাধারণ হারের দ্বিগুণ হারে ভাতা প্রদান করিতে হইবে।\nরাষ্ট্রপতির আদেশক্রমে\nসচিব, শ্রম ও কর্মসংস্থান মন্ত্রণালয়।\n[সরকারি সিলমোহর ও অনুমোদন বিজ্ঞপ্তি]',
  ].join('\n\n');
}

function generateDocBText(): string {
  const chunks: string[] = [];
  for (let p = 1; p <= 47; p += 1) {
    if (p === 1) {
      chunks.push(
        '--- Page 1 ---\nরেজিস্টার্ড নং ডি এ-১\nবাংলাদেশ গেজেট\nঅতিরিক্ত সংখ্যা\nকর্তৃপক্ষ কর্তৃক প্রকাশিত\nবৃহস্পতিবার, ১০ এপ্রিল, ২০২৬\nগণপ্রজাতন্ত্রী বাংলাদেশ সরকার\nআইন, বিচার ও সংসদ বিষয়ক মন্ত্রণালয়\nলেজিসলেটিভ ও সংসদ বিষয়ক বিভাগ\nপ্রজ্ঞাপন\nঢাকা, ১০ এপ্রিল, ২০২৬'
      );
    } else if (p === 5) {
      chunks.push(
        '--- Page 5 ---\n১০। মূল আইনের ধারা ১০ এর উপ-ধারা (৩) এর সংশোধন।—উক্ত আইনের ধারা ১০ এর উপ-ধারা (৩) এ উল্লিখিত "তিন মাস" শব্দের পরিবর্তে "ছয় মাস" শব্দগুলি প্রতিস্থাপিত হইবে।\n১১। মূল আইনের ধারা ১১ এর প্রতিস্থাপন।—উক্ত আইনের ধারা ১১ এর পরিবর্তে নিম্নরূপ ধারা ১১ প্রতিস্থাপিত হইবে, যথা:—\n"১১। চাকরির অবসান সংক্রান্ত সাধারণ নীতিমালা।—(১) কোনো প্রতিষ্ঠানে স্থায়ী কোনো শ্রমিকের চাকরি অবসান ঘটাইবার ক্ষেত্রে নির্ধারিত লিখিত নোটিশ অথবা নোটিশের পরিবর্তে সমপরিমাণ মজুরি প্রদান করিতে হইবে।\n(২) ছাঁটাই বা অবসানের ক্ষেত্রে প্রতি পূর্ণ বছরের চাকরির জন্য ক্ষতিপূরণ বাবদ মূল মজুরির হিসাব প্রযোজ্য হইবে।\n(৩) অসদাচরণের অভিযোগের ক্ষেত্রে নিরপেক্ষ তদন্ত ও আত্মপক্ষ সমর্থনের সুযোগ ব্যতিরেকে বরখাস্ত করা যাইবে না।"'
      );
    } else if (p === 9) {
      chunks.push(
        '--- Page 9 ---\n১৭। মূল আইনের ধারা ১৭ এর সংশোধন।—মূল আইনের ধারা ১৭ এর—\n(ক) উপ-ধারা (১) এ উল্লিখিত "মালিক" শব্দের পর "বা তাহার ক্ষমতাপ্রাপ্ত প্রতিনিধি" শব্দগুলি সন্নিবেশিত হইবে;\n(খ) উপ-ধারা (২) এর দফা (গ) এর পর নিম্নরূপ নূতন দফা (ঘ) সংযোজিত হইবে, যথা:—\n"(ঘ) রেজিস্টার্ড ট্রেড ইউনিয়নের প্রতিনিধির উপস্থিতিতে সম্পাদিত মীমাংসা পত্র।"\n(গ) উপ-ধারা (৪) এর শর্তাংশে উল্লিখিত "ত্রিশ দিন" শব্দের পরিবর্তে "পঁয়তাল্লিশ দিন" শব্দগুলি প্রতিস্থাপিত হইবে।'
      );
    } else if (p === 14) {
      chunks.push(
        '--- Page 14 ---\n২৮। ধারা ২৮ এর সংশোধনী।—শ্রমিকদের নিরাপত্তা সংক্রান্ত উপ-ধারা (২) এ বর্ণিত প্রতিরক্ষামূলক সরঞ্জাম নিশ্চিত না করিয়া কোনো ঝুঁকিপূর্ণ যন্ত্রপাতি পরিচালনায় নিয়োজিত করা যাইবে না।\nতবে শর্ত থাকে যে, বিশেষ ক্ষেত্রে পরিদর্শকের পূর্বানুমোদন সাপেক্ষে সাময়িক বিকল্প সুরক্ষা ব্যবস্থা গ্রহণ করা যাইবে।'
      );
    } else if (p === 18) {
      chunks.push(
        '--- Page 18 ---\n৩৫। ধারা ৩৫ এর সংশোধনী।—মজুরি নির্ধারণ বোর্ড সংক্রান্ত বিধানাবলি।\n(১) বোর্ডের সুপারিশকৃত ন্যূনতম মজুরি হার প্রকাশের তারিখ হইতে ৩০ (ত্রিশ) দিনের মধ্যে কার্যকর হইবে।\n(২) প্রতি ৫ (পাঁচ) বৎসর অন্তর মজুরি পুনর্নির্ধারণের প্রক্রিয়া সম্পন্ন করিতে হইবে।'
      );
    } else if (p === 24) {
      chunks.push(
        '--- Page 24 ---\n৪৮। ধারা ৪৮ এর উপ-ধারা (৩) এর সংশোধনী।—জরুরি নির্গমন পথ ও অগ্নিনির্বাপণ ব্যবস্থা সংক্রান্ত পরিদর্শনে ব্যর্থতার ক্ষেত্রে অর্থদণ্ড অনধিক ২,০০,০০০ (দুই লক্ষ) টাকা নির্ধারণ করা হইল।'
      );
    } else if (p === 32) {
      chunks.push(
        '--- Page 32 ---\n৬৫। ধারা ৬৫ এর উপ-ধারা (১) এর সংশোধনী।—স্বাস্থ্যসম্মত কাজের পরিবেশ ও বায়ুচলাচল সংক্রান্ত নির্দিষ্ট মানদণ্ড বজায় রাখিবার লক্ষ্যে বিধি প্রণয়নের ক্ষমতা বৃদ্ধি করা হইল।'
      );
    } else if (p === 37) {
      chunks.push(
        '--- Page 37 ---\n৭৮। ধারা ৭৮ এর সংশোধনী।—প্রতিবন্ধী শ্রমিকদের ক্ষেত্রে কর্মক্ষেত্রে উপযুক্ত পরিবেশ ও সমান মজুরির নিশ্চয়তা বিধান করা হইল।'
      );
    } else if (p === 42) {
      chunks.push(
        '--- Page 42 ---\nতফসিল ১\n[ধারা ৯৯ ও ধারা ১৫০ দ্রষ্টব্য]\nপেশাগত রোগ এবং ক্ষতিপূরণের তালিকা\nক্রমিক | রোগের নাম | নিয়োজিত কাজের ধরন | নির্ধারিত ক্ষতিপূরণের হার\n২২ | সীসা বিষক্রিয়া | সীসা বা সীসার যৌগ সংশ্লিষ্ট রাসায়নিক কারখানা | শতভাগ পূর্ণ ক্ষতিপূরণ\n২৩ | ফসফরাস বিষক্রিয়া | ফসফরাস বা দিয়াশলাই উৎপাদন | শতভাগ পূর্ণ ক্ষতিপূরণ\n২৪ | আর্সেনিক বিষক্রিয়া | আর্সেনিক বা কীটনাশক উৎপাদন | নব্বই শতাংশ\n২৫ | পারদ বিষক্রিয়া | পারদ বা অ্যামালগাম সংশ্লিষ্ট যন্ত্রপাতি কারখানা | নব্বই শতাংশ\n২৬ | সিলিকোসিস বা অ্যাসবেস্টসিস | খনিজ ও সিমেন্ট প্রস্তুত কারখানা | শতভাগ পূর্ণ ক্ষতিপূরণ\n২৭ | বেনজিন বিষক্রিয়া | রং, বার্নিশ বা দ্রাবক ব্যবহার শিল্প | পঁচাশি শতাংশ\n২৮ | ক্রোমিয়াম বিষক্রিয়া | ট্যানারি বা চামড়া প্রক্রিয়াজাতকরণ | আশি শতাংশ\n২৯–৪৭ | অন্যান্য রাসায়নিক ও বিষাক্ত গ্যাস সংক্রান্ত দীর্ঘমেয়াদি রোগ | সংশ্লিষ্ট উৎপাদন ও পরিশোধন প্রক্রিয়া | প্রযোজ্য তফসিল বিধিমালা অনুযায়ী'
      );
    } else if (p === 47) {
      chunks.push(
        '--- Page 47 ---\n১০৫। আইনের প্রয়োগ ও বলবৎকরণ সংক্রান্ত পরিশিষ্ট।—এই গেজেটে প্রকাশিত সংশোধনীসমূহ অনতিবিলম্বে সমগ্র বাংলাদেশে কার্যকর হইবে।\nরাষ্ট্রপতির আদেশক্রমে\nমো: রফিকুল ইসলাম\nযুগ্ম সচিব\nশ্রম ও কর্মসংস্থান মন্ত্রণালয়।\nবাংলাদেশ সরকারি মুদ্রণालय, তেজগাঁও, ঢাকা কর্তৃক মুদ্রিত ও প্রকাশিত।'
      );
    } else {
      chunks.push(
        `--- Page ${p} ---\nবাংলাদেশ শ্রম আইন, ২০০৬ (সংশোধিত গেজেট ২০২৬) · পৃষ্ঠা ${p}\nধারা ${p * 2 - 1} ও ধারা ${p * 2} এর সংশ্লিষ্ট উপ-ধারা এবং বিধিমালার ব্যাখ্যা। এই পৃষ্ঠার সকল আইনি পাঠ্য সরকারি গেজেট অনুসারে প্রণীত এবং যাচাইকরণের জন্য প্রস্তুত।`
      );
    }
  }
  return chunks.join('\n\n');
}

export const DEMO_LEGAL_DOCUMENTS: LegalDocumentRecord[] = [
  {
    id: 'doc-a-6pages',
    actName: 'Bangladesh Labour Act, 2006 (Document A — 6-Page Excerpt)',
    fileName: 'Labour_Act_2006_Excerpt_6Pages.pdf',
    fileSizeBytes: 1420500,
    mimeType: 'application/pdf',
    storageMode: 'firestore_only',
    fileSha256:
      'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90',
    pageCount: 6,
    extractedText: generateDocAText(),
    sourceLanguage: 'bilingual',
    detectedSectionCount: 0,
    pageExtractions: DOC_A_PAGE_SUMMARIES,
    verificationStatus: 'Pending Verification',
    uploadedBy: 'admin-system',
    createdAt: '2026-11-26 10:15',
    updatedAt: '2026-11-26 10:15',
  },
  {
    id: 'doc-b-47pages-gazette',
    actName:
      'The Bangladesh Gazette (Extraordinary) — 10 April 2026 (Document B — 47 Pages)',
    fileName: 'Bangladesh_Gazette_10_April_2026.pdf',
    fileSizeBytes: 8940200,
    mimeType: 'application/pdf',
    storageMode: 'firestore_only',
    fileSha256:
      '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
    pageCount: 47,
    extractedText: generateDocBText(),
    sourceLanguage: 'bn',
    detectedSectionCount: 0,
    pageExtractions: DOC_B_PAGE_SUMMARIES,
    verificationStatus: 'Pending Verification',
    uploadedBy: 'admin-system',
    createdAt: '2026-11-26 11:30',
    updatedAt: '2026-11-26 11:30',
  },
];

