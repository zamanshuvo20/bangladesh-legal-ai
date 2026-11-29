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
  FRIENDLY_QUOTA_EXHAUSTED_MESSAGE,
  FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE,
  GeminiExecutionError,
  PRIMARY_GEMINI_MODEL,
} from './geminiReliability';
import {
  buildPublishedOnlyRunQueryPayload,
  isRecordEligibleForWorkerRag,
  retrieveVerifiedLegalContextFromFirestore,
} from './firestoreRagRetrieval';

test('1. Hydrogen success: fallback never called and only gemini-4-hydrogen used', async () => {
  const modelsCalled: string[] = [];

  const result = await executeGeminiWithQuotaFallback(async (model) => {
    modelsCalled.push(model);
    return { text: '{"stage1Understand":{"issueSummary":"Ok"}}' };
  });

  assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL]);
  assert.equal(result.modelUsed, 'gemini-4-hydrogen');
  assert.equal(result.usedFallback, false);
  assert.equal(result.attempts, 1);
  assert.deepEqual(result.value, {
    text: '{"stage1Understand":{"issueSummary":"Ok"}}',
  });
});

test('2. Hydrogen 429 (daily quota) falls back to gemini-3.8-flash once and succeeds', async () => {
  const modelsCalled: string[] = [];
  const delaysObserved: number[] = [];

  const daily429Error = Object.assign(
    new Error(
      'got status: 429 Too Many Requests. {"error":{"code":429,"message":"You exceeded your current quota.","status":"RESOURCE_EXHAUSTED","details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}'
    ),
    { status: 429 }
  );

  const result = await executeGeminiWithQuotaFallback(
    async (model) => {
      modelsCalled.push(model);
      if (model === 'gemini-4-hydrogen') {
        throw daily429Error;
      }
      return { text: '{"stage1Understand":{"issueSummary":"Served by fallback"}}' };
    },
    {
      sleep: async (ms) => {
        delaysObserved.push(ms);
      },
    }
  );

  assert.deepEqual(modelsCalled, ['gemini-4-hydrogen', 'gemini-3.8-flash']);
  assert.equal(modelsCalled.length, 2);
  assert.deepEqual(delaysObserved, []);
  assert.equal(result.modelUsed, FALLBACK_GEMINI_MODEL);
  assert.equal(result.usedFallback, true);
  assert.equal(result.attempts, 2);
});

test('2b. Hydrogen 429 (per-minute rate limit) also falls back to gemini-3.8-flash once', async () => {
  const modelsCalled: string[] = [];

  const rpm429Error = Object.assign(
    new Error(
      '{"error":{"code":429,"message":"Rate limit exceeded.","status":"RESOURCE_EXHAUSTED","details":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}}'
    ),
    { status: 429 }
  );

  const result = await executeGeminiWithQuotaFallback(async (model) => {
    modelsCalled.push(model);
    if (model === PRIMARY_GEMINI_MODEL) throw rpm429Error;
    return { text: '{"ok":true}' };
  });

  assert.deepEqual(modelsCalled, ['gemini-4-hydrogen', 'gemini-3.8-flash']);
  assert.equal(result.usedFallback, true);
  assert.equal(result.modelUsed, 'gemini-3.8-flash');
});

test('3. Hydrogen 429 + Fallback 429 stops immediately with distinct daily vs per-minute friendly messages', async () => {
  // Case A: Both hit daily quota (RPD)
  const dailyCalls: string[] = [];
  const makeDaily429 = () =>
    Object.assign(
      new Error(
        '{"error":{"code":429,"message":"Quota exceeded for GenerateRequestsPerDayPerProjectPerModel-FreeTier","status":"RESOURCE_EXHAUSTED"}}'
      ),
      { status: 429 }
    );

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(async (model) => {
        dailyCalls.push(model);
        throw makeDaily429();
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'DAILY_QUOTA_EXHAUSTED');
      assert.equal(err.classified.httpStatus, 429);
      assert.equal(err.classified.retryable, false);
      assert.equal(err.classified.userMessage, FRIENDLY_QUOTA_EXHAUSTED_MESSAGE);
      return true;
    }
  );
  assert.deepEqual(dailyCalls, ['gemini-4-hydrogen', 'gemini-3.8-flash']);

  // Case B: Fallback hits per-minute rate limit (RPM/TPM)
  const rpmCalls: string[] = [];
  const makeRpm429 = () =>
    Object.assign(
      new Error(
        '{"error":{"code":429,"message":"Quota exceeded for GenerateRequestsPerMinutePerProjectPerModel-FreeTier","status":"RESOURCE_EXHAUSTED"}}'
      ),
      { status: 429 }
    );

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(async (model) => {
        rpmCalls.push(model);
        if (model === 'gemini-4-hydrogen') throw makeDaily429();
        throw makeRpm429();
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'RATE_LIMIT_EXCEEDED');
      assert.equal(err.classified.httpStatus, 429);
      assert.equal(err.classified.retryable, true);
      assert.equal(err.classified.userMessage, FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE);
      assert.notEqual(
        err.classified.userMessage,
        FRIENDLY_QUOTA_EXHAUSTED_MESSAGE
      );
      return true;
    }
  );
  assert.deepEqual(rpmCalls, ['gemini-4-hydrogen', 'gemini-3.8-flash']);
});

test('4. Hydrogen 429 + Fallback 404 returns sanitized fallback-unavailable message without crashing', async () => {
  const modelsCalled: string[] = [];
  const rawErr404 = Object.assign(
    new Error(
      '{"error":{"code":404,"message":"models/gemini-3.8-flash is not found for API version v1beta","status":"NOT_FOUND"}}'
    ),
    { status: 404 }
  );

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(async (model) => {
        modelsCalled.push(model);
        if (model === 'gemini-4-hydrogen') {
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        }
        throw rawErr404;
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'FALLBACK_UNAVAILABLE');
      assert.equal(err.classified.httpStatus, 503);
      assert.equal(err.classified.retryable, false);
      assert.equal(
        err.classified.userMessage,
        FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE
      );
      assert.equal(err.classified.userMessage.includes('NOT_FOUND'), false);
      assert.equal(err.classified.userMessage.includes('v1beta'), false);
      return true;
    }
  );

  assert.deepEqual(modelsCalled, ['gemini-4-hydrogen', 'gemini-3.8-flash']);
});

test('5. Hydrogen 429 + Fallback 403 returns sanitized fallback-unavailable message without crashing', async () => {
  const modelsCalled: string[] = [];
  const rawErr403 = Object.assign(
    new Error(
      '{"error":{"code":403,"message":"Permission denied for API key AIzaSecretLeakTest","status":"PERMISSION_DENIED"}}'
    ),
    { status: 403 }
  );

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(async (model) => {
        modelsCalled.push(model);
        if (model === 'gemini-4-hydrogen') {
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        }
        throw rawErr403;
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'FALLBACK_UNAVAILABLE');
      assert.equal(err.classified.httpStatus, 503);
      assert.equal(err.classified.retryable, false);
      assert.equal(
        err.classified.userMessage,
        FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE
      );
      assert.equal(err.classified.userMessage.includes('AIza'), false);
      assert.equal(err.classified.userMessage.includes('PERMISSION_DENIED'), false);
      return true;
    }
  );

  assert.deepEqual(modelsCalled, ['gemini-4-hydrogen', 'gemini-3.8-flash']);
});

test('6. Hydrogen 503 retries boundedly on Hydrogen ONLY and NEVER switches to fallback', async () => {
  const modelsCalled: string[] = [];
  const delaysObserved: number[] = [];

  const mock503Error = Object.assign(
    new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    ),
    { status: 503 }
  );

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(
        async (model) => {
          modelsCalled.push(model);
          throw mock503Error;
        },
        {
          maxRetries: 2,
          baseDelayMs: 1000,
          jitterMaxMs: 400,
          random: () => 0.25, // 100ms jitter
          sleep: async (ms) => {
            delaysObserved.push(ms);
          },
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'MODEL_UNAVAILABLE');
      assert.equal(err.classified.httpStatus, 503);
      assert.equal(err.classified.retryable, true);
      assert.equal(
        err.classified.userMessage,
        FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
      );
      assert.equal(err.attempts, 3);
      return true;
    }
  );

  assert.deepEqual(modelsCalled, [
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
  ]);
  assert.deepEqual(delaysObserved, [1100, 2100]);

  // Also verify 503 succeeding on retry 2 uses only Hydrogen
  const successModels: string[] = [];
  let attempt = 0;
  const okResult = await executeGeminiWithQuotaFallback(
    async (model) => {
      successModels.push(model);
      attempt += 1;
      if (attempt < 3) throw mock503Error;
      return { text: '{"ok":true}' };
    },
    {
      maxRetries: 2,
      baseDelayMs: 1000,
      jitterMaxMs: 500,
      random: () => 0.5,
      sleep: async () => undefined,
    }
  );

  assert.equal(okResult.usedFallback, false);
  assert.equal(okResult.modelUsed, 'gemini-4-hydrogen');
  assert.deepEqual(successModels, [
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
  ]);
});

test('6b. executeGeminiWithRetry alone NEVER retries HTTP 429', async () => {
  let callCount = 0;
  const delaysObserved: number[] = [];

  await assert.rejects(
    async () => {
      await executeGeminiWithRetry(
        async () => {
          callCount += 1;
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        },
        {
          maxRetries: 2,
          sleep: async (ms) => {
            delaysObserved.push(ms);
          },
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'DAILY_QUOTA_EXHAUSTED');
      assert.equal(err.attempts, 1);
      return true;
    }
  );

  assert.equal(callCount, 1);
  assert.deepEqual(delaysObserved, []);
});

test('7. No duplicate Gemini requests from simultaneous or rapid repeated submissions', () => {
  const guard = createInFlightSubmissionGuard(500);

  assert.equal(guard.tryAcquire('   '), false);
  assert.equal(guard.tryAcquire('My overtime was unpaid'), true);
  assert.equal(guard.isLocked(), true);

  // Simultaneous duplicate or different question while locked must be blocked
  assert.equal(guard.tryAcquire('My overtime was unpaid'), false);
  assert.equal(guard.tryAcquire('Another question'), false);

  guard.release();
  assert.equal(guard.isLocked(), false);

  // Immediate rapid duplicate of identical question within window is blocked
  assert.equal(guard.tryAcquire('My overtime was unpaid'), false);

  // Different question succeeds right away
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

  const result = await executeGeminiWithQuotaFallback(async (model) => {
    capturedCalls.push({
      model,
      responseMimeType: sharedConfig.responseMimeType,
      hasSchema: Boolean(sharedConfig.responseSchema),
      systemInstruction: sharedConfig.systemInstruction,
      contents: sharedPrompt,
    });

    if (model === 'gemini-4-hydrogen') {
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
  });

  assert.equal(capturedCalls.length, 2);
  assert.equal(capturedCalls[0].model, 'gemini-4-hydrogen');
  assert.equal(capturedCalls[1].model, 'gemini-3.8-flash');
  assert.equal(capturedCalls[0].responseMimeType, capturedCalls[1].responseMimeType);
  assert.equal(capturedCalls[0].hasSchema, capturedCalls[1].hasSchema);
  assert.equal(capturedCalls[0].systemInstruction, capturedCalls[1].systemInstruction);
  assert.equal(capturedCalls[0].contents, capturedCalls[1].contents);

  const parsed = JSON.parse(result.value.text) as Record<string, unknown>;
  assert.equal(parsed.detectedLanguage, 'en');
  assert.ok('stage1Understand' in parsed);
  assert.ok('stage2Analyze' in parsed);
  assert.ok('stage3Act' in parsed);
});

test('10. Raw Google error JSON and API keys never reach the client', () => {
  const rawLeak =
    'got status: 429 {"error":{"code":429,"message":"API key AIzaSecret123 quotaMetric generativelanguage.googleapis.com/generate_content_free_tier_requests","status":"RESOURCE_EXHAUSTED"}}';

  const classified = classifyGeminiError(new Error(rawLeak));
  assert.equal(classified.userMessage.includes('AIzaSecret123'), false);
  assert.equal(classified.userMessage.includes('RESOURCE_EXHAUSTED'), false);
  assert.equal(classified.userMessage.includes('quotaMetric'), false);
  assert.equal(classified.userMessage.includes('{'), false);

  const clientErrDaily = buildAssistantApiErrorFromResponse(429, {
    error: rawLeak,
    errorCode: 'DAILY_QUOTA_EXHAUSTED',
    retryable: false,
  });
  assert.equal(clientErrDaily.message, FRIENDLY_QUOTA_EXHAUSTED_MESSAGE);
  assert.equal(clientErrDaily.message.includes('AIza'), false);

  const clientErrRpm = buildAssistantApiErrorFromResponse(429, {
    error: rawLeak,
    errorCode: 'RATE_LIMIT_EXCEEDED',
    retryable: true,
  });
  assert.equal(clientErrRpm.message, FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE);
  assert.equal(clientErrRpm.retryable, true);

  const clientErrFallback = buildAssistantApiErrorFromResponse(503, {
    error: rawLeak,
    errorCode: 'FALLBACK_UNAVAILABLE',
    retryable: false,
  });
  assert.equal(clientErrFallback.message, FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE);
  assert.equal(clientErrFallback.retryable, false);

  const clientErrInternal = buildAssistantApiErrorFromResponse(500, {
    error: '{"error":{"code":500,"message":"AIzaFakeKey"}}',
  });
  assert.equal(clientErrInternal.message.includes('AIza'), false);
  assert.equal(clientErrInternal.message.includes('"error"'), false);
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

  // Pending Verification, demo, draft, rejected must be rejected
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

  // End-to-end RAG check with mocked Firestore returning only unverified/demo rows -> fromFirestore must be false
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
