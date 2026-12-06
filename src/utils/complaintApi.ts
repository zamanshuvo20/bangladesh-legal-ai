import { auth } from '../services/firebase';
import { AssistantApiError } from './geminiReliability';
import {
  COMPLAINT_REQUEST_TIMEOUT_MS,
  getComplaintDisclaimer,
  type ComplaintLanguage,
  type SanitizedComplaintPayload,
} from './complaintGenerator';

export interface ComplaintGenerateResponse {
  letterText: string;
  outputLanguage: ComplaintLanguage;
  disclaimer: string;
  hasVerifiedStatutes: boolean;
  usedVerifiedSections: string[];
}

export function getFriendlyComplaintTimeoutMessage(
  language: ComplaintLanguage
): string {
  return language === 'bn'
    ? 'চিঠি তৈরি করতে ৫৫ সেকেন্ডের বেশি সময় লেগে যাওয়ায় অনুরোধটি থামানো হয়েছে। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
    : 'The request timed out after 55 seconds. Your form details are preserved — please click Retry to try again.';
}

function sanitizeComplaintServerErrorText(rawMessage: string | undefined): string | undefined {
  if (!rawMessage) return undefined;
  const trimmed = rawMessage.trim();
  if (
    !trimmed ||
    trimmed.startsWith('{') ||
    trimmed.includes('"error"') ||
    trimmed.includes('RESOURCE_EXHAUSTED') ||
    trimmed.includes('AIza') ||
    trimmed.includes('quotaMetric')
  ) {
    return undefined;
  }
  return trimmed;
}

export function buildComplaintApiErrorFromResponse(
  status: number,
  body: unknown,
  uiLanguage: ComplaintLanguage
): AssistantApiError {
  const isBn = uiLanguage === 'bn';
  const record =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const rawCode =
    typeof record.errorCode === 'string' ? record.errorCode : undefined;
  const rawMessage = sanitizeComplaintServerErrorText(
    typeof record.error === 'string' ? record.error : undefined
  );

  if (status === 400 || rawCode === 'INVALID_INPUT') {
    return new AssistantApiError({
      status: 400,
      errorCode: 'GEMINI_INTERNAL_ERROR',
      retryable: false,
      message:
        rawMessage ||
        (isBn
          ? 'অনুগ্রহ করে ফর্মের সব প্রয়োজনীয় তথ্য সঠিকভাবে পূরণ করুন।'
          : 'Please check all required complaint form fields and try again.'),
    });
  }

  if (rawCode === 'CONCURRENT_REQUEST') {
    return new AssistantApiError({
      status: 429,
      errorCode: 'CONCURRENT_REQUEST',
      retryable: false,
      message: isBn
        ? 'আপনার আগের অভিযোগপত্রটি এখনো তৈরি হচ্ছে। অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন।'
        : 'Your previous complaint letter request is still being generated. Please wait a moment before submitting again.',
    });
  }

  if (rawCode === 'FALLBACK_UNAVAILABLE') {
    return new AssistantApiError({
      status: 503,
      errorCode: 'FALLBACK_UNAVAILABLE',
      retryable: false,
      message: isBn
        ? 'অভিযোগপত্র তৈরির সেবাটি দৈনিক সীমায় পৌঁছেছে এবং বিকল্প সেবাও বর্তমানে পাওয়া যাচ্ছে না। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে পরে আবার চেষ্টা করুন।'
        : 'The complaint letter service has reached its daily limit and the backup generator is currently unavailable. Your form details are preserved — please try again later.',
    });
  }

  if (rawCode === 'RATE_LIMIT_EXCEEDED') {
    return new AssistantApiError({
      status: 429,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      retryable: true,
      message: isBn
        ? 'সাময়িক অনুরোধ সীমার কারণে অভিযোগপত্র তৈরির সেবাটি ব্যস্ত রয়েছে। আপনার তথ্য সুরক্ষিত আছে — কিছুক্ষণ পর পুনরায় চেষ্টা করুন।'
        : 'The complaint letter service is temporarily busy due to request limits. Your form details are preserved — please wait a moment and click Retry.',
    });
  }

  if (status === 429 || rawCode === 'DAILY_QUOTA_EXHAUSTED') {
    return new AssistantApiError({
      status: 429,
      errorCode: 'DAILY_QUOTA_EXHAUSTED',
      retryable: false,
      message: isBn
        ? 'অভিযোগপত্র তৈরির সেবাটি আজকের দৈনিক সীমায় পৌঁছেছে। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে পরে আবার চেষ্টা করুন।'
        : 'The complaint letter generator has reached its daily limit. Your form details are preserved — please try again later.',
    });
  }

  if (status === 503 || rawCode === 'MODEL_UNAVAILABLE') {
    return new AssistantApiError({
      status: 503,
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: true,
      message: isBn
        ? 'অভিযোগপত্র তৈরির সেবায় সাময়িকভাবে অতিরিক্ত চাপ রয়েছে। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
        : 'The complaint letter service is temporarily experiencing high demand. Your form details are preserved — please click Retry in a few moments.',
    });
  }

  return new AssistantApiError({
    status,
    errorCode: 'GEMINI_INTERNAL_ERROR',
    retryable: true,
    message:
      rawMessage && !/AI guidance|Your question has been preserved/i.test(rawMessage)
        ? rawMessage
        : isBn
        ? 'এই মুহূর্তে অভিযোগপত্র তৈরি করা সম্ভব হয়নি। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
        : 'Unable to generate the complaint letter right now. Your form details are preserved — please click Retry.',
  });
}

export async function generateComplaintLetter(
  payload: SanitizedComplaintPayload,
  uiLanguage: ComplaintLanguage
): Promise<ComplaintGenerateResponse> {
  const controller = new AbortController();
  let didTimeout = false;

  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, COMPLAINT_REQUEST_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    const currentUser = auth.currentUser;
    if (currentUser) {
      try {
        const idToken = await currentUser.getIdToken();
        if (idToken) {
          headers.Authorization = `Bearer ${idToken}`;
        }
      } catch {
        // Proceed without token when unavailable
      }
    }

    const response = await fetch('/api/complaint/generate', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.toLowerCase().includes('application/json');

    if (!isJson) {
      const rawBodyText = await response.text().catch(() => '');
      const preview = rawBodyText.replace(/\s+/g, ' ').trim().slice(0, 100);
      console.error(
        `[Complaint Service] Non-JSON response (status ${response.status}): ${preview}`
      );
      throw new AssistantApiError({
        status: response.status >= 400 ? response.status : 502,
        errorCode: 'GEMINI_INTERNAL_ERROR',
        retryable: true,
        message:
          uiLanguage === 'bn'
            ? 'সার্ভার থেকে অপ্রত্যাশিত উত্তর পাওয়া গেছে। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে আবার চেষ্টা করুন।'
            : 'The complaint service returned an unexpected response. Your form details are preserved — please click Retry.',
      });
    }

    let data: unknown = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok) {
      if (response.status === 504) {
        throw new AssistantApiError({
          status: 504,
          errorCode: 'MODEL_UNAVAILABLE',
          retryable: true,
          message: getFriendlyComplaintTimeoutMessage(uiLanguage),
        });
      }
      throw buildComplaintApiErrorFromResponse(response.status, data, uiLanguage);
    }

    const record =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const letterText =
      typeof record.letterText === 'string' && record.letterText.trim()
        ? record.letterText.trim()
        : typeof record.letter === 'string' && record.letter.trim()
        ? record.letter.trim()
        : '';

    if (!letterText) {
      throw new AssistantApiError({
        status: 500,
        errorCode: 'GEMINI_INTERNAL_ERROR',
        retryable: true,
        message:
          uiLanguage === 'bn'
            ? 'সার্ভার থেকে সম্পূর্ণ চিঠি পাওয়া যায়নি। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে আবার চেষ্টা করুন।'
            : 'The server returned an empty letter draft. Your form details are preserved — please click Retry.',
      });
    }

    return {
      letterText,
      outputLanguage:
        (record.outputLanguage as ComplaintLanguage) || payload.outputLanguage,
      disclaimer:
        typeof record.disclaimer === 'string'
          ? record.disclaimer
          : getComplaintDisclaimer(payload.outputLanguage),
      hasVerifiedStatutes: Boolean(record.hasVerifiedStatutes),
      usedVerifiedSections: Array.isArray(record.usedVerifiedSections)
        ? record.usedVerifiedSections.filter(
            (s): s is string => typeof s === 'string'
          )
        : [],
    };
  } catch (err) {
    if (err instanceof AssistantApiError) {
      throw err;
    }

    if (
      didTimeout ||
      (err instanceof Error && err.name === 'AbortError')
    ) {
      throw new AssistantApiError({
        status: 408,
        errorCode: 'MODEL_UNAVAILABLE',
        retryable: true,
        message: getFriendlyComplaintTimeoutMessage(uiLanguage),
      });
    }

    throw new AssistantApiError({
      status: 503,
      errorCode: 'MODEL_UNAVAILABLE',
      retryable: true,
      message:
        uiLanguage === 'bn'
          ? 'সার্ভারের সাথে সংযোগ করতে সমস্যা হয়েছে। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
          : 'Unable to reach the complaint generator service right now. Your details are preserved — please click Retry.',
    });
  } finally {
    clearTimeout(timer);
  }
}
