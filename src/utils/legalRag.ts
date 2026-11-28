export interface RagCandidateItem {
  id: string;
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
  isUrgentSafetyQuery: boolean;
}

const BANGLISH_SYNONYMS: Array<{ patterns: string[]; expansions: string[] }> = [
  {
    patterns: ['beton', 'betan', 'mojuri', 'mojury', 'taka', 'salary', 'wage', 'wages', 'pay', 'bokea', 'bokeya', 'due', 'unpaid'],
    expansions: ['wages', 'wage', 'payment', 'seventh', 'working day', '123', 'মজুরি', 'পরিশোধ', 'বকেয়া'],
  },
  {
    patterns: ['overtime', 'ot', 'extra', 'ghonta', 'hour', 'hours', 'beshi', 'kaj'],
    expansions: ['overtime', 'twice', 'daily hours', 'eight hours', '100', '108', 'ওভারটাইম', 'কর্মঘণ্টা', 'অতিরিক্ত'],
  },
  {
    patterns: ['chhuti', 'chuti', 'leave', 'holiday', 'sick', 'osustho', 'casual', 'noimittik', 'earned'],
    expansions: ['leave', 'casual', 'sick', 'medical', 'earned', 'holiday', '115', '116', '117', 'ছুটি', 'নৈমিত্তিক', 'অসুস্থতা'],
  },
  {
    patterns: ['chakri', 'job', 'termination', 'terminate', 'fired', 'fire', 'chatai', 'satai', 'bad', 'notice', 'dismiss', 'retrench', 'gratuity'],
    expansions: ['termination', 'retrenchment', 'notice', 'compensation', 'dismissal', '20', '22', '26', 'চাকরি অবসান', 'ছাঁটাই', 'নোটিশ', 'ক্ষতিপূরণ'],
  },
  {
    patterns: ['proshuti', 'maternity', 'pregnant', 'pregnancy', 'delivery', 'baby', 'ma'],
    expansions: ['maternity', 'female', 'delivery', 'eight weeks', 'six months', '45', '46', 'প্রসূতি', 'সন্তান', 'নারী'],
  },
  {
    patterns: ['niyog', 'niyogpotro', 'appointment', 'id', 'card', 'porichoy', 'contract', 'letter'],
    expansions: ['appointment', 'identity card', 'photograph', 'letter', '5', 'নিয়োগপত্র', 'পরিচয়পত্র'],
  },
  {
    patterns: ['safety', 'nirapotta', 'accident', 'duroghotona', 'agun', 'fire', 'hazard', 'unsafe', 'injury', 'ahoto', 'machine', 'chemical', 'exit', 'lock'],
    expansions: ['safety', 'health', 'ventilation', 'first-aid', 'fire', 'fencing', 'hazard', '51', '88', 'নিরাপত্তা', 'স্বাস্থ্য', 'কারখানা'],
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
    'korte',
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
  ];
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  const hasBanglish = tokens.some((t) => banglishMarkers.includes(t));
  return hasBanglish ? 'banglish' : 'en';
}

export function expandBilingualLegalQuery(query: string): ExpandedLegalQuery {
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  const detectedInputScript = detectQueryScript(trimmed);

  const rawTokens = lower
    .split(/[\s,.;:!?()"'\/\-—]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const tokenSet = new Set<string>(rawTokens);

  for (const group of BANGLISH_SYNONYMS) {
    const matched = group.patterns.some(
      (pat) => rawTokens.includes(pat) || lower.includes(pat)
    );
    if (matched) {
      for (const exp of group.expansions) {
        tokenSet.add(exp.toLowerCase());
      }
    }
  }

  const isUrgentSafetyQuery = URGENT_SAFETY_TERMS.some((term) =>
    lower.includes(term)
  );

  return {
    original: trimmed,
    detectedInputScript,
    searchTokens: Array.from(tokenSet),
    isUrgentSafetyQuery,
  };
}

export function rankLegalContextItems(
  query: string,
  candidates: RagCandidateItem[],
  maxResults = 8
): {
  ranked: RagCandidateItem[];
  expanded: ExpandedLegalQuery;
  hasVerifiedStatutes: boolean;
} {
  const expanded = expandBilingualLegalQuery(query);

  const scored = candidates.map((item) => {
    const haystack = [
      item.sectionNumber,
      item.chapterLabel,
      item.title,
      item.textEn,
      item.textBn,
      ...item.keywords,
    ]
      .join(' ')
      .toLowerCase();

    let score = item.sourceType === 'verified_statute' ? 5 : 0;
    let keywordMatches = 0;

    for (const token of expanded.searchTokens) {
      if (!token) continue;
      if (item.sectionNumber.toLowerCase().includes(token)) {
        score += 12;
        keywordMatches += 1;
      } else if (item.title.toLowerCase().includes(token)) {
        score += 7;
        keywordMatches += 1;
      } else if (haystack.includes(token)) {
        score += 4;
        keywordMatches += 1;
      }
    }

    return { item, score, keywordMatches };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.keywordMatches - a.keywordMatches;
  });

  const matched = scored.filter((s) => s.keywordMatches > 0).slice(0, maxResults);
  const selected =
    matched.length > 0
      ? matched.map((s) => s.item)
      : scored.slice(0, maxResults).map((s) => s.item);

  return {
    ranked: selected,
    expanded,
    hasVerifiedStatutes: selected.some(
      (item) => item.sourceType === 'verified_statute'
    ),
  };
}
