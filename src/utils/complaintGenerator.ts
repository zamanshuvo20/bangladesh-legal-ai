export type ComplaintLanguage = 'en' | 'bn';

export type ComplaintType =
  | 'unpaid_salary'
  | 'unpaid_overtime'
  | 'sudden_termination'
  | 'denied_leave'
  | 'workplace_harassment'
  | 'unsafe_workplace'
  | 'other';

export interface ComplaintTypeOption {
  value: ComplaintType;
  labelEn: string;
  labelBn: string;
  searchKeywords: string;
}

export const COMPLAINT_TYPES: readonly ComplaintTypeOption[] = [
  {
    value: 'unpaid_salary',
    labelEn: 'Unpaid Salary',
    labelBn: 'বকেয়া বেতন ও মজুরি',
    searchKeywords: 'unpaid salary wages payment seventh working day 123 মজুরি পরিশোধ',
  },
  {
    value: 'unpaid_overtime',
    labelEn: 'Unpaid Overtime',
    labelBn: 'বকেয়া ওভারটাইম ভাতা',
    searchKeywords: 'overtime extra hours twice basic wage 100 108 ওভারটাইম কর্মঘণ্টা',
  },
  {
    value: 'sudden_termination',
    labelEn: 'Sudden Termination',
    labelBn: 'হঠাৎ চাকরিচ্যুতি',
    searchKeywords: 'termination dismissal retrenchment notice compensation 20 22 26 চাকরি অবসান',
  },
  {
    value: 'denied_leave',
    labelEn: 'Denied Leave',
    labelBn: 'ছুটি নামঞ্জুর',
    searchKeywords: 'leave casual sick annual earned holiday 115 116 117 ছুটি নৈমিত্তিক',
  },
  {
    value: 'workplace_harassment',
    labelEn: 'Workplace Harassment',
    labelBn: 'কর্মক্ষেত্রে হয়রানি',
    searchKeywords: 'harassment dignity misconduct grievance discipline কর্মক্ষেত্রে হয়রানি অভিযোগ',
  },
  {
    value: 'unsafe_workplace',
    labelEn: 'Unsafe Workplace',
    labelBn: 'অনিরাপদ কর্মক্ষেত্র',
    searchKeywords: 'unsafe workplace safety health hazard ventilation fire exit 51 88 নিরাপত্তা স্বাস্থ্য',
  },
  {
    value: 'other',
    labelEn: 'Other',
    labelBn: 'অন্যান্য কর্মক্ষেত্র সংক্রান্ত অভিযোগ',
    searchKeywords: 'workplace complaint grievance appointment employment অধিকার অভিযোগ',
  },
] as const;

export const COMPLAINT_DISCLAIMER_EN =
  'This is an AI-generated draft for informational purposes only. It is not a substitute for professional legal advice. Please review the letter before submitting it.';

export const COMPLAINT_DISCLAIMER_BN =
  'এটি কেবল তথ্যগত সহায়তার জন্য এআই-তৈরিকৃত একটি খসড়া। এটি কোনো পেশাদার আইনি পরামর্শের বিকল্প নয়। জমা দেওয়ার আগে অনুগ্রহ করে চিঠিটি ভালোভাবে পর্যালোচনা করুন।';

export interface ComplaintFormInput {
  workplaceName: string;
  employeeName: string;
  designation: string;
  complaintType: ComplaintType | '';
  incidentDescription: string;
  outputLanguage: ComplaintLanguage;
}

export interface SanitizedComplaintPayload {
  workplaceName: string;
  employeeName: string;
  designation: string;
  complaintType: ComplaintType;
  incidentDescription: string;
  outputLanguage: ComplaintLanguage;
}

export type ComplaintFieldKey = keyof ComplaintFormInput;

export type ComplaintFormErrors = Partial<Record<ComplaintFieldKey, string>>;

export const COMPLAINT_FIELD_LIMITS = {
  workplaceNameMin: 2,
  workplaceNameMax: 160,
  employeeNameMin: 2,
  employeeNameMax: 120,
  designationMin: 2,
  designationMax: 120,
  incidentDescriptionMin: 20,
  incidentDescriptionMax: 4000,
} as const;

export const COMPLAINT_REQUEST_TIMEOUT_MS = 55_000;
export const COMPLAINT_PROGRESS_TEXT_DELAY_MS = 5_000;

export function isValidComplaintType(value: unknown): value is ComplaintType {
  return (
    typeof value === 'string' &&
    COMPLAINT_TYPES.some((option) => option.value === value)
  );
}

export function getComplaintTypeLabel(
  type: ComplaintType,
  language: ComplaintLanguage
): string {
  const match = COMPLAINT_TYPES.find((item) => item.value === type);
  if (!match) return type;
  return language === 'bn' ? match.labelBn : match.labelEn;
}

export function getComplaintDisclaimer(language: ComplaintLanguage): string {
  return language === 'bn' ? COMPLAINT_DISCLAIMER_BN : COMPLAINT_DISCLAIMER_EN;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\r\n/g, '\n').trim();
}

export function validateComplaintForm(
  input: ComplaintFormInput,
  uiLanguage: ComplaintLanguage
): {
  valid: boolean;
  errors: ComplaintFormErrors;
  sanitized?: SanitizedComplaintPayload;
} {
  const isBn = uiLanguage === 'bn';
  const errors: ComplaintFormErrors = {};

  const workplaceName = normalizeWhitespace(input.workplaceName ?? '');
  const employeeName = normalizeWhitespace(input.employeeName ?? '');
  const designation = normalizeWhitespace(input.designation ?? '');
  const incidentDescription = normalizeWhitespace(input.incidentDescription ?? '');

  if (!workplaceName) {
    errors.workplaceName = isBn
      ? 'অনুগ্রহ করে কর্মস্থল বা প্রতিষ্ঠানের নাম লিখুন।'
      : 'Please enter the workplace or organization name.';
  } else if (workplaceName.length < COMPLAINT_FIELD_LIMITS.workplaceNameMin) {
    errors.workplaceName = isBn
      ? 'কর্মস্থলের নাম কমপক্ষে ২ অক্ষরের হতে হবে।'
      : 'Workplace name must be at least 2 characters.';
  } else if (workplaceName.length > COMPLAINT_FIELD_LIMITS.workplaceNameMax) {
    errors.workplaceName = isBn
      ? `কর্মস্থলের নাম সর্বোচ্চ ${COMPLAINT_FIELD_LIMITS.workplaceNameMax} অক্ষরের মধ্যে হতে হবে।`
      : `Workplace name must be ${COMPLAINT_FIELD_LIMITS.workplaceNameMax} characters or fewer.`;
  }

  if (!employeeName) {
    errors.employeeName = isBn
      ? 'অনুগ্রহ করে কর্মচারীর পূর্ণ নাম লিখুন।'
      : 'Please enter the employee name.';
  } else if (employeeName.length < COMPLAINT_FIELD_LIMITS.employeeNameMin) {
    errors.employeeName = isBn
      ? 'কর্মচারীর নাম কমপক্ষে ২ অক্ষরের হতে হবে।'
      : 'Employee name must be at least 2 characters.';
  } else if (employeeName.length > COMPLAINT_FIELD_LIMITS.employeeNameMax) {
    errors.employeeName = isBn
      ? `কর্মচারীর নাম সর্বোচ্চ ${COMPLAINT_FIELD_LIMITS.employeeNameMax} অক্ষরের মধ্যে হতে হবে।`
      : `Employee name must be ${COMPLAINT_FIELD_LIMITS.employeeNameMax} characters or fewer.`;
  }

  if (!designation) {
    errors.designation = isBn
      ? 'অনুগ্রহ করে আপনার পদবি বা কাজের ধরন লিখুন।'
      : 'Please enter the employee designation or job role.';
  } else if (designation.length < COMPLAINT_FIELD_LIMITS.designationMin) {
    errors.designation = isBn
      ? 'পদবি কমপক্ষে ২ অক্ষরের হতে হবে।'
      : 'Designation must be at least 2 characters.';
  } else if (designation.length > COMPLAINT_FIELD_LIMITS.designationMax) {
    errors.designation = isBn
      ? `পদবি সর্বোচ্চ ${COMPLAINT_FIELD_LIMITS.designationMax} অক্ষরের মধ্যে হতে হবে।`
      : `Designation must be ${COMPLAINT_FIELD_LIMITS.designationMax} characters or fewer.`;
  }

  if (!isValidComplaintType(input.complaintType)) {
    errors.complaintType = isBn
      ? 'অনুগ্রহ করে অভিযোগের একটি ধরন নির্বাচন করুন।'
      : 'Please select a complaint type.';
  }

  if (!incidentDescription) {
    errors.incidentDescription = isBn
      ? 'অনুগ্রহ করে ঘটনার বিস্তারিত বিবরণ লিখুন।'
      : 'Please describe the workplace incident and relevant facts.';
  } else if (
    incidentDescription.length < COMPLAINT_FIELD_LIMITS.incidentDescriptionMin
  ) {
    errors.incidentDescription = isBn
      ? 'ঘটনার বিবরণ কমপক্ষে ২০ অক্ষরের হতে হবে যাতে সঠিক চিঠি তৈরি করা যায়।'
      : 'Please provide at least 20 characters describing what happened.';
  } else if (
    incidentDescription.length > COMPLAINT_FIELD_LIMITS.incidentDescriptionMax
  ) {
    errors.incidentDescription = isBn
      ? `ঘটনার বিবরণ সর্বোচ্চ ${COMPLAINT_FIELD_LIMITS.incidentDescriptionMax} অক্ষরের মধ্যে হতে হবে।`
      : `Incident description must be ${COMPLAINT_FIELD_LIMITS.incidentDescriptionMax} characters or fewer.`;
  }

  if (input.outputLanguage !== 'en' && input.outputLanguage !== 'bn') {
    errors.outputLanguage = isBn
      ? 'অনুগ্রহ করে চিঠির ভাষা নির্বাচন করুন।'
      : 'Please choose an output language.';
  }

  if (Object.keys(errors).length > 0 || !isValidComplaintType(input.complaintType)) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    sanitized: {
      workplaceName,
      employeeName,
      designation,
      complaintType: input.complaintType,
      incidentDescription,
      outputLanguage: input.outputLanguage,
    },
  };
}

function stripControlChars(value: string): string {
  // Preserve newline and tab characters; remove other ASCII control characters
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export function validateComplaintServerPayload(body: unknown):
  | { valid: true; data: SanitizedComplaintPayload }
  | { valid: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Invalid complaint request payload.' };
  }

  const raw = body as Record<string, unknown>;
  const outputLanguage: ComplaintLanguage =
    raw.outputLanguage === 'bn'
      ? 'bn'
      : raw.outputLanguage === 'en'
      ? 'en'
      : 'en';

  if (raw.outputLanguage !== 'en' && raw.outputLanguage !== 'bn') {
    return {
      valid: false,
      error: 'Output language must be either "en" or "bn".',
    };
  }

  const candidate: ComplaintFormInput = {
    workplaceName:
      typeof raw.workplaceName === 'string'
        ? stripControlChars(raw.workplaceName)
        : '',
    employeeName:
      typeof raw.employeeName === 'string'
        ? stripControlChars(raw.employeeName)
        : '',
    designation:
      typeof raw.designation === 'string'
        ? stripControlChars(raw.designation)
        : '',
    complaintType: isValidComplaintType(raw.complaintType)
      ? raw.complaintType
      : '',
    incidentDescription:
      typeof raw.incidentDescription === 'string'
        ? stripControlChars(raw.incidentDescription)
        : '',
    outputLanguage,
  };

  const result = validateComplaintForm(candidate, outputLanguage);
  if (!result.valid || !result.sanitized) {
    const firstError =
      Object.values(result.errors).find(Boolean) ||
      'Please provide all required complaint letter details.';
    return { valid: false, error: firstError };
  }

  return { valid: true, data: result.sanitized };
}

export function buildComplaintRagQuery(payload: SanitizedComplaintPayload): string {
  const option = COMPLAINT_TYPES.find((item) => item.value === payload.complaintType);
  const typeKeywords = option?.searchKeywords ?? payload.complaintType;
  return `${typeKeywords} ${payload.incidentDescription.slice(0, 600)}`.trim();
}

export function formatLetterDate(
  date: Date,
  language: ComplaintLanguage
): string {
  try {
    return new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Dhaka',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function buildComplaintGenerationPrompt(params: {
  payload: SanitizedComplaintPayload;
  verifiedStatuteContext: string;
  hasVerifiedStatutes: boolean;
  todayFormatted: string;
}): {
  systemInstruction: string;
  userPrompt: string;
} {
  const { payload, verifiedStatuteContext, hasVerifiedStatutes, todayFormatted } =
    params;
  const complaintLabel = getComplaintTypeLabel(
    payload.complaintType,
    payload.outputLanguage
  );
  const targetLanguageLabel =
    payload.outputLanguage === 'bn' ? 'Bangla (বাংলা Unicode)' : 'English';

  const legalGroundingRules = hasVerifiedStatutes
    ? `VERIFIED LEGAL GROUNDING RULES:
- Verified and published excerpts from the Bangladesh Labour Act, 2006 retrieved from the knowledge base are provided below.
- You may reference ONLY the exact section numbers and statutory rights explicitly supported by those verified excerpts, if relevant to the worker's complaint.
- NEVER invent, guess, or cite any section number that does not appear in the verified excerpts below.
- Clearly distinguish verified statutory provisions from general workplace recommendations or requested remedies.
- Do NOT declare as a legal certainty that a violation occurred; frame the complaint respectfully around the employee's stated facts and request review/redress.`
    : `VERIFIED LEGAL GROUNDING RULES:
- NO verified published Bangladesh Labour Act section excerpts were retrieved for this request.
- CRITICAL ANTI-HALLUCINATION RULE: Do NOT fabricate, guess, or cite ANY section numbers (for example, do not insert "Section 123", "Section 108", "Section 20", etc.) or quote unverified statutory text.
- Omit specific section numbers entirely rather than guessing. You may refer respectfully and generally to fair workplace standards and applicable provisions of the Bangladesh Labour Act, 2006 without inventing section numbers.
- Clearly distinguish general workplace expectations or recommendations from verified statutory claims, and do not assume every complaint automatically constitutes a legal violation.`;

  const systemInstruction = `You are a careful, worker-friendly legal drafting assistant for Bangladesh workplace complaints.
Your task is to draft a formal, respectful, non-aggressive complaint letter in ${targetLanguageLabel} based STRICTLY on the user's submitted details.

MANDATORY ACCURACY & FACT-PRESERVATION RULES:
1. NEVER invent incident dates, salary amounts, overtime hours, supervisor names, witness names, contract terms, or events that the user did not provide.
2. Preserve the user's original facts and meaning accurately. If a specific detail (such as recipient title or exact office address) was not provided, use a clean generic placeholder such as "Human Resources Department / Management" (or বাংলা equivalent) rather than fabricating fake names.
3. Keep the tone formal, polite, calm, and constructive—suitable for submission to an employer's HR department, management, or a workplace grievance committee.
4. Write the ENTIRE letter in ${targetLanguageLabel}.
5. ${legalGroundingRules}

REQUIRED 10-PART DOCUMENT STRUCTURE (in order, clearly formatted with clean line breaks):
1. Date (${todayFormatted})
2. Recipient (e.g., To, The Management / Human Resources Department, ${payload.workplaceName})
3. Subject (concise, formal subject line reflecting ${complaintLabel})
4. Formal opening (e.g., Dear Sir/Madam, or মহোদয়,)
5. Employee and workplace details (Employee Name, Designation, Workplace Name)
6. Clear description of the complaint and relevant facts (using only the submitted incident description)
7. Relevant Bangladesh Labour Act, 2006 context, where applicable (strictly following the Verified Legal Grounding Rules above, and clearly distinguishing statutory rights from general requests)
8. Requested remedy or corrective action (respectful, practical resolution requested)
9. Formal closing
10. Employee signature block (Signature line, Employee Name, Designation, Workplace Name, Date)

VERIFIED STATUTORY EXCERPTS:
${hasVerifiedStatutes ? verifiedStatuteContext : 'None retrieved — omit specific section numbers.'}`;

  const structuredSummary = {
    date: todayFormatted,
    outputLanguage: targetLanguageLabel,
    workplaceName: payload.workplaceName,
    employeeName: payload.employeeName,
    designation: payload.designation,
    complaintType: complaintLabel,
    incidentDescription: payload.incidentDescription,
  };

  const userPrompt = `Draft the formal complaint letter using ONLY the structured record below:\n${JSON.stringify(
    structuredSummary,
    null,
    2
  )}`;

  return { systemInstruction, userPrompt };
}

export interface ParsedComplaintGeminiOutput {
  ok: boolean;
  letterText: string;
  usedVerifiedSections: string[];
  reason: 'ok' | 'empty_output' | 'raw_text_fallback';
}

/**
 * Safely parses Gemini output for complaint letters:
 * 1. Strips any ```json or ``` markdown code fences.
 * 2. Parses JSON if valid and extracts letterText or letter.
 * 3. Tolerant fallback: if JSON parsing fails or does not yield an object,
 *    falls back to treating the raw model text directly as the letter so the
 *    feature never fails just because the model returned plain text.
 */
export function parseComplaintGeminiOutput(params: {
  rawText: string | undefined;
  hasVerifiedStatutes: boolean;
}): ParsedComplaintGeminiOutput {
  const trimmed = (params.rawText ?? '').trim();
  if (!trimmed) {
    return {
      ok: false,
      letterText: '',
      usedVerifiedSections: [],
      reason: 'empty_output',
    };
  }

  let cleaned = trimmed;
  const fenceMatch = trimmed.match(/^```(?:json|markdown)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const extracted =
        typeof record.letterText === 'string' && record.letterText.trim()
          ? record.letterText.trim()
          : typeof record.letter === 'string' && record.letter.trim()
          ? record.letter.trim()
          : '';

      if (extracted) {
        const usedVerifiedSections = params.hasVerifiedStatutes
          ? (Array.isArray(record.usedVerifiedSections)
              ? record.usedVerifiedSections
                  .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                  .map((s) => s.trim())
              : []
            ).slice(0, 8)
          : [];

        return {
          ok: true,
          letterText: extracted,
          usedVerifiedSections,
          reason: 'ok',
        };
      }
    }
  } catch {
    // Tolerant fallback: JSON.parse failed; treat cleaned text directly as the letter
  }

  if (cleaned.length > 0) {
    let usedVerifiedSections: string[] = [];
    if (params.hasVerifiedStatutes) {
      const sectionMatches = cleaned.match(/(?:Section|ধারা)\s*(\d+[A-Za-z]?|[০-৯]+[ক-হ]?)/gi);
      if (sectionMatches) {
        usedVerifiedSections = Array.from(new Set(sectionMatches.map((s) => s.trim()))).slice(0, 8);
      }
    }
    return {
      ok: true,
      letterText: cleaned,
      usedVerifiedSections,
      reason: 'raw_text_fallback',
    };
  }

  return {
    ok: false,
    letterText: '',
    usedVerifiedSections: [],
    reason: 'empty_output',
  };
}

// ============================================================================
// Pure TypeScript Office Open XML (.docx) & Binary PDF Generators
// Zero external dependencies; preserves full UTF-8 Bangla Unicode.
// ============================================================================

const textEncoder = new TextEncoder();

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

function buildStoreZip(entries: ZipEntryInput[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (STORE)
    lv.setUint16(10, 0, true); // File last mod time
    lv.setUint16(12, 0x5421, true); // File last mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true); // Compressed size
    lv.setUint32(22, data.length, true); // Uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // Compression method: 0 (STORE)
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal attributes
    cv.setUint32(38, 0, true); // External attributes
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);

  // End of Central Directory (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const archive = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  archive.set(eocd, cursor);
  return archive;
}

export function buildDocxBytes(params: {
  letterText: string;
  language: ComplaintLanguage;
}): Uint8Array {
  const normalized = params.letterText.replace(/\r\n/g, '\n').trim();
  const lines = normalized.split('\n');
  const disclaimer = getComplaintDisclaimer(params.language);

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const primaryFont =
    params.language === 'bn' ? 'Noto Sans Bengali' : 'Plus Jakarta Sans';

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="${primaryFont}" w:hAnsi="${primaryFont}" w:cs="Noto Sans Bengali"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
        <w:color w:val="0F172A"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="120" w:line="300" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
</w:styles>`;

  const paragraphsXml = lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return `<w:p><w:pPr><w:spacing w:after="100" w:line="260" w:lineRule="auto"/></w:pPr></w:p>`;
      }
      const isSubject =
        /^subject\s*:/i.test(trimmed) || /^বিষয়\s*[:ঃ]/.test(trimmed);
      const rPr = isSubject
        ? `<w:rPr><w:rFonts w:ascii="${primaryFont}" w:hAnsi="${primaryFont}" w:cs="Noto Sans Bengali"/><w:b/><w:bCs/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr>`
        : `<w:rPr><w:rFonts w:ascii="${primaryFont}" w:hAnsi="${primaryFont}" w:cs="Noto Sans Bengali"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>`;

      return `<w:p><w:r>${rPr}<w:t xml:space="preserve">${escapeXml(
        line
      )}</w:t></w:r></w:p>`;
    })
    .join('\n    ');

  const disclaimerParagraph = `<w:p>
      <w:pPr>
        <w:pBdr><w:top w:val="single" w:sz="4" w:space="8" w:color="CBD5E1"/></w:pBdr>
        <w:spacing w:before="240" w:after="60" w:line="260" w:lineRule="auto"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:rFonts w:ascii="${primaryFont}" w:hAnsi="${primaryFont}" w:cs="Noto Sans Bengali"/>
          <w:i/>
          <w:sz w:val="18"/>
          <w:szCs w:val="18"/>
          <w:color w:val="475569"/>
        </w:rPr>
        <w:t xml:space="preserve">${escapeXml(disclaimer)}</w:t>
      </w:r>
    </w:p>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml}
    ${disclaimerParagraph}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildStoreZip([
    { name: '[Content_Types].xml', data: textEncoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: textEncoder.encode(relsXml) },
    {
      name: 'word/_rels/document.xml.rels',
      data: textEncoder.encode(documentRelsXml),
    },
    { name: 'word/styles.xml', data: textEncoder.encode(stylesXml) },
    { name: 'word/document.xml', data: textEncoder.encode(documentXml) },
  ]);
}

export interface PdfImagePage {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

/**
 * Builds a valid PDF 1.4 document from pre-rendered A4 JPEG page images.
 * Rendering text via the browser's native HarfBuzz/Skia canvas engine guarantees
 * accurate Bangla Unicode conjuncts and vowel signs in exported PDFs.
 */
export function buildPdfFromImagePages(pages: PdfImagePage[]): Uint8Array {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('At least one page is required to build a PDF document.');
  }

  // A4 dimensions in PostScript points (72 DPI): 595.28 x 841.89
  const pageWidthPt = 595.28;
  const pageHeightPt = 841.89;

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // object 0 is unused
  let byteLength = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    byteLength += bytes.length;
  };
  const pushAscii = (str: string) => {
    pushBytes(textEncoder.encode(str));
  };

  pushAscii('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageCount = pages.length;
  // Object layout:
  // 1: Catalog
  // 2: Pages
  // For each page i (0..pageCount-1):
  //   3 + i*3 + 0: Page object
  //   3 + i*3 + 1: Image XObject (/Im0)
  //   3 + i*3 + 2: Content stream
  const pageObjectIds: number[] = [];
  for (let i = 0; i < pageCount; i += 1) {
    pageObjectIds.push(3 + i * 3);
  }

  // 1: Catalog
  offsets.push(byteLength);
  pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(byteLength);
  pushAscii(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] /Count ${pageCount} >>\nendobj\n`
  );

  for (let i = 0; i < pageCount; i += 1) {
    const page = pages[i];
    const pageObjId = 3 + i * 3;
    const imgObjId = pageObjId + 1;
    const contentObjId = pageObjId + 2;

    // Page object
    offsets.push(byteLength);
    pushAscii(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt.toFixed(
        2
      )} ${pageHeightPt.toFixed(
        2
      )}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    // Image XObject
    offsets.push(byteLength);
    pushAscii(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${Math.round(
        page.widthPx
      )} /Height ${Math.round(
        page.heightPx
      )} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${
        page.jpegBytes.length
      } >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushAscii('\nendstream\nendobj\n');

    // Content stream drawing full-page image
    const streamCmd = `q\n${pageWidthPt.toFixed(2)} 0 0 ${pageHeightPt.toFixed(
      2
    )} 0 0 cm\n/Im0 Do\nQ\n`;
    const streamBytes = textEncoder.encode(streamCmd);
    offsets.push(byteLength);
    pushAscii(
      `${contentObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`
    );
    pushBytes(streamBytes);
    pushAscii('\nendstream\nendobj\n');
  }

  const xrefOffset = byteLength;
  const totalObjects = offsets.length;
  pushAscii(`xref\n0 ${totalObjects}\n`);
  pushAscii('0000000000 65535 f \n');
  for (let id = 1; id < totalObjects; id += 1) {
    pushAscii(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushAscii(
    `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const output = new Uint8Array(byteLength);
  let pos = 0;
  for (const chunk of chunks) {
    output.set(chunk, pos);
    pos += chunk.length;
  }
  return output;
}
