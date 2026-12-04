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

export function normalizeDigitsToAscii(input: string): string {
  return (input || '').replace(/[০-৯]/g, (d) => BANGLA_TO_ASCII_DIGITS[d] ?? d);
}

/**
 * Extracts canonical section key (e.g. "Section 123" -> "123", "ধারা ১২৩ক" -> "123ক").
 * Returns empty string if no section number token exists.
 */
export function normalizeSectionKey(raw: string): string {
  const ascii = normalizeDigitsToAscii((raw || '').normalize('NFC')).trim();
  if (!ascii) return '';
  const ruleMatch = ascii.match(
    /(?:rule|rules|বিধি|উপ-?বিধি)\s*[-:.]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)/i
  );
  if (ruleMatch) {
    return `rule:${ruleMatch[1].toLowerCase()}`;
  }
  const match = ascii.match(
    /(?:section|sec\.?|sections|ধারা)\s*[-:.]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)/i
  );
  if (match) {
    return match[1].toLowerCase();
  }
  const bareMatch = ascii.match(/^([0-9]{1,3}[a-zA-Zক-হ]?)$/);
  return bareMatch ? bareMatch[1].toLowerCase() : '';
}

export function extractExplicitSectionKeysFromQuery(query: string): string[] {
  const ascii = normalizeDigitsToAscii((query || '').normalize('NFC'));
  const keys = new Set<string>();
  const secRegex =
    /(?:section|sec\.?|sections|ধারা)\s*[-:.]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)(?![0-9a-zA-Z])/gi;
  for (const m of ascii.matchAll(secRegex)) {
    if (m[1]) {
      keys.add(m[1].toLowerCase());
    }
  }
  const ruleRegex =
    /(?:rule|rules|বিধি)\s*[-:.]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)(?![0-9a-zA-Z])/gi;
  for (const m of ascii.matchAll(ruleRegex)) {
    if (m[1]) {
      keys.add(`rule:${m[1].toLowerCase()}`);
    }
  }
  return Array.from(keys);
}

// Pure semantic bilingual expansions — zero hardcoded section numbers!
const BANGLISH_SYNONYMS: Array<{ patterns: string[]; expansions: string[] }> = [
  {
    patterns: [
      'beton',
      'betan',
      'mojuri',
      'mojury',
      'salary',
      'wage',
      'wages',
      'pay',
      'unpaid',
      'bokea',
      'bokeya',
      'বেতন',
      'মজুরি',
      'বকেয়া',
      'বকেয়া',
    ],
    expansions: [
      'wages',
      'wage',
      'salary',
      'payment',
      'seventh',
      'working day',
      'deduction',
      'মজুরি',
      'বেতন',
      'পরিশোধ',
      'সপ্তম কর্মদিবস',
      'বকেয়া',
    ],
  },
  {
    patterns: [
      'overtime',
      'ot',
      'ghonta',
      'hours',
      'overwork',
      'ওভারটাইম',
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
      'দ্বিগুণ',
      'কর্মঘণ্টা',
      'অতিরিক্ত',
    ],
  },
  {
    patterns: [
      'chhuti',
      'chuti',
      'leave',
      'holiday',
      'sick',
      'osustho',
      'casual',
      'noimittik',
      'earned',
      'ছুটি',
      'নৈমিত্তিক',
      'অসুস্থতা',
      'অর্জিত',
    ],
    expansions: [
      'leave',
      'casual',
      'sick',
      'medical',
      'earned',
      'annual',
      'holiday',
      'festival',
      'ছুটি',
      'নৈমিত্তিক',
      'অসুস্থতা',
      'অর্জিত',
    ],
  },
  {
    patterns: [
      'chakri',
      'termination',
      'terminate',
      'fired',
      'chatai',
      'satai',
      'dismiss',
      'dismissal',
      'retrench',
      'retrenchment',
      'notice',
      'gratuity',
      'চাকরিচ্যুতি',
      'ছাঁটাই',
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
      'নোটিশ',
      'ক্ষতিপূরণ',
      'বরখাস্ত',
    ],
  },
  {
    patterns: [
      'proshuti',
      'maternity',
      'pregnant',
      'pregnancy',
      'delivery',
      'প্রসূতি',
      'মাতৃত্ব',
      'গর্ভবতী',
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
      'সন্তান',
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
      'অভিযোগ',
      'দুব্যবহার',
      'দুর্ব্যবহার',
    ],
    expansions: [
      'grievance',
      'harassment',
      'misconduct',
      'redress',
      'complaint',
      'অভিযোগ',
      'হয়রানি',
      'প্রতিকার',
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
  'parbo',
  'parbona',
  'ki',
  'keno',
  'kivabe',
  'kibhabe',
  'kothay',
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

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesPatternInText(textLower: string, rawTokens: string[], pat: string): boolean {
  const patLower = pat.toLowerCase();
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
  return text
    .normalize('NFC')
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
  ];
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  const hasBanglish = tokens.some((t) => banglishMarkers.includes(t));
  return hasBanglish ? 'banglish' : 'en';
}

export function expandBilingualLegalQuery(query: string): ExpandedLegalQuery {
  const trimmed = query.trim();
  const lower = trimmed.normalize('NFC').toLowerCase();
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
  const meaningfulTokens = expanded.searchTokens.filter(
    (t) => t.length >= 2 && !QUERY_STOPWORDS.has(t) && !/^\d+$/.test(t)
  );

  const scored = candidates.map((item) => {
    const candidateSectionKey = normalizeSectionKey(item.sectionNumber);
    const titleLower = item.title.normalize('NFC').toLowerCase();
    const keywordsLower = item.keywords.map((k) => k.normalize('NFC').toLowerCase());
    const haystackText = [
      item.chapterLabel,
      item.title,
      item.textEn,
      item.textBn,
      ...item.keywords,
    ]
      .join(' ')
      .normalize('NFC')
      .toLowerCase();
    const haystackTokens = tokenizeWords(haystackText);
    const titleTokens = tokenizeWords(titleLower);

    let score = item.sourceType === 'verified_statute' ? 5 : 0;
    let keywordMatches = 0;
    let exactSectionMatched = false;
    const normalizedQueryLower = expanded.original.normalize('NFC').toLowerCase();

    if (
      titleLower.length >= 4 &&
      matchesPatternInText(normalizedQueryLower, tokenizeWords(normalizedQueryLower), titleLower)
    ) {
      score += 18;
      keywordMatches += 2;
    } else {
      for (const kw of keywordsLower) {
        if (kw.includes(' ') && normalizedQueryLower.includes(kw)) {
          score += 12;
          keywordMatches += 1;
        }
      }
    }

    for (const reqKey of expanded.explicitSectionKeys) {
      if (candidateSectionKey && candidateSectionKey === reqKey) {
        score += 25;
        keywordMatches += 2;
        exactSectionMatched = true;
      }
    }

    for (const token of meaningfulTokens) {
      if (token.includes(' ')) {
        if (titleLower.includes(token)) {
          score += 9;
          keywordMatches += 1;
        } else if (haystackText.includes(token)) {
          score += 5;
          keywordMatches += 1;
        }
        continue;
      }

      if (matchesPatternInText(titleLower, titleTokens, token)) {
        score += 8;
        keywordMatches += 1;
      } else if (keywordsLower.some((k) => k === token || matchesPatternInText(k, [k], token))) {
        score += 6;
        keywordMatches += 1;
      } else if (matchesPatternInText(haystackText, haystackTokens, token)) {
        score += 4;
        keywordMatches += 1;
      }
    }

    // If user asked explicitly for a specific section number (e.g. "What does Section 999 say?"),
    // require either an exact section match or strong multi-token topical relevance (>= 2 matches).
    const suppressedNonMatchingSectionQuery =
      expanded.explicitSectionKeys.length > 0 &&
      !exactSectionMatched &&
      keywordMatches < 2;

    return {
      item,
      score,
      keywordMatches: suppressedNonMatchingSectionQuery ? 0 : keywordMatches,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.keywordMatches - a.keywordMatches;
  });

  // CRITICAL ANTI-HALLUCINATION RULE:
  // Never fall back to arbitrary unrelated sections when keywordMatches === 0.
  const selected = scored
    .filter((s) => s.keywordMatches > 0)
    .slice(0, maxResults)
    .map((s) => s.item);

  return {
    ranked: selected,
    expanded,
    hasVerifiedStatutes: selected.some(
      (item) => item.sourceType === 'verified_statute'
    ),
  };
}
