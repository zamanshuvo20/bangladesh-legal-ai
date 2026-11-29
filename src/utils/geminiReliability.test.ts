import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAssistantApiErrorFromResponse,
  classifyGeminiError,
  createInFlightSubmissionGuard,
  executeGeminiWithRetry,
  FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
  FRIENDLY_QUOTA_EXHAUSTED_MESSAGE,
  GeminiExecutionError,
} from './geminiReliability';

test('HTTP 429 RESOURCE_EXHAUSTED is detected and NEVER automatically retried', async () => {
  let callCount = 0;
  const delaysObserved: number[] = [];

  const mock429Error = Object.assign(
    new Error(
      '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","status":"RESOURCE_EXHAUSTED"}}'
    ),
    { status: 429 }
  );

  await assert.rejects(
    async () => {
      await executeGeminiWithRetry(
        async () => {
          callCount += 1;
          throw mock429Error;
        },
        {
          maxRetries: 2,
          baseDelayMs: 1000,
          jitterMaxMs: 500,
          sleep: async (ms) => {
            delaysObserved.push(ms);
          },
        }
      );
    },
    (err: unknown) => {
      assert.ok(err instanceof GeminiExecutionError);
      assert.equal(err.classified.code, 'DAILY_QUOTA_EXHAUSTED');
      assert.equal(err.classified.httpStatus, 429);
      assert.equal(err.classified.retryable, false);
      assert.equal(err.classified.userMessage, FRIENDLY_QUOTA_EXHAUSTED_MESSAGE);
      assert.equal(err.attempts, 1);
      return true;
    }
  );

  assert.equal(callCount, 1);
  assert.deepEqual(delaysObserved, []);
});

test('HTTP 503 UNAVAILABLE retries up to 2 times with exponential backoff and jitter on same model and succeeds', async () => {
  let callCount = 0;
  const delaysObserved: number[] = [];
  const usedModels: string[] = [];
  const configuredModel = 'gemini-4-hydrogen';

  const mock503Error = Object.assign(
    new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    ),
    { status: 503 }
  );

  const result = await executeGeminiWithRetry(
    async () => {
      callCount += 1;
      usedModels.push(configuredModel);
      if (callCount < 3) {
        throw mock503Error;
      }
      return { text: '{"ok":true}' };
    },
    {
      maxRetries: 2,
      baseDelayMs: 1000,
      jitterMaxMs: 500,
      random: () => 0.5, // deterministic 250ms jitter
      sleep: async (ms) => {
        delaysObserved.push(ms);
      },
    }
  );

  assert.equal(callCount, 3);
  assert.equal(result.attempts, 3);
  assert.deepEqual(delaysObserved, [1250, 2250]);
  assert.deepEqual(usedModels, [
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
    'gemini-4-hydrogen',
  ]);
  assert.deepEqual(result.value, { text: '{"ok":true}' });
});

test('HTTP 503 UNAVAILABLE stops after 2 retries (3 total attempts) and returns retryable error', async () => {
  let callCount = 0;
  const delaysObserved: number[] = [];

  await assert.rejects(
    async () => {
      await executeGeminiWithRetry(
        async () => {
          callCount += 1;
          throw new Error('503 UNAVAILABLE: high demand');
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
      assert.equal(err.classified.userMessage, FRIENDLY_MODEL_UNAVAILABLE_MESSAGE);
      assert.equal(err.attempts, 3);
      return true;
    }
  );

  assert.equal(callCount, 3);
  assert.deepEqual(delaysObserved, [1100, 2100]);
});

test('classifyGeminiError hides raw backend details and classifies 429 vs 503 accurately', () => {
  const c429 = classifyGeminiError(
    new Error('API key AIzaFakeKey quota exceeded 429 RESOURCE_EXHAUSTED')
  );
  assert.equal(c429.code, 'DAILY_QUOTA_EXHAUSTED');
  assert.equal(c429.userMessage.includes('AIzaFakeKey'), false);

  const c503 = classifyGeminiError(
    new Error('Upstream 503 UNAVAILABLE high demand')
  );
  assert.equal(c503.code, 'MODEL_UNAVAILABLE');
  assert.equal(c503.retryable, true);
});

test('buildAssistantApiErrorFromResponse parses mocked 429 and 503 API responses cleanly', () => {
  const err429 = buildAssistantApiErrorFromResponse(429, {
    error: FRIENDLY_QUOTA_EXHAUSTED_MESSAGE,
    errorCode: 'DAILY_QUOTA_EXHAUSTED',
    retryable: false,
  });
  assert.equal(err429.status, 429);
  assert.equal(err429.errorCode, 'DAILY_QUOTA_EXHAUSTED');
  assert.equal(err429.retryable, false);

  const err503 = buildAssistantApiErrorFromResponse(503, {
    error: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE,
    errorCode: 'MODEL_UNAVAILABLE',
    retryable: true,
  });
  assert.equal(err503.status, 503);
  assert.equal(err503.errorCode, 'MODEL_UNAVAILABLE');
  assert.equal(err503.retryable, true);
});

test('createInFlightSubmissionGuard blocks simultaneous and duplicate submissions', () => {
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
