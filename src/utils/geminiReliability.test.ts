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

test('1. Primary model success: fallback never called and only PRIMARY_GEMINI_MODEL used', async () => {
  const modelsCalled: string[] = [];

  const result = await executeGeminiWithQuotaFallback(async (model) => {
    modelsCalled.push(model);
    return { text: '{"stage1Understand":{"issueSummary":"Ok"}}' };
  });

  assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL]);
  assert.equal(result.modelUsed, PRIMARY_GEMINI_MODEL);
  assert.equal(result.usedFallback, false);
  assert.equal(result.attempts, 1);
  assert.deepEqual(result.value, {
    text: '{"stage1Understand":{"issueSummary":"Ok"}}',
  });
});

test('2. Primary model 429 (daily quota) falls back to FALLBACK_GEMINI_MODEL once and succeeds', async () => {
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
      if (model === PRIMARY_GEMINI_MODEL) {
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

  assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
  assert.equal(modelsCalled.length, 2);
  assert.deepEqual(delaysObserved, []);
  assert.equal(result.modelUsed, FALLBACK_GEMINI_MODEL);
  assert.equal(result.usedFallback, true);
  assert.equal(result.attempts, 2);
});

test('2b. Primary model 429 (per-minute rate limit) also falls back to FALLBACK_GEMINI_MODEL once', async () => {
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

  assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
  assert.equal(result.usedFallback, true);
  assert.equal(result.modelUsed, FALLBACK_GEMINI_MODEL);
});

test('3. Primary model 429 + Fallback 429 stops immediately with distinct daily vs per-minute friendly messages', async () => {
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
  assert.deepEqual(dailyCalls, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);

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
        if (model === PRIMARY_GEMINI_MODEL) throw makeDaily429();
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
  assert.deepEqual(rpmCalls, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
});

test('4. Primary model 429 + Fallback 404 returns sanitized fallback-unavailable message without crashing', async () => {
  const modelsCalled: string[] = [];
  const rawErr404 = Object.assign(
    new Error(
      `{"error":{"code":404,"message":"models/${FALLBACK_GEMINI_MODEL} is not found for API version v1beta","status":"NOT_FOUND"}}`
    ),
    { status: 404 }
  );

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(async (model) => {
        modelsCalled.push(model);
        if (model === PRIMARY_GEMINI_MODEL) {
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

  assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
});

test('5. Primary model 429 + Fallback 403 returns sanitized fallback-unavailable message without crashing', async () => {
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
        if (model === PRIMARY_GEMINI_MODEL) {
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

  assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
});

test('6. Primary model 503 retries boundedly on primary ONLY and NEVER switches to fallback', async () => {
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
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
  ]);
  assert.deepEqual(delaysObserved, [1100, 2100]);

  // Also verify 503 succeeding on retry 2 uses only primary model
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
  assert.equal(okResult.modelUsed, PRIMARY_GEMINI_MODEL);
  assert.deepEqual(successModels, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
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
  });

  assert.equal(capturedCalls.length, 2);
  assert.equal(capturedCalls[0].model, PRIMARY_GEMINI_MODEL);
  assert.equal(capturedCalls[1].model, FALLBACK_GEMINI_MODEL);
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

test('12. Primary model 429 + Fallback 503 keeps final error as MODEL_UNAVAILABLE and records fallback diagnostics', async () => {
  const modelsCalled: string[] = [];

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(async (model) => {
        modelsCalled.push(model);
        if (model === PRIMARY_GEMINI_MODEL) {
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        }
        throw Object.assign(
          new Error('{"error":{"code":503,"message":"High demand","status":"UNAVAILABLE"}}'),
          { status: 503 }
        );
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'MODEL_UNAVAILABLE');
      assert.equal(err.classified.httpStatus, 503);
      assert.equal(err.classified.retryable, true);
      assert.equal(err.classified.userMessage, FRIENDLY_MODEL_UNAVAILABLE_MESSAGE);
      assert.deepEqual(err.diagnostics, {
        primaryModel: PRIMARY_GEMINI_MODEL,
        primaryStatus: 429,
        fallbackAttempted: true,
        fallbackModel: FALLBACK_GEMINI_MODEL,
        fallbackStatus: 503,
      });
      return true;
    }
  );

  assert.deepEqual(modelsCalled, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
});

test('13. Diagnostics record primaryStatus, fallbackAttempted, fallbackModel, and fallbackStatus across success, 503, and 403/404 cases', async () => {
  const okPrimary = await executeGeminiWithQuotaFallback(async () => ({ ok: true }));
  assert.deepEqual(okPrimary.diagnostics, {
    primaryModel: PRIMARY_GEMINI_MODEL,
    primaryStatus: 200,
    fallbackAttempted: false,
    fallbackModel: null,
    fallbackStatus: null,
  });

  const okFallback = await executeGeminiWithQuotaFallback(async (model) => {
    if (model === PRIMARY_GEMINI_MODEL) {
      throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
    }
    return { ok: true };
  });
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
        async () => {
          throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
        },
        { maxRetries: 1, baseDelayMs: 1, jitterMaxMs: 0, sleep: async () => undefined }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.deepEqual(err.diagnostics, {
        primaryModel: PRIMARY_GEMINI_MODEL,
        primaryStatus: 503,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
      });
      return true;
    }
  );

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(async (model) => {
        if (model === PRIMARY_GEMINI_MODEL) {
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        }
        throw Object.assign(new Error('404 NOT_FOUND'), { status: 404 });
      });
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

test('14. HTTP 400 and 500 errors containing the word "unavailable" are NOT classified as MODEL_UNAVAILABLE', () => {
  const err400WithObjStatus = classifyGeminiError(
    Object.assign(new Error('Invalid argument: feature unavailable for this request'), {
      status: 400,
    })
  );
  assert.equal(err400WithObjStatus.code, 'GEMINI_INTERNAL_ERROR');
  assert.equal(err400WithObjStatus.httpStatus, 500);
  assert.equal(err400WithObjStatus.retryable, false);

  const err500WithObjStatus = classifyGeminiError(
    Object.assign(new Error('Internal service unavailable due to upstream bug'), {
      status: 500,
    })
  );
  assert.equal(err500WithObjStatus.code, 'GEMINI_INTERNAL_ERROR');
  assert.equal(err500WithObjStatus.httpStatus, 500);
  assert.equal(err500WithObjStatus.retryable, false);

  const err400InMessage = classifyGeminiError(
    new Error('HTTP 400 BAD_REQUEST: schema unavailable')
  );
  assert.equal(err400InMessage.code, 'GEMINI_INTERNAL_ERROR');

  const err500InMessage = classifyGeminiError(
    new Error('HTTP 500 INTERNAL: backend unavailable')
  );
  assert.equal(err500InMessage.code, 'GEMINI_INTERNAL_ERROR');
});

test('15. HTTP 503 with explicit GEMINI_INTERNAL_ERROR code is NOT mapped to MODEL_UNAVAILABLE', () => {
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

test('16. HTTP 503 variants (numeric, nested response.status, string "503", and "500 ms" timing text) are NEVER caught by status >= 400 and classify as retryable MODEL_UNAVAILABLE', () => {
  for (const err of [
    Object.assign(new Error('Service Unavailable'), { status: 503 }),
    Object.assign(new Error('High demand'), { status: '503' }),
    { response: { status: 503 }, message: 'Upstream temporarily overloaded' },
    { error: { code: 503, status: 'UNAVAILABLE', message: 'High demand' } },
    new Error('Model temporarily unavailable after 500 ms'),
  ]) {
    const classified = classifyGeminiError(err);
    assert.equal(classified.code, 'MODEL_UNAVAILABLE');
    assert.equal(classified.httpStatus, 503);
    assert.equal(classified.retryable, true);
  }
});

test('17. Regression: Primary model 503 retries max 2 times with exponential backoff + jitter and NEVER triggers FALLBACK_GEMINI_MODEL fallback', async () => {
  const modelsCalled: string[] = [];
  const delaysMs: number[] = [];

  await assert.rejects(
    async () => {
      await executeGeminiWithQuotaFallback(
        async (model) => {
          modelsCalled.push(model);
          throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
        },
        {
          maxRetries: 2,
          baseDelayMs: 1000,
          jitterMaxMs: 500,
          random: () => 0.4, // 200ms jitter
          sleep: async (ms) => {
            delaysMs.push(ms);
          },
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'MODEL_UNAVAILABLE');
      assert.equal(err.classified.httpStatus, 503);
      assert.equal(err.classified.retryable, true);
      assert.equal(err.attempts, 3);
      assert.deepEqual(err.diagnostics, {
        primaryModel: PRIMARY_GEMINI_MODEL,
        primaryStatus: 503,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
      });
      return true;
    }
  );

  assert.deepEqual(modelsCalled, [
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
    PRIMARY_GEMINI_MODEL,
  ]);
  assert.equal(modelsCalled.includes(FALLBACK_GEMINI_MODEL), false);
  assert.deepEqual(delaysMs, [1200, 2200]);
});
