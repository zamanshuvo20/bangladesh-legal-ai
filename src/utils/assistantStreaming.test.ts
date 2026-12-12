import test from 'node:test';
import assert from 'node:assert/strict';
import { ThinkingLevel } from '@google/genai';
import {
  ASSISTANT_FIRST_TOKEN_TIMEOUT_MS,
  ASSISTANT_IDLE_TIMEOUT_MS,
  ASSISTANT_STREAM_TIMEOUT_MS,
  ASSISTANT_TOTAL_TIMEOUT_MS,
  TtlCache,
  buildAssistantCacheKey,
  buildAssistantStreamingSystemPrompt,
  buildDefaultLazyGuidanceDetails,
  buildPartialStreamingResponse,
  detectExplicitEnglishRequest,
  executeAssistantStreamWithTimeoutAndFallback,
  extractNonThoughtAnswerDelta,
  getAssistantThinkingConfig,
  hasRealAnswerText,
  parseAssistantStreamText,
  resolveAssistantResponseLanguage,
} from './assistantStreaming';
import {
  FALLBACK_GEMINI_MODEL,
  FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
  GeminiExecutionError,
  PRIMARY_GEMINI_MODEL,
  type GeminiAttemptLog,
} from './geminiReliability';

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

test('executeAssistantStreamWithTimeoutAndFallback retries primary 2x then fallback 1x with backoff+jitter on 429/500/503/504/network/timeout', async () => {
  const calls429: string[] = [];
  const delays429: number[] = [];
  const logs429: GeminiAttemptLog[] = [];
  let resetReason429 = '';

  const res429 = await executeAssistantStreamWithTimeoutAndFallback({
    timeoutMs: 200,
    sleep: async (ms) => {
      delays429.push(ms);
    },
    random: () => 0.5, // 150ms jitter
    logger: (entry) => logs429.push(entry),
    createStream: async ({ model }) => {
      calls429.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
      }
      if (calls429.filter((m) => m === FALLBACK_GEMINI_MODEL).length === 1) {
        throw Object.assign(new Error('503 Service Unavailable'), { status: 503 });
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

  assert.deepEqual(calls429, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
  ]);
  assert.deepEqual(delays429, [1150, 2150, 1150]);
  assert.equal(res429.usedFallback, true);
  assert.equal(res429.attempts, 5);
  assert.equal(res429.fallbackReason, '429');
  assert.equal(resetReason429, '429');
  assert.equal(logs429.length, 5);

  const callsTimeout: string[] = [];
  let resetReasonTimeout = '';
  const resTimeout = await executeAssistantStreamWithTimeoutAndFallback({
    timeoutMs: 50,
    sleep: async () => undefined,
    logger: () => undefined,
    createStream: async ({ model }) => {
      callsTimeout.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        return (async function* () {
          await new Promise((r) => setTimeout(r, 200));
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

  assert.deepEqual(callsTimeout, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
  ]);
  assert.equal(resTimeout.usedFallback, true);
  assert.equal(resTimeout.fallbackReason, 'timeout');
  assert.equal(resetReasonTimeout, 'timeout');
  assert.match(resTimeout.fullText, /Fast fallback/);
});

test('(a) failure before first real answer text chunk (metadata-only/empty/not-written) buffers and retries primary then falls back', async () => {
  const calls: string[] = [];
  const emittedToClient: string[] = [];
  const logs: GeminiAttemptLog[] = [];
  const delays: number[] = [];

  const result = await executeAssistantStreamWithTimeoutAndFallback({
    random: () => 0,
    sleep: async (ms) => {
      delays.push(ms);
    },
    logger: (entry) => logs.push(entry),
    createStream: async ({ model }) => {
      calls.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        return (async function* () {
          // Empty and metadata-only headers must be buffered and MUST NOT set streamStarted=true
          yield { text: '' };
          yield { text: '[[LANG]]: en\n[[URGENT]]: false\n[[URGENT_NOTICE]]:\n[[STAGE1_SUMMARY]]\n' };
          throw Object.assign(new Error('504 Gateway Timeout'), { status: 504 });
        })();
      }
      return (async function* () {
        yield { text: '[[LANG]]: en\n[[URGENT]]: false\n[[STAGE1_SUMMARY]]\n' };
        yield { text: 'Wages must be paid within seven working days.' };
      })();
    },
    onChunk: (delta) => {
      emittedToClient.push(delta);
      return true;
    },
  });

  assert.deepEqual(calls, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
  ]);
  assert.deepEqual(delays, [1000, 2000]);
  assert.equal(result.usedFallback, true);
  assert.equal(result.streamStarted, true);
  assert.equal(typeof result.msToFirstToken, 'number');
  // Client only received chunks once real answer text arrived (flushed with buffered header)
  assert.equal(emittedToClient.length, 1);
  assert.match(emittedToClient[0], /Wages must be paid/);
  // All primary attempt error logs must show streamStarted: false and msToFirstToken: null
  const primaryErrors = logs.filter(
    (l) => l.event === 'gemini_attempt_error' && l.modelUsed === PRIMARY_GEMINI_MODEL
  );
  assert.equal(primaryErrors.length, 3);
  assert.ok(primaryErrors.every((l) => l.streamStarted === false && l.msToFirstToken === null));
});

test('(b) failure AFTER real text was sent emits reset event, retries once on fallback from scratch, and throws Busy error if fallback also fails', async () => {
  // Case 1: Primary emits real text then fails with 504 -> reset + fallback succeeds
  const callsRecover: string[] = [];
  const resetEvents: Array<{ from: string; to: string; reason: string }> = [];
  const clientChunks: string[] = [];
  const logsRecover: GeminiAttemptLog[] = [];

  const recovered = await executeAssistantStreamWithTimeoutAndFallback({
    sleep: async () => undefined,
    logger: (entry) => logsRecover.push(entry),
    createStream: async ({ model }) => {
      callsRecover.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        return (async function* () {
          yield { text: '[[STAGE1_SUMMARY]]\nPartial primary answer.' };
          throw Object.assign(new Error('504 Gateway Timeout'), { status: 504 });
        })();
      }
      return (async function* () {
        yield { text: '[[STAGE1_SUMMARY]]\nClean fallback answer from scratch.' };
      })();
    },
    onChunk: (delta) => {
      clientChunks.push(delta);
      return true;
    },
    onFallbackReset: (from, to, reason) => {
      clientChunks.length = 0; // simulate client clearing partial answer on { type: "reset" }
      resetEvents.push({ from, to, reason });
    },
  });

  // Never re-retries primary after real text was emitted; switches directly to fallback
  assert.deepEqual(callsRecover, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
  assert.equal(resetEvents.length, 1);
  assert.equal(resetEvents[0].from, PRIMARY_GEMINI_MODEL);
  assert.equal(resetEvents[0].to, FALLBACK_GEMINI_MODEL);
  assert.equal(recovered.usedFallback, true);
  assert.equal(recovered.streamStarted, true);
  assert.equal(clientChunks.join(''), '[[STAGE1_SUMMARY]]\nClean fallback answer from scratch.');
  assert.equal(
    logsRecover.some(
      (l) =>
        l.event === 'gemini_attempt_error' &&
        l.modelUsed === PRIMARY_GEMINI_MODEL &&
        l.streamStarted === true &&
        typeof l.msToFirstToken === 'number'
    ),
    true
  );

  // Case 2: Primary fails after real text AND fallback once-retry also fails -> throws Busy error
  const callsBothFail: string[] = [];
  const resetBothFail: string[] = [];
  const logsBothFail: GeminiAttemptLog[] = [];

  await assert.rejects(
    async () => {
      await executeAssistantStreamWithTimeoutAndFallback({
        sleep: async () => undefined,
        logger: (entry) => logsBothFail.push(entry),
        createStream: async ({ model }) => {
          callsBothFail.push(model);
          if (model === PRIMARY_GEMINI_MODEL) {
            return (async function* () {
              yield { text: '[[STAGE1_SUMMARY]]\nPartial primary text' };
              throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
            })();
          }
          throw Object.assign(new Error('503 Service Unavailable'), { status: 503 });
        },
        onChunk: () => true,
        onFallbackReset: (_from, _to, reason) => {
          resetBothFail.push(reason);
        },
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'MODEL_UNAVAILABLE');
      assert.equal(err.classified.retryable, true);
      assert.equal(err.classified.userMessage, FRIENDLY_MODEL_UNAVAILABLE_MESSAGE);
      assert.equal(err.attempts, 2);
      return true;
    }
  );
  // Retried ONCE on fallback (not twice)
  assert.deepEqual(callsBothFail, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
  assert.equal(resetBothFail.length, 1);
  assert.equal(
    logsBothFail.some(
      (l) =>
        l.event === 'gemini_final_error' &&
        l.modelUsed === FALLBACK_GEMINI_MODEL &&
        l.usedFallback === true &&
        l.httpStatus === 503
    ),
    true
  );

  // Case 3: Non-retryable 400/401/403 must NOT retry or switch models, and preserves real message
  const badRequestCalls: string[] = [];
  await assert.rejects(
    async () => {
      await executeAssistantStreamWithTimeoutAndFallback({
        sleep: async () => undefined,
        logger: () => undefined,
        createStream: async ({ model }) => {
          badRequestCalls.push(model);
          throw Object.assign(new Error('Invalid prompt argument'), { status: 400 });
        },
        onChunk: () => undefined,
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.httpStatus, 400);
      assert.equal(err.classified.retryable, false);
      assert.equal(err.classified.userMessage, 'Invalid prompt argument');
      assert.equal(err.attempts, 1);
      return true;
    }
  );
  assert.deepEqual(badRequestCalls, [PRIMARY_GEMINI_MODEL]);
});

test('(c) thinking-only chunk followed by 504 keeps streamStarted=false, retries primary, and falls back', async () => {
  const calls: string[] = [];
  const emitted: string[] = [];
  const logs: GeminiAttemptLog[] = [];

  assert.equal(
    extractNonThoughtAnswerDelta({
      candidates: [
        {
          content: {
            parts: [{ thought: true, text: 'Internal model reasoning...' }],
          },
        },
      ],
    }),
    ''
  );
  assert.equal(hasRealAnswerText('[[LANG]]: bn\n[[URGENT]]: false\n[[STAGE1_SUMMARY]]\n'), false);
  assert.equal(hasRealAnswerText('[[STAGE1_SUMMARY]]\nআপনার বকেয়া বেতন'), true);

  const result = await executeAssistantStreamWithTimeoutAndFallback({
    sleep: async () => undefined,
    logger: (entry) => logs.push(entry),
    createStream: async ({ model }) => {
      calls.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        return (async function* () {
          yield {
            candidates: [
              {
                content: {
                  parts: [{ thought: true, text: 'Thinking about Section 123...' }],
                },
              },
            ],
          };
          throw Object.assign(new Error('504 Gateway Timeout'), { status: 504 });
        })();
      }
      return (async function* () {
        yield {
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: 'Fallback reasoning...' },
                  { text: '[[STAGE1_SUMMARY]]\nFallback verified answer.' },
                ],
              },
            },
          ],
        };
      })();
    },
    onChunk: (delta) => {
      emitted.push(delta);
      return true;
    },
  });

  assert.deepEqual(calls, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
  ]);
  assert.equal(result.usedFallback, true);
  assert.equal(result.streamStarted, true);
  assert.equal(emitted.join('').includes('Internal model reasoning'), false);
  assert.equal(emitted.join('').includes('Fallback reasoning'), false);
  assert.match(emitted.join(''), /Fallback verified answer/);
  const primaryAttemptErrors = logs.filter(
    (l) => l.event === 'gemini_attempt_error' && l.modelUsed === PRIMARY_GEMINI_MODEL
  );
  assert.equal(primaryAttemptErrors.length, 3);
  assert.ok(primaryAttemptErrors.every((l) => l.streamStarted === false && l.msToFirstToken === null));
});

test('first-token timeout applies before first chunk while separate idle timeout governs post-first-token streaming without a total cap', async () => {
  // Healthy slow stream: 3 chunks spaced 35ms apart (> 60ms totalTimeoutMs, but < 60ms idleTimeoutMs) succeeds on primary!
  const callsSlowHealthy: string[] = [];
  const resSlowHealthy = await executeAssistantStreamWithTimeoutAndFallback({
    timeoutMs: 60,
    idleTimeoutMs: 60,
    totalTimeoutMs: 80,
    sleep: async () => undefined,
    logger: () => undefined,
    createStream: async ({ model }) => {
      callsSlowHealthy.push(model);
      return (async function* () {
        yield { text: '[[STAGE1_SUMMARY]]\nChunk 1. ' };
        await new Promise((r) => setTimeout(r, 35));
        yield { text: 'Chunk 2. ' };
        await new Promise((r) => setTimeout(r, 35));
        yield { text: 'Chunk 3.' };
      })();
    },
    onChunk: () => true,
  });
  assert.deepEqual(callsSlowHealthy, [PRIMARY_GEMINI_MODEL]);
  assert.equal(resSlowHealthy.usedFallback, false);
  assert.match(resSlowHealthy.fullText, /Chunk 3/);

  // Stalled post-first-token stream (> idleTimeoutMs between chunks) resets and falls back once
  const callsIdleTimeout: string[] = [];
  const logsIdle: GeminiAttemptLog[] = [];
  let didReset = false;
  const resIdleFallback = await executeAssistantStreamWithTimeoutAndFallback({
    timeoutMs: 120,
    idleTimeoutMs: 40,
    sleep: async () => undefined,
    logger: (entry) => logsIdle.push(entry),
    createStream: async ({ model }) => {
      callsIdleTimeout.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        return (async function* () {
          yield { text: '[[STAGE1_SUMMARY]]\nStarted...' };
          await new Promise((r) => setTimeout(r, 150));
          yield { text: 'Too late after idle' };
        })();
      }
      return (async function* () {
        yield { text: '[[STAGE1_SUMMARY]]\nRecovered on fallback!' };
      })();
    },
    onChunk: () => true,
    onFallbackReset: () => {
      didReset = true;
    },
  });

  assert.deepEqual(callsIdleTimeout, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
  assert.equal(didReset, true);
  assert.equal(resIdleFallback.usedFallback, true);
  assert.equal(
    logsIdle.some(
      (l) =>
        l.event === 'gemini_attempt_error' &&
        l.reason === 'stream_idle_timeout' &&
        l.streamStarted === true
    ),
    true
  );
});

test('TtlCache, cache key normalization, lazy guidance defaults, timeout constants, and thinking config behave cleanly', () => {
  assert.equal(ASSISTANT_STREAM_TIMEOUT_MS, 20_000);
  assert.equal(ASSISTANT_FIRST_TOKEN_TIMEOUT_MS, 20_000);
  assert.equal(ASSISTANT_IDLE_TIMEOUT_MS, 15_000);
  assert.equal(ASSISTANT_TOTAL_TIMEOUT_MS, 35_000);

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

  assert.equal(getAssistantThinkingConfig('gemini-3.7-flash').thinkingLevel, ThinkingLevel.LOW);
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

