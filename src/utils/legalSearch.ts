import type {
  ActChapter,
  ActSection,
  AppPage,
  FaqItem,
  FaqLoadStatus,
  Language,
  LawyerReviewItem,
  UserRole,
} from '../types/legal';

export interface TextSegment {
  text: string;
  highlighted: boolean;
}

export interface ReviewStats {
  total: number;
  pending: number;
  validated: number;
  flagged: number;
}

export interface FaqViewState {
  activeFaqs: FaqItem[];
  isDemoMode: boolean;
  effectiveStatus: FaqLoadStatus | 'demo';
}

export function resolveFaqViewState(params: {
  status: FaqLoadStatus;
  firestoreFaqs: FaqItem[];
  demoFaqs: FaqItem[];
  demoModeEnabled: boolean;
}): FaqViewState {
  if (params.demoModeEnabled) {
    return {
      activeFaqs: params.demoFaqs,
      isDemoMode: true,
      effectiveStatus: 'demo',
    };
  }

  return {
    activeFaqs: params.status === 'firestore' ? params.firestoreFaqs : [],
    isDemoMode: false,
    effectiveStatus: params.status,
  };
}

export function getDefaultExpandedFaqId(faqs: FaqItem[]): string | null {
  return faqs.length > 0 ? faqs[0].id : null;
}

export function filterFaqs(
  faqs: FaqItem[],
  query: string,
  category: string,
  language: Language
): FaqItem[] {
  const normalizedQuery = query.trim().toLowerCase();

  return faqs.filter((item) => {
    const matchesCategory = category === 'All' || item.category === category;
    if (!matchesCategory) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      item.questionEn,
      item.questionBn,
      item.answerEn,
      item.answerBn,
      item.legalReference,
      item.category,
      language === 'bn' ? item.questionBn : item.questionEn,
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

export interface LabourActViewState {
  activeChapters: ActChapter[];
  usingAuthenticContent: boolean;
  publishedSectionCount: number;
}

export function resolveLabourActViewState(params: {
  firestoreChapters: ActChapter[];
  demoChapters: ActChapter[];
}): LabourActViewState {
  const authenticChapters: ActChapter[] = [];
  let publishedSectionCount = 0;

  for (const chapter of params.firestoreChapters) {
    const authenticSections = chapter.sections.filter(
      (sec) =>
        !sec.isDemo &&
        (sec.verificationStatus === 'Published' ||
          sec.status === 'published' ||
          sec.status === 'verified')
    );
    if (authenticSections.length > 0) {
      publishedSectionCount += authenticSections.length;
      authenticChapters.push({
        ...chapter,
        sections: authenticSections,
        isDemo: false,
      });
    }
  }

  if (authenticChapters.length > 0) {
    return {
      activeChapters: authenticChapters,
      usingAuthenticContent: true,
      publishedSectionCount,
    };
  }

  return {
    activeChapters: params.demoChapters,
    usingAuthenticContent: false,
    publishedSectionCount: 0,
  };
}

export interface SectionSearchHit {
  chapter: ActChapter;
  section: ActSection;
}

export function searchActSections(
  chapters: ActChapter[],
  query: string
): SectionSearchHit[] {
  const normalized = query.trim().toLowerCase();
  const results: SectionSearchHit[] = [];

  for (const chapter of chapters) {
    for (const section of chapter.sections) {
      if (!normalized) {
        results.push({ chapter, section });
        continue;
      }

      const searchable = [
        chapter.actName ?? '',
        chapter.chapterNumber,
        chapter.titleEn,
        chapter.titleBn,
        section.actName ?? '',
        section.chapterTitle ?? '',
        section.sectionNumber,
        section.sectionTitle ?? '',
        section.titleEn,
        section.titleBn,
        section.contentEnglish ?? '',
        section.contentBangla ?? '',
        section.bodyEn,
        section.bodyBn,
        ...section.keywords,
      ]
        .join(' ')
        .toLowerCase();

      if (searchable.includes(normalized)) {
        results.push({ chapter, section });
      }
    }
  }

  return results;
}

export function highlightTextSegments(text: string, query: string): TextSegment[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [{ text, highlighted: false }];
  }

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);

  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      highlighted: part.toLowerCase() === trimmed.toLowerCase(),
    }));
}

export function computeReviewStats(reviews: LawyerReviewItem[]): ReviewStats {
  return reviews.reduce<ReviewStats>(
    (acc, item) => {
      acc.total += 1;
      if (item.status === 'pending') acc.pending += 1;
      if (item.status === 'validated') acc.validated += 1;
      if (item.status === 'flagged') acc.flagged += 1;
      return acc;
    },
    { total: 0, pending: 0, validated: 0, flagged: 0 }
  );
}

export function canAccessPage(role: UserRole, page: AppPage): boolean {
  if (page === 'landing' || page === 'faq' || page === 'act') {
    return true;
  }
  if (page === 'assistant' || page === 'lawyer') {
    return role === 'legal_professional' || role === 'admin';
  }
  if (page === 'admin') {
    return role === 'admin';
  }
  return false;
}
