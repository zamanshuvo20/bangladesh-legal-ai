/**
 * Canonical Bangladesh Labour Law Chapter Metadata & Unicode-Safe Slug Helpers.
 * Handles bidirectional mapping between Bengali ordinal chapter headers, English chapter
 * designations, roman numeral slugs, and official statutory titles.
 */

export interface CanonicalChapterDef {
  numberEn: string; // e.g. "Chapter X"
  numberBn: string; // e.g. "দশম অধ্যায়"
  slug: string; // e.g. "ch-chapter-x"
  titleEn: string; // e.g. "Chapter X — Wages and Payment Thereof"
  titleBn: string; // e.g. "দশম অধ্যায় — মজুরী ও উহার পরিশোধ"
  sectionStart?: number;
  sectionEnd?: number;
}

export const BANGLADESH_LABOUR_ACT_CHAPTERS: readonly CanonicalChapterDef[] = [
  {
    numberEn: 'Chapter I',
    numberBn: 'প্রথম অধ্যায়',
    slug: 'ch-chapter-i',
    titleEn: 'Chapter I — Preliminary',
    titleBn: 'প্রথম অধ্যায় — প্রাথমিক',
    sectionStart: 1,
    sectionEnd: 2,
  },
  {
    numberEn: 'Chapter II',
    numberBn: 'দ্বিতীয় অধ্যায়',
    slug: 'ch-chapter-ii',
    titleEn: 'Chapter II — Conditions of Service and Employment',
    titleBn: 'দ্বিতীয় অধ্যায় — চাকুরীর শর্তাবলী ও কর্মসংস্থান',
    sectionStart: 3,
    sectionEnd: 33,
  },
  {
    numberEn: 'Chapter III',
    numberBn: 'তৃতীয় অধ্যায়',
    slug: 'ch-chapter-iii',
    titleEn: 'Chapter III — Employment of Adolescent',
    titleBn: 'তৃতীয় অধ্যায় — কিশোর শ্রমিক নিয়োগ',
    sectionStart: 34,
    sectionEnd: 44,
  },
  {
    numberEn: 'Chapter IV',
    numberBn: 'চতুর্থ অধ্যায়',
    slug: 'ch-chapter-iv',
    titleEn: 'Chapter IV — Maternity Benefit',
    titleBn: 'চতুর্থ অধ্যায় — প্রসূতি কল্যাণ সুবিধা',
    sectionStart: 45,
    sectionEnd: 50,
  },
  {
    numberEn: 'Chapter V',
    numberBn: 'পঞ্চম অধ্যায়',
    slug: 'ch-chapter-v',
    titleEn: 'Chapter V — Health and Hygiene',
    titleBn: 'পঞ্চম অধ্যায় — স্বাস্থ্য ও স্বাস্থ্যবিধি',
    sectionStart: 51,
    sectionEnd: 60,
  },
  {
    numberEn: 'Chapter VI',
    numberBn: 'ষষ্ঠ অধ্যায়',
    slug: 'ch-chapter-vi',
    titleEn: 'Chapter VI — Safety',
    titleBn: 'ষষ্ঠ অধ্যায় — নিরাপত্তা',
    sectionStart: 61,
    sectionEnd: 78,
  },
  {
    numberEn: 'Chapter VII',
    numberBn: 'সপ্তম অধ্যায়',
    slug: 'ch-chapter-vii',
    titleEn: 'Chapter VII — Special Provisions Relating to Health, Hygiene and Safety',
    titleBn: 'সপ্তম অধ্যায় — স্বাস্থ্য, স্বাস্থ্যবিধি ও নিরাপত্তা সংক্রান্ত বিশেষ বিধান',
    sectionStart: 79,
    sectionEnd: 88,
  },
  {
    numberEn: 'Chapter VIII',
    numberBn: 'অষ্টম অধ্যায়',
    slug: 'ch-chapter-viii',
    titleEn: 'Chapter VIII — Welfare',
    titleBn: 'অষ্টম অধ্যায় — কল্যাণমূলক ব্যবস্থা',
    sectionStart: 89,
    sectionEnd: 99,
  },
  {
    numberEn: 'Chapter IX',
    numberBn: 'নবম অধ্যায়',
    slug: 'ch-chapter-ix',
    titleEn: 'Chapter IX — Working Hours and Leave',
    titleBn: 'নবম অধ্যায় — কর্মঘণ্টা ও ছুটি',
    sectionStart: 100,
    sectionEnd: 119,
  },
  {
    numberEn: 'Chapter X',
    numberBn: 'দশম অধ্যায়',
    slug: 'ch-chapter-x',
    titleEn: 'Chapter X — Wages and Payment Thereof',
    titleBn: 'দশম অধ্যায় — মজুরী ও উহার পরিশোধ',
    sectionStart: 120,
    sectionEnd: 137,
  },
  {
    numberEn: 'Chapter XI',
    numberBn: 'একাদশ অধ্যায়',
    slug: 'ch-chapter-xi',
    titleEn: 'Chapter XI — Wages Board',
    titleBn: 'একাদশ অধ্যায় — মজুরী বোর্ড',
    sectionStart: 138,
    sectionEnd: 149,
  },
  {
    numberEn: 'Chapter XII',
    numberBn: 'দ্বাদশ অধ্যায়',
    slug: 'ch-chapter-xii',
    titleEn: "Chapter XII — Workers' Compensation for Injury by Accident",
    titleBn: 'দ্বাদশ অধ্যায় — কর্মকালীন দুর্ঘটনার ক্ষতিপূরণ',
    sectionStart: 150,
    sectionEnd: 174,
  },
  {
    numberEn: 'Chapter XIII',
    numberBn: 'ত্রয়োদশ অধ্যায়',
    slug: 'ch-chapter-xiii',
    titleEn: 'Chapter XIII — Trade Unions and Industrial Relations',
    titleBn: 'ত্রয়োদশ অধ্যায় — ট্রেড ইউনিয়ন ও শিল্প বিরোধ',
    sectionStart: 175,
    sectionEnd: 229,
  },
  {
    numberEn: 'Chapter XIV',
    numberBn: 'চতুর্দশ অধ্যায়',
    slug: 'ch-chapter-xiv',
    titleEn: 'Chapter XIV — Settlement of Disputes, Labour Court, Labour Appellate Tribunal, etc.',
    titleBn: 'চতুর্দশ অধ্যায় — বিরোধ নিষ্পত্তি, শ্রম আদালত, শ্রম আপিল ট্রাইব্যুনাল ইত্যাদি',
    sectionStart: 210,
    sectionEnd: 231,
  },
  {
    numberEn: 'Chapter XV',
    numberBn: 'পঞ্চদশ অধ্যায়',
    slug: 'ch-chapter-xv',
    titleEn: "Chapter XV — Workers' Participation in Companies Profits",
    titleBn: 'পঞ্চদশ অধ্যায় — কোম্পানীর মুনাফায় শ্রমিকের অংশগ্রহণ',
    sectionStart: 232,
    sectionEnd: 252,
  },
  {
    numberEn: 'Chapter XVI',
    numberBn: 'ষোড়শ অধ্যায়',
    slug: 'ch-chapter-xvi',
    titleEn: 'Chapter XVI — Regulation of Employment and Safety of Dock Workers',
    titleBn: 'ষোড়শ অধ্যায় — ডক শ্রমিকদের কর্মসংস্থান ও নিরাপত্তা নিয়ন্ত্রণ',
    sectionStart: 253,
    sectionEnd: 263,
  },
  {
    numberEn: 'Chapter XVII',
    numberBn: 'সপ্তদশ অধ্যায়',
    slug: 'ch-chapter-xvii',
    titleEn: 'Chapter XVII — Provident Funds',
    titleBn: 'সপ্তদশ অধ্যায় — ভবিষ্য তহবিল',
    sectionStart: 264,
    sectionEnd: 273,
  },
  {
    numberEn: 'Chapter XVIII',
    numberBn: 'অষ্টাদশ অধ্যায়',
    slug: 'ch-chapter-xviii',
    titleEn: 'Chapter XVIII — Apprenticeship',
    titleBn: 'অষ্টাদশ অধ্যায় — শিক্ষানবিসি',
    sectionStart: 274,
    sectionEnd: 288,
  },
  {
    numberEn: 'Chapter XIX',
    numberBn: 'উনবিংশ অধ্যায়',
    slug: 'ch-chapter-xix',
    titleEn: 'Chapter XIX — Penalty and Procedure',
    titleBn: 'উনবিংশ অধ্যায় — দণ্ড ও কার্যপ্রণালী',
    sectionStart: 289,
    sectionEnd: 316,
  },
  {
    numberEn: 'Chapter XX',
    numberBn: 'বিংশ অধ্যায়',
    slug: 'ch-chapter-xx',
    titleEn: 'Chapter XX — Administration, Inspection, etc.',
    titleBn: 'বিংশ অধ্যায় — প্রশাসন, পরিদর্শন ইত্যাদি',
    sectionStart: 317,
    sectionEnd: 323,
  },
  {
    numberEn: 'Chapter XXI',
    numberBn: 'একবিংশ অধ্যায়',
    slug: 'ch-chapter-xxi',
    titleEn: 'Chapter XXI — Miscellaneous',
    titleBn: 'একবিংশ অধ্যায় — বিবিধ',
    sectionStart: 324,
    sectionEnd: 354,
  },
];

const BN_NUM_MAP: Record<string, number> = {
  '০': 0,
  '১': 1,
  '২': 2,
  '৩': 3,
  '৪': 4,
  '৫': 5,
  '৬': 6,
  '৭': 7,
  '৮': 8,
  '৯': 9,
};

const BN_WORD_TO_ORDINAL: Record<string, number> = {
  প্রথম: 1,
  দ্বিতীয়: 2,
  দ্বিতীয়: 2,
  তৃতীয়: 3,
  তৃতীয়: 3,
  চতুর্থ: 4,
  পঞ্চম: 5,
  ষষ্ঠ: 6,
  সপ্তম: 7,
  অষ্টম: 8,
  নবম: 9,
  দশম: 10,
  একাদশ: 11,
  দ্বাদশ: 12,
  ত্রয়োদশ: 13,
  ত্রয়োদশ: 13,
  চতুর্দশ: 14,
  পঞ্চদশ: 15,
  ষোড়শ: 16,
  ষোড়শ: 16,
  সপ্তদশ: 17,
  অষ্টাদশ: 18,
  উনবিংশ: 19,
  ঊনবিংশ: 19,
  বিংশ: 20,
  একবিংশ: 21,
  দ্বাবিংশ: 22,
};

const ROMAN_TO_INT: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
  xiii: 13,
  xiv: 14,
  xv: 15,
  xvi: 16,
  xvii: 17,
  xviii: 18,
  xix: 19,
  xx: 20,
  xxi: 21,
};

const INT_TO_ROMAN: Record<number, string> = {
  1: 'i',
  2: 'ii',
  3: 'iii',
  4: 'iv',
  5: 'v',
  6: 'vi',
  7: 'vii',
  8: 'viii',
  9: 'ix',
  10: 'x',
  11: 'xi',
  12: 'xii',
  13: 'xiii',
  14: 'xiv',
  15: 'xv',
  16: 'xvi',
  17: 'xvii',
  18: 'xviii',
  19: 'xix',
  20: 'xx',
  21: 'xxi',
};

export function parseBanglaOrAsciiInt(raw: string): number | null {
  const clean = (raw || '').trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) {
    return parseInt(clean, 10);
  }
  let converted = '';
  for (const ch of clean) {
    if (ch in BN_NUM_MAP) {
      converted += String(BN_NUM_MAP[ch]);
    } else if (/\d/.test(ch)) {
      converted += ch;
    } else {
      return null;
    }
  }
  return converted ? parseInt(converted, 10) : null;
}

export function parseChapterOrdinalNumber(input: string): number | null {
  const norm = (input || '').normalize('NFC').trim();
  if (!norm) return null;

  // 1. Check direct Bengali ordinal words: "নবম অধ্যায়" or "নবম"
  for (const [word, val] of Object.entries(BN_WORD_TO_ORDINAL)) {
    if (norm.includes(word)) return val;
  }

  // 2. Check Roman numerals: "Chapter IX", "Chapter 9", "ch-09"
  const romanMatch = norm.match(/(?:chapter|ch\.?|অধ্যায়|অধ্যায়)\s*([ivxlcdm]+)/i);
  if (romanMatch) {
    const r = romanMatch[1].toLowerCase();
    if (r in ROMAN_TO_INT) return ROMAN_TO_INT[r];
  }

  // 3. Check digit based: "Chapter 10", "অধ্যায় ১০", "১০ম অধ্যায়", "10"
  const digitMatch = norm.match(/([০-৯\d]+)/);
  if (digitMatch) {
    const val = parseBanglaOrAsciiInt(digitMatch[1]);
    if (val !== null && val >= 1 && val <= 30) return val;
  }

  return null;
}

/**
 * Generates a clean, Unicode-safe, lowercase ASCII slug for a chapter.
 * Never emits mangled strings of hyphens like "ch------------".
 */
export function generateCanonicalChapterSlug(input: string): string {
  const ordinal = parseChapterOrdinalNumber(input);
  if (ordinal !== null && ordinal in INT_TO_ROMAN) {
    return `ch-chapter-${INT_TO_ROMAN[ordinal]}`;
  }

  // Fallback: strip accents/non-latin, replace with clean ascii
  const cleaned = (input || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (cleaned.length >= 2) {
    return `ch-${cleaned}`.slice(0, 64);
  }
  return 'ch-chapter-misc';
}

/**
 * Resolves standard bilingual chapter metadata for a section or chapter label.
 */
export function resolveCanonicalChapterMetadata(params: {
  chapterInput?: string;
  sectionNumber?: string | number;
}): {
  canonicalFound: boolean;
  chapterNumber: string;
  chapterNumberBn: string;
  slug: string;
  chapterTitle: string;
  chapterTitleEn: string;
  chapterTitleBn: string;
  chapterSummaryEn: string;
  chapterSummaryBn: string;
} {
  let ordinal = parseChapterOrdinalNumber(params.chapterInput || '');

  // If chapter label was unhelpful or missing, infer from statutory section number
  if (ordinal === null && params.sectionNumber !== undefined) {
    const secStr = String(params.sectionNumber);
    const secVal = parseBanglaOrAsciiInt(secStr.replace(/[^০-৯\d]/g, ''));
    if (secVal !== null) {
      const match = BANGLADESH_LABOUR_ACT_CHAPTERS.find(
        (c) =>
          c.sectionStart !== undefined &&
          c.sectionEnd !== undefined &&
          secVal >= c.sectionStart &&
          secVal <= c.sectionEnd
      );
      if (match) {
        ordinal = parseChapterOrdinalNumber(match.numberEn);
      }
    }
  }

  if (ordinal !== null) {
    const match = BANGLADESH_LABOUR_ACT_CHAPTERS.find(
      (c) => parseChapterOrdinalNumber(c.numberEn) === ordinal
    );
    if (match) {
      return {
        canonicalFound: true,
        chapterNumber: match.numberEn,
        chapterNumberBn: match.numberBn,
        slug: match.slug,
        chapterTitle: match.titleBn,
        chapterTitleEn: match.titleEn,
        chapterTitleBn: match.titleBn,
        chapterSummaryEn: `Bangladesh Labour Act, 2006 · ${match.titleEn}`,
        chapterSummaryBn: `বাংলাদেশ শ্রম আইন, ২০০৬ · ${match.titleBn}`,
      };
    }
  }

  // Fallback for custom or non-standard chapter
  const raw = (params.chapterInput || '').trim();
  const slug = generateCanonicalChapterSlug(raw);
  const title = raw || 'Miscellaneous';
  return {
    canonicalFound: false,
    chapterNumber: raw || 'Chapter Misc',
    chapterNumberBn: raw || 'বিবিধ অধ্যায়',
    slug,
    chapterTitle: title,
    chapterTitleEn: title,
    chapterTitleBn: title,
    chapterSummaryEn: title,
    chapterSummaryBn: title,
  };
}
