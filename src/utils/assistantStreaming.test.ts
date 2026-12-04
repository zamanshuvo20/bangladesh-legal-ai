import test from 'node:test';
import assert from 'node:assert/strict';
import { ThinkingLevel } from '@google/genai';
import {
  TtlCache,
  buildAssistantCacheKey,
  buildAssistantStreamingSystemPrompt,
  buildDefaultLazyGuidanceDetails,
  buildPartialStreamingResponse,
  detectExplicitEnglishRequest,
  executeAssistantStreamWithTimeoutAndFallback,
  getAssistantThinkingConfig,
  parseAssistantStreamText,
  resolveAssistantResponseLanguage,
} from './assistantStreaming';
import { FALLBACK_GEMINI_MODEL, PRIMARY_GEMINI_MODEL } from './geminiReliability';

test('parseAssistantStreamText parses streamed sections and handles partial chunks cleanly', () => {
  const partialRaw = `[[LANG]]: en
[[URGENT]]: false
[[URGENT_NOTICE]]:
[[STAGE1_SUMMARY]]
Your employer has not paid last month's wages.
[[CLARIFYING_QUESTIONS]]
- Do you have an appointment letter?
[[STAGE2_EXPLANATION]]
Under the Labour Act, wages must be paid`;

  const partialParsed = parseAssistantStreamText({
    rawText: partialRaw,
    fallbackLanguage: 'en',
    fromFirestore: true,
  });

  assert.equal(partialParsed.detectedLanguage, 'en');
  assert.equal(partialParsed.isUrgentSafety, false);
  assert.match(partialParsed.stage1Understand.issueSummary, /last month's wages/);
  assert.deepEqual(partialParsed.stage1Understand.clarifyingQuestions, [
    'Do you have an appointment letter?',
  ]);
  assert.match(partialParsed.stage2Analyze.plainExplanation ?? '', /wages must be paid/);

  const completeRaw = `${partialRaw} within seven working days.
[[STATUTORY_BASIS]]
- SECTION: Section 123 | QUOTE: The wages of every worker shall be paid before the expiry of the seventh working day. | NOTE: Sets the 7-day payment deadline.
[[STAGE3_ACTIONS]]
1. [immediate] Write to HR :: Send a dated written request for unpaid wages.
2. [next] Keep proof :: Save payslips and attendance messages.
3. [next] Contact DIFE :: Call 16357 if payment is not made.
[[END]]`;

  const fullParsed = parseAssistantStreamText({
    rawText: completeRaw,
    fallbackLanguage: 'en',
    fromFirestore: true,
  });

  assert.equal(fullParsed.stage2Analyze.statutoryBasis?.length, 1);
  assert.equal(fullParsed.stage2Analyze.statutoryBasis?.[0].sectionNumber, 'Section 123');
  assert.equal(fullParsed.stage3Act.initialActions.length, 3);
  assert.equal(fullParsed.stage3Act.initialActions[0].priority, 'immediate');
  assert.equal(fullParsed.stage3Act.initialActions[0].title, 'Write to HR');
});

test('buildPartialStreamingResponse strips unverified section numbers even mid-stream', () => {
  const partial = buildPartialStreamingResponse({
    rawText: `[[STAGE1_SUMMARY]]
Unpaid wages under Section 999.
[[STAGE2_EXPLANATION]]
Under Section 123 and ধারা ৪৫০, you have wage rights.`,
    uiLanguage: 'en',
    detectedInputScript: 'en',
    retrievedSources: [
      {
        sectionId: 'sec-123',
        actName: 'Bangladesh Labour Act, 2006',
        sectionNumber: 'Section 123',
        chapterLabel: 'Chapter X',
        title: 'Time of payment',
        textEn: 'The wages of every worker shall be paid before the expiry of the seventh working day.',
        textBn: '',
      },
    ],
    isUrgentSafetyQuery: false,
  });

  assert.equal(partial.stage1Understand.issueSummary.includes('Section 999'), false);
  assert.ok(partial.stage2Analyze.plainExplanation.includes('Section 123'));
  assert.equal(partial.stage2Analyze.plainExplanation.includes('ধারা ৪৫০'), false);

  const bnPartial = buildPartialStreamingResponse({
    rawText: `[[STAGE1_SUMMARY]]
শ্রমিক জানতে চেয়েছেন বকেয়া বেতন সম্পর্কে।
[[STAGE2_EXPLANATION]]
শ্রমিকের বেতন ১৬ সপ্তাহ আটকে রাখা সম্পূর্ণ বেআইনি।`,
    uiLanguage: 'bn',
    detectedInputScript: 'banglish',
    retrievedSources: [],
    isUrgentSafetyQuery: false,
  });

  assert.equal(bnPartial.stage1Understand.issueSummary.includes('শ্রমিক'), false);
  assert.ok(bnPartial.stage1Understand.issueSummary.includes('আপনি'));
  assert.equal(bnPartial.stage2Analyze.plainExplanation.includes('১৬ সপ্তাহ'), false);
  assert.equal(bnPartial.stage2Analyze.plainExplanation.includes('সম্পূর্ণ বেআইনি'), false);
  assert.equal(bnPartial.stage2Analyze.plainExplanation.includes('শ্রমিক'), false);
});

test('executeAssistantStreamWithTimeoutAndFallback falls back on 429 and on timeout', async () => {
  const calls429: string[] = [];
  let resetReason429 = '';

  const res429 = await executeAssistantStreamWithTimeoutAndFallback({
    timeoutMs: 200,
    createStream: async ({ model }) => {
      calls429.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
      }
      return (async function* () {
        yield { text: '[[STAGE1_SUMMARY]]\nFallback summary.' };
      })();
    },
    onChunk: () => undefined,
    onFallbackReset: (_f, _t, reason) => {
      resetReason429 = reason;
    },
  });

  assert.deepEqual(calls429, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
  assert.equal(res429.usedFallback, true);
  assert.equal(res429.fallbackReason, '429');
  assert.equal(resetReason429, '429');

  const callsTimeout: string[] = [];
  let resetReasonTimeout = '';
  const resTimeout = await executeAssistantStreamWithTimeoutAndFallback({
    timeoutMs: 60,
    createStream: async ({ model }) => {
      callsTimeout.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        return (async function* () {
          await new Promise((r) => setTimeout(r, 250));
          yield { text: 'Too late' };
        })();
      }
      return (async function* () {
        yield { text: '[[STAGE1_SUMMARY]]\nFast fallback!' };
      })();
    },
    onChunk: () => undefined,
    onFallbackReset: (_f, _t, reason) => {
      resetReasonTimeout = reason;
    },
  });

  assert.deepEqual(callsTimeout, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
  assert.equal(resTimeout.usedFallback, true);
  assert.equal(resTimeout.fallbackReason, 'timeout');
  assert.equal(resetReasonTimeout, 'timeout');
  assert.match(resTimeout.fullText, /Fast fallback/);
});

test('TtlCache, cache key normalization, lazy guidance defaults, and thinking config behave cleanly', () => {
  const cache = new TtlCache<string>(1000, 2);
  cache.set('a', 'one', 100);
  assert.equal(cache.get('a', 500), 'one');
  assert.equal(cache.get('a', 1200), undefined);

  const k1 = buildAssistantCacheKey({
    question: '  My salary   is unpaid  ',
    language: 'en',
  });
  const k2 = buildAssistantCacheKey({
    question: 'my salary is unpaid',
    language: 'en',
  });
  assert.equal(k1, k2);

  assert.equal(getAssistantThinkingConfig('gemini-4-hydrogen').thinkingLevel, ThinkingLevel.LOW);
  assert.equal(getAssistantThinkingConfig('gemini-3.5-flash-lite').thinkingLevel, ThinkingLevel.MINIMAL);

  const promptNoSources = buildAssistantStreamingSystemPrompt({
    detectedInputScript: 'en',
    uiLanguage: 'en',
    fromFirestore: false,
    isUrgentSafetyQuery: false,
    contextText: 'NONE',
  });
  assert.match(promptNoSources, /NEVER mention "Gazette", "database", or "pending verification"/);

  const details = buildDefaultLazyGuidanceDetails({
    language: 'en',
    issueSummary: 'Unpaid salary',
  });
  assert.ok(details.evidenceToPreserve.length >= 3);
  assert.ok(details.contactsAndAuthorities.some((c) => c.includes('16357')));
  assert.ok(details.contactsAndAuthorities.some((c) => c.includes('16430')));
  assert.ok(details.communicationDraft.length > 20);
});

test('Mandatory response language policy defaults English and Banglish inputs to Bengali unless English is explicitly requested', () => {
  // Default English input -> Bengali
  assert.equal(
    detectExplicitEnglishRequest(
      'My employer fired me today without any written notice or compensation after 2 years of service.'
    ),
    false
  );
  assert.equal(
    resolveAssistantResponseLanguage(
      'My employer fired me today without any written notice or compensation after 2 years of service.'
    ),
    'bn'
  );

  // Banglish input -> Bengali
  assert.equal(
    resolveAssistantResponseLanguage('Amar boss 3 mash beton dey na, ki korbo?'),
    'bn'
  );

  // Bengali input -> Bengali
  assert.equal(
    resolveAssistantResponseLanguage('মালিক আমাকে কোনো লিখিত নোটিশ ছাড়াই চাকরিচ্যুত করেছে।'),
    'bn'
  );

  // False-positive guard (mentioning English in workplace context, not requesting English response)
  assert.equal(
    resolveAssistantResponseLanguage(
      'I teach at an English medium school and employer gave me a warning letter in English without explanation.'
    ),
    'bn'
  );

  // Explicit English requests -> English
  assert.equal(
    resolveAssistantResponseLanguage(
      'My employer fired me today without any written notice or compensation after 2 years of service. Please answer in English.'
    ),
    'en'
  );
  assert.equal(resolveAssistantResponseLanguage('Reply in English'), 'en');
  assert.equal(resolveAssistantResponseLanguage('ইংরেজিতে উত্তর দিন'), 'en');
  assert.equal(resolveAssistantResponseLanguage('english e uttor din'), 'en');

  // System prompt enforces Bengali + verbatim quote preservation for English input by default
  const enInputBnPrompt = buildAssistantStreamingSystemPrompt({
    detectedInputScript: 'en',
    uiLanguage: 'en',
    responseLanguage: 'bn',
    fromFirestore: true,
    isUrgentSafetyQuery: false,
    contextText: 'Section 26: (1) The employment of a permanent worker...',
  });
  assert.match(enInputBnPrompt, /Mandatory response language: Bengali/);
  assert.match(enInputBnPrompt, /NEVER translate, paraphrase, or alter original statutory quotations/);

  // Banglish input requests simple everyday Bengali
  const banglishPrompt = buildAssistantStreamingSystemPrompt({
    detectedInputScript: 'banglish',
    uiLanguage: 'bn',
    responseLanguage: 'bn',
    fromFirestore: true,
    isUrgentSafetyQuery: false,
    contextText: 'Section 123',
  });
  assert.match(banglishPrompt, /সহজ ও সাধারণ বাংলা/);

  // Explicit English request overrides default Bengali
  const explicitEnPrompt = buildAssistantStreamingSystemPrompt({
    detectedInputScript: 'bn',
    uiLanguage: 'en',
    responseLanguage: 'en',
    fromFirestore: true,
    isUrgentSafetyQuery: false,
    contextText: 'Section 26',
  });
  assert.match(explicitEnPrompt, /EXPLICITLY requested an English response/);

  // Lazy guidance defaults follow target response language regardless of input script
  const bnForEnQuestion = buildDefaultLazyGuidanceDetails({
    language: 'bn',
    detectedInputScript: 'en',
    issueSummary: 'নোটিশ ছাড়া চাকরি অবসান',
  });
  assert.match(bnForEnQuestion.communicationDraft, /বরাবর/);

  const enForBnQuestion = buildDefaultLazyGuidanceDetails({
    language: 'en',
    detectedInputScript: 'bn',
    issueSummary: 'Termination without notice',
  });
  assert.match(enForBnQuestion.communicationDraft, /Subject:/);
});

