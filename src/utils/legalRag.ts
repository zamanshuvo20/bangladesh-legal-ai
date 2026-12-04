export interface RagCandidateItem {
  id: string;
  sectionId?: string;
  sourceDocumentId?: string;
  actName?: string;
  chunkId?: string;
  sectionNumber: string;
  chapterLabel: string;
  title: string;
  textEn: string;
  textBn: string;
  keywords: string[];
  sourceType: 'verified_statute' | 'demonstration_excerpt';
  sourcePage?: number;
}

export interface ExpandedLegalQuery {
  original: string;
  detectedInputScript: 'en' | 'bn' | 'banglish';
  searchTokens: string[];
  explicitSectionKeys: string[];
  isUrgentSafetyQuery: boolean;
}

const BANGLA_TO_ASCII_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

const BANGLA_TO_ASCII_SECTION_LETTERS: Record<string, string> = {
  'ক': 'a',
  'খ': 'b',
  'গ': 'c',
  'ঘ': 'd',
  'ঙ': 'e',
  'চ': 'f',
  'ছ': 'g',
  'জ': 'h',
};

export function normalizeDigitsToAscii(input: string): string {
  return (input || '').replace(/[০-৯]/g, (d) => BANGLA_TO_ASCII_DIGITS[d] ?? d);
}

/**
 * Strips zero-width characters, footnote markers (e.g. 158[, 162[, ]),
 * normalizes Bangla/English digits, and aligns common Bangla spelling variants
 * for reliable retrieval matching without altering displayed text.
 */
export function stripLegalNoiseForMatching(input: string): string {
  return normalizeDigitsToAscii((input || '').normalize('NFC'))
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\d{1,4}\[/g, ' ')
    .replace(/[\[\]]/g, ' ')
    .replace(/মজুরী/g, 'মজুরি')
    .replace(/ছাটাই/g, 'ছাঁটাই')
    .replace(/প্রসূতী/g, 'প্রসূতি')
    .replace(/চাকরী/g, 'চাকরি');
}

export function sectionKeysMatch(keyA: string, keyB: string): boolean {
  const a = (keyA || '').trim().toLowerCase();
  const b = (keyB || '').trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  const foldSuffix = (val: string) =>
    val.replace(/[ক-জ]/g, (ch) => BANGLA_TO_ASCII_SECTION_LETTERS[ch] ?? ch);
  return foldSuffix(a) === foldSuffix(b);
}

/**
 * Extracts canonical section key (e.g. "Section 123" -> "123", "ধারা ১২৩ক" -> "123ক").
 * Returns empty string if no section number token exists.
 */
export function normalizeSectionKey(raw: string): string {
  const cleaned = normalizeDigitsToAscii(
    (raw || '')
      .normalize('NFC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\d{1,4}\[/g, ' ')
      .replace(/[\[\]]/g, ' ')
  ).trim();
  if (!cleaned) return '';
  const ruleMatch = cleaned.match(
    /(?:rule|rules|বিধি|উপ-?বিধি)\s*[-:.ঃ]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)/i
  );
  if (ruleMatch) {
    return `rule:${ruleMatch[1].toLowerCase()}`;
  }
  const bnOrdinalRuleMatch = cleaned.match(
    /([0-9]{1,3}[a-zA-Zক-হ]?)\s*নং\s*(?:বিধি|উপ-?বিধি)/i
  );
  if (bnOrdinalRuleMatch) {
    return `rule:${bnOrdinalRuleMatch[1].toLowerCase()}`;
  }
  const match = cleaned.match(
    /(?:section|sec\.?|sections|ধারা)\s*[-:.ঃ]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)/i
  );
  if (match) {
    return match[1].toLowerCase();
  }
  const bnOrdinalSecMatch = cleaned.match(
    /([0-9]{1,3}[a-zA-Zক-হ]?)\s*নং\s*ধারা/i
  );
  if (bnOrdinalSecMatch) {
    return bnOrdinalSecMatch[1].toLowerCase();
  }
  const bareMatch = cleaned.match(/^([0-9]{1,3}[a-zA-Zক-হ]?)[।.\u09F7]?$/);
  return bareMatch ? bareMatch[1].toLowerCase() : '';
}

export function extractExplicitSectionKeysFromQuery(query: string): string[] {
  const cleaned = normalizeDigitsToAscii(
    (query || '')
      .normalize('NFC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\d{1,4}\[/g, ' ')
      .replace(/[\[\]]/g, ' ')
  );
  const keys = new Set<string>();
  const secRegex =
    /(?:section|sec\.?|sections|ধারা)\s*[-:.ঃ]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)(?![0-9a-zA-Z])/gi;
  for (const m of cleaned.matchAll(secRegex)) {
    if (m[1]) {
      keys.add(m[1].toLowerCase());
    }
  }
  const bnOrdinalSecRegex =
    /([0-9]{1,3}[a-zA-Zক-হ]?)\s*নং\s*ধারা(?![0-9a-zA-Z])/gi;
  for (const m of cleaned.matchAll(bnOrdinalSecRegex)) {
    if (m[1]) {
      keys.add(m[1].toLowerCase());
    }
  }
  const ruleRegex =
    /(?:rule|rules|বিধি|উপ-?বিধি)\s*[-:.ঃ]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)(?![0-9a-zA-Z])/gi;
  for (const m of cleaned.matchAll(ruleRegex)) {
    if (m[1]) {
      keys.add(`rule:${m[1].toLowerCase()}`);
    }
  }
  return Array.from(keys);
}

// Semantic bilingual expansions — generic terms stay separated from specific legal-topic expansions
const BANGLISH_SYNONYMS: Array<{ patterns: string[]; expansions: string[] }> = [
  {
    // Generic salary/wage terms (kept in searchTokens for callers, ignored by topical scoring unless paired with specific issue)
    patterns: [
      'beton',
      'betan',
      'mojuri',
      'mojury',
      'salary',
      'wage',
      'wages',
      'বেতন',
      'মজুরি',
      'মজুরী',
    ],
    expansions: ['wages', 'wage', 'salary', 'মজুরি', 'মজুরী', 'বেতন'],
  },
  {
    // Specific unpaid / late / delayed / disputed wage payment & claim terms
    patterns: [
      'unpaid',
      'not paid',
      'no pay',
      'payment',
      'late payment',
      'delay',
      'delayed',
      'overdue',
      'withheld',
      'withhold',
      'arrears',
      'deduction',
      'deduct',
      'bokeya',
      'bokea',
      'পরিশোধ',
      'বকেয়া',
      'বকেয়া',
      'অপরিশোধিত',
      'বিলম্ব',
      'আটকে',
      'কর্তন',
      'মজুরীকাল',
      'মজুরিকাল',
    ],
    expansions: [
      'payment',
      'paid',
      'unpaid',
      'arrears',
      'seventh',
      'working day',
      'wage period',
      'deduction',
      'labour court',
      'chief inspector',
      'পরিশোধ',
      'বকেয়া',
      'মজুরি',
      'মজুরী',
      'মজুরিকাল',
      'মজুরীকাল',
      'কর্মদিবস',
      'সপ্তম কর্মদিবস',
      'ত্রিশ কর্মদিবস',
      'শ্রম আদালত',
      'মহাপরিদর্শক',
    ],
  },
  {
    patterns: [
      'overtime',
      'ot',
      'ghonta',
      'hours',
      'overwork',
      'odhikkal',
      'adhikal',
      'ওভারটাইম',
      'অধিকাল',
      'কর্মঘণ্টা',
      'অতিরিক্ত',
    ],
    expansions: [
      'overtime',
      'twice',
      'daily hours',
      'eight hours',
      'working hours',
      'allowance',
      'ওভারটাইম',
      'অধিকাল',
      'দ্বিগুণ',
      'কর্মঘণ্টা',
      'অতিরিক্ত',
    ],
  },
  {
    // Generic leave tokens (ignored in scoring so unrelated leave types don't false-match)
    patterns: ['chhuti', 'chuti', 'leave', 'ছুটি'],
    expansions: ['leave', 'ছুটি'],
  },
  {
    // Specific leave categories
    patterns: [
      'holiday',
      'sick',
      'osustho',
      'casual',
      'noimittik',
      'earned',
      'annual',
      'festival',
      'medical',
      'doctor',
      'নৈমিত্তিক',
      'অসুস্থতা',
      'অর্জিত',
      'উৎসব',
      'সাপ্তাহিক',
    ],
    expansions: [
      'casual',
      'sick',
      'medical',
      'earned',
      'annual',
      'holiday',
      'festival',
      'নৈমিত্তিক',
      'অসুস্থতা',
      'অর্জিত',
      'উৎসব',
      'সাপ্তাহিক',
    ],
  },
  {
    patterns: [
      'termination',
      'terminate',
      'terminated',
      'fired',
      'sacked',
      'chatai',
      'satai',
      'opsaron',
      'dismiss',
      'dismissal',
      'dismissed',
      'retrench',
      'retrenchment',
      'notice',
      'gratuity',
      'চাকরিচ্যুতি',
      'ছাঁটাই',
      'ছাটাই',
      'অপসারণ',
      'বরখাস্ত',
      'অবসান',
      'গ্র্যাচুইটি',
    ],
    expansions: [
      'termination',
      'retrenchment',
      'notice',
      'compensation',
      'dismissal',
      'discharge',
      'service benefit',
      'চাকরি অবসান',
      'ছাঁটাই',
      'অপসারণ',
      'নোটিশ',
      'ক্ষতিপূরণ',
      'বরখাস্ত',
    ],
  },
  {
    patterns: [
      'proshuti',
      'prosuti',
      'maternity',
      'pregnant',
      'pregnancy',
      'delivery',
      'childbirth',
      'প্রসূতি',
      'প্রসূতী',
      'মাতৃত্ব',
      'গর্ভবতী',
      'সন্তান প্রসব',
      'সন্তান',
    ],
    expansions: [
      'maternity',
      'female',
      'delivery',
      'eight weeks',
      'sixteen weeks',
      'benefit',
      'প্রসূতি',
      'মাতৃত্ব',
      'সন্তান প্রসব',
      'সন্তান',
      'প্রসব',
      'নারী',
      'কল্যাণ',
    ],
  },
  {
    patterns: [
      'niyog',
      'niyogpotro',
      'appointment',
      'identity card',
      'id card',
      'porichoy',
      'contract',
      'নিয়োগপত্র',
      'পরিচয়পত্র',
    ],
    expansions: [
      'appointment',
      'identity card',
      'photograph',
      'letter',
      'service book',
      'নিয়োগপত্র',
      'পরিচয়পত্র',
      'চাকরি বই',
    ],
  },
  {
    patterns: [
      'safety',
      'nirapotta',
      'accident',
      'duroghotona',
      'agun',
      'fire',
      'hazard',
      'unsafe',
      'injury',
      'ahoto',
      'chemical',
      'exit',
      'locked',
      'নিরাপত্তা',
      'দুর্ঘটনা',
      'আগুন',
      'অগ্নিকাণ্ড',
      'তালাবদ্ধ',
      'বহির্গমন',
      'স্বাস্থ্য',
    ],
    expansions: [
      'safety',
      'health',
      'ventilation',
      'first-aid',
      'fire',
      'fencing',
      'hazard',
      'precaution',
      'exit',
      'নিরাপত্তা',
      'স্বাস্থ্য',
      'কারখানা',
      'দুর্ঘটনা',
      'অগ্নিকাণ্ড',
      'তালাবদ্ধ',
      'বহির্গমন',
    ],
  },
  {
    patterns: [
      'harassment',
      'abused',
      'abuse',
      'grievance',
      'misconduct',
      'হয়রানি',
      'দুব্যবহার',
      'দুর্ব্যবহার',
    ],
    expansions: [
      'grievance',
      'harassment',
      'misconduct',
      'redress',
      'complaint',
      'হয়রানি',
      'প্রতিকার',
    ],
  },
  {
    patterns: [
      'dife',
      'inspector',
      'chief inspector',
      'labour court',
      'labor court',
      'complain',
      'complaint',
      'মহাপরিদর্শক',
      'পরিদর্শক',
      'শ্রম আদালত',
      'অভিযোগ',
    ],
    expansions: [
      'chief inspector',
      'inspector',
      'labour court',
      'complaint',
      'application',
      'মহাপরিদর্শক',
      'শ্রম আদালত',
      'অভিযোগ',
      'দরখাস্ত',
    ],
  },
];

const URGENT_SAFETY_TERMS = [
  'fire',
  'agun',
  'burning',
  'smoke',
  'locked in',
  'locked exit',
  'talaboddho',
  'collapse',
  'chemical leak',
  'gas leak',
  'toxic',
  'severe injury',
  'bleeding',
  'unconscious',
  'electrocuted',
  'electrocution',
  'machine crush',
  'immediate danger',
  'life threat',
  'assault',
  'violence',
  'আগুন',
  'অগ্নিকাণ্ড',
  'তালাবদ্ধ',
  'ধসে',
  'গ্যাস',
  'মারাত্মক আহত',
  'রক্তপাত',
  'বিদ্যুৎস্পৃষ্ট',
  'জরুরি বিপদ',
];

const QUERY_STOPWORDS = new Set([
  'the',
  'is',
  'are',
  'was',
  'were',
  'am',
  'be',
  'been',
  'being',
  'my',
  'our',
  'me',
  'you',
  'your',
  'we',
  'they',
  'their',
  'his',
  'her',
  'its',
  'what',
  'which',
  'who',
  'whom',
  'when',
  'where',
  'why',
  'how',
  'can',
  'could',
  'should',
  'would',
  'will',
  'shall',
  'may',
  'might',
  'must',
  'do',
  'does',
  'did',
  'have',
  'has',
  'had',
  'not',
  'no',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'by',
  'with',
  'from',
  'under',
  'about',
  'into',
  'after',
  'before',
  'and',
  'or',
  'if',
  'but',
  'as',
  'an',
  'this',
  'that',
  'these',
  'those',
  'it',
  'say',
  'says',
  'tell',
  'explain',
  'please',
  'help',
  'take',
  'get',
  'got',
  'give',
  'given',
  'make',
  'made',
  'last',
  'today',
  'still',
  'also',
  'act',
  'law',
  'laws',
  'legal',
  'right',
  'rights',
  'rule',
  'rules',
  'section',
  'sections',
  'chapter',
  'provision',
  'provisions',
  'bangladesh',
  'labour',
  'labor',
  '2006',
  'worker',
  'workers',
  'employee',
  'employees',
  'employer',
  'employers',
  'boss',
  'workplace',
  'factory',
  'company',
  'আমার',
  'আমি',
  'আমাকে',
  'আমাদের',
  'আপনি',
  'কী',
  'কি',
  'কেন',
  'কিভাবে',
  'কীভাবে',
  'কোথায়',
  'কোথায়',
  'কখন',
  'কার',
  'কোন',
  'আইন',
  'আইনে',
  'আইনি',
  'অধিকার',
  'ধারা',
  'অধ্যায়',
  'অধ্যায়',
  'বাংলাদেশ',
  'শ্রম',
  'শ্রমিক',
  'কর্মী',
  'মালিক',
  'প্রতিষ্ঠান',
  'কারখানা',
  'না',
  'নয়',
  'নয়',
  'এবং',
  'বা',
  'ও',
  'এর',
  'যে',
  'এই',
  'সে',
  'তার',
  'করা',
  'করে',
  'করতে',
  'পারবো',
  'পারব',
  'করবো',
  'করব',
  'হবে',
  'হয়',
  'হয়',
  'আছে',
  'নেই',
  'ছিল',
  'দেয়',
  'দেয়',
  'দিচ্ছে',
  'এখনো',
  'amar',
  'amake',
  'amader',
  'ami',
  'korbo',
  'korte',
  'korar',
  'parbo',
  'parbona',
  'ki',
  'keno',
  'kivabe',
  'kibhabe',
  'kothay',
  'koto',
  'din',
  'mash',
  'mas',
  'ekhono',
  'dicche',
  'diche',
  'dey',
  'den',
  'malik',
  'sromik',
  'shromik',
  'kormi',
  'er',
  'na',
  'ne',
  'সহজ',
  'বাংলায়',
  'বাংলায়',
  'বুঝাও',
  'বলুন',
  'দিন',
  'কত',
  'মাস',
  'ধরে',
  'case',
  'cases',
  'apply',
  'applied',
  'required',
  'allowed',
  'other',
  'otherwise',
  'every',
  'such',
  'shall',
  'provided',
  'respect',
  'period',
  'manner',
  'elsewhere',
  'person',
  'persons',
  'unless',
  'within',
  'without',
  'whether',
  'more',
  'less',
  'than',
  'any',
  'all',
  'ক্ষেত্রে',
  'অন্যান্য',
  'কোনো',
  'যেখানে',
  'প্রযোজ্য',
  'ব্যতীত',
  'অধীন',
  'বিধান',
]);

// Generic high-frequency legal terms ignored during relevance scoring so
// unrelated sections are never pulled just because both mention "leave", "wages", "worker", etc.
const GENERIC_SCORING_STOPWORDS = new Set([
  ...QUERY_STOPWORDS,
  'ছুটি',
  'leave',
  'chhuti',
  'chuti',
  'মজুরি',
  'মজুরী',
  'wages',
  'wage',
  'salary',
  'বেতন',
  'beton',
  'betan',
  'mojuri',
  'mojury',
  'work',
  'কাজ',
  'kaj',
  'time',
  'সময়',
  'সময়',
  'day',
  'days',
  'month',
  'months',
  'year',
  'years',
  'বৎসর',
  'বছর',
  'benefit',
  'কল্যাণ',
  'establishment',
  'establishments',
  'service',
  'চাকরি',
  'chakri',
  'pay',
]);

const MINIMUM_TOPICAL_RELEVANCE_SCORE = 6;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesPatternInText(textLower: string, rawTokens: string[], pat: string): boolean {
  const patLower = stripLegalNoiseForMatching(pat).toLowerCase();
  if (rawTokens.includes(patLower)) {
    return true;
  }
  const hasBangla = /[\u0980-\u09FF]/.test(patLower);
  if (hasBangla) {
    return textLower.includes(patLower);
  }
  // Word-boundary match for ASCII terms (prevents 'fire' matching 'fired' or 'ot' matching 'not')
  const regex = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(patLower)}(?:$|[^a-z0-9])`, 'i');
  return regex.test(textLower);
}

function tokenizeWords(text: string): string[] {
  return stripLegalNoiseForMatching(text)
    .toLowerCase()
    .split(/[\s,.;:!?()"'\/\-—–।|[\]{}]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function detectQueryScript(query: string): 'en' | 'bn' | 'banglish' {
  if (/[\u0980-\u09FF]/.test(query)) {
    return 'bn';
  }
  const lower = query.toLowerCase();
  const banglishMarkers = [
    'beton',
    'betan',
    'mojuri',
    'chhuti',
    'chuti',
    'chakri',
    'chatai',
    'satai',
    'amar',
    'amake',
    'amader',
    'kormi',
    'sromik',
    'shromik',
    'malik',
    'karkhana',
    'ghonta',
    'bokea',
    'bokeya',
    'niyog',
    'proshuti',
    'nirapotta',
    'korbo',
    'korar',
    'korte',
    'hocche',
    'parchi',
    'parbo',
    'parbona',
    'dicche',
    'diche',
    'dey',
    'den',
    'kothay',
    'kivabe',
    'kibhabe',
    'keno',
    'koto',
    'mash',
    'mas',
  ];
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  const hasBanglish = tokens.some((t) => banglishMarkers.includes(t));
  return hasBanglish ? 'banglish' : 'en';
}

export function detectWageDisputeIntent(query: string): {
  isWageDispute: boolean;
  includesAuthorityComplaint: boolean;
} {
  const cleanedLower = stripLegalNoiseForMatching(query).toLowerCase();
  const rawTokens = tokenizeWords(cleanedLower);

  const wagePatterns = [
    'beton',
    'betan',
    'mojuri',
    'mojury',
    'salary',
    'wage',
    'wages',
    'বেতন',
    'মজুরি',
    'পাওনা',
    'বকেয়া',
    'বকেয়া',
    'bokeya',
    'bokea',
  ];
  const disputePatterns = [
    'unpaid',
    'not paid',
    'no pay',
    'paid',
    'payment',
    'late payment',
    'delay',
    'delayed',
    'overdue',
    'withheld',
    'withhold',
    'arrears',
    'bokeya',
    'bokea',
    'dicche na',
    'diche na',
    'dey na',
    'den na',
    'pay na',
    'pacchi na',
    'pachhi na',
    'ki korbo',
    'what should i do',
    'what can i do',
    'what steps',
    'complain',
    'complaint',
    'claim',
    'dife',
    'inspector',
    'labour court',
    'labor court',
    'বকেয়া',
    'বকেয়া',
    'অপরিশোধিত',
    'পরিশোধ',
    'বিলম্ব',
    'আটকে',
    'দিচ্ছে না',
    'দেয় না',
    'দেয় না',
    'পাই না',
    'পাচ্ছি না',
    'কী করবো',
    'কি করবো',
    'কি করব',
    'কী করব',
    'করণীয়',
    'অভিযোগ',
    'আদালত',
    'মহাপরিদর্শক',
  ];
  const escalationPatterns = [
    'ki korbo',
    'korte pari',
    'what should i do',
    'what can i do',
    'what steps',
    'complain',
    'complaint',
    'dife',
    'inspector',
    'chief inspector',
    'labour court',
    'labor court',
    'file',
    'remedy',
    'claim',
    'কী করবো',
    'কি করবো',
    'কি করব',
    'কী করব',
    'করণীয়',
    'অভিযোগ',
    'মহাপরিদর্শক',
    'আদালত',
    'পদক্ষেপ',
  ];

  const hasWage = wagePatterns.some((p) =>
    matchesPatternInText(cleanedLower, rawTokens, p)
  );
  if (!hasWage) {
    return { isWageDispute: false, includesAuthorityComplaint: false };
  }

  const isWageDispute = disputePatterns.some((p) =>
    matchesPatternInText(cleanedLower, rawTokens, p)
  );
  const includesAuthorityComplaint =
    isWageDispute &&
    escalationPatterns.some((p) =>
      matchesPatternInText(cleanedLower, rawTokens, p)
    );

  return { isWageDispute, includesAuthorityComplaint };
}

export function expandBilingualLegalQuery(query: string): ExpandedLegalQuery {
  const trimmed = query.trim();
  const lower = stripLegalNoiseForMatching(trimmed).toLowerCase();
  const detectedInputScript = detectQueryScript(trimmed);

  const rawTokens = tokenizeWords(trimmed).filter((t) => t.length >= 2);
  const explicitSectionKeys = extractExplicitSectionKeysFromQuery(trimmed);

  const tokenSet = new Set<string>(
    rawTokens.filter((t) => !QUERY_STOPWORDS.has(t))
  );

  for (const group of BANGLISH_SYNONYMS) {
    const matched = group.patterns.some((pat) =>
      matchesPatternInText(lower, rawTokens, pat)
    );
    if (matched) {
      for (const exp of group.expansions) {
        const expLower = exp.toLowerCase();
        if (!QUERY_STOPWORDS.has(expLower)) {
          tokenSet.add(expLower);
        }
      }
    }
  }

  const isUrgentSafetyQuery = URGENT_SAFETY_TERMS.some((term) =>
    matchesPatternInText(lower, rawTokens, term)
  );

  return {
    original: trimmed,
    detectedInputScript,
    searchTokens: Array.from(tokenSet),
    explicitSectionKeys,
    isUrgentSafetyQuery,
  };
}

export function rankLegalContextItems(
  query: string,
  candidates: RagCandidateItem[],
  maxResults = 5
): {
  ranked: RagCandidateItem[];
  expanded: ExpandedLegalQuery;
  hasVerifiedStatutes: boolean;
} {
  const expanded = expandBilingualLegalQuery(query);
  const wageIntent = detectWageDisputeIntent(query);

  // Only specific (non-generic) topic terms can drive relevance matching
  const specificTokens = expanded.searchTokens.filter((t) => {
    const norm = stripLegalNoiseForMatching(t).toLowerCase();
    return (
      norm.length >= 2 &&
      !GENERIC_SCORING_STOPWORDS.has(t.toLowerCase()) &&
      !GENERIC_SCORING_STOPWORDS.has(norm) &&
      !/^\d+$/.test(norm)
    );
  });

  const normalizedQueryLower = stripLegalNoiseForMatching(
    expanded.original
  ).toLowerCase();
  const normalizedQueryTokens = tokenizeWords(expanded.original);

  const scored = candidates.map((item) => {
    const candidateSectionKey = normalizeSectionKey(item.sectionNumber);
    const titleLower = stripLegalNoiseForMatching(item.title).toLowerCase();
    const keywordsLower = item.keywords.map((k) =>
      stripLegalNoiseForMatching(k).toLowerCase()
    );
    const haystackText = stripLegalNoiseForMatching(
      [
        item.chapterLabel,
        item.title,
        item.textEn,
        item.textBn,
        ...item.keywords,
      ].join(' ')
    ).toLowerCase();
    const haystackTokens = tokenizeWords(haystackText);
    const titleTokens = tokenizeWords(titleLower);

    const verifiedBonus = item.sourceType === 'verified_statute' ? 5 : 0;
    let topicalScore = 0;
    let specificTopicMatches = 0;
    let exactSectionMatched = false;

    if (
      titleLower.length >= 4 &&
      !GENERIC_SCORING_STOPWORDS.has(titleLower) &&
      matchesPatternInText(normalizedQueryLower, normalizedQueryTokens, titleLower)
    ) {
      topicalScore += 18;
      specificTopicMatches += 2;
    } else {
      for (const kw of keywordsLower) {
        if (
          kw.includes(' ') &&
          !GENERIC_SCORING_STOPWORDS.has(kw) &&
          normalizedQueryLower.includes(kw)
        ) {
          topicalScore += 12;
          specificTopicMatches += 1;
        }
      }
    }

    for (const reqKey of expanded.explicitSectionKeys) {
      if (candidateSectionKey && sectionKeysMatch(candidateSectionKey, reqKey)) {
        topicalScore += 30;
        specificTopicMatches += 2;
        exactSectionMatched = true;
      }
    }

    for (const token of specificTokens) {
      const normToken = stripLegalNoiseForMatching(token).toLowerCase();
      if (normToken.includes(' ')) {
        if (titleLower.includes(normToken)) {
          topicalScore += 9;
          specificTopicMatches += 1;
        } else if (haystackText.includes(normToken)) {
          topicalScore += 6;
          specificTopicMatches += 1;
        }
        continue;
      }

      if (matchesPatternInText(titleLower, titleTokens, normToken)) {
        topicalScore += 8;
        specificTopicMatches += 1;
      } else if (
        keywordsLower.some(
          (k) => k === normToken || matchesPatternInText(k, [k], normToken)
        )
      ) {
        topicalScore += 6;
        specificTopicMatches += 1;
      } else if (
        matchesPatternInText(haystackText, haystackTokens, normToken)
      ) {
        topicalScore += 4;
        specificTopicMatches += 1;
      }
    }

    // If user asked explicitly for a specific section number (e.g. "What does Section 999 say?"),
    // require either an exact section match or strong multi-token topical relevance (>= 2 specific matches).
    const suppressedNonMatchingSectionQuery =
      expanded.explicitSectionKeys.length > 0 &&
      !exactSectionMatched &&
      specificTopicMatches < 2;

    const passesRelevanceGate =
      !suppressedNonMatchingSectionQuery &&
      (exactSectionMatched ||
        (specificTopicMatches >= 1 &&
          topicalScore >= MINIMUM_TOPICAL_RELEVANCE_SCORE));

    return {
      item,
      score: verifiedBonus + topicalScore,
      topicalScore,
      specificTopicMatches,
      exactSectionMatched,
      passesRelevanceGate,
    };
  });

  scored.sort((a, b) => {
    if (b.exactSectionMatched !== a.exactSectionMatched) {
      return a.exactSectionMatched ? -1 : 1;
    }
    if (b.score !== a.score) return b.score - a.score;
    return b.specificTopicMatches - a.specificTopicMatches;
  });

  // CRITICAL ANTI-HALLUCINATION RULE:
  // Never fall back to unrelated sections when no specific topic matches above threshold.
  let selected = scored
    .filter((s) => s.passesRelevanceGate)
    .slice(0, maxResults)
    .map((s) => s.item);

  // For unpaid/late/delayed salary disputes (without explicit section override),
  // ensure Verified & Published wage sections 123, 132 (and 124ক when escalation/DIFE applies)
  // are included if present in Verified/Published candidates.
  if (wageIntent.isWageDispute && expanded.explicitSectionKeys.length === 0) {
    const requiredKeys = wageIntent.includesAuthorityComplaint
      ? ['123', '132', '124ক']
      : ['123', '132'];
    const pinned: RagCandidateItem[] = [];
    const seenIds = new Set<string>();

    for (const reqKey of requiredKeys) {
      const match = candidates.find(
        (c) =>
          c.sourceType === 'verified_statute' &&
          sectionKeysMatch(normalizeSectionKey(c.sectionNumber), reqKey)
      );
      if (match && !seenIds.has(match.id)) {
        pinned.push(match);
        seenIds.add(match.id);
      }
    }

    if (pinned.length > 0) {
      const rest = selected.filter((item) => !seenIds.has(item.id));
      selected = [...pinned, ...rest].slice(0, maxResults);
    }
  }

  return {
    ranked: selected,
    expanded,
    hasVerifiedStatutes: selected.some(
      (item) => item.sourceType === 'verified_statute'
    ),
  };
}
