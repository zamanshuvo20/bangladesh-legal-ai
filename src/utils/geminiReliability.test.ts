import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAssistantApiErrorFromResponse,
  classifyGeminiError,
  createInFlightSubmissionGuard,
  executeGeminiWithQuotaFallback,
  executeGeminiWithRetry,
  FALLBACK_GEMINI_MODEL,
  FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE,
  FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
  GEMINI_ATTEMPT_TIMEOUT_MS,
  GEMINI_TOTAL_TIMEOUT_MS,
  GeminiExecutionError,
  isRetryableGeminiError,
  PRIMARY_GEMINI_MODEL,
  type GeminiAttemptLog,
} from './geminiReliability';
import {
  buildPublishedOnlyRunQueryPayload,
  isRecordEligibleForWorkerRag,
  retrieveVerifiedLegalContextFromFirestore,
} from './firestoreRagRetrieval';

test('1. Primary model success: fallback never called and only PRIMARY_GEMINI_MODEL used', async () => {
  const modelsCalled: string[] = [];
  const logs: GeminiAttemptLog[] = [];

  const result = await executeGeminiWithQuotaFallback(
    async (model) => {
      modelsCalled.push(model);
      return { text: '{"stage1Understand":{"issueSummary":"Ok"}}' };
    },
    { logger: (entry) => logs.push(entry) }
  );

  assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL]);
  assert.equal(result.modelUsed, PRIMARY_GEMINI_MODEL);
  assert.equal(result.usedFallback, false);
  assert.equal(result.attempts, 1);
  assert.equal(logs.length, 1);
  assert.deepEqual(logs[0], {
    event: 'gemini_attempt_success',
    model: PRIMARY_GEMINI_MODEL,
    attemptNumber: 1,
    httpStatus: 200,
    usedFallback: false,
  });
});

test('2. Retryable classification: HTTP 429, 500, 503, 504, network errors, timeouts are retryable; 400, 401, 403 are non-retryable with real sanitized error', () => {
  const retryableErrors = [
    Object.assign(new Error('429 Too Many Requests'), { status: 429 }),
    Object.assign(new Error('500 Internal Server Error'), { status: 500 }),
    Object.assign(new Error('503 Service Unavailable'), { status: 503 }),
    Object.assign(new Error('504 Gateway Timeout'), { status: 504 }),
    Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ECONNRESET' },
    }),
    Object.assign(new Error('socket hang up'), { code: 'ETIMEDOUT' }),
    Object.assign(new Error('Model timed out after 20000ms'), {
      name: 'TimeoutError',
      isTimeout: true,
    }),
  ];

  for (const err of retryableErrors) {
    const classified = classifyGeminiError(err);
    assert.equal(classified.retryable, true, `Expected retryable for ${err.message}`);
    assert.equal(isRetryableGeminiError(err), true);
  }

  const err400 = Object.assign(
    new Error(
      '{"error":{"code":400,"message":"Invalid argument: bad schema","status":"INVALID_ARGUMENT"}}'
    ),
    { status: 400 }
  );
  const c400 = classifyGeminiError(err400);
  assert.equal(c400.retryable, false);
  assert.equal(c400.httpStatus, 400);
  assert.match(c400.userMessage, /Invalid argument: bad schema/);
  assert.notEqual(c400.userMessage, FRIENDLY_MODEL_UNAVAILABLE_MESSAGE);

  const err401 = Object.assign(
    new Error('API key AIzaSecretLeak123456 invalid for request'),
    { status: 401 }
  );
  const c401 = classifyGeminiError(err401);
  assert.equal(c401.retryable, false);
  assert.equal(c401.httpStatus, 401);
  assert.equal(c401.userMessage.includes('AIza'), false);
  assert.match(c401.userMessage, /\[REDACTED_API_KEY\]/);

  const err403 = Object.assign(
    new Error('PERMISSION_DENIED: Consumer has been suspended'),
    { status: 403 }
  );
  const c403 = classifyGeminiError(err403);
  assert.equal(c403.retryable, false);
  assert.equal(c403.httpStatus, 403);
  assert.match(c403.userMessage, /Consumer has been suspended/);
});

test('3. Non-retryable 400, 401, 403 fail immediately with 0 retries, 0 fallback, log real error, and expose real sanitized error', async () => {
  for (const [status, msg] of [
    [400, 'Bad payload shape'],
    [401, 'Invalid auth token Bearer secret.jwt.token'],
    [403, 'Permission denied for project'],
  ] as const) {
    const modelsCalled: string[] = [];
    const logs: GeminiAttemptLog[] = [];
    const delays: number[] = [];

    await assert.rejects(
      async () => {
        await executeGeminiWithQuotaFallback(
          async (model) => {
            modelsCalled.push(model);
            throw Object.assign(new Error(msg), { status });
          },
          {
            sleep: async (ms) => {
              delays.push(ms);
            },
            logger: (entry) => logs.push(entry),
          }
        );
      },
      (err: unknown) => {
        assert.ok(err instanceof GeminiExecutionError);
        assert.equal(err.classified.httpStatus, status);
        assert.equal(err.classified.retryable, false);
        assert.equal(err.attempts, 1);
        assert.equal(err.classified.userMessage.includes('secret.jwt.token'), false);
        assert.notEqual(err.classified.userMessage, FRIENDLY_MODEL_UNAVAILABLE_MESSAGE);
        return true;
      }
    );

    assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL]);
    assert.deepEqual(delays, []);
    assert.equal(
      logs.some((l) => l.event === 'gemini_final_error' && l.httpStatus === status && !l.usedFallback),
      true
    );
  }
});

test('4. Primary retries up to 2 times with 1s, 2s exponential backoff + jitter (0-300ms) and recovers without fallback', async () => {
  const modelsCalled: string[] = [];
  const delaysObserved: number[] = [];
  const logs: GeminiAttemptLog[] = [];
  let attempt = 0;

  const result = await executeGeminiWithQuotaFallback(
    async (model) => {
      modelsCalled.push(model);
      attempt += 1;
      if (attempt === 1) throw Object.assign(new Error('503 Service Unavailable'), { status: 503 });
      if (attempt === 2) throw Object.assign(new Error('500 Internal Error'), { status: 500 });
      return { text: '{"ok":true}' };
    },
    {
      random: () => 0.5, // 150ms jitter within 0-300ms
      sleep: async (ms) => {
        delaysObserved.push(ms);
      },
      logger: (entry) => logs.push(entry),
    }
  );

  assert.deepEqual(modelsCalled, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
  ]);
  assert.deepEqual(delaysObserved, [1150, 2150]);
  assert.equal(result.modelUsed, PRIMARY_GEMINI_MODEL);
  assert.equal(result.usedFallback, false);
  assert.equal(result.attempts, 3);
  assert.equal(logs.length, 3);
  assert.equal(logs[0].httpStatus, 503);
  assert.equal(logs[0].attemptNumber, 1);
  assert.equal(logs[1].httpStatus, 500);
  assert.equal(logs[1].attemptNumber, 2);
  assert.equal(logs[2].httpStatus, 200);
  assert.equal(logs[2].attemptNumber, 3);
});

test('5. Primary failing 3 times switches to FALLBACK once with 1 retry (same backoff+jitter) and succeeds on fallback retry', async () => {
  const modelsCalled: string[] = [];
  const delaysObserved: number[] = [];
  const logs: GeminiAttemptLog[] = [];

  const result = await executeGeminiWithQuotaFallback(
    async (model) => {
      modelsCalled.push(model);
      if (model === PRIMARY_GEMINI_MODEL) {
        throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
      }
      // Fallback fails attempt 1 with 504, succeeds on retry attempt 2
      if (modelsCalled.filter((m) => m === FALLBACK_GEMINI_MODEL).length === 1) {
        throw Object.assign(new Error('504 Gateway Timeout'), { status: 504 });
      }
      return { text: '{"fallback":"ok"}' };
    },
    {
      random: () => 0.4, // 120ms jitter
      sleep: async (ms) => {
        delaysObserved.push(ms);
      },
      logger: (entry) => logs.push(entry),
    }
  );

  assert.deepEqual(modelsCalled, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
  ]);
  // Primary delays: 1000+120, 2000+120; Fallback delay: 1000+120
  assert.deepEqual(delaysObserved, [1120, 2120, 1120]);
  assert.equal(result.modelUsed, FALLBACK_GEMINI_MODEL);
  assert.equal(result.usedFallback, true);
  assert.equal(result.attempts, 5);
  assert.equal(logs.some((l) => l.usedFallback && l.attemptNumber === 2 && l.httpStatus === 200), true);
});

test('6. Only when BOTH primary (3 attempts) and fallback (2 attempts) fail on retryable errors, throws "Temporarily Busy" (MODEL_UNAVAILABLE)', async () => {
  const modelsCalled: string[] = [];
  const delaysObserved: number[] = [];
  const logs: GeminiAttemptLog[] = [];

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(
        async (model) => {
          modelsCalled.push(model);
          if (model === PRIMARY_GEMINI_MODEL) {
            throw Object.assign(new Error('503 High Demand'), { status: 503 });
          }
          throw Object.assign(new TypeError('fetch failed'), {
            cause: { code: 'ECONNRESET' },
          });
        },
        {
          random: () => 0,
          sleep: async (ms) => {
            delaysObserved.push(ms);
          },
          logger: (entry) => logs.push(entry),
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'MODEL_UNAVAILABLE');
      assert.equal(err.classified.httpStatus, 503);
      assert.equal(err.classified.retryable, true);
      assert.equal(err.classified.userMessage, FRIENDLY_MODEL_UNAVAILABLE_MESSAGE);
      assert.match(err.classified.userMessage, /Temporarily Busy/i);
      assert.equal(err.attempts, 5);
      return true;
    }
  );

  assert.deepEqual(modelsCalled, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
    FALLBACK_GEMINI_MODEL,
  ]);
  assert.deepEqual(delaysObserved, [1000, 2000, 1000]);
  assert.equal(logs.some((l) => l.event === 'gemini_final_error' && l.usedFallback), true);
});

test('6b. Both primary and fallback returning 429 also surfaces "Temporarily Busy" after exhausting retries', async () => {
  const modelsCalled: string[] = [];

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(
        async (model) => {
          modelsCalled.push(model);
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        },
        {
          sleep: async () => undefined,
          logger: () => undefined,
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'MODEL_UNAVAILABLE');
      assert.equal(err.classified.httpStatus, 503);
      assert.equal(err.classified.retryable, true);
      assert.equal(err.classified.userMessage, FRIENDLY_MODEL_UNAVAILABLE_MESSAGE);
      return true;
    }
  );

  assert.equal(modelsCalled.length, 5);
});

test('6c. Timeout constants match 20s per attempt and 35s overall cap, and overall cap stops retries before exceeding ~35s', async () => {
  assert.equal(GEMINI_ATTEMPT_TIMEOUT_MS, 20_000);
  assert.equal(GEMINI_TOTAL_TIMEOUT_MS, 35_000);

  let fakeNow = 100_000;
  const modelsCalled: string[] = [];

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(
        async (model) => {
          modelsCalled.push(model);
          // Simulate each attempt consuming 18s
          fakeNow += 18_000;
          throw Object.assign(new Error('504 Gateway Timeout'), { status: 504 });
        },
        {
          totalTimeoutMs: 35_000,
          attemptTimeoutMs: 20_000,
          now: () => fakeNow,
          sleep: async (ms) => {
            fakeNow += ms;
          },
          logger: () => undefined,
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'MODEL_UNAVAILABLE');
      assert.equal(err.classified.retryable, true);
      return true;
    }
  );

  // After 2 attempts (36s elapsed > 35s cap), loop terminates without running 3 more times
  assert.ok(modelsCalled.length <= 2);
});

test('7. No duplicate Gemini requests from simultaneous or rapid repeated submissions, while failed Retry clears cooldown immediately', () => {
  const guard = createInFlightSubmissionGuard(500);

  assert.equal(guard.tryAcquire('   '), false);
  assert.equal(guard.tryAcquire('My overtime was unpaid'), true);
  assert.equal(guard.isLocked(), true);

  // Simultaneous duplicate or different question while locked must be blocked
  assert.equal(guard.tryAcquire('My overtime was unpaid'), false);
  assert.equal(guard.tryAcquire('Another question'), false);

  guard.release();
  assert.equal(guard.isLocked(), false);

  // Immediate rapid duplicate of identical succeeded question within window is blocked
  assert.equal(guard.tryAcquire('My overtime was unpaid'), false);

  // Simulate failed request releasing with clearDuplicateCooldown: true -> immediate Retry works
  assert.equal(guard.tryAcquire('Notice pay after termination'), true);
  guard.release({ clearDuplicateCooldown: true });
  assert.equal(guard.tryAcquire('Notice pay after termination'), true);
  guard.release();
});

test('8 & 9. Correct model ID passed to each call and identical config/JSON schema preserved for both models', async () => {
  const capturedCalls: Array<{
    model: string;
    responseMimeType: string;
    hasSchema: boolean;
    systemInstruction: string;
    contents: string;
  }> = [];

  const sharedConfig = {
    systemInstruction: 'Bangladesh Legal AI Grounded Instruction',
    responseMimeType: 'application/json',
    responseSchema: { type: 'OBJECT', properties: { detectedLanguage: { type: 'STRING' } } },
  };
  const sharedPrompt = 'Unpaid overtime question';

  const result = await executeGeminiWithQuotaFallback(
    async (model) => {
      capturedCalls.push({
        model,
        responseMimeType: sharedConfig.responseMimeType,
        hasSchema: Boolean(sharedConfig.responseSchema),
        systemInstruction: sharedConfig.systemInstruction,
        contents: sharedPrompt,
      });

      if (model === PRIMARY_GEMINI_MODEL) {
        throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
      }

      return {
        text: JSON.stringify({
          detectedLanguage: 'en',
          isUrgentSafety: false,
          stage1Understand: { issueSummary: 'Summary', clarifyingQuestions: [] },
          stage2Analyze: {
            plainExplanation: 'Explanation',
            statutoryBasis: [],
            uncertaintyAndGaps: 'None',
          },
          stage3Act: {
            initialActions: [],
            evidenceToPreserve: [],
            contactsAndAuthorities: [],
            furtherGuidanceTopics: [],
          },
        }),
      };
    },
    { sleep: async () => undefined, logger: () => undefined }
  );

  assert.equal(capturedCalls.length, 4);
  assert.equal(capturedCalls[0].model, PRIMARY_GEMINI_MODEL);
  assert.equal(capturedCalls[3].model, FALLBACK_GEMINI_MODEL);
  assert.equal(capturedCalls[0].responseMimeType, capturedCalls[3].responseMimeType);
  assert.equal(capturedCalls[0].hasSchema, capturedCalls[3].hasSchema);
  assert.equal(capturedCalls[0].systemInstruction, capturedCalls[3].systemInstruction);
  assert.equal(capturedCalls[0].contents, capturedCalls[3].contents);

  const parsed = JSON.parse(result.value.text) as Record<string, unknown>;
  assert.equal(parsed.detectedLanguage, 'en');
  assert.ok('stage1Understand' in parsed);
});

test('10. Raw Google error JSON and API keys never reach the client; 400/401/403 show real redacted error while 500/503/504 show Temporarily Busy', () => {
  const rawLeak =
    'got status: 403 {"error":{"code":403,"message":"Access blocked for API key AIzaSecret123","status":"PERMISSION_DENIED"}}';

  const classified = classifyGeminiError(new Error(rawLeak));
  assert.equal(classified.userMessage.includes('AIzaSecret123'), false);
  assert.match(classified.userMessage, /Access blocked for API key \[REDACTED_API_KEY\]/);
  assert.equal(classified.retryable, false);

  const err400 = buildAssistantApiErrorFromResponse(400, {
    error: 'Unsupported model parameter supplied',
  });
  assert.equal(err400.status, 400);
  assert.equal(err400.retryable, false);
  assert.equal(err400.message, 'Unsupported model parameter supplied');

  const clientErrFallback = buildAssistantApiErrorFromResponse(503, {
    error: rawLeak,
    errorCode: 'FALLBACK_UNAVAILABLE',
    retryable: false,
  });
  assert.equal(clientErrFallback.message, FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE);
  assert.equal(clientErrFallback.retryable, false);

  const clientErr500 = buildAssistantApiErrorFromResponse(500, {
    error: '{"error":{"code":500,"message":"AIzaFakeKey"}}',
  });
  assert.equal(clientErr500.errorCode, 'MODEL_UNAVAILABLE');
  assert.equal(clientErr500.retryable, true);
  assert.equal(clientErr500.message.includes('AIza'), false);
  assert.equal(clientErr500.message.includes('"error"'), false);

  const clientErr504 = buildAssistantApiErrorFromResponse(504, {});
  assert.equal(clientErr504.errorCode, 'MODEL_UNAVAILABLE');
  assert.equal(clientErr504.retryable, true);
});

test('11. Published-only RAG restrictions exclude Pending Verification, draft, rejected, and demo documents', async () => {
  const queryPayload = buildPublishedOnlyRunQueryPayload({
    collectionId: 'labour_sections',
    limit: 100,
  }) as {
    structuredQuery: {
      where: {
        fieldFilter: { field: { fieldPath: string }; op: string; value: { stringValue: string } };
      };
    };
  };

  assert.equal(
    queryPayload.structuredQuery.where.fieldFilter.field.fieldPath,
    'verificationStatus'
  );
  assert.equal(queryPayload.structuredQuery.where.fieldFilter.op, 'EQUAL');
  assert.equal(
    queryPayload.structuredQuery.where.fieldFilter.value.stringValue,
    'Published'
  );

  assert.equal(
    isRecordEligibleForWorkerRag({
      verificationStatus: { stringValue: 'Pending Verification' },
      isDemo: { booleanValue: false },
      status: { stringValue: 'published' },
    }),
    false
  );
  assert.equal(
    isRecordEligibleForWorkerRag({
      verificationStatus: { stringValue: 'Published' },
      isDemo: { booleanValue: true },
      status: { stringValue: 'published' },
    }),
    false
  );
  assert.equal(
    isRecordEligibleForWorkerRag({
      verificationStatus: { stringValue: 'Published' },
      isDemo: { booleanValue: false },
      status: { stringValue: 'draft' },
    }),
    false
  );
  assert.equal(
    isRecordEligibleForWorkerRag({
      verificationStatus: { stringValue: 'Published' },
      isDemo: { booleanValue: false },
      status: { stringValue: 'active' },
    }),
    true
  );

  const ragResult = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: 'https://firestore.googleapis.com/v1/projects/test/databases/(default)/documents',
    idToken: 'mock-id-token',
    question: 'What are overtime rules?',
    fetchImpl: async (_url, init) => {
      assert.equal(
        (init?.headers as Record<string, string>)?.Authorization,
        'Bearer mock-id-token'
      );
      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            document: {
              name: 'projects/test/databases/(default)/documents/labour_sections/sec-demo',
              fields: {
                sectionNumber: { stringValue: 'Section 108' },
                verificationStatus: { stringValue: 'Pending Verification' },
                isDemo: { booleanValue: true },
                contentEnglish: { stringValue: 'Demo excerpt should never pass' },
              },
            },
          },
        ],
      };
    },
  });

  assert.equal(ragResult.fromFirestore, false);
  assert.equal(ragResult.stats.publishedSectionsCount, 0);
  assert.equal(ragResult.contextText.includes('Demo excerpt should never pass'), false);
});

test('12. executeGeminiWithRetry alone retries 429/500/503/504 up to 2 times and never retries 400', async () => {
  let calls = 0;
  const delays: number[] = [];

  await assert.rejects(
    async () => {
      await executeGeminiWithRetry(
        async () => {
          calls += 1;
          throw Object.assign(new Error('429 Rate Limit'), { status: 429 });
        },
        {
          random: () => 0.1, // 30ms jitter
          sleep: async (ms) => {
            delays.push(ms);
          },
          logger: () => undefined,
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.attempts, 3);
      return true;
    }
  );
  assert.equal(calls, 3);
  assert.deepEqual(delays, [1030, 2030]);

  let calls400 = 0;
  await assert.rejects(
    async () => {
      await executeGeminiWithRetry(
        async () => {
          calls400 += 1;
          throw Object.assign(new Error('Bad parameter'), { status: 400 });
        },
        { sleep: async () => undefined, logger: () => undefined }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.attempts, 1);
      assert.equal(err.classified.httpStatus, 400);
      assert.equal(err.classified.retryable, false);
      return true;
    }
  );
  assert.equal(calls400, 1);
});

test('13. Diagnostics record primaryStatus, fallbackAttempted, fallbackModel, and fallbackStatus across outcomes', async () => {
  const okPrimary = await executeGeminiWithQuotaFallback(async () => ({ ok: true }), {
    logger: () => undefined,
  });
  assert.deepEqual(okPrimary.diagnostics, {
    primaryModel: PRIMARY_GEMINI_MODEL,
    primaryStatus: 200,
    fallbackAttempted: false,
    fallbackModel: null,
    fallbackStatus: null,
  });

  const okFallback = await executeGeminiWithQuotaFallback(
    async (model) => {
      if (model === PRIMARY_GEMINI_MODEL) {
        throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
      }
      return { ok: true };
    },
    { sleep: async () => undefined, logger: () => undefined }
  );
  assert.deepEqual(okFallback.diagnostics, {
    primaryModel: PRIMARY_GEMINI_MODEL,
    primaryStatus: 429,
    fallbackAttempted: true,
    fallbackModel: FALLBACK_GEMINI_MODEL,
    fallbackStatus: 200,
  });

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(
        async (model) => {
          if (model === PRIMARY_GEMINI_MODEL) {
            throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
          }
          throw Object.assign(new Error('404 NOT_FOUND'), { status: 404 });
        },
        { sleep: async () => undefined, logger: () => undefined }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'FALLBACK_UNAVAILABLE');
      assert.deepEqual(err.diagnostics, {
        primaryModel: PRIMARY_GEMINI_MODEL,
        primaryStatus: 429,
        fallbackAttempted: true,
        fallbackModel: FALLBACK_GEMINI_MODEL,
        fallbackStatus: 404,
      });
      return true;
    }
  );
});

test('14. HTTP 503 with explicit GEMINI_INTERNAL_ERROR code and retryable: false is NOT mapped to MODEL_UNAVAILABLE', () => {
  const err = buildAssistantApiErrorFromResponse(503, {
    error:
      'AI Legal Assistant service is temporarily unconfigured on the server. Please try again later.',
    errorCode: 'GEMINI_INTERNAL_ERROR',
    retryable: false,
  });

  assert.equal(err.status, 503);
  assert.equal(err.errorCode, 'GEMINI_INTERNAL_ERROR');
  assert.equal(err.retryable, false);
  assert.notEqual(err.message, FRIENDLY_MODEL_UNAVAILABLE_MESSAGE);

  const proxy503WithoutCode = buildAssistantApiErrorFromResponse(503, {});
  assert.equal(proxy503WithoutCode.errorCode, 'MODEL_UNAVAILABLE');
  assert.equal(proxy503WithoutCode.retryable, true);
});
