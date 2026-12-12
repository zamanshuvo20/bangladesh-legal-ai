// server.ts
import crypto from "crypto";
import express from "express";
import dotenv from "dotenv";
import fs from "fs";
import multer from "multer";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { GoogleGenAI, ThinkingLevel as ThinkingLevel2, Type } from "@google/genai";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

// src/data/demoData.ts
var LEGAL_DISCLAIMER_EN = "Legal Disclaimer: Bangladesh Legal AI provides general legal information and practical guidance based on the Bangladesh Labour Act, 2006 to help workers and employees understand their rights. It is not formal legal advice or a substitute for a qualified advocate or official Bangladesh Gazette texts. For formal legal proceedings, consult a qualified lawyer, the Department of Inspection for Factories and Establishments (DIFE), or National Legal Aid Services (16430).";
var LEGAL_DISCLAIMER_BN = "\u0986\u0987\u09A8\u09BF \u09B8\u09A4\u09B0\u09CD\u0995\u09AC\u09BE\u09B0\u09CD\u09A4\u09BE: \u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u09B2\u09BF\u0997\u09CD\u09AF\u09BE\u09B2 \u098F\u0986\u0987 \u09B6\u09CD\u09B0\u09AE\u09BF\u0995 \u0993 \u0995\u09B0\u09CD\u09AE\u09C0\u09A6\u09C7\u09B0 \u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u09B6\u09CD\u09B0\u09AE \u0986\u0987\u09A8, \u09E8\u09E6\u09E6\u09EC \u09B8\u09AE\u09CD\u09AA\u09B0\u09CD\u0995\u09C7 \u09B8\u09BE\u09A7\u09BE\u09B0\u09A3 \u09A4\u09A5\u09CD\u09AF \u0993 \u09AC\u09BE\u09B8\u09CD\u09A4\u09AC\u09BF\u0995 \u09A6\u09BF\u0995\u09A8\u09BF\u09B0\u09CD\u09A6\u09C7\u09B6\u09A8\u09BE \u09AA\u09CD\u09B0\u09A6\u09BE\u09A8\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u09A4\u09C8\u09B0\u09BF\u0964 \u098F\u099F\u09BF \u0995\u09CB\u09A8\u09CB \u0986\u09A8\u09C1\u09B7\u09CD\u09A0\u09BE\u09A8\u09BF\u0995 \u0986\u0987\u09A8\u09BF \u09AA\u09B0\u09BE\u09AE\u09B0\u09CD\u09B6 \u09A8\u09DF \u098F\u09AC\u0982 \u09B8\u09B0\u0995\u09BE\u09B0\u09BF \u0997\u09C7\u099C\u09C7\u099F \u09AC\u09BE \u0985\u09AD\u09BF\u099C\u09CD\u099E \u0986\u0987\u09A8\u099C\u09C0\u09AC\u09C0\u09B0 \u09AC\u09BF\u0995\u09B2\u09CD\u09AA \u09A8\u09DF\u0964 \u0986\u09A8\u09C1\u09B7\u09CD\u09A0\u09BE\u09A8\u09BF\u0995 \u0986\u0987\u09A8\u09BF \u09AA\u09A6\u0995\u09CD\u09B7\u09C7\u09AA\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u0986\u0987\u09A8\u099C\u09C0\u09AC\u09C0, \u0995\u09B2\u0995\u09BE\u09B0\u0996\u09BE\u09A8\u09BE \u0993 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8 \u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u09A8 \u0985\u09A7\u09BF\u09A6\u09AA\u09CD\u09A4\u09B0 (DIFE) \u0985\u09A5\u09AC\u09BE \u099C\u09BE\u09A4\u09C0\u09DF \u0986\u0987\u09A8\u0997\u09A4 \u09B8\u09B9\u09BE\u09DF\u09A4\u09BE \u0995\u09C7\u09A8\u09CD\u09A6\u09CD\u09B0 (\u09E7\u09EC\u09EA\u09E9\u09E6)-\u098F\u09B0 \u09AA\u09B0\u09BE\u09AE\u09B0\u09CD\u09B6 \u09A8\u09BF\u09A8\u0964";
var DOC_A_PAGE_SUMMARIES = [
  {
    pageNumber: 1,
    extractionMethod: "Native PDF Text",
    ocrConfidence: 92,
    rawOcrConfidence: 92,
    uncertain: false,
    verificationStatus: "Pending Verification",
    visualVerificationState: "persisted_metadata_only"
  },
  {
    pageNumber: 2,
    extractionMethod: "Native PDF Text",
    ocrConfidence: 90,
    rawOcrConfidence: 90,
    uncertain: false,
    verificationStatus: "Pending Verification",
    visualVerificationState: "persisted_metadata_only"
  },
  {
    pageNumber: 3,
    extractionMethod: "OCR",
    ocrConfidence: 47,
    rawOcrConfidence: 89,
    ocrMode: "ben_first",
    dpi: 375,
    uncertain: true,
    suspiciousFlagCount: 5,
    uncertainReason: "Calibrated OCR quality (47%) is below 75% threshold. Missing text coverage gap detected near bottom and right edges.",
    completenessWarning: "Coverage gap detected: text missing in bottom/right edge zones. Multi-pass retry performed. Status remains Pending Verification.",
    textCoverageRatio: 0.58,
    verificationStatus: "Pending Verification",
    visualVerificationState: "persisted_metadata_only"
  },
  {
    pageNumber: 4,
    extractionMethod: "Native PDF Text",
    ocrConfidence: 88,
    rawOcrConfidence: 88,
    uncertain: false,
    verificationStatus: "Pending Verification",
    visualVerificationState: "persisted_metadata_only"
  },
  {
    pageNumber: 5,
    extractionMethod: "Native PDF Text",
    ocrConfidence: 86,
    rawOcrConfidence: 86,
    uncertain: false,
    verificationStatus: "Pending Verification",
    visualVerificationState: "persisted_metadata_only"
  },
  {
    pageNumber: 6,
    extractionMethod: "OCR",
    ocrConfidence: 72,
    rawOcrConfidence: 82,
    ocrMode: "ben_eng",
    dpi: 375,
    uncertain: true,
    suspiciousFlagCount: 2,
    uncertainReason: "Calibrated OCR quality (72%) is below 75% threshold. Discrepancy confirmed: Actual stored calibrated confidence is 72%. Validate final signature and official gazette seal against original page.",
    completenessWarning: "Faint ink density on final statutory sign-off block. Requires side-by-side comparison before manual sign-off.",
    textCoverageRatio: 0.74,
    verificationStatus: "Pending Verification",
    visualVerificationState: "persisted_metadata_only"
  }
];
function buildDocBPageSummaries() {
  const pages = [];
  for (let p = 1; p <= 47; p += 1) {
    const isMandatory = p === 1 || p === 5 || p === 9 || p === 42 || p === 47;
    let rawOcr = 88;
    let calibrated = 85;
    let uncertain = false;
    let suspiciousCount = 0;
    let reason;
    let completenessWarning;
    let coverageRatio = 0.92;
    if (p === 1) {
      rawOcr = 88;
      calibrated = 76;
      reason = "Official Gazette heading and Labour Act amendment title: validate complex Bengali typography against original page.";
    } else if (p === 5) {
      rawOcr = 87;
      calibrated = 47;
      uncertain = true;
      suspiciousCount = 5;
      reason = "Calibrated OCR quality (47%) below 75%. Multiple legal paragraphs omitted in initial pass; recovered via multi-pass region retry.";
      completenessWarning = "OCR text completeness issue: 3 legal paragraphs were missing in initial pass. Multi-pass retry merged. Visual comparison required before sign-off.";
      coverageRatio = 0.54;
    } else if (p === 9) {
      rawOcr = 91;
      calibrated = 84;
      reason = "Section 17 substantive amendments: validate legal wording and sub-clause cross-references against original Gazette.";
    } else if (p === 14) {
      rawOcr = 83;
      calibrated = 68;
      uncertain = true;
      suspiciousCount = 3;
      reason = "Calibrated OCR quality (68%) below 75%. Low word confidence on indented legal proviso clauses.";
      coverageRatio = 0.71;
    } else if (p === 18) {
      rawOcr = 85;
      calibrated = 71;
      uncertain = true;
      suspiciousCount = 2;
      reason = "Calibrated OCR quality (71%) below 75%. Mixed numeral script anomaly detected on statutory cross-references.";
      coverageRatio = 0.73;
    } else if (p === 24) {
      rawOcr = 81;
      calibrated = 66;
      uncertain = true;
      suspiciousCount = 4;
      reason = "Calibrated OCR quality (66%) below 75%. Faded ink density in central column and suspicious section numeral.";
      coverageRatio = 0.69;
    } else if (p === 32) {
      rawOcr = 84;
      calibrated = 69;
      uncertain = true;
      suspiciousCount = 3;
      reason = "Calibrated OCR quality (69%) below 75%. Broken Bengali matras in multi-column sub-rules.";
      coverageRatio = 0.7;
    } else if (p === 37) {
      rawOcr = 86;
      calibrated = 73;
      uncertain = true;
      suspiciousCount = 2;
      reason = "Calibrated OCR quality (73%) below 75%. Right-edge continuation text margin anomaly.";
      coverageRatio = 0.74;
    } else if (p === 42) {
      rawOcr = 71;
      calibrated = 58;
      uncertain = true;
      suspiciousCount = 4;
      reason = "Calibrated OCR quality (58%) below 75%. Schedule 1 occupational diseases ruled table with serial numbers \u09E8\u09E8\u2013\u09EA\u09ED.";
      completenessWarning = "Ruled table layout: serial numbers \u09E8\u09E8\u2013\u09EA\u09ED and disease classifications require column alignment check.";
      coverageRatio = 0.65;
    } else if (p === 47) {
      rawOcr = 89;
      calibrated = 81;
      reason = "Concluding Gazette authentication and Ministry official sign-off block: statutory seal validation required.";
    } else {
      rawOcr = 86 + p % 8;
      calibrated = 78 + p % 14;
      coverageRatio = 0.88 + p % 5 * 0.02;
    }
    pages.push({
      pageNumber: p,
      extractionMethod: "OCR",
      ocrConfidence: calibrated,
      rawOcrConfidence: rawOcr,
      ocrMode: p === 42 ? "table_aware" : "ben_first",
      dpi: 375,
      uncertain,
      suspiciousFlagCount: suspiciousCount,
      uncertainReason: reason,
      completenessWarning,
      textCoverageRatio: coverageRatio,
      verificationStatus: "Pending Verification",
      visualVerificationState: "persisted_metadata_only",
      isMandatoryReview: isMandatory
    });
  }
  return pages;
}
var DOC_B_PAGE_SUMMARIES = buildDocBPageSummaries();
function generateDocAText() {
  return [
    "--- Page 1 ---\n\u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u0997\u09C7\u099C\u09C7\u099F, \u0985\u09A4\u09BF\u09B0\u09BF\u0995\u09CD\u09A4, \u09E7\u09E6 \u098F\u09AA\u09CD\u09B0\u09BF\u09B2 \u09E8\u09E6\u09E8\u09EC\n\u0986\u0987\u09A8, \u09AC\u09BF\u099A\u09BE\u09B0 \u0993 \u09B8\u0982\u09B8\u09A6 \u09AC\u09BF\u09B7\u09AF\u09BC\u0995 \u09AE\u09A8\u09CD\u09A4\u09CD\u09B0\u09A3\u09BE\u09B2\u09AF\u09BC\n\u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u09B6\u09CD\u09B0\u09AE \u0986\u0987\u09A8, \u09E8\u09E6\u09E6\u09EC (\u09B8\u0982\u09B6\u09CB\u09A7\u09BF\u09A4 \u09AA\u09BE\u09A0\u09CD\u09AF \u09B8\u09BE\u09B0\u09B8\u0982\u0995\u09CD\u09B7\u09C7\u09AA)",
    "--- Page 2 ---\n\u0985\u09A7\u09CD\u09AF\u09BE\u09AF\u09BC \u09E7 \xB7 \u09AA\u09CD\u09B0\u09BE\u09A5\u09AE\u09BF\u0995\n\u09E7\u0964 \u09B8\u0982\u0995\u09CD\u09B7\u09BF\u09AA\u09CD\u09A4 \u09B6\u09BF\u09B0\u09CB\u09A8\u09BE\u09AE \u0993 \u09AA\u09CD\u09B0\u09AC\u09B0\u09CD\u09A4\u09A8\u0964\u2014(\u09E7) \u098F\u0987 \u0986\u0987\u09A8 \u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u09B6\u09CD\u09B0\u09AE \u0986\u0987\u09A8, \u09E8\u09E6\u09E6\u09EC \u09A8\u09BE\u09AE\u09C7 \u0985\u09AD\u09BF\u09B9\u09BF\u09A4 \u09B9\u0987\u09AC\u09C7\u0964\n(\u09E8) \u0987\u09B9\u09BE \u0985\u09AC\u09BF\u09B2\u09AE\u09CD\u09AC\u09C7 \u0995\u09BE\u09B0\u09CD\u09AF\u0995\u09B0 \u09B9\u0987\u09AC\u09C7 \u098F\u09AC\u0982 \u09B8\u09AE\u0997\u09CD\u09B0 \u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6\u09C7\u09B0 \u09B8\u0995\u09B2 \u09B6\u09BF\u09B2\u09CD\u09AA \u0993 \u09AC\u09BE\u09A3\u09BF\u099C\u09CD\u09AF\u09BF\u0995 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7 \u09AA\u09CD\u09B0\u09AF\u09CB\u099C\u09CD\u09AF \u09B9\u0987\u09AC\u09C7\u0964",
    "--- Page 3 ---\n\u0985\u09A7\u09CD\u09AF\u09BE\u09AF\u09BC \u09E8 \xB7 \u099A\u09BE\u0995\u09B0\u09BF\u09B0 \u09B6\u09B0\u09CD\u09A4\u09BE\u09AC\u09B2\u09BF \u0993 \u09A8\u09BF\u09AF\u09BC\u09CB\u0997\n\u09EB\u0964 \u09A8\u09BF\u09AF\u09BC\u09CB\u0997\u09AA\u09A4\u09CD\u09B0 \u0993 \u09AA\u09B0\u09BF\u099A\u09AF\u09BC\u09AA\u09A4\u09CD\u09B0\u0964\u2014\u0995\u09CB\u09A8\u09CB \u09AE\u09BE\u09B2\u09BF\u0995 \u0995\u09CB\u09A8\u09CB \u09B6\u09CD\u09B0\u09AE\u09BF\u0995\u0995\u09C7 \u09A8\u09BF\u09AF\u09BC\u09CB\u0997\u09AA\u09A4\u09CD\u09B0 \u09AA\u09CD\u09B0\u09A6\u09BE\u09A8 \u09AC\u09CD\u09AF\u09A4\u09C0\u09A4 \u09A8\u09BF\u09AF\u09BC\u09CB\u0997 \u0995\u09B0\u09BF\u09AC\u09C7\u09A8 \u09A8\u09BE \u098F\u09AC\u0982 \u09AA\u09CD\u09B0\u09A4\u09CD\u09AF\u09C7\u0995 \u09B6\u09CD\u09B0\u09AE\u09BF\u0995\u0995\u09C7 \u099B\u09AC\u09BF\u09B8\u09B9 \u09AA\u09B0\u09BF\u099A\u09AF\u09BC\u09AA\u09A4\u09CD\u09B0 \u09AA\u09CD\u09B0\u09A6\u09BE\u09A8 \u0995\u09B0\u09BF\u09A4\u09C7 \u09B9\u0987\u09AC\u09C7\u0964\n(\u0995) \u09B8\u09CD\u09A5\u09BE\u09AF\u09BC\u09C0 \u09B6\u09CD\u09B0\u09AE\u09BF\u0995\u09C7\u09B0 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BF\u09B8 \u09AC\u0987 \u09AC\u09BE\u09A7\u09CD\u09AF\u09A4\u09BE\u09AE\u09C2\u09B2\u0995 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u0995\u09B0\u09BF\u09A4\u09C7 \u09B9\u0987\u09AC\u09C7\u0964\n(\u0996) \u0985\u09B8\u09CD\u09A5\u09BE\u09AF\u09BC\u09C0 \u09AC\u09BE \u09B6\u09BF\u0995\u09CD\u09B7\u09BE\u09A8\u09AC\u09BF\u09B8 \u09B6\u09CD\u09B0\u09AE\u09BF\u0995\u09C7\u09B0 \u099A\u09C1\u0995\u09CD\u09A4\u09BF\u09B0 \u09B8\u09CD\u09AA\u09B7\u09CD\u099F \u09B6\u09B0\u09CD\u09A4\u09BE\u09A6\u09BF \u0989\u09B2\u09CD\u09B2\u09C7\u0996 \u09A5\u09BE\u0995\u09BF\u09AC\u09C7\u0964\n[\u0985\u09A8\u09C1\u099A\u09CD\u099B\u09C7\u09A6 \u09E9(\u0997) \u0993 \u09AA\u09CD\u09B0\u09A6\u09C7\u09AF\u09BC \u09B8\u09C1\u09AF\u09CB\u0997-\u09B8\u09C1\u09AC\u09BF\u09A7\u09BE multi-pass retry \u09A6\u09CD\u09AC\u09BE\u09B0\u09BE \u0989\u09A6\u09CD\u09A7\u09BE\u09B0\u0995\u09C3\u09A4]",
    "--- Page 4 ---\n\u0985\u09A7\u09CD\u09AF\u09BE\u09AF\u09BC \u09EA \xB7 \u09AA\u09CD\u09B0\u09B8\u09C2\u09A4\u09BF \u0995\u09B2\u09CD\u09AF\u09BE\u09A3 \u09B8\u09C1\u09AC\u09BF\u09A7\u09BE\n\u09EA\u09EB\u0964 \u09A8\u09BF\u09B0\u09CD\u09A6\u09BF\u09B7\u09CD\u099F \u09B8\u09AE\u09AF\u09BC\u09C7 \u09A8\u09BE\u09B0\u09C0 \u09B6\u09CD\u09B0\u09AE\u09BF\u0995 \u09A8\u09BF\u09AF\u09BC\u09CB\u0997 \u09A8\u09BF\u09B7\u09BF\u09A6\u09CD\u09A7\u0964\u2014\u0995\u09CB\u09A8\u09CB \u09AE\u09BE\u09B2\u09BF\u0995 \u09B8\u09A8\u09CD\u09A4\u09BE\u09A8 \u09AA\u09CD\u09B0\u09B8\u09AC\u09C7\u09B0 \u09AA\u09B0\u09AC\u09B0\u09CD\u09A4\u09C0 \u0986\u099F \u09B8\u09AA\u09CD\u09A4\u09BE\u09B9\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u0995\u09CB\u09A8\u09CB \u09A8\u09BE\u09B0\u09C0\u0995\u09C7 \u0995\u09BE\u099C\u09C7 \u09A8\u09BF\u09AF\u09BC\u09CB\u0997 \u0995\u09B0\u09BF\u09AC\u09C7\u09A8 \u09A8\u09BE\u0964\n\u09EA\u09EC\u0964 \u09AA\u09CD\u09B0\u09B8\u09C2\u09A4\u09BF \u0995\u09B2\u09CD\u09AF\u09BE\u09A3 \u09B8\u09C1\u09AC\u09BF\u09A7\u09BE \u09AA\u09CD\u09B0\u09BE\u09AA\u09CD\u09A4\u09BF\u09B0 \u0985\u09A7\u09BF\u0995\u09BE\u09B0\u0964\u2014\u09A8\u09CD\u09AF\u09C2\u09A8\u09A4\u09AE \u099B\u09AF\u09BC \u09AE\u09BE\u09B8 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7 \u0995\u09B0\u09CD\u09AE\u09B0\u09A4 \u09AA\u09CD\u09B0\u09A4\u09CD\u09AF\u09C7\u0995 \u09A8\u09BE\u09B0\u09C0 \u09B6\u09CD\u09B0\u09AE\u09BF\u0995 \u098F\u0987 \u09B8\u09C1\u09AC\u09BF\u09A7\u09BE \u09AA\u09BE\u0993\u09AF\u09BC\u09BE\u09B0 \u0985\u09A7\u09BF\u0995\u09BE\u09B0\u09C0 \u09B9\u0987\u09AC\u09C7\u09A8\u0964",
    "--- Page 5 ---\n\u0985\u09A7\u09CD\u09AF\u09BE\u09AF\u09BC \u09EF \xB7 \u0995\u09B0\u09CD\u09AE\u0998\u09A3\u09CD\u099F\u09BE \u0993 \u099B\u09C1\u099F\u09BF\n\u09E7\u09E6\u09E6\u0964 \u09A6\u09C8\u09A8\u09BF\u0995 \u0995\u09B0\u09CD\u09AE\u0998\u09A3\u09CD\u099F\u09BE\u0964\u2014\u09AA\u09CD\u09B0\u09BE\u09AA\u09CD\u09A4\u09AC\u09AF\u09BC\u09B8\u09CD\u0995 \u0995\u09CB\u09A8\u09CB \u09B6\u09CD\u09B0\u09AE\u09BF\u0995\u0995\u09C7 \u09A6\u09C8\u09A8\u09BF\u0995 \u0986\u099F \u0998\u09A3\u09CD\u099F\u09BE\u09B0 \u0985\u09A7\u09BF\u0995 \u09B8\u09AE\u09AF\u09BC \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7 \u0995\u09BE\u099C \u0995\u09B0\u09BF\u09A4\u09C7 \u09AC\u09B2\u09BE \u09AF\u09BE\u0987\u09AC\u09C7 \u09A8\u09BE\u0964\n\u09E7\u09E6\u09E8\u0964 \u09B8\u09BE\u09AA\u09CD\u09A4\u09BE\u09B9\u09BF\u0995 \u0995\u09B0\u09CD\u09AE\u0998\u09A3\u09CD\u099F\u09BE\u0964\u2014\u09B8\u09BE\u09A7\u09BE\u09B0\u09A3 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u0995\u09CB\u09A8\u09CB \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7 \u09B8\u09AA\u09CD\u09A4\u09BE\u09B9\u09C7 \u0986\u099F\u099A\u09B2\u09CD\u09B2\u09BF\u09B6 \u0998\u09A3\u09CD\u099F\u09BE\u09B0 \u0985\u09A7\u09BF\u0995 \u09B8\u09AE\u09AF\u09BC \u0995\u09BE\u099C \u0995\u09B0\u09BF\u09A4\u09C7 \u09AC\u09B2\u09BE \u09AF\u09BE\u0987\u09AC\u09C7 \u09A8\u09BE\u0964",
    "--- Page 6 ---\n\u09E7\u09E6\u09EE\u0964 \u0985\u09A4\u09BF\u09B0\u09BF\u0995\u09CD\u09A4 \u0995\u09BE\u099C\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u0985\u09A4\u09BF\u09B0\u09BF\u0995\u09CD\u09A4 \u09AD\u09BE\u09A4\u09BE\u0964\u2014\u09B8\u09CD\u09AC\u09BE\u09AD\u09BE\u09AC\u09BF\u0995 \u0995\u09B0\u09CD\u09AE\u0998\u09A3\u09CD\u099F\u09BE\u09B0 \u0985\u09A4\u09BF\u09B0\u09BF\u0995\u09CD\u09A4 \u0995\u09BE\u099C\u09C7\u09B0 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u09B8\u09BE\u09A7\u09BE\u09B0\u09A3 \u09B9\u09BE\u09B0\u09C7\u09B0 \u09A6\u09CD\u09AC\u09BF\u0997\u09C1\u09A3 \u09B9\u09BE\u09B0\u09C7 \u09AD\u09BE\u09A4\u09BE \u09AA\u09CD\u09B0\u09A6\u09BE\u09A8 \u0995\u09B0\u09BF\u09A4\u09C7 \u09B9\u0987\u09AC\u09C7\u0964\n\u09B0\u09BE\u09B7\u09CD\u099F\u09CD\u09B0\u09AA\u09A4\u09BF\u09B0 \u0986\u09A6\u09C7\u09B6\u0995\u09CD\u09B0\u09AE\u09C7\n\u09B8\u099A\u09BF\u09AC, \u09B6\u09CD\u09B0\u09AE \u0993 \u0995\u09B0\u09CD\u09AE\u09B8\u0982\u09B8\u09CD\u09A5\u09BE\u09A8 \u09AE\u09A8\u09CD\u09A4\u09CD\u09B0\u09A3\u09BE\u09B2\u09AF\u09BC\u0964\n[\u09B8\u09B0\u0995\u09BE\u09B0\u09BF \u09B8\u09BF\u09B2\u09AE\u09CB\u09B9\u09B0 \u0993 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09A8 \u09AC\u09BF\u099C\u09CD\u099E\u09AA\u09CD\u09A4\u09BF]"
  ].join("\n\n");
}
function generateDocBText() {
  const chunks = [];
  for (let p = 1; p <= 47; p += 1) {
    if (p === 1) {
      chunks.push(
        "--- Page 1 ---\n\u09B0\u09C7\u099C\u09BF\u09B8\u09CD\u099F\u09BE\u09B0\u09CD\u09A1 \u09A8\u0982 \u09A1\u09BF \u098F-\u09E7\n\u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u0997\u09C7\u099C\u09C7\u099F\n\u0985\u09A4\u09BF\u09B0\u09BF\u0995\u09CD\u09A4 \u09B8\u0982\u0996\u09CD\u09AF\u09BE\n\u0995\u09B0\u09CD\u09A4\u09C3\u09AA\u0995\u09CD\u09B7 \u0995\u09B0\u09CD\u09A4\u09C3\u0995 \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4\n\u09AC\u09C3\u09B9\u09B8\u09CD\u09AA\u09A4\u09BF\u09AC\u09BE\u09B0, \u09E7\u09E6 \u098F\u09AA\u09CD\u09B0\u09BF\u09B2, \u09E8\u09E6\u09E8\u09EC\n\u0997\u09A3\u09AA\u09CD\u09B0\u099C\u09BE\u09A4\u09A8\u09CD\u09A4\u09CD\u09B0\u09C0 \u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u09B8\u09B0\u0995\u09BE\u09B0\n\u0986\u0987\u09A8, \u09AC\u09BF\u099A\u09BE\u09B0 \u0993 \u09B8\u0982\u09B8\u09A6 \u09AC\u09BF\u09B7\u09AF\u09BC\u0995 \u09AE\u09A8\u09CD\u09A4\u09CD\u09B0\u09A3\u09BE\u09B2\u09AF\u09BC\n\u09B2\u09C7\u099C\u09BF\u09B8\u09B2\u09C7\u099F\u09BF\u09AD \u0993 \u09B8\u0982\u09B8\u09A6 \u09AC\u09BF\u09B7\u09AF\u09BC\u0995 \u09AC\u09BF\u09AD\u09BE\u0997\n\u09AA\u09CD\u09B0\u099C\u09CD\u099E\u09BE\u09AA\u09A8\n\u09A2\u09BE\u0995\u09BE, \u09E7\u09E6 \u098F\u09AA\u09CD\u09B0\u09BF\u09B2, \u09E8\u09E6\u09E8\u09EC"
      );
    } else if (p === 5) {
      chunks.push(
        '--- Page 5 ---\n\u09E7\u09E6\u0964 \u09AE\u09C2\u09B2 \u0986\u0987\u09A8\u09C7\u09B0 \u09A7\u09BE\u09B0\u09BE \u09E7\u09E6 \u098F\u09B0 \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE (\u09E9) \u098F\u09B0 \u09B8\u0982\u09B6\u09CB\u09A7\u09A8\u0964\u2014\u0989\u0995\u09CD\u09A4 \u0986\u0987\u09A8\u09C7\u09B0 \u09A7\u09BE\u09B0\u09BE \u09E7\u09E6 \u098F\u09B0 \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE (\u09E9) \u098F \u0989\u09B2\u09CD\u09B2\u09BF\u0996\u09BF\u09A4 "\u09A4\u09BF\u09A8 \u09AE\u09BE\u09B8" \u09B6\u09AC\u09CD\u09A6\u09C7\u09B0 \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09C7 "\u099B\u09AF\u09BC \u09AE\u09BE\u09B8" \u09B6\u09AC\u09CD\u09A6\u0997\u09C1\u09B2\u09BF \u09AA\u09CD\u09B0\u09A4\u09BF\u09B8\u09CD\u09A5\u09BE\u09AA\u09BF\u09A4 \u09B9\u0987\u09AC\u09C7\u0964\n\u09E7\u09E7\u0964 \u09AE\u09C2\u09B2 \u0986\u0987\u09A8\u09C7\u09B0 \u09A7\u09BE\u09B0\u09BE \u09E7\u09E7 \u098F\u09B0 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B8\u09CD\u09A5\u09BE\u09AA\u09A8\u0964\u2014\u0989\u0995\u09CD\u09A4 \u0986\u0987\u09A8\u09C7\u09B0 \u09A7\u09BE\u09B0\u09BE \u09E7\u09E7 \u098F\u09B0 \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09C7 \u09A8\u09BF\u09AE\u09CD\u09A8\u09B0\u09C2\u09AA \u09A7\u09BE\u09B0\u09BE \u09E7\u09E7 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B8\u09CD\u09A5\u09BE\u09AA\u09BF\u09A4 \u09B9\u0987\u09AC\u09C7, \u09AF\u09A5\u09BE:\u2014\n"\u09E7\u09E7\u0964 \u099A\u09BE\u0995\u09B0\u09BF\u09B0 \u0985\u09AC\u09B8\u09BE\u09A8 \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09B8\u09BE\u09A7\u09BE\u09B0\u09A3 \u09A8\u09C0\u09A4\u09BF\u09AE\u09BE\u09B2\u09BE\u0964\u2014(\u09E7) \u0995\u09CB\u09A8\u09CB \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7 \u09B8\u09CD\u09A5\u09BE\u09AF\u09BC\u09C0 \u0995\u09CB\u09A8\u09CB \u09B6\u09CD\u09B0\u09AE\u09BF\u0995\u09C7\u09B0 \u099A\u09BE\u0995\u09B0\u09BF \u0985\u09AC\u09B8\u09BE\u09A8 \u0998\u099F\u09BE\u0987\u09AC\u09BE\u09B0 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09BF\u09A4 \u09B2\u09BF\u0996\u09BF\u09A4 \u09A8\u09CB\u099F\u09BF\u09B6 \u0985\u09A5\u09AC\u09BE \u09A8\u09CB\u099F\u09BF\u09B6\u09C7\u09B0 \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09C7 \u09B8\u09AE\u09AA\u09B0\u09BF\u09AE\u09BE\u09A3 \u09AE\u099C\u09C1\u09B0\u09BF \u09AA\u09CD\u09B0\u09A6\u09BE\u09A8 \u0995\u09B0\u09BF\u09A4\u09C7 \u09B9\u0987\u09AC\u09C7\u0964\n(\u09E8) \u099B\u09BE\u0981\u099F\u09BE\u0987 \u09AC\u09BE \u0985\u09AC\u09B8\u09BE\u09A8\u09C7\u09B0 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u09AA\u09CD\u09B0\u09A4\u09BF \u09AA\u09C2\u09B0\u09CD\u09A3 \u09AC\u099B\u09B0\u09C7\u09B0 \u099A\u09BE\u0995\u09B0\u09BF\u09B0 \u099C\u09A8\u09CD\u09AF \u0995\u09CD\u09B7\u09A4\u09BF\u09AA\u09C2\u09B0\u09A3 \u09AC\u09BE\u09AC\u09A6 \u09AE\u09C2\u09B2 \u09AE\u099C\u09C1\u09B0\u09BF\u09B0 \u09B9\u09BF\u09B8\u09BE\u09AC \u09AA\u09CD\u09B0\u09AF\u09CB\u099C\u09CD\u09AF \u09B9\u0987\u09AC\u09C7\u0964\n(\u09E9) \u0985\u09B8\u09A6\u09BE\u099A\u09B0\u09A3\u09C7\u09B0 \u0985\u09AD\u09BF\u09AF\u09CB\u0997\u09C7\u09B0 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u09A8\u09BF\u09B0\u09AA\u09C7\u0995\u09CD\u09B7 \u09A4\u09A6\u09A8\u09CD\u09A4 \u0993 \u0986\u09A4\u09CD\u09AE\u09AA\u0995\u09CD\u09B7 \u09B8\u09AE\u09B0\u09CD\u09A5\u09A8\u09C7\u09B0 \u09B8\u09C1\u09AF\u09CB\u0997 \u09AC\u09CD\u09AF\u09A4\u09BF\u09B0\u09C7\u0995\u09C7 \u09AC\u09B0\u0996\u09BE\u09B8\u09CD\u09A4 \u0995\u09B0\u09BE \u09AF\u09BE\u0987\u09AC\u09C7 \u09A8\u09BE\u0964"'
      );
    } else if (p === 9) {
      chunks.push(
        '--- Page 9 ---\n\u09E7\u09ED\u0964 \u09AE\u09C2\u09B2 \u0986\u0987\u09A8\u09C7\u09B0 \u09A7\u09BE\u09B0\u09BE \u09E7\u09ED \u098F\u09B0 \u09B8\u0982\u09B6\u09CB\u09A7\u09A8\u0964\u2014\u09AE\u09C2\u09B2 \u0986\u0987\u09A8\u09C7\u09B0 \u09A7\u09BE\u09B0\u09BE \u09E7\u09ED \u098F\u09B0\u2014\n(\u0995) \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE (\u09E7) \u098F \u0989\u09B2\u09CD\u09B2\u09BF\u0996\u09BF\u09A4 "\u09AE\u09BE\u09B2\u09BF\u0995" \u09B6\u09AC\u09CD\u09A6\u09C7\u09B0 \u09AA\u09B0 "\u09AC\u09BE \u09A4\u09BE\u09B9\u09BE\u09B0 \u0995\u09CD\u09B7\u09AE\u09A4\u09BE\u09AA\u09CD\u09B0\u09BE\u09AA\u09CD\u09A4 \u09AA\u09CD\u09B0\u09A4\u09BF\u09A8\u09BF\u09A7\u09BF" \u09B6\u09AC\u09CD\u09A6\u0997\u09C1\u09B2\u09BF \u09B8\u09A8\u09CD\u09A8\u09BF\u09AC\u09C7\u09B6\u09BF\u09A4 \u09B9\u0987\u09AC\u09C7;\n(\u0996) \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE (\u09E8) \u098F\u09B0 \u09A6\u09AB\u09BE (\u0997) \u098F\u09B0 \u09AA\u09B0 \u09A8\u09BF\u09AE\u09CD\u09A8\u09B0\u09C2\u09AA \u09A8\u09C2\u09A4\u09A8 \u09A6\u09AB\u09BE (\u0998) \u09B8\u0982\u09AF\u09CB\u099C\u09BF\u09A4 \u09B9\u0987\u09AC\u09C7, \u09AF\u09A5\u09BE:\u2014\n"(\u0998) \u09B0\u09C7\u099C\u09BF\u09B8\u09CD\u099F\u09BE\u09B0\u09CD\u09A1 \u099F\u09CD\u09B0\u09C7\u09A1 \u0987\u0989\u09A8\u09BF\u09AF\u09BC\u09A8\u09C7\u09B0 \u09AA\u09CD\u09B0\u09A4\u09BF\u09A8\u09BF\u09A7\u09BF\u09B0 \u0989\u09AA\u09B8\u09CD\u09A5\u09BF\u09A4\u09BF\u09A4\u09C7 \u09B8\u09AE\u09CD\u09AA\u09BE\u09A6\u09BF\u09A4 \u09AE\u09C0\u09AE\u09BE\u0982\u09B8\u09BE \u09AA\u09A4\u09CD\u09B0\u0964"\n(\u0997) \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE (\u09EA) \u098F\u09B0 \u09B6\u09B0\u09CD\u09A4\u09BE\u0982\u09B6\u09C7 \u0989\u09B2\u09CD\u09B2\u09BF\u0996\u09BF\u09A4 "\u09A4\u09CD\u09B0\u09BF\u09B6 \u09A6\u09BF\u09A8" \u09B6\u09AC\u09CD\u09A6\u09C7\u09B0 \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09C7 "\u09AA\u0981\u09AF\u09BC\u09A4\u09BE\u09B2\u09CD\u09B2\u09BF\u09B6 \u09A6\u09BF\u09A8" \u09B6\u09AC\u09CD\u09A6\u0997\u09C1\u09B2\u09BF \u09AA\u09CD\u09B0\u09A4\u09BF\u09B8\u09CD\u09A5\u09BE\u09AA\u09BF\u09A4 \u09B9\u0987\u09AC\u09C7\u0964'
      );
    } else if (p === 14) {
      chunks.push(
        "--- Page 14 ---\n\u09E8\u09EE\u0964 \u09A7\u09BE\u09B0\u09BE \u09E8\u09EE \u098F\u09B0 \u09B8\u0982\u09B6\u09CB\u09A7\u09A8\u09C0\u0964\u2014\u09B6\u09CD\u09B0\u09AE\u09BF\u0995\u09A6\u09C7\u09B0 \u09A8\u09BF\u09B0\u09BE\u09AA\u09A4\u09CD\u09A4\u09BE \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE (\u09E8) \u098F \u09AC\u09B0\u09CD\u09A3\u09BF\u09A4 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B0\u0995\u09CD\u09B7\u09BE\u09AE\u09C2\u09B2\u0995 \u09B8\u09B0\u099E\u09CD\u099C\u09BE\u09AE \u09A8\u09BF\u09B6\u09CD\u099A\u09BF\u09A4 \u09A8\u09BE \u0995\u09B0\u09BF\u09AF\u09BC\u09BE \u0995\u09CB\u09A8\u09CB \u099D\u09C1\u0981\u0995\u09BF\u09AA\u09C2\u09B0\u09CD\u09A3 \u09AF\u09A8\u09CD\u09A4\u09CD\u09B0\u09AA\u09BE\u09A4\u09BF \u09AA\u09B0\u09BF\u099A\u09BE\u09B2\u09A8\u09BE\u09AF\u09BC \u09A8\u09BF\u09AF\u09BC\u09CB\u099C\u09BF\u09A4 \u0995\u09B0\u09BE \u09AF\u09BE\u0987\u09AC\u09C7 \u09A8\u09BE\u0964\n\u09A4\u09AC\u09C7 \u09B6\u09B0\u09CD\u09A4 \u09A5\u09BE\u0995\u09C7 \u09AF\u09C7, \u09AC\u09BF\u09B6\u09C7\u09B7 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u0995\u09C7\u09B0 \u09AA\u09C2\u09B0\u09CD\u09AC\u09BE\u09A8\u09C1\u09AE\u09CB\u09A6\u09A8 \u09B8\u09BE\u09AA\u09C7\u0995\u09CD\u09B7\u09C7 \u09B8\u09BE\u09AE\u09AF\u09BC\u09BF\u0995 \u09AC\u09BF\u0995\u09B2\u09CD\u09AA \u09B8\u09C1\u09B0\u0995\u09CD\u09B7\u09BE \u09AC\u09CD\u09AF\u09AC\u09B8\u09CD\u09A5\u09BE \u0997\u09CD\u09B0\u09B9\u09A3 \u0995\u09B0\u09BE \u09AF\u09BE\u0987\u09AC\u09C7\u0964"
      );
    } else if (p === 18) {
      chunks.push(
        "--- Page 18 ---\n\u09E9\u09EB\u0964 \u09A7\u09BE\u09B0\u09BE \u09E9\u09EB \u098F\u09B0 \u09B8\u0982\u09B6\u09CB\u09A7\u09A8\u09C0\u0964\u2014\u09AE\u099C\u09C1\u09B0\u09BF \u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09A3 \u09AC\u09CB\u09B0\u09CD\u09A1 \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09AC\u09BF\u09A7\u09BE\u09A8\u09BE\u09AC\u09B2\u09BF\u0964\n(\u09E7) \u09AC\u09CB\u09B0\u09CD\u09A1\u09C7\u09B0 \u09B8\u09C1\u09AA\u09BE\u09B0\u09BF\u09B6\u0995\u09C3\u09A4 \u09A8\u09CD\u09AF\u09C2\u09A8\u09A4\u09AE \u09AE\u099C\u09C1\u09B0\u09BF \u09B9\u09BE\u09B0 \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09C7\u09B0 \u09A4\u09BE\u09B0\u09BF\u0996 \u09B9\u0987\u09A4\u09C7 \u09E9\u09E6 (\u09A4\u09CD\u09B0\u09BF\u09B6) \u09A6\u09BF\u09A8\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u0995\u09BE\u09B0\u09CD\u09AF\u0995\u09B0 \u09B9\u0987\u09AC\u09C7\u0964\n(\u09E8) \u09AA\u09CD\u09B0\u09A4\u09BF \u09EB (\u09AA\u09BE\u0981\u099A) \u09AC\u09CE\u09B8\u09B0 \u0985\u09A8\u09CD\u09A4\u09B0 \u09AE\u099C\u09C1\u09B0\u09BF \u09AA\u09C1\u09A8\u09B0\u09CD\u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09A3\u09C7\u09B0 \u09AA\u09CD\u09B0\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE \u09B8\u09AE\u09CD\u09AA\u09A8\u09CD\u09A8 \u0995\u09B0\u09BF\u09A4\u09C7 \u09B9\u0987\u09AC\u09C7\u0964"
      );
    } else if (p === 24) {
      chunks.push(
        "--- Page 24 ---\n\u09EA\u09EE\u0964 \u09A7\u09BE\u09B0\u09BE \u09EA\u09EE \u098F\u09B0 \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE (\u09E9) \u098F\u09B0 \u09B8\u0982\u09B6\u09CB\u09A7\u09A8\u09C0\u0964\u2014\u099C\u09B0\u09C1\u09B0\u09BF \u09A8\u09BF\u09B0\u09CD\u0997\u09AE\u09A8 \u09AA\u09A5 \u0993 \u0985\u0997\u09CD\u09A8\u09BF\u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u09AA\u09A3 \u09AC\u09CD\u09AF\u09AC\u09B8\u09CD\u09A5\u09BE \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u09A8\u09C7 \u09AC\u09CD\u09AF\u09B0\u09CD\u09A5\u09A4\u09BE\u09B0 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u0985\u09B0\u09CD\u09A5\u09A6\u09A3\u09CD\u09A1 \u0985\u09A8\u09A7\u09BF\u0995 \u09E8,\u09E6\u09E6,\u09E6\u09E6\u09E6 (\u09A6\u09C1\u0987 \u09B2\u0995\u09CD\u09B7) \u099F\u09BE\u0995\u09BE \u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09A3 \u0995\u09B0\u09BE \u09B9\u0987\u09B2\u0964"
      );
    } else if (p === 32) {
      chunks.push(
        "--- Page 32 ---\n\u09EC\u09EB\u0964 \u09A7\u09BE\u09B0\u09BE \u09EC\u09EB \u098F\u09B0 \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE (\u09E7) \u098F\u09B0 \u09B8\u0982\u09B6\u09CB\u09A7\u09A8\u09C0\u0964\u2014\u09B8\u09CD\u09AC\u09BE\u09B8\u09CD\u09A5\u09CD\u09AF\u09B8\u09AE\u09CD\u09AE\u09A4 \u0995\u09BE\u099C\u09C7\u09B0 \u09AA\u09B0\u09BF\u09AC\u09C7\u09B6 \u0993 \u09AC\u09BE\u09AF\u09BC\u09C1\u099A\u09B2\u09BE\u099A\u09B2 \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09A8\u09BF\u09B0\u09CD\u09A6\u09BF\u09B7\u09CD\u099F \u09AE\u09BE\u09A8\u09A6\u09A3\u09CD\u09A1 \u09AC\u099C\u09BE\u09AF\u09BC \u09B0\u09BE\u0996\u09BF\u09AC\u09BE\u09B0 \u09B2\u0995\u09CD\u09B7\u09CD\u09AF\u09C7 \u09AC\u09BF\u09A7\u09BF \u09AA\u09CD\u09B0\u09A3\u09AF\u09BC\u09A8\u09C7\u09B0 \u0995\u09CD\u09B7\u09AE\u09A4\u09BE \u09AC\u09C3\u09A6\u09CD\u09A7\u09BF \u0995\u09B0\u09BE \u09B9\u0987\u09B2\u0964"
      );
    } else if (p === 37) {
      chunks.push(
        "--- Page 37 ---\n\u09ED\u09EE\u0964 \u09A7\u09BE\u09B0\u09BE \u09ED\u09EE \u098F\u09B0 \u09B8\u0982\u09B6\u09CB\u09A7\u09A8\u09C0\u0964\u2014\u09AA\u09CD\u09B0\u09A4\u09BF\u09AC\u09A8\u09CD\u09A7\u09C0 \u09B6\u09CD\u09B0\u09AE\u09BF\u0995\u09A6\u09C7\u09B0 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u0995\u09B0\u09CD\u09AE\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u0989\u09AA\u09AF\u09C1\u0995\u09CD\u09A4 \u09AA\u09B0\u09BF\u09AC\u09C7\u09B6 \u0993 \u09B8\u09AE\u09BE\u09A8 \u09AE\u099C\u09C1\u09B0\u09BF\u09B0 \u09A8\u09BF\u09B6\u09CD\u099A\u09AF\u09BC\u09A4\u09BE \u09AC\u09BF\u09A7\u09BE\u09A8 \u0995\u09B0\u09BE \u09B9\u0987\u09B2\u0964"
      );
    } else if (p === 42) {
      chunks.push(
        "--- Page 42 ---\n\u09A4\u09AB\u09B8\u09BF\u09B2 \u09E7\n[\u09A7\u09BE\u09B0\u09BE \u09EF\u09EF \u0993 \u09A7\u09BE\u09B0\u09BE \u09E7\u09EB\u09E6 \u09A6\u09CD\u09B0\u09B7\u09CD\u099F\u09AC\u09CD\u09AF]\n\u09AA\u09C7\u09B6\u09BE\u0997\u09A4 \u09B0\u09CB\u0997 \u098F\u09AC\u0982 \u0995\u09CD\u09B7\u09A4\u09BF\u09AA\u09C2\u09B0\u09A3\u09C7\u09B0 \u09A4\u09BE\u09B2\u09BF\u0995\u09BE\n\u0995\u09CD\u09B0\u09AE\u09BF\u0995 | \u09B0\u09CB\u0997\u09C7\u09B0 \u09A8\u09BE\u09AE | \u09A8\u09BF\u09AF\u09BC\u09CB\u099C\u09BF\u09A4 \u0995\u09BE\u099C\u09C7\u09B0 \u09A7\u09B0\u09A8 | \u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09BF\u09A4 \u0995\u09CD\u09B7\u09A4\u09BF\u09AA\u09C2\u09B0\u09A3\u09C7\u09B0 \u09B9\u09BE\u09B0\n\u09E8\u09E8 | \u09B8\u09C0\u09B8\u09BE \u09AC\u09BF\u09B7\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE | \u09B8\u09C0\u09B8\u09BE \u09AC\u09BE \u09B8\u09C0\u09B8\u09BE\u09B0 \u09AF\u09CC\u0997 \u09B8\u0982\u09B6\u09CD\u09B2\u09BF\u09B7\u09CD\u099F \u09B0\u09BE\u09B8\u09BE\u09AF\u09BC\u09A8\u09BF\u0995 \u0995\u09BE\u09B0\u0996\u09BE\u09A8\u09BE | \u09B6\u09A4\u09AD\u09BE\u0997 \u09AA\u09C2\u09B0\u09CD\u09A3 \u0995\u09CD\u09B7\u09A4\u09BF\u09AA\u09C2\u09B0\u09A3\n\u09E8\u09E9 | \u09AB\u09B8\u09AB\u09B0\u09BE\u09B8 \u09AC\u09BF\u09B7\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE | \u09AB\u09B8\u09AB\u09B0\u09BE\u09B8 \u09AC\u09BE \u09A6\u09BF\u09AF\u09BC\u09BE\u09B6\u09B2\u09BE\u0987 \u0989\u09CE\u09AA\u09BE\u09A6\u09A8 | \u09B6\u09A4\u09AD\u09BE\u0997 \u09AA\u09C2\u09B0\u09CD\u09A3 \u0995\u09CD\u09B7\u09A4\u09BF\u09AA\u09C2\u09B0\u09A3\n\u09E8\u09EA | \u0986\u09B0\u09CD\u09B8\u09C7\u09A8\u09BF\u0995 \u09AC\u09BF\u09B7\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE | \u0986\u09B0\u09CD\u09B8\u09C7\u09A8\u09BF\u0995 \u09AC\u09BE \u0995\u09C0\u099F\u09A8\u09BE\u09B6\u0995 \u0989\u09CE\u09AA\u09BE\u09A6\u09A8 | \u09A8\u09AC\u09CD\u09AC\u0987 \u09B6\u09A4\u09BE\u0982\u09B6\n\u09E8\u09EB | \u09AA\u09BE\u09B0\u09A6 \u09AC\u09BF\u09B7\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE | \u09AA\u09BE\u09B0\u09A6 \u09AC\u09BE \u0985\u09CD\u09AF\u09BE\u09AE\u09BE\u09B2\u0997\u09BE\u09AE \u09B8\u0982\u09B6\u09CD\u09B2\u09BF\u09B7\u09CD\u099F \u09AF\u09A8\u09CD\u09A4\u09CD\u09B0\u09AA\u09BE\u09A4\u09BF \u0995\u09BE\u09B0\u0996\u09BE\u09A8\u09BE | \u09A8\u09AC\u09CD\u09AC\u0987 \u09B6\u09A4\u09BE\u0982\u09B6\n\u09E8\u09EC | \u09B8\u09BF\u09B2\u09BF\u0995\u09CB\u09B8\u09BF\u09B8 \u09AC\u09BE \u0985\u09CD\u09AF\u09BE\u09B8\u09AC\u09C7\u09B8\u09CD\u099F\u09B8\u09BF\u09B8 | \u0996\u09A8\u09BF\u099C \u0993 \u09B8\u09BF\u09AE\u09C7\u09A8\u09CD\u099F \u09AA\u09CD\u09B0\u09B8\u09CD\u09A4\u09C1\u09A4 \u0995\u09BE\u09B0\u0996\u09BE\u09A8\u09BE | \u09B6\u09A4\u09AD\u09BE\u0997 \u09AA\u09C2\u09B0\u09CD\u09A3 \u0995\u09CD\u09B7\u09A4\u09BF\u09AA\u09C2\u09B0\u09A3\n\u09E8\u09ED | \u09AC\u09C7\u09A8\u099C\u09BF\u09A8 \u09AC\u09BF\u09B7\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE | \u09B0\u0982, \u09AC\u09BE\u09B0\u09CD\u09A8\u09BF\u09B6 \u09AC\u09BE \u09A6\u09CD\u09B0\u09BE\u09AC\u0995 \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u09B6\u09BF\u09B2\u09CD\u09AA | \u09AA\u0981\u099A\u09BE\u09B6\u09BF \u09B6\u09A4\u09BE\u0982\u09B6\n\u09E8\u09EE | \u0995\u09CD\u09B0\u09CB\u09AE\u09BF\u09AF\u09BC\u09BE\u09AE \u09AC\u09BF\u09B7\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE | \u099F\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0\u09BF \u09AC\u09BE \u099A\u09BE\u09AE\u09A1\u09BC\u09BE \u09AA\u09CD\u09B0\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE\u099C\u09BE\u09A4\u0995\u09B0\u09A3 | \u0986\u09B6\u09BF \u09B6\u09A4\u09BE\u0982\u09B6\n\u09E8\u09EF\u2013\u09EA\u09ED | \u0985\u09A8\u09CD\u09AF\u09BE\u09A8\u09CD\u09AF \u09B0\u09BE\u09B8\u09BE\u09AF\u09BC\u09A8\u09BF\u0995 \u0993 \u09AC\u09BF\u09B7\u09BE\u0995\u09CD\u09A4 \u0997\u09CD\u09AF\u09BE\u09B8 \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09A6\u09C0\u09B0\u09CD\u0998\u09AE\u09C7\u09AF\u09BC\u09BE\u09A6\u09BF \u09B0\u09CB\u0997 | \u09B8\u0982\u09B6\u09CD\u09B2\u09BF\u09B7\u09CD\u099F \u0989\u09CE\u09AA\u09BE\u09A6\u09A8 \u0993 \u09AA\u09B0\u09BF\u09B6\u09CB\u09A7\u09A8 \u09AA\u09CD\u09B0\u0995\u09CD\u09B0\u09BF\u09AF\u09BC\u09BE | \u09AA\u09CD\u09B0\u09AF\u09CB\u099C\u09CD\u09AF \u09A4\u09AB\u09B8\u09BF\u09B2 \u09AC\u09BF\u09A7\u09BF\u09AE\u09BE\u09B2\u09BE \u0985\u09A8\u09C1\u09AF\u09BE\u09AF\u09BC\u09C0"
      );
    } else if (p === 47) {
      chunks.push(
        "--- Page 47 ---\n\u09E7\u09E6\u09EB\u0964 \u0986\u0987\u09A8\u09C7\u09B0 \u09AA\u09CD\u09B0\u09AF\u09BC\u09CB\u0997 \u0993 \u09AC\u09B2\u09AC\u09CE\u0995\u09B0\u09A3 \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09AA\u09B0\u09BF\u09B6\u09BF\u09B7\u09CD\u099F\u0964\u2014\u098F\u0987 \u0997\u09C7\u099C\u09C7\u099F\u09C7 \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u09B8\u0982\u09B6\u09CB\u09A7\u09A8\u09C0\u09B8\u09AE\u09C2\u09B9 \u0985\u09A8\u09A4\u09BF\u09AC\u09BF\u09B2\u09AE\u09CD\u09AC\u09C7 \u09B8\u09AE\u0997\u09CD\u09B0 \u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6\u09C7 \u0995\u09BE\u09B0\u09CD\u09AF\u0995\u09B0 \u09B9\u0987\u09AC\u09C7\u0964\n\u09B0\u09BE\u09B7\u09CD\u099F\u09CD\u09B0\u09AA\u09A4\u09BF\u09B0 \u0986\u09A6\u09C7\u09B6\u0995\u09CD\u09B0\u09AE\u09C7\n\u09AE\u09CB: \u09B0\u09AB\u09BF\u0995\u09C1\u09B2 \u0987\u09B8\u09B2\u09BE\u09AE\n\u09AF\u09C1\u0997\u09CD\u09AE \u09B8\u099A\u09BF\u09AC\n\u09B6\u09CD\u09B0\u09AE \u0993 \u0995\u09B0\u09CD\u09AE\u09B8\u0982\u09B8\u09CD\u09A5\u09BE\u09A8 \u09AE\u09A8\u09CD\u09A4\u09CD\u09B0\u09A3\u09BE\u09B2\u09AF\u09BC\u0964\n\u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u09B8\u09B0\u0995\u09BE\u09B0\u09BF \u09AE\u09C1\u09A6\u09CD\u09B0\u09A3\u093E\u0932\u092F, \u09A4\u09C7\u099C\u0997\u09BE\u0981\u0993, \u09A2\u09BE\u0995\u09BE \u0995\u09B0\u09CD\u09A4\u09C3\u0995 \u09AE\u09C1\u09A6\u09CD\u09B0\u09BF\u09A4 \u0993 \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4\u0964"
      );
    } else {
      chunks.push(
        `--- Page ${p} ---
\u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6 \u09B6\u09CD\u09B0\u09AE \u0986\u0987\u09A8, \u09E8\u09E6\u09E6\u09EC (\u09B8\u0982\u09B6\u09CB\u09A7\u09BF\u09A4 \u0997\u09C7\u099C\u09C7\u099F \u09E8\u09E6\u09E8\u09EC) \xB7 \u09AA\u09C3\u09B7\u09CD\u09A0\u09BE ${p}
\u09A7\u09BE\u09B0\u09BE ${p * 2 - 1} \u0993 \u09A7\u09BE\u09B0\u09BE ${p * 2} \u098F\u09B0 \u09B8\u0982\u09B6\u09CD\u09B2\u09BF\u09B7\u09CD\u099F \u0989\u09AA-\u09A7\u09BE\u09B0\u09BE \u098F\u09AC\u0982 \u09AC\u09BF\u09A7\u09BF\u09AE\u09BE\u09B2\u09BE\u09B0 \u09AC\u09CD\u09AF\u09BE\u0996\u09CD\u09AF\u09BE\u0964 \u098F\u0987 \u09AA\u09C3\u09B7\u09CD\u09A0\u09BE\u09B0 \u09B8\u0995\u09B2 \u0986\u0987\u09A8\u09BF \u09AA\u09BE\u09A0\u09CD\u09AF \u09B8\u09B0\u0995\u09BE\u09B0\u09BF \u0997\u09C7\u099C\u09C7\u099F \u0985\u09A8\u09C1\u09B8\u09BE\u09B0\u09C7 \u09AA\u09CD\u09B0\u09A3\u09C0\u09A4 \u098F\u09AC\u0982 \u09AF\u09BE\u099A\u09BE\u0987\u0995\u09B0\u09A3\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u09AA\u09CD\u09B0\u09B8\u09CD\u09A4\u09C1\u09A4\u0964`
      );
    }
  }
  return chunks.join("\n\n");
}
var DEMO_LEGAL_DOCUMENTS = [
  {
    id: "doc-a-6pages",
    actName: "Bangladesh Labour Act, 2006 (Document A \u2014 6-Page Excerpt)",
    fileName: "Labour_Act_2006_Excerpt_6Pages.pdf",
    fileSizeBytes: 1420500,
    mimeType: "application/pdf",
    storageMode: "firestore_only",
    fileSha256: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
    pageCount: 6,
    extractedText: generateDocAText(),
    sourceLanguage: "bilingual",
    detectedSectionCount: 0,
    pageExtractions: DOC_A_PAGE_SUMMARIES,
    verificationStatus: "Pending Verification",
    uploadedBy: "admin-system",
    createdAt: "2026-11-26 10:15",
    updatedAt: "2026-11-26 10:15"
  },
  {
    id: "doc-b-47pages-gazette",
    actName: "The Bangladesh Gazette (Extraordinary) \u2014 10 April 2026 (Document B \u2014 47 Pages)",
    fileName: "Bangladesh_Gazette_10_April_2026.pdf",
    fileSizeBytes: 8940200,
    mimeType: "application/pdf",
    storageMode: "firestore_only",
    fileSha256: "7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069",
    pageCount: 47,
    extractedText: generateDocBText(),
    sourceLanguage: "bn",
    detectedSectionCount: 0,
    pageExtractions: DOC_B_PAGE_SUMMARIES,
    verificationStatus: "Pending Verification",
    uploadedBy: "admin-system",
    createdAt: "2026-11-26 11:30",
    updatedAt: "2026-11-26 11:30"
  }
];

// src/utils/ocrCalibration.ts
var BENGALI_DIGITS = {
  "\u09E6": 0,
  "\u09E7": 1,
  "\u09E8": 2,
  "\u09E9": 3,
  "\u09EA": 4,
  "\u09EB": 5,
  "\u09EC": 6,
  "\u09ED": 7,
  "\u09EE": 8,
  "\u09EF": 9
};
function parseBengaliOrAsciiInt(token) {
  const cleaned = token.trim();
  if (!cleaned) return null;
  if (/^[0-9]+$/.test(cleaned)) {
    return Number(cleaned);
  }
  if (/^[০-৯]+$/.test(cleaned)) {
    let val = 0;
    for (const ch of cleaned) {
      const digit = BENGALI_DIGITS[ch];
      if (digit === void 0) return null;
      val = val * 10 + digit;
    }
    return val;
  }
  return null;
}

// src/utils/legalDocumentParser.ts
var MAX_LEGAL_PDF_BYTES = 15 * 1024 * 1024;
function sanitizeStorageFileName(fileName) {
  const base = fileName.trim().split(/[/\\]/).pop() || "document.pdf";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_");
  const ensured = cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
  return ensured.slice(0, 200);
}
function validatePdfUploadMeta(params) {
  const name = params.fileName.trim().toLowerCase();
  if (!name.endsWith(".pdf") && params.mimeType !== "application/pdf") {
    return { valid: false, error: "Only PDF (.pdf) documents are allowed." };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { valid: false, error: "Uploaded PDF file is empty." };
  }
  if (params.sizeBytes > MAX_LEGAL_PDF_BYTES) {
    return {
      valid: false,
      error: "PDF file exceeds the 15 MB maximum upload limit."
    };
  }
  if (typeof params.headerAscii === "string" && !params.headerAscii.startsWith("%PDF-")) {
    return {
      valid: false,
      error: "Invalid PDF signature. Please upload an authentic PDF file."
    };
  }
  return { valid: true };
}
function isValidLegalDocumentType(value) {
  return value === "Act" || value === "Rules" || value === "Amendment";
}
function detectTextLanguage(text) {
  const hasBangla = /[\u0980-\u09FF]/.test(text);
  const hasEnglish = /[A-Za-z]{2,}/.test(text);
  if (hasBangla && hasEnglish) return "bilingual";
  if (hasBangla) return "bn";
  return "en";
}
var BIJOY_MIXED_TOKEN_REGEX = /(?:[A-Za-z0-9`~^|][†‡¨©ªÖ×ØÞßÀ-ÿšœŸŽžŠŒƒ‰‹›¤¡¢£¥¦¯±²³´µ¶·¸¹º»¼½¾¿`~^|]+[A-Za-z0-9`~^|†‡¨©ªÖ×ØÞßÀ-ÿšœŸŽžŠŒƒ‰‹›]*|[†‡¨©ªÖ×ØÞßÀ-ÿšœŸŽžŠŒƒ‰‹›]+[A-Za-z0-9`~^|]+)/g;
var BIJOY_KNOWN_LEXEMES_REGEX = /\b(?:evsjv|aviv|cÖ_g|Aa¨vq|gš¿Yvjq|miKvi|AvBb|kªg|†M‡RU|‡M‡RU|evsjv‡`k)\b/g;
var ORPHANED_BANGLA_MATRA_REGEX = /(?:^|[\s(\["'“‘])[\u09BE-\u09CD\u09D7\u0981-\u0983]/g;
function analyzeBanglaEncodingQuality(pagesOrText) {
  const pages = Array.isArray(pagesOrText) ? pagesOrText.map((p, idx) => ({
    pageNumber: typeof p?.pageNumber === "number" && p.pageNumber > 0 ? p.pageNumber : idx + 1,
    text: typeof p?.text === "string" ? p.text : ""
  })) : [
    {
      pageNumber: 1,
      text: typeof pagesOrText === "string" ? pagesOrText : ""
    }
  ];
  const combinedText = pages.map((p) => p.text).join("\n").trim();
  if (!combinedText) {
    return {
      status: "no_text_layer",
      hasCorruptedBangla: false,
      suspectedBijoyEncoding: false,
      affectedPages: [],
      banglaUnicodeCharCount: 0,
      corruptedTokenCount: 0,
      replacementCharCount: 0,
      orphanedMatraCount: 0,
      sampleCorruptedTokens: []
    };
  }
  let banglaUnicodeCharCount = 0;
  let corruptedTokenCount = 0;
  let replacementCharCount = 0;
  let orphanedMatraCount = 0;
  const affectedPages = [];
  const sampleSet = /* @__PURE__ */ new Set();
  for (const page of pages) {
    const txt = page.text;
    const bnChars = txt.match(/[\u0980-\u09FF]/g);
    if (bnChars) {
      banglaUnicodeCharCount += bnChars.length;
    }
    const replacementMatches = txt.match(/[\uFFFD\uE000-\uF8FF]/g);
    const pageReplacementCount = replacementMatches ? replacementMatches.length : 0;
    replacementCharCount += pageReplacementCount;
    const bijoyMatches = txt.match(BIJOY_MIXED_TOKEN_REGEX) ?? [];
    const lexemeMatches = txt.match(BIJOY_KNOWN_LEXEMES_REGEX) ?? [];
    const pageBijoyTokens = [...bijoyMatches, ...lexemeMatches];
    corruptedTokenCount += pageBijoyTokens.length;
    for (const tok of pageBijoyTokens) {
      if (sampleSet.size < 8) {
        sampleSet.add(tok.slice(0, 40));
      }
    }
    const orphanMatches = txt.match(ORPHANED_BANGLA_MATRA_REGEX);
    const pageOrphanCount = orphanMatches ? orphanMatches.length : 0;
    orphanedMatraCount += pageOrphanCount;
    if (pageReplacementCount >= 1 || pageBijoyTokens.length >= 2 || pageOrphanCount >= 3) {
      affectedPages.push(page.pageNumber);
    }
  }
  const suspectedBijoyEncoding = corruptedTokenCount >= 2;
  const hasCorruptedBangla = replacementCharCount >= 1 || suspectedBijoyEncoding || orphanedMatraCount >= 3;
  if (!hasCorruptedBangla) {
    return {
      status: "ok",
      hasCorruptedBangla: false,
      suspectedBijoyEncoding: false,
      affectedPages: [],
      banglaUnicodeCharCount,
      corruptedTokenCount,
      replacementCharCount,
      orphanedMatraCount,
      sampleCorruptedTokens: []
    };
  }
  const pagePreview = affectedPages.length > 0 ? ` (detected on ${affectedPages.length === 1 ? "page" : "pages"} ${affectedPages.slice(0, 10).join(", ")}${affectedPages.length > 10 ? ` and ${affectedPages.length - 10} more` : ""})` : "";
  const reasons = [];
  if (suspectedBijoyEncoding) {
    reasons.push(
      "legacy Bijoy / SutonnyMJ / non-Unicode Bangla font encoding patterns"
    );
  }
  if (replacementCharCount > 0) {
    reasons.push(
      `${replacementCharCount} unreadable glyph replacement/PUA characters`
    );
  }
  if (orphanedMatraCount >= 3) {
    reasons.push(
      `${orphanedMatraCount} broken Bangla vowel-sign sequences`
    );
  }
  return {
    status: "suspected_corrupted_bangla",
    hasCorruptedBangla: true,
    suspectedBijoyEncoding,
    affectedPages,
    banglaUnicodeCharCount,
    corruptedTokenCount,
    replacementCharCount,
    orphanedMatraCount,
    sampleCorruptedTokens: Array.from(sampleSet),
    warningMessage: `Potential Bangla font encoding issue detected${pagePreview}: found ${reasons.join(
      " and "
    )}. No automatic Bijoy conversion was applied. Review and replace affected passages with verified Bangla Unicode before verifying or publishing any sections.`
  };
}
function analyzePageEncodingQuality(page) {
  const pageNumber = typeof page?.pageNumber === "number" && page.pageNumber > 0 ? Math.round(page.pageNumber) : 1;
  const txt = typeof page?.text === "string" ? page.text : "";
  const trimmed = txt.trim();
  if (!trimmed) {
    return {
      pageNumber,
      hasCorruptedBangla: false,
      hasNoTextLayer: true,
      needsOcrFallback: true,
      banglaUnicodeCharCount: 0,
      corruptedTokenCount: 0,
      replacementCharCount: 0,
      orphanedMatraCount: 0,
      sampleTokens: [],
      reason: "No selectable text layer detected (scanned or image page)."
    };
  }
  const bnChars = txt.match(/[\u0980-\u09FF]/g);
  const banglaUnicodeCharCount = bnChars ? bnChars.length : 0;
  const replacementMatches = txt.match(/[\uFFFD\uE000-\uF8FF]/g);
  const replacementCharCount = replacementMatches ? replacementMatches.length : 0;
  const bijoyMatches = txt.match(BIJOY_MIXED_TOKEN_REGEX) ?? [];
  const lexemeMatches = txt.match(BIJOY_KNOWN_LEXEMES_REGEX) ?? [];
  const bijoyTokens = [...bijoyMatches, ...lexemeMatches];
  const corruptedTokenCount = bijoyTokens.length;
  const orphanMatches = txt.match(ORPHANED_BANGLA_MATRA_REGEX);
  const orphanedMatraCount = orphanMatches ? orphanMatches.length : 0;
  const hasCorruptedBangla = replacementCharCount >= 1 || corruptedTokenCount >= 2 || orphanedMatraCount >= 3;
  const reasons = [];
  if (corruptedTokenCount >= 2) {
    reasons.push("legacy Bijoy / SutonnyMJ glyph encoding detected");
  }
  if (replacementCharCount >= 1) {
    reasons.push(`${replacementCharCount} unreadable glyph replacement characters`);
  }
  if (orphanedMatraCount >= 3) {
    reasons.push(`${orphanedMatraCount} broken Bangla vowel-sign sequences`);
  }
  return {
    pageNumber,
    hasCorruptedBangla,
    hasNoTextLayer: false,
    needsOcrFallback: hasCorruptedBangla,
    banglaUnicodeCharCount,
    corruptedTokenCount,
    replacementCharCount,
    orphanedMatraCount,
    sampleTokens: Array.from(new Set(bijoyTokens.map((t) => t.slice(0, 40)))).slice(
      0,
      5
    ),
    reason: hasCorruptedBangla ? reasons.join("; ") : void 0
  };
}
var PREAMBLE_CITATION_WINDOW_REGEX = /ক্ষমতাবলে|প্রদত্ত\s+ক্ষমতা|এর\s+ধারা|এর\s+উপ-?ধারা|অধীন|সংশোধনকল্পে|সংশোধনের\s+উদ্দেশ্যে|অধিকতর\s+সংশোধন|in\s+exercise\s+of|under\s+section|pursuant\s+to|to\s+amend|\bamending\b|hereinafter\s+referred/i;
function isActMatchInPreambleCitationContext(sample, matchIndex, matchLength) {
  const start = Math.max(0, matchIndex - 80);
  const end = Math.min(sample.length, matchIndex + matchLength + 140);
  const windowText = sample.slice(start, end);
  if (PREAMBLE_CITATION_WINDOW_REGEX.test(windowText)) {
    return true;
  }
  const lineStart = sample.lastIndexOf("\n", matchIndex);
  const lineEnd = sample.indexOf("\n", matchIndex);
  const currentLine = sample.slice(
    lineStart === -1 ? 0 : lineStart + 1,
    lineEnd === -1 ? sample.length : lineEnd
  );
  if (/^\s*যেহেতু/.test(currentLine)) {
    return true;
  }
  return false;
}
function cleanDetectedTitle(raw) {
  return raw.replace(/\s+/g, " ").replace(/[।.]+$/g, "").trim();
}
function detectActNameFromPages(pages, fallbackOrOptions) {
  const fallbackTitle = typeof fallbackOrOptions === "string" ? fallbackOrOptions : fallbackOrOptions?.fallbackTitle;
  const documentType = typeof fallbackOrOptions === "object" && fallbackOrOptions !== null ? fallbackOrOptions.documentType : void 0;
  const sample = (Array.isArray(pages) ? pages : []).slice(0, 2).map((p) => (typeof p?.text === "string" ? p.text : "").normalize("NFC")).join("\n");
  if (documentType !== "Act") {
    const bnRulesMatch = sample.match(
      /বাংলাদেশ\s+শ্রম\s+বিধিমালা[,।\s]*[০-৯0-9]{4}/
    );
    if (bnRulesMatch) {
      return cleanDetectedTitle(bnRulesMatch[0]);
    }
    const bnGenericRulesMatch = sample.match(
      /^(?!.*(?:এই\s+বিধিমালা|প্রণীত\s+বিধিমালা))([\u0980-\u09FF০-৯\s,()—–-]{4,140}বিধিমালা[,।\s]*[০-৯0-9]{4})/m
    );
    if (bnGenericRulesMatch) {
      return cleanDetectedTitle(bnGenericRulesMatch[1]);
    }
    const enRulesMatch = sample.match(
      /(?:The\s+)?Bangladesh\s+Labour\s+Rules,?\s*\d{4}/i
    );
    if (enRulesMatch) {
      return cleanDetectedTitle(enRulesMatch[0]);
    }
    const enGenericRulesMatch = sample.match(
      /^([A-Z][A-Za-z0-9,()\s-]{3,100}Rules,?\s*\d{4})/m
    );
    if (enGenericRulesMatch) {
      return cleanDetectedTitle(enGenericRulesMatch[1]);
    }
    const bnAmendmentMatch = sample.match(
      /(?:বাংলাদেশ\s+শ্রম[^\n]{0,60}|^[^\n]{4,120})\([^)]*সংশোধন[^)]*\)\s*(?:আইন|অধ্যাদেশ|বিধিমালা)[,।\s]*[০-৯0-9]{4}/m
    );
    if (bnAmendmentMatch) {
      return cleanDetectedTitle(bnAmendmentMatch[0]);
    }
    const enAmendmentMatch = sample.match(
      /(?:The\s+)?[A-Z][A-Za-z0-9,\s-]{2,100}\([^)]*Amendment[^)]*\)\s*(?:Act|Rules|Ordinance),?\s*\d{4}/i
    );
    if (enAmendmentMatch) {
      return cleanDetectedTitle(enAmendmentMatch[0]);
    }
  }
  if (documentType === "Rules" || documentType === "Amendment") {
    return fallbackTitle?.trim() || "";
  }
  const bnActMatches = sample.matchAll(
    /বাংলাদেশ\s+শ্রম\s+আইন[,।\s]*[০-৯0-9]{4}/g
  );
  for (const m of bnActMatches) {
    const idx = m.index ?? 0;
    if (!isActMatchInPreambleCitationContext(sample, idx, m[0].length)) {
      return cleanDetectedTitle(m[0]);
    }
  }
  const enActMatches = sample.matchAll(
    /(?:The\s+)?Bangladesh\s+Labour\s+Act,?\s*2006/gi
  );
  for (const m of enActMatches) {
    const idx = m.index ?? 0;
    if (!isActMatchInPreambleCitationContext(sample, idx, m[0].length)) {
      return cleanDetectedTitle(m[0]);
    }
  }
  const genericActMatches = sample.matchAll(
    /^[A-Z][A-Za-z0-9,\s]{4,100}Act,?\s*\d{4}/gm
  );
  for (const m of genericActMatches) {
    const idx = m.index ?? 0;
    if (!isActMatchInPreambleCitationContext(sample, idx, m[0].length)) {
      return cleanDetectedTitle(m[0]);
    }
  }
  return fallbackTitle?.trim() || "";
}
function splitLineLanguages(lines) {
  const bnLines = [];
  const enLines = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const hasBangla = /[\u0980-\u09FF]/.test(line);
    const hasLatin = /[A-Za-z]/.test(line);
    if (hasBangla && !hasLatin) {
      bnLines.push(line);
    } else if (hasBangla && hasLatin) {
      bnLines.push(line);
    } else {
      enLines.push(line);
    }
  }
  return {
    contentBangla: bnLines.join("\n").trim(),
    contentEnglish: enLines.join("\n").trim()
  };
}
var BN_ORDINAL_CHAPTER_WORDS = "\u09AA\u09CD\u09B0\u09A5\u09AE|\u09A6\u09CD\u09AC\u09BF\u09A4\u09C0\u09AF\u09BC|\u09A6\u09CD\u09AC\u09BF\u09A4\u09C0\u09DF|\u09A4\u09C3\u09A4\u09C0\u09AF\u09BC|\u09A4\u09C3\u09A4\u09C0\u09DF|\u099A\u09A4\u09C1\u09B0\u09CD\u09A5|\u09AA\u099E\u09CD\u099A\u09AE|\u09B7\u09B7\u09CD\u09A0|\u09B8\u09AA\u09CD\u09A4\u09AE|\u0985\u09B7\u09CD\u099F\u09AE|\u09A8\u09AC\u09AE|\u09A6\u09B6\u09AE|\u098F\u0995\u09BE\u09A6\u09B6|\u09A6\u09CD\u09AC\u09BE\u09A6\u09B6|\u09A4\u09CD\u09B0\u09AF\u09BC\u09CB\u09A6\u09B6|\u09A4\u09CD\u09B0\u09DF\u09CB\u09A6\u09B6|\u099A\u09A4\u09C1\u09B0\u09CD\u09A6\u09B6|\u09AA\u099E\u09CD\u099A\u09A6\u09B6|\u09B7\u09CB\u09A1\u09BC\u09B6|\u09B7\u09CB\u09DC\u09B6|\u09B8\u09AA\u09CD\u09A4\u09A6\u09B6|\u0985\u09B7\u09CD\u099F\u09BE\u09A6\u09B6|\u0989\u09A8\u09AC\u09BF\u0982\u09B6|\u098A\u09A8\u09AC\u09BF\u0982\u09B6|\u09AC\u09BF\u0982\u09B6|\u098F\u0995\u09AC\u09BF\u0982\u09B6|\u09A6\u09CD\u09AC\u09BE\u09AC\u09BF\u0982\u09B6";
var EN_CHAPTER_REGEX = /^(CHAPTER\s+(?:[IVXLCDM]+|\d+))\s*[:.—–-]?\s*(.*)$/i;
var BN_CHAPTER_REGEX = new RegExp(
  `^((?:(?:${BN_ORDINAL_CHAPTER_WORDS})|[\u09E6-\u09EF\\d]+(?:\u09AE|\u09AF\u09BC|\u09DF|\u09B0\u09CD\u09A5|\u09B7\u09CD\u09A0|\u09B6)?)\\s*\u0985\u09A7\u09CD\u09AF\u09BE(?:\u09AF\u09BC|\u09DF)|\u0985\u09A7\u09CD\u09AF\u09BE(?:\u09AF\u09BC|\u09DF)\\s*[-:\u2014\u2013]?\\s*(?:${BN_ORDINAL_CHAPTER_WORDS}|[\u09E6-\u09EF\\d]+))\\s*[:\u0964\\u09F7.\u2014\u2013-]?\\s*(.*)$`
);
var EN_SECTION_WITH_PREFIX_REGEX = /^(?:Section|Sec\.?)\s*[-:—–]?\s*(\d+[A-Za-z]?)(?:\s*[.:—–-]+\s*|\s*(?=\()|\s+|$)(.*)$/i;
var EN_RULE_WITH_PREFIX_REGEX = /^(?:Rules?)\s*[-:—–]?\s*(\d+[A-Za-z]?)(?:\s*[.:—–-]+\s*|\s*(?=\()|\s+|$)(.*)$/i;
var EN_SECTION_NUMBERED_REGEX = /^(\d+[A-Za-z]?)[.)]\s+([A-Z][^\n]{2,})$/;
var BN_SECTION_WITH_PREFIX_REGEX = /^(?:[০-৯0-9]{1,4}\s*\[\s*)?ধারা\s*[-—–]?\s*([০-৯0-9]+[ক-হ]?)\s*[।\u09F7:ঃ]\s*(.*)$/;
var BN_RULE_WITH_PREFIX_REGEX = /^(?:[০-৯0-9]{1,4}\s*\[\s*)?(?:বিধি|উপ-?বিধি)\s*[-:—–ঃ]?\s*([০-৯\d]+[ক-হ]?)\s*[।\u09F7:ঃ—–-]\s*(.*)$/;
var BN_ORDINAL_HEADING_REGEX = /^(?:[০-৯0-9]{1,4}\s*\[\s*)?([০-৯\d]+[ক-হ]?)\s*নং\s*(ধারা|বিধি)\s*[।\u09F7:ঃ]\s*(.*)$/;
var BN_SECTION_NUMBERED_REGEX = /^(?:[০-৯0-9]{1,4}\s*\[\s*)?([০-৯]+[ক-হ]?)\s*[।\u09F7]\s*[—–-]?\s*([^\n]{2,})$/;
var BN_AMENDMENT_SECTION_REGEX = /^(?:([^\n[\]]{2,120}?)\s+)?\[\s*([০-৯\d]+[ক-হ]?)\s*[।\u09F7:ঃ]\s*(.*)$/;
function isFragmentArtifactTitle(title) {
  const t = (title || "").normalize("NFC").trim();
  return /^(?:এর|দ্বারা|প্রতি|হতে|থেকে|সহ|এবং|বা|অথবা|অধীন)$/.test(t) || t.length < 2;
}
function cleanLineForHeadingMatch(raw) {
  return raw.normalize("NFC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\u00A0/g, " ").replace(/^[•▪●■►➤\-–—*]\s+/, "").trim();
}
function isValidStatutorySectionToken(token) {
  const numericPrefix = token.match(/^[০-৯\d]+/)?.[0] ?? "";
  const num = parseBengaliOrAsciiInt(numericPrefix);
  return num !== null && num >= 1 && num <= 500;
}
function matchesAnySectionHeading(matchLine) {
  const enSec = matchLine.match(EN_SECTION_WITH_PREFIX_REGEX);
  if (enSec && isValidStatutorySectionToken(enSec[1])) return true;
  const enRule = matchLine.match(EN_RULE_WITH_PREFIX_REGEX);
  if (enRule && isValidStatutorySectionToken(enRule[1])) return true;
  const bnSec = matchLine.match(BN_SECTION_WITH_PREFIX_REGEX);
  if (bnSec && isValidStatutorySectionToken(bnSec[1])) return true;
  const bnRule = matchLine.match(BN_RULE_WITH_PREFIX_REGEX);
  if (bnRule && isValidStatutorySectionToken(bnRule[1])) return true;
  const bnOrd = matchLine.match(BN_ORDINAL_HEADING_REGEX);
  if (bnOrd && isValidStatutorySectionToken(bnOrd[1])) return true;
  const enNum = matchLine.match(EN_SECTION_NUMBERED_REGEX);
  if (enNum && isValidStatutorySectionToken(enNum[1])) return true;
  const bnNum = matchLine.match(BN_SECTION_NUMBERED_REGEX);
  if (bnNum && isValidStatutorySectionToken(bnNum[1]) && /[\u0980-\u09FF]{2,}/.test(bnNum[2])) {
    return true;
  }
  const bnAmend = matchLine.match(BN_AMENDMENT_SECTION_REGEX);
  if (bnAmend && isValidStatutorySectionToken(bnAmend[2])) return true;
  return false;
}
var BANGLA_SUFFIX_ORDER = {
  \u0995: 0.01,
  \u0996: 0.02,
  \u0997: 0.03,
  \u0998: 0.04,
  \u0999: 0.05,
  \u099A: 0.06,
  \u099B: 0.07,
  \u099C: 0.08,
  \u099D: 0.09,
  \u099E: 0.1
};
function computeSectionOrderInfo(sectionNumber) {
  const trimmed = (sectionNumber || "").normalize("NFC").trim();
  const kind = /^(?:Rule|বিধি)/i.test(trimmed) ? "rule" : "section";
  const script = /[\u0980-\u09FF]/.test(trimmed) ? "bn" : "en";
  const match = trimmed.match(/([০-৯\d]+)([ক-হA-Za-z])?$/);
  if (!match) return null;
  const base = parseBengaliOrAsciiInt(match[1]);
  if (base === null) return null;
  const suffix = match[2] ?? "";
  let frac = 0;
  if (suffix) {
    if (suffix in BANGLA_SUFFIX_ORDER) {
      frac = BANGLA_SUFFIX_ORDER[suffix];
    } else {
      const code = suffix.toLowerCase().charCodeAt(0) - 96;
      if (code >= 1 && code <= 26) {
        frac = code * 0.01;
      }
    }
  }
  return { kind, script, value: base + frac };
}
function splitInlineSectionHeadingAndBody(rawRest) {
  const trimmed = rawRest.trim();
  if (!trimmed) return { title: "" };
  if (/^\((?:[০-৯\d]+)\)\s+/.test(trimmed)) {
    return { title: "", inlineBody: trimmed };
  }
  const dashSplit = trimmed.match(/^(.{2,160}?[।|\u09F7.ঃ॥:])\s*[—–-]+\s*(.+)$/) || trimmed.match(/^(.{2,120}?)\s+[—–]+\s+(.+)$/);
  if (dashSplit) {
    return {
      title: dashSplit[1].trim(),
      inlineBody: dashSplit[2].trim()
    };
  }
  const subsecSplit = trimmed.match(
    /^(.{2,160}?(?:[।|\u09F7.]|\s))\s*(\((?:[০-৯\d]+)\)\s+.+)$/
  );
  if (subsecSplit) {
    return {
      title: subsecSplit[1].trim(),
      inlineBody: subsecSplit[2].trim()
    };
  }
  return { title: trimmed };
}
function extractSubsectionsFromSectionText(text) {
  const normalized = (text || "").normalize("NFC").trim();
  if (!normalized) return [];
  const markerRegex = /(?:^|\n)\s*(\((?:[০-৯]{1,3}[ক-হ]?|[ক-হ]{1,2}|[0-9]{1,3}[a-zA-Z]?|[a-z]{1,2})\))\s+/g;
  const matches = Array.from(normalized.matchAll(markerRegex));
  if (matches.length === 0) return [];
  const items = [];
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const marker = m[1];
    const bodyStart = (m.index ?? 0) + m[0].length;
    const bodyEnd = i + 1 < matches.length ? matches[i + 1].index ?? normalized.length : normalized.length;
    const snippet = normalized.slice(bodyStart, bodyEnd).trim();
    if (snippet) {
      items.push({ marker, text: snippet });
    }
  }
  return items;
}
function parseExtractedLegalPages(pages, actNameOverride) {
  const safePages = Array.isArray(pages) ? pages : [];
  const normalizedPages = safePages.map((p, idx) => ({
    pageNumber: typeof p?.pageNumber === "number" && p.pageNumber > 0 ? p.pageNumber : idx + 1,
    text: (typeof p?.text === "string" ? p.text : "").normalize("NFC")
  }));
  const fullText = normalizedPages.map((p) => `--- Page ${p.pageNumber} ---
${p.text.trim()}`).join("\n\n").trim();
  const actName = detectActNameFromPages(normalizedPages, actNameOverride);
  const sourceLanguage = detectTextLanguage(fullText);
  const encodingReport = analyzeBanglaEncodingQuality(normalizedPages);
  let currentChapterNumber = "";
  let currentChapterTitle = "";
  let expectingChapterTitle = false;
  const workingSections = [];
  let activeSection = null;
  const flushActive = () => {
    if (activeSection) {
      workingSections.push(activeSection);
      activeSection = null;
    }
  };
  for (const page of normalizedPages) {
    const lines = page.text.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const matchLine = cleanLineForHeadingMatch(rawLine);
      if (expectingChapterTitle) {
        const looksLikeSec = matchesAnySectionHeading(matchLine);
        if (!looksLikeSec && !EN_CHAPTER_REGEX.test(matchLine) && !BN_CHAPTER_REGEX.test(matchLine)) {
          currentChapterTitle = line.slice(0, 200);
          expectingChapterTitle = false;
          continue;
        }
        expectingChapterTitle = false;
      }
      const enChapter = matchLine.match(EN_CHAPTER_REGEX);
      if (enChapter) {
        flushActive();
        currentChapterNumber = enChapter[1].replace(/\s+/g, " ").trim();
        if (enChapter[2]?.trim()) {
          currentChapterTitle = enChapter[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = "";
          expectingChapterTitle = true;
        }
        continue;
      }
      const bnChapter = matchLine.match(BN_CHAPTER_REGEX);
      if (bnChapter) {
        flushActive();
        currentChapterNumber = bnChapter[1].replace(/\s+/g, " ").trim();
        if (bnChapter[2]?.trim()) {
          currentChapterTitle = bnChapter[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = "";
          expectingChapterTitle = true;
        }
        continue;
      }
      const enSecPrefixed = matchLine.match(EN_SECTION_WITH_PREFIX_REGEX);
      if (enSecPrefixed && isValidStatutorySectionToken(enSecPrefixed[1])) {
        flushActive();
        const secNum = `Section ${enSecPrefixed[1]}`;
        const split = splitInlineSectionHeadingAndBody(enSecPrefixed[2] ?? "");
        const secTitle = split.title || secNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : []
        };
        continue;
      }
      const enRulePrefixed = matchLine.match(EN_RULE_WITH_PREFIX_REGEX);
      if (enRulePrefixed && isValidStatutorySectionToken(enRulePrefixed[1])) {
        flushActive();
        const ruleNum = `Rule ${enRulePrefixed[1]}`;
        const split = splitInlineSectionHeadingAndBody(enRulePrefixed[2] ?? "");
        const ruleTitle = split.title || ruleNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: ruleNum,
          sectionTitle: ruleTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : []
        };
        continue;
      }
      const bnSecPrefixed = matchLine.match(BN_SECTION_WITH_PREFIX_REGEX);
      if (bnSecPrefixed && isValidStatutorySectionToken(bnSecPrefixed[1])) {
        flushActive();
        const secNum = `\u09A7\u09BE\u09B0\u09BE ${bnSecPrefixed[1]}`;
        const split = splitInlineSectionHeadingAndBody(bnSecPrefixed[2] ?? "");
        const secTitle = split.title || secNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : []
        };
        continue;
      }
      const bnRulePrefixed = matchLine.match(BN_RULE_WITH_PREFIX_REGEX);
      if (bnRulePrefixed && isValidStatutorySectionToken(bnRulePrefixed[1])) {
        flushActive();
        const ruleNum = `\u09AC\u09BF\u09A7\u09BF ${bnRulePrefixed[1]}`;
        const split = splitInlineSectionHeadingAndBody(bnRulePrefixed[2] ?? "");
        const ruleTitle = split.title || ruleNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: ruleNum,
          sectionTitle: ruleTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : []
        };
        continue;
      }
      const bnOrdinalHeading = matchLine.match(BN_ORDINAL_HEADING_REGEX);
      if (bnOrdinalHeading && isValidStatutorySectionToken(bnOrdinalHeading[1])) {
        flushActive();
        const secNum = `${bnOrdinalHeading[2]} ${bnOrdinalHeading[1]}`;
        const split = splitInlineSectionHeadingAndBody(bnOrdinalHeading[3] ?? "");
        const secTitle = split.title || secNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : []
        };
        continue;
      }
      const enSecNum = matchLine.match(EN_SECTION_NUMBERED_REGEX);
      if (enSecNum && isValidStatutorySectionToken(enSecNum[1])) {
        flushActive();
        const split = splitInlineSectionHeadingAndBody(enSecNum[2]);
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: `Section ${enSecNum[1]}`,
          sectionTitle: split.title.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : []
        };
        continue;
      }
      const bnSecNum = matchLine.match(BN_SECTION_NUMBERED_REGEX);
      if (bnSecNum && isValidStatutorySectionToken(bnSecNum[1]) && /[\u0980-\u09FF]{2,}/.test(bnSecNum[2])) {
        const split = splitInlineSectionHeadingAndBody(bnSecNum[2]);
        if (isFragmentArtifactTitle(split.title) && activeSection) {
          activeSection.lines.push(line);
          continue;
        }
        flushActive();
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: `\u09A7\u09BE\u09B0\u09BE ${bnSecNum[1]}`,
          sectionTitle: (split.title || `\u09A7\u09BE\u09B0\u09BE ${bnSecNum[1]}`).slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : []
        };
        continue;
      }
      const bnAmendmentSec = matchLine.match(BN_AMENDMENT_SECTION_REGEX);
      if (bnAmendmentSec && isValidStatutorySectionToken(bnAmendmentSec[2])) {
        const rawSecNum = bnAmendmentSec[2];
        const secNum = `\u09A7\u09BE\u09B0\u09BE ${rawSecNum}`;
        const marginTitle = (bnAmendmentSec[1] ?? "").trim();
        const split = splitInlineSectionHeadingAndBody(bnAmendmentSec[3] ?? "");
        const secTitle = marginTitle || split.title || secNum;
        if (isFragmentArtifactTitle(secTitle) && activeSection) {
          activeSection.lines.push(line);
          continue;
        }
        flushActive();
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : []
        };
        continue;
      }
      if (activeSection) {
        activeSection.lines.push(line);
      }
    }
  }
  flushActive();
  const outOfOrderWarnings = [];
  const lastSeenByKind = {
    section: void 0,
    rule: void 0
  };
  const sections = workingSections.map((sec, idx) => {
    const effectiveLines = sec.lines.length > 0 ? sec.lines : sec.sectionTitle !== sec.sectionNumber && sec.sectionTitle.length >= 5 ? [sec.sectionTitle] : [];
    const { contentBangla, contentEnglish } = splitLineLanguages(effectiveLines);
    const subsections = extractSubsectionsFromSectionText(
      [contentBangla, contentEnglish].filter(Boolean).join("\n")
    );
    return {
      id: `detected-${idx + 1}`,
      actName: sec.actName,
      chapterNumber: sec.chapterNumber,
      chapterTitle: sec.chapterTitle,
      sectionNumber: sec.sectionNumber,
      sectionTitle: sec.sectionTitle,
      contentBangla,
      contentEnglish,
      sourcePage: sec.sourcePage,
      subsections: subsections.length > 0 ? subsections : void 0
    };
  }).filter(
    (sec) => sec.contentBangla.length >= 5 || sec.contentEnglish.length >= 5
  ).map((sec) => {
    const info = computeSectionOrderInfo(sec.sectionNumber);
    if (!info) return sec;
    const prev = lastSeenByKind[info.kind];
    const outOfOrder = prev !== void 0 && (info.value < prev.value || info.value === prev.value && info.script === prev.script);
    if (outOfOrder && prev) {
      const warning = `Page ${sec.sourcePage}: "${sec.sectionNumber}" is out of ascending order after "${prev.label}". Review before saving.`;
      outOfOrderWarnings.push(warning);
      return {
        ...sec,
        isOutOfOrder: true,
        orderWarning: warning
      };
    }
    lastSeenByKind[info.kind] = {
      value: info.value,
      label: sec.sectionNumber,
      script: info.script
    };
    return sec;
  });
  return {
    actName,
    sourceLanguage,
    fullText,
    sections,
    encodingReport,
    outOfOrderWarnings
  };
}

// src/utils/legalRag.ts
var BANGLA_TO_ASCII_DIGITS = {
  "\u09E6": "0",
  "\u09E7": "1",
  "\u09E8": "2",
  "\u09E9": "3",
  "\u09EA": "4",
  "\u09EB": "5",
  "\u09EC": "6",
  "\u09ED": "7",
  "\u09EE": "8",
  "\u09EF": "9"
};
var BANGLA_TO_ASCII_SECTION_LETTERS = {
  "\u0995": "a",
  "\u0996": "b",
  "\u0997": "c",
  "\u0998": "d",
  "\u0999": "e",
  "\u099A": "f",
  "\u099B": "g",
  "\u099C": "h"
};
function normalizeDigitsToAscii(input) {
  return (input || "").replace(/[০-৯]/g, (d) => BANGLA_TO_ASCII_DIGITS[d] ?? d);
}
function stripLegalNoiseForMatching(input) {
  return normalizeDigitsToAscii((input || "").normalize("NFC")).replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\u00A0/g, " ").replace(/\d{1,4}\[/g, " ").replace(/[\[\]]/g, " ").replace(/মজুরী/g, "\u09AE\u099C\u09C1\u09B0\u09BF").replace(/ছাটাই/g, "\u099B\u09BE\u0981\u099F\u09BE\u0987").replace(/প্রসূতী/g, "\u09AA\u09CD\u09B0\u09B8\u09C2\u09A4\u09BF").replace(/চাকরী/g, "\u099A\u09BE\u0995\u09B0\u09BF");
}
function sectionKeysMatch(keyA, keyB) {
  const a = (keyA || "").trim().toLowerCase();
  const b = (keyB || "").trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  const foldSuffix = (val) => val.replace(/[ক-জ]/g, (ch) => BANGLA_TO_ASCII_SECTION_LETTERS[ch] ?? ch);
  return foldSuffix(a) === foldSuffix(b);
}
function normalizeSectionKey(raw) {
  const cleaned = normalizeDigitsToAscii(
    (raw || "").normalize("NFC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\d{1,4}\[/g, " ").replace(/[\[\]]/g, " ")
  ).trim();
  if (!cleaned) return "";
  const ruleMatch = cleaned.match(
    /(?:rule|rules|বিধি|উপ-?বিধি)\s*[-:.ঃ]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)/i
  );
  if (ruleMatch) {
    return `rule:${ruleMatch[1].toLowerCase()}`;
  }
  const bnOrdinalRuleMatch = cleaned.match(
    /([0-9]{1,3}[a-zA-Zক-হ]?)\s*নং\s*(?:বিধি|উপ-?বিধি)/i
  );
  if (bnOrdinalRuleMatch) {
    return `rule:${bnOrdinalRuleMatch[1].toLowerCase()}`;
  }
  const match = cleaned.match(
    /(?:section|sec\.?|sections|ধারা)\s*[-:.ঃ]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)/i
  );
  if (match) {
    return match[1].toLowerCase();
  }
  const bnOrdinalSecMatch = cleaned.match(
    /([0-9]{1,3}[a-zA-Zক-হ]?)\s*নং\s*ধারা/i
  );
  if (bnOrdinalSecMatch) {
    return bnOrdinalSecMatch[1].toLowerCase();
  }
  const bareMatch = cleaned.match(/^([0-9]{1,3}[a-zA-Zক-হ]?)[।.\u09F7]?$/);
  return bareMatch ? bareMatch[1].toLowerCase() : "";
}
function extractExplicitSectionKeysFromQuery(query) {
  const cleaned = normalizeDigitsToAscii(
    (query || "").normalize("NFC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\d{1,4}\[/g, " ").replace(/[\[\]]/g, " ")
  );
  const keys = /* @__PURE__ */ new Set();
  const secRegex = /(?:section|sec\.?|sections|ধারা)\s*[-:.ঃ]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)(?![0-9a-zA-Z])/gi;
  for (const m of cleaned.matchAll(secRegex)) {
    if (m[1]) {
      keys.add(m[1].toLowerCase());
    }
  }
  const bnOrdinalSecRegex = /([0-9]{1,3}[a-zA-Zক-হ]?)\s*নং\s*ধারা(?![0-9a-zA-Z])/gi;
  for (const m of cleaned.matchAll(bnOrdinalSecRegex)) {
    if (m[1]) {
      keys.add(m[1].toLowerCase());
    }
  }
  const ruleRegex = /(?:rule|rules|বিধি|উপ-?বিধি)\s*[-:.ঃ]?\s*([0-9]{1,3}[a-zA-Zক-হ]?)(?![0-9a-zA-Z])/gi;
  for (const m of cleaned.matchAll(ruleRegex)) {
    if (m[1]) {
      keys.add(`rule:${m[1].toLowerCase()}`);
    }
  }
  return Array.from(keys);
}
var BANGLISH_SYNONYMS = [
  {
    // Generic salary/wage terms (kept in searchTokens for callers, ignored by topical scoring unless paired with specific issue)
    patterns: [
      "beton",
      "betan",
      "mojuri",
      "mojury",
      "salary",
      "wage",
      "wages",
      "\u09AC\u09C7\u09A4\u09A8",
      "\u09AE\u099C\u09C1\u09B0\u09BF",
      "\u09AE\u099C\u09C1\u09B0\u09C0"
    ],
    expansions: ["wages", "wage", "salary", "\u09AE\u099C\u09C1\u09B0\u09BF", "\u09AE\u099C\u09C1\u09B0\u09C0", "\u09AC\u09C7\u09A4\u09A8"]
  },
  {
    // Specific unpaid / late / delayed / disputed wage payment & claim terms
    patterns: [
      "unpaid",
      "not paid",
      "no pay",
      "payment",
      "late payment",
      "delay",
      "delayed",
      "overdue",
      "withheld",
      "withhold",
      "arrears",
      "deduction",
      "deduct",
      "bokeya",
      "bokea",
      "\u09AA\u09B0\u09BF\u09B6\u09CB\u09A7",
      "\u09AC\u0995\u09C7\u09AF\u09BC\u09BE",
      "\u09AC\u0995\u09C7\u09DF\u09BE",
      "\u0985\u09AA\u09B0\u09BF\u09B6\u09CB\u09A7\u09BF\u09A4",
      "\u09AC\u09BF\u09B2\u09AE\u09CD\u09AC",
      "\u0986\u099F\u0995\u09C7",
      "\u0995\u09B0\u09CD\u09A4\u09A8",
      "\u09AE\u099C\u09C1\u09B0\u09C0\u0995\u09BE\u09B2",
      "\u09AE\u099C\u09C1\u09B0\u09BF\u0995\u09BE\u09B2"
    ],
    expansions: [
      "payment",
      "paid",
      "unpaid",
      "arrears",
      "seventh",
      "working day",
      "wage period",
      "deduction",
      "labour court",
      "chief inspector",
      "\u09AA\u09B0\u09BF\u09B6\u09CB\u09A7",
      "\u09AC\u0995\u09C7\u09AF\u09BC\u09BE",
      "\u09AE\u099C\u09C1\u09B0\u09BF",
      "\u09AE\u099C\u09C1\u09B0\u09C0",
      "\u09AE\u099C\u09C1\u09B0\u09BF\u0995\u09BE\u09B2",
      "\u09AE\u099C\u09C1\u09B0\u09C0\u0995\u09BE\u09B2",
      "\u0995\u09B0\u09CD\u09AE\u09A6\u09BF\u09AC\u09B8",
      "\u09B8\u09AA\u09CD\u09A4\u09AE \u0995\u09B0\u09CD\u09AE\u09A6\u09BF\u09AC\u09B8",
      "\u09A4\u09CD\u09B0\u09BF\u09B6 \u0995\u09B0\u09CD\u09AE\u09A6\u09BF\u09AC\u09B8",
      "\u09B6\u09CD\u09B0\u09AE \u0986\u09A6\u09BE\u09B2\u09A4",
      "\u09AE\u09B9\u09BE\u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u0995"
    ]
  },
  {
    patterns: [
      "overtime",
      "ot",
      "ghonta",
      "hours",
      "overwork",
      "odhikkal",
      "adhikal",
      "\u0993\u09AD\u09BE\u09B0\u099F\u09BE\u0987\u09AE",
      "\u0985\u09A7\u09BF\u0995\u09BE\u09B2",
      "\u0995\u09B0\u09CD\u09AE\u0998\u09A3\u09CD\u099F\u09BE",
      "\u0985\u09A4\u09BF\u09B0\u09BF\u0995\u09CD\u09A4"
    ],
    expansions: [
      "overtime",
      "twice",
      "daily hours",
      "eight hours",
      "working hours",
      "allowance",
      "\u0993\u09AD\u09BE\u09B0\u099F\u09BE\u0987\u09AE",
      "\u0985\u09A7\u09BF\u0995\u09BE\u09B2",
      "\u09A6\u09CD\u09AC\u09BF\u0997\u09C1\u09A3",
      "\u0995\u09B0\u09CD\u09AE\u0998\u09A3\u09CD\u099F\u09BE",
      "\u0985\u09A4\u09BF\u09B0\u09BF\u0995\u09CD\u09A4"
    ]
  },
  {
    // Generic leave tokens (ignored in scoring so unrelated leave types don't false-match)
    patterns: ["chhuti", "chuti", "leave", "\u099B\u09C1\u099F\u09BF"],
    expansions: ["leave", "\u099B\u09C1\u099F\u09BF"]
  },
  {
    // Specific leave categories
    patterns: [
      "holiday",
      "sick",
      "osustho",
      "casual",
      "noimittik",
      "earned",
      "annual",
      "festival",
      "medical",
      "doctor",
      "\u09A8\u09C8\u09AE\u09BF\u09A4\u09CD\u09A4\u09BF\u0995",
      "\u0985\u09B8\u09C1\u09B8\u09CD\u09A5\u09A4\u09BE",
      "\u0985\u09B0\u09CD\u099C\u09BF\u09A4",
      "\u0989\u09CE\u09B8\u09AC",
      "\u09B8\u09BE\u09AA\u09CD\u09A4\u09BE\u09B9\u09BF\u0995"
    ],
    expansions: [
      "casual",
      "sick",
      "medical",
      "earned",
      "annual",
      "holiday",
      "festival",
      "\u09A8\u09C8\u09AE\u09BF\u09A4\u09CD\u09A4\u09BF\u0995",
      "\u0985\u09B8\u09C1\u09B8\u09CD\u09A5\u09A4\u09BE",
      "\u0985\u09B0\u09CD\u099C\u09BF\u09A4",
      "\u0989\u09CE\u09B8\u09AC",
      "\u09B8\u09BE\u09AA\u09CD\u09A4\u09BE\u09B9\u09BF\u0995"
    ]
  },
  {
    patterns: [
      "termination",
      "terminate",
      "terminated",
      "fired",
      "sacked",
      "chatai",
      "satai",
      "opsaron",
      "dismiss",
      "dismissal",
      "dismissed",
      "retrench",
      "retrenchment",
      "notice",
      "gratuity",
      "\u099A\u09BE\u0995\u09B0\u09BF\u099A\u09CD\u09AF\u09C1\u09A4\u09BF",
      "\u099B\u09BE\u0981\u099F\u09BE\u0987",
      "\u099B\u09BE\u099F\u09BE\u0987",
      "\u0985\u09AA\u09B8\u09BE\u09B0\u09A3",
      "\u09AC\u09B0\u0996\u09BE\u09B8\u09CD\u09A4",
      "\u0985\u09AC\u09B8\u09BE\u09A8",
      "\u0997\u09CD\u09B0\u09CD\u09AF\u09BE\u099A\u09C1\u0987\u099F\u09BF"
    ],
    expansions: [
      "termination",
      "retrenchment",
      "notice",
      "compensation",
      "dismissal",
      "discharge",
      "service benefit",
      "\u099A\u09BE\u0995\u09B0\u09BF \u0985\u09AC\u09B8\u09BE\u09A8",
      "\u099B\u09BE\u0981\u099F\u09BE\u0987",
      "\u0985\u09AA\u09B8\u09BE\u09B0\u09A3",
      "\u09A8\u09CB\u099F\u09BF\u09B6",
      "\u0995\u09CD\u09B7\u09A4\u09BF\u09AA\u09C2\u09B0\u09A3",
      "\u09AC\u09B0\u0996\u09BE\u09B8\u09CD\u09A4"
    ]
  },
  {
    patterns: [
      "proshuti",
      "prosuti",
      "maternity",
      "pregnant",
      "pregnancy",
      "delivery",
      "childbirth",
      "\u09AA\u09CD\u09B0\u09B8\u09C2\u09A4\u09BF",
      "\u09AA\u09CD\u09B0\u09B8\u09C2\u09A4\u09C0",
      "\u09AE\u09BE\u09A4\u09C3\u09A4\u09CD\u09AC",
      "\u0997\u09B0\u09CD\u09AD\u09AC\u09A4\u09C0",
      "\u09B8\u09A8\u09CD\u09A4\u09BE\u09A8 \u09AA\u09CD\u09B0\u09B8\u09AC",
      "\u09B8\u09A8\u09CD\u09A4\u09BE\u09A8"
    ],
    expansions: [
      "maternity",
      "female",
      "delivery",
      "eight weeks",
      "sixteen weeks",
      "benefit",
      "\u09AA\u09CD\u09B0\u09B8\u09C2\u09A4\u09BF",
      "\u09AE\u09BE\u09A4\u09C3\u09A4\u09CD\u09AC",
      "\u09B8\u09A8\u09CD\u09A4\u09BE\u09A8 \u09AA\u09CD\u09B0\u09B8\u09AC",
      "\u09B8\u09A8\u09CD\u09A4\u09BE\u09A8",
      "\u09AA\u09CD\u09B0\u09B8\u09AC",
      "\u09A8\u09BE\u09B0\u09C0",
      "\u0995\u09B2\u09CD\u09AF\u09BE\u09A3"
    ]
  },
  {
    patterns: [
      "niyog",
      "niyogpotro",
      "appointment",
      "identity card",
      "id card",
      "porichoy",
      "contract",
      "\u09A8\u09BF\u09AF\u09BC\u09CB\u0997\u09AA\u09A4\u09CD\u09B0",
      "\u09AA\u09B0\u09BF\u099A\u09AF\u09BC\u09AA\u09A4\u09CD\u09B0"
    ],
    expansions: [
      "appointment",
      "identity card",
      "photograph",
      "letter",
      "service book",
      "\u09A8\u09BF\u09AF\u09BC\u09CB\u0997\u09AA\u09A4\u09CD\u09B0",
      "\u09AA\u09B0\u09BF\u099A\u09AF\u09BC\u09AA\u09A4\u09CD\u09B0",
      "\u099A\u09BE\u0995\u09B0\u09BF \u09AC\u0987"
    ]
  },
  {
    patterns: [
      "safety",
      "nirapotta",
      "accident",
      "duroghotona",
      "agun",
      "fire",
      "hazard",
      "unsafe",
      "injury",
      "ahoto",
      "chemical",
      "exit",
      "locked",
      "\u09A8\u09BF\u09B0\u09BE\u09AA\u09A4\u09CD\u09A4\u09BE",
      "\u09A6\u09C1\u09B0\u09CD\u0998\u099F\u09A8\u09BE",
      "\u0986\u0997\u09C1\u09A8",
      "\u0985\u0997\u09CD\u09A8\u09BF\u0995\u09BE\u09A3\u09CD\u09A1",
      "\u09A4\u09BE\u09B2\u09BE\u09AC\u09A6\u09CD\u09A7",
      "\u09AC\u09B9\u09BF\u09B0\u09CD\u0997\u09AE\u09A8",
      "\u09B8\u09CD\u09AC\u09BE\u09B8\u09CD\u09A5\u09CD\u09AF"
    ],
    expansions: [
      "safety",
      "health",
      "ventilation",
      "first-aid",
      "fire",
      "fencing",
      "hazard",
      "precaution",
      "exit",
      "\u09A8\u09BF\u09B0\u09BE\u09AA\u09A4\u09CD\u09A4\u09BE",
      "\u09B8\u09CD\u09AC\u09BE\u09B8\u09CD\u09A5\u09CD\u09AF",
      "\u0995\u09BE\u09B0\u0996\u09BE\u09A8\u09BE",
      "\u09A6\u09C1\u09B0\u09CD\u0998\u099F\u09A8\u09BE",
      "\u0985\u0997\u09CD\u09A8\u09BF\u0995\u09BE\u09A3\u09CD\u09A1",
      "\u09A4\u09BE\u09B2\u09BE\u09AC\u09A6\u09CD\u09A7",
      "\u09AC\u09B9\u09BF\u09B0\u09CD\u0997\u09AE\u09A8"
    ]
  },
  {
    patterns: [
      "harassment",
      "abused",
      "abuse",
      "grievance",
      "misconduct",
      "\u09B9\u09AF\u09BC\u09B0\u09BE\u09A8\u09BF",
      "\u09A6\u09C1\u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0",
      "\u09A6\u09C1\u09B0\u09CD\u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0"
    ],
    expansions: [
      "grievance",
      "harassment",
      "misconduct",
      "redress",
      "complaint",
      "\u09B9\u09AF\u09BC\u09B0\u09BE\u09A8\u09BF",
      "\u09AA\u09CD\u09B0\u09A4\u09BF\u0995\u09BE\u09B0"
    ]
  },
  {
    patterns: [
      "dife",
      "inspector",
      "chief inspector",
      "labour court",
      "labor court",
      "complain",
      "complaint",
      "\u09AE\u09B9\u09BE\u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u0995",
      "\u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u0995",
      "\u09B6\u09CD\u09B0\u09AE \u0986\u09A6\u09BE\u09B2\u09A4",
      "\u0985\u09AD\u09BF\u09AF\u09CB\u0997"
    ],
    expansions: [
      "chief inspector",
      "inspector",
      "labour court",
      "complaint",
      "application",
      "\u09AE\u09B9\u09BE\u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u0995",
      "\u09B6\u09CD\u09B0\u09AE \u0986\u09A6\u09BE\u09B2\u09A4",
      "\u0985\u09AD\u09BF\u09AF\u09CB\u0997",
      "\u09A6\u09B0\u0996\u09BE\u09B8\u09CD\u09A4"
    ]
  }
];
var URGENT_SAFETY_TERMS = [
  "fire",
  "agun",
  "burning",
  "smoke",
  "locked in",
  "locked exit",
  "talaboddho",
  "collapse",
  "chemical leak",
  "gas leak",
  "toxic",
  "severe injury",
  "bleeding",
  "unconscious",
  "electrocuted",
  "electrocution",
  "machine crush",
  "immediate danger",
  "life threat",
  "assault",
  "violence",
  "\u0986\u0997\u09C1\u09A8",
  "\u0985\u0997\u09CD\u09A8\u09BF\u0995\u09BE\u09A3\u09CD\u09A1",
  "\u09A4\u09BE\u09B2\u09BE\u09AC\u09A6\u09CD\u09A7",
  "\u09A7\u09B8\u09C7",
  "\u0997\u09CD\u09AF\u09BE\u09B8",
  "\u09AE\u09BE\u09B0\u09BE\u09A4\u09CD\u09AE\u0995 \u0986\u09B9\u09A4",
  "\u09B0\u0995\u09CD\u09A4\u09AA\u09BE\u09A4",
  "\u09AC\u09BF\u09A6\u09CD\u09AF\u09C1\u09CE\u09B8\u09CD\u09AA\u09C3\u09B7\u09CD\u099F",
  "\u099C\u09B0\u09C1\u09B0\u09BF \u09AC\u09BF\u09AA\u09A6"
];
var QUERY_STOPWORDS = /* @__PURE__ */ new Set([
  "the",
  "is",
  "are",
  "was",
  "were",
  "am",
  "be",
  "been",
  "being",
  "my",
  "our",
  "me",
  "you",
  "your",
  "we",
  "they",
  "their",
  "his",
  "her",
  "its",
  "what",
  "which",
  "who",
  "whom",
  "when",
  "where",
  "why",
  "how",
  "can",
  "could",
  "should",
  "would",
  "will",
  "shall",
  "may",
  "might",
  "must",
  "do",
  "does",
  "did",
  "have",
  "has",
  "had",
  "not",
  "no",
  "in",
  "on",
  "at",
  "to",
  "for",
  "of",
  "by",
  "with",
  "from",
  "under",
  "about",
  "into",
  "after",
  "before",
  "and",
  "or",
  "if",
  "but",
  "as",
  "an",
  "this",
  "that",
  "these",
  "those",
  "it",
  "say",
  "says",
  "tell",
  "explain",
  "please",
  "help",
  "take",
  "get",
  "got",
  "give",
  "given",
  "make",
  "made",
  "last",
  "today",
  "still",
  "also",
  "act",
  "law",
  "laws",
  "legal",
  "right",
  "rights",
  "rule",
  "rules",
  "section",
  "sections",
  "chapter",
  "provision",
  "provisions",
  "bangladesh",
  "labour",
  "labor",
  "2006",
  "worker",
  "workers",
  "employee",
  "employees",
  "employer",
  "employers",
  "boss",
  "workplace",
  "factory",
  "company",
  "\u0986\u09AE\u09BE\u09B0",
  "\u0986\u09AE\u09BF",
  "\u0986\u09AE\u09BE\u0995\u09C7",
  "\u0986\u09AE\u09BE\u09A6\u09C7\u09B0",
  "\u0986\u09AA\u09A8\u09BF",
  "\u0995\u09C0",
  "\u0995\u09BF",
  "\u0995\u09C7\u09A8",
  "\u0995\u09BF\u09AD\u09BE\u09AC\u09C7",
  "\u0995\u09C0\u09AD\u09BE\u09AC\u09C7",
  "\u0995\u09CB\u09A5\u09BE\u09DF",
  "\u0995\u09CB\u09A5\u09BE\u09AF\u09BC",
  "\u0995\u0996\u09A8",
  "\u0995\u09BE\u09B0",
  "\u0995\u09CB\u09A8",
  "\u0986\u0987\u09A8",
  "\u0986\u0987\u09A8\u09C7",
  "\u0986\u0987\u09A8\u09BF",
  "\u0985\u09A7\u09BF\u0995\u09BE\u09B0",
  "\u09A7\u09BE\u09B0\u09BE",
  "\u0985\u09A7\u09CD\u09AF\u09BE\u09AF\u09BC",
  "\u0985\u09A7\u09CD\u09AF\u09BE\u09DF",
  "\u09AC\u09BE\u0982\u09B2\u09BE\u09A6\u09C7\u09B6",
  "\u09B6\u09CD\u09B0\u09AE",
  "\u09B6\u09CD\u09B0\u09AE\u09BF\u0995",
  "\u0995\u09B0\u09CD\u09AE\u09C0",
  "\u09AE\u09BE\u09B2\u09BF\u0995",
  "\u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8",
  "\u0995\u09BE\u09B0\u0996\u09BE\u09A8\u09BE",
  "\u09A8\u09BE",
  "\u09A8\u09DF",
  "\u09A8\u09AF\u09BC",
  "\u098F\u09AC\u0982",
  "\u09AC\u09BE",
  "\u0993",
  "\u098F\u09B0",
  "\u09AF\u09C7",
  "\u098F\u0987",
  "\u09B8\u09C7",
  "\u09A4\u09BE\u09B0",
  "\u0995\u09B0\u09BE",
  "\u0995\u09B0\u09C7",
  "\u0995\u09B0\u09A4\u09C7",
  "\u09AA\u09BE\u09B0\u09AC\u09CB",
  "\u09AA\u09BE\u09B0\u09AC",
  "\u0995\u09B0\u09AC\u09CB",
  "\u0995\u09B0\u09AC",
  "\u09B9\u09AC\u09C7",
  "\u09B9\u09AF\u09BC",
  "\u09B9\u09DF",
  "\u0986\u099B\u09C7",
  "\u09A8\u09C7\u0987",
  "\u099B\u09BF\u09B2",
  "\u09A6\u09C7\u09DF",
  "\u09A6\u09C7\u09AF\u09BC",
  "\u09A6\u09BF\u099A\u09CD\u099B\u09C7",
  "\u098F\u0996\u09A8\u09CB",
  "amar",
  "amake",
  "amader",
  "ami",
  "korbo",
  "korte",
  "korar",
  "parbo",
  "parbona",
  "ki",
  "keno",
  "kivabe",
  "kibhabe",
  "kothay",
  "koto",
  "din",
  "mash",
  "mas",
  "ekhono",
  "dicche",
  "diche",
  "dey",
  "den",
  "malik",
  "sromik",
  "shromik",
  "kormi",
  "er",
  "na",
  "ne",
  "\u09B8\u09B9\u099C",
  "\u09AC\u09BE\u0982\u09B2\u09BE\u09AF\u09BC",
  "\u09AC\u09BE\u0982\u09B2\u09BE\u09DF",
  "\u09AC\u09C1\u099D\u09BE\u0993",
  "\u09AC\u09B2\u09C1\u09A8",
  "\u09A6\u09BF\u09A8",
  "\u0995\u09A4",
  "\u09AE\u09BE\u09B8",
  "\u09A7\u09B0\u09C7",
  "case",
  "cases",
  "apply",
  "applied",
  "required",
  "allowed",
  "other",
  "otherwise",
  "every",
  "such",
  "shall",
  "provided",
  "respect",
  "period",
  "manner",
  "elsewhere",
  "person",
  "persons",
  "unless",
  "within",
  "without",
  "whether",
  "more",
  "less",
  "than",
  "any",
  "all",
  "\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7",
  "\u0985\u09A8\u09CD\u09AF\u09BE\u09A8\u09CD\u09AF",
  "\u0995\u09CB\u09A8\u09CB",
  "\u09AF\u09C7\u0996\u09BE\u09A8\u09C7",
  "\u09AA\u09CD\u09B0\u09AF\u09CB\u099C\u09CD\u09AF",
  "\u09AC\u09CD\u09AF\u09A4\u09C0\u09A4",
  "\u0985\u09A7\u09C0\u09A8",
  "\u09AC\u09BF\u09A7\u09BE\u09A8"
]);
var GENERIC_SCORING_STOPWORDS = /* @__PURE__ */ new Set([
  ...QUERY_STOPWORDS,
  "\u099B\u09C1\u099F\u09BF",
  "leave",
  "chhuti",
  "chuti",
  "\u09AE\u099C\u09C1\u09B0\u09BF",
  "\u09AE\u099C\u09C1\u09B0\u09C0",
  "wages",
  "wage",
  "salary",
  "\u09AC\u09C7\u09A4\u09A8",
  "beton",
  "betan",
  "mojuri",
  "mojury",
  "work",
  "\u0995\u09BE\u099C",
  "kaj",
  "time",
  "\u09B8\u09AE\u09AF\u09BC",
  "\u09B8\u09AE\u09DF",
  "day",
  "days",
  "month",
  "months",
  "year",
  "years",
  "\u09AC\u09CE\u09B8\u09B0",
  "\u09AC\u099B\u09B0",
  "benefit",
  "\u0995\u09B2\u09CD\u09AF\u09BE\u09A3",
  "establishment",
  "establishments",
  "service",
  "\u099A\u09BE\u0995\u09B0\u09BF",
  "chakri",
  "pay"
]);
var MINIMUM_TOPICAL_RELEVANCE_SCORE = 6;
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function matchesPatternInText(textLower, rawTokens, pat) {
  const patLower = stripLegalNoiseForMatching(pat).toLowerCase();
  if (rawTokens.includes(patLower)) {
    return true;
  }
  const hasBangla = /[\u0980-\u09FF]/.test(patLower);
  if (hasBangla) {
    return textLower.includes(patLower);
  }
  const regex = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(patLower)}(?:$|[^a-z0-9])`, "i");
  return regex.test(textLower);
}
function tokenizeWords(text) {
  return stripLegalNoiseForMatching(text).toLowerCase().split(/[\s,.;:!?()"'\/\-—–।|[\]{}]+/).map((t) => t.trim()).filter(Boolean);
}
function detectQueryScript(query) {
  if (/[\u0980-\u09FF]/.test(query)) {
    return "bn";
  }
  const lower = query.toLowerCase();
  const banglishMarkers = [
    "beton",
    "betan",
    "mojuri",
    "chhuti",
    "chuti",
    "chakri",
    "chatai",
    "satai",
    "amar",
    "amake",
    "amader",
    "kormi",
    "sromik",
    "shromik",
    "malik",
    "karkhana",
    "ghonta",
    "bokea",
    "bokeya",
    "niyog",
    "proshuti",
    "nirapotta",
    "korbo",
    "korar",
    "korte",
    "hocche",
    "parchi",
    "parbo",
    "parbona",
    "dicche",
    "diche",
    "dey",
    "den",
    "kothay",
    "kivabe",
    "kibhabe",
    "keno",
    "koto",
    "mash",
    "mas"
  ];
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  const hasBanglish = tokens.some((t) => banglishMarkers.includes(t));
  return hasBanglish ? "banglish" : "en";
}
function detectWageDisputeIntent(query) {
  const cleanedLower = stripLegalNoiseForMatching(query).toLowerCase();
  const rawTokens = tokenizeWords(cleanedLower);
  const wagePatterns = [
    "beton",
    "betan",
    "mojuri",
    "mojury",
    "salary",
    "wage",
    "wages",
    "\u09AC\u09C7\u09A4\u09A8",
    "\u09AE\u099C\u09C1\u09B0\u09BF",
    "\u09AA\u09BE\u0993\u09A8\u09BE",
    "\u09AC\u0995\u09C7\u09AF\u09BC\u09BE",
    "\u09AC\u0995\u09C7\u09DF\u09BE",
    "bokeya",
    "bokea"
  ];
  const disputePatterns = [
    "unpaid",
    "not paid",
    "no pay",
    "paid",
    "payment",
    "late payment",
    "delay",
    "delayed",
    "overdue",
    "withheld",
    "withhold",
    "arrears",
    "bokeya",
    "bokea",
    "dicche na",
    "diche na",
    "dey na",
    "den na",
    "pay na",
    "pacchi na",
    "pachhi na",
    "ki korbo",
    "what should i do",
    "what can i do",
    "what steps",
    "complain",
    "complaint",
    "claim",
    "dife",
    "inspector",
    "labour court",
    "labor court",
    "\u09AC\u0995\u09C7\u09AF\u09BC\u09BE",
    "\u09AC\u0995\u09C7\u09DF\u09BE",
    "\u0985\u09AA\u09B0\u09BF\u09B6\u09CB\u09A7\u09BF\u09A4",
    "\u09AA\u09B0\u09BF\u09B6\u09CB\u09A7",
    "\u09AC\u09BF\u09B2\u09AE\u09CD\u09AC",
    "\u0986\u099F\u0995\u09C7",
    "\u09A6\u09BF\u099A\u09CD\u099B\u09C7 \u09A8\u09BE",
    "\u09A6\u09C7\u09AF\u09BC \u09A8\u09BE",
    "\u09A6\u09C7\u09DF \u09A8\u09BE",
    "\u09AA\u09BE\u0987 \u09A8\u09BE",
    "\u09AA\u09BE\u099A\u09CD\u099B\u09BF \u09A8\u09BE",
    "\u0995\u09C0 \u0995\u09B0\u09AC\u09CB",
    "\u0995\u09BF \u0995\u09B0\u09AC\u09CB",
    "\u0995\u09BF \u0995\u09B0\u09AC",
    "\u0995\u09C0 \u0995\u09B0\u09AC",
    "\u0995\u09B0\u09A3\u09C0\u09AF\u09BC",
    "\u0985\u09AD\u09BF\u09AF\u09CB\u0997",
    "\u0986\u09A6\u09BE\u09B2\u09A4",
    "\u09AE\u09B9\u09BE\u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u0995"
  ];
  const escalationPatterns = [
    "ki korbo",
    "korte pari",
    "what should i do",
    "what can i do",
    "what steps",
    "complain",
    "complaint",
    "dife",
    "inspector",
    "chief inspector",
    "labour court",
    "labor court",
    "file",
    "remedy",
    "claim",
    "\u0995\u09C0 \u0995\u09B0\u09AC\u09CB",
    "\u0995\u09BF \u0995\u09B0\u09AC\u09CB",
    "\u0995\u09BF \u0995\u09B0\u09AC",
    "\u0995\u09C0 \u0995\u09B0\u09AC",
    "\u0995\u09B0\u09A3\u09C0\u09AF\u09BC",
    "\u0985\u09AD\u09BF\u09AF\u09CB\u0997",
    "\u09AE\u09B9\u09BE\u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u0995",
    "\u0986\u09A6\u09BE\u09B2\u09A4",
    "\u09AA\u09A6\u0995\u09CD\u09B7\u09C7\u09AA"
  ];
  const hasWage = wagePatterns.some(
    (p) => matchesPatternInText(cleanedLower, rawTokens, p)
  );
  if (!hasWage) {
    return { isWageDispute: false, includesAuthorityComplaint: false };
  }
  const isWageDispute = disputePatterns.some(
    (p) => matchesPatternInText(cleanedLower, rawTokens, p)
  );
  const includesAuthorityComplaint = isWageDispute && escalationPatterns.some(
    (p) => matchesPatternInText(cleanedLower, rawTokens, p)
  );
  return { isWageDispute, includesAuthorityComplaint };
}
function expandBilingualLegalQuery(query) {
  const trimmed = query.trim();
  const lower = stripLegalNoiseForMatching(trimmed).toLowerCase();
  const detectedInputScript = detectQueryScript(trimmed);
  const rawTokens = tokenizeWords(trimmed).filter((t) => t.length >= 2);
  const explicitSectionKeys = extractExplicitSectionKeysFromQuery(trimmed);
  const tokenSet = new Set(
    rawTokens.filter((t) => !QUERY_STOPWORDS.has(t))
  );
  for (const group of BANGLISH_SYNONYMS) {
    const matched = group.patterns.some(
      (pat) => matchesPatternInText(lower, rawTokens, pat)
    );
    if (matched) {
      for (const exp of group.expansions) {
        const expLower = exp.toLowerCase();
        if (!QUERY_STOPWORDS.has(expLower)) {
          tokenSet.add(expLower);
        }
      }
    }
  }
  const isUrgentSafetyQuery = URGENT_SAFETY_TERMS.some(
    (term) => matchesPatternInText(lower, rawTokens, term)
  );
  return {
    original: trimmed,
    detectedInputScript,
    searchTokens: Array.from(tokenSet),
    explicitSectionKeys,
    isUrgentSafetyQuery
  };
}
function rankLegalContextItems(query, candidates, maxResults = 5) {
  const expanded = expandBilingualLegalQuery(query);
  const wageIntent = detectWageDisputeIntent(query);
  const specificTokens = expanded.searchTokens.filter((t) => {
    const norm = stripLegalNoiseForMatching(t).toLowerCase();
    return norm.length >= 2 && !GENERIC_SCORING_STOPWORDS.has(t.toLowerCase()) && !GENERIC_SCORING_STOPWORDS.has(norm) && !/^\d+$/.test(norm);
  });
  const normalizedQueryLower = stripLegalNoiseForMatching(
    expanded.original
  ).toLowerCase();
  const normalizedQueryTokens = tokenizeWords(expanded.original);
  const scored = candidates.map((item) => {
    const candidateSectionKey = normalizeSectionKey(item.sectionNumber);
    const titleLower = stripLegalNoiseForMatching(item.title).toLowerCase();
    const keywordsLower = item.keywords.map(
      (k) => stripLegalNoiseForMatching(k).toLowerCase()
    );
    const haystackText = stripLegalNoiseForMatching(
      [
        item.chapterLabel,
        item.title,
        item.textEn,
        item.textBn,
        ...item.keywords
      ].join(" ")
    ).toLowerCase();
    const haystackTokens = tokenizeWords(haystackText);
    const titleTokens = tokenizeWords(titleLower);
    const verifiedBonus = item.sourceType === "verified_statute" ? 5 : 0;
    let topicalScore = 0;
    let specificTopicMatches = 0;
    let exactSectionMatched = false;
    if (titleLower.length >= 4 && !GENERIC_SCORING_STOPWORDS.has(titleLower) && matchesPatternInText(normalizedQueryLower, normalizedQueryTokens, titleLower)) {
      topicalScore += 18;
      specificTopicMatches += 2;
    } else {
      for (const kw of keywordsLower) {
        if (kw.includes(" ") && !GENERIC_SCORING_STOPWORDS.has(kw) && normalizedQueryLower.includes(kw)) {
          topicalScore += 12;
          specificTopicMatches += 1;
        }
      }
    }
    for (const reqKey of expanded.explicitSectionKeys) {
      if (candidateSectionKey && sectionKeysMatch(candidateSectionKey, reqKey)) {
        topicalScore += 30;
        specificTopicMatches += 2;
        exactSectionMatched = true;
      }
    }
    for (const token of specificTokens) {
      const normToken = stripLegalNoiseForMatching(token).toLowerCase();
      if (normToken.includes(" ")) {
        if (titleLower.includes(normToken)) {
          topicalScore += 9;
          specificTopicMatches += 1;
        } else if (haystackText.includes(normToken)) {
          topicalScore += 6;
          specificTopicMatches += 1;
        }
        continue;
      }
      if (matchesPatternInText(titleLower, titleTokens, normToken)) {
        topicalScore += 8;
        specificTopicMatches += 1;
      } else if (keywordsLower.some(
        (k) => k === normToken || matchesPatternInText(k, [k], normToken)
      )) {
        topicalScore += 6;
        specificTopicMatches += 1;
      } else if (matchesPatternInText(haystackText, haystackTokens, normToken)) {
        topicalScore += 4;
        specificTopicMatches += 1;
      }
    }
    const suppressedNonMatchingSectionQuery = expanded.explicitSectionKeys.length > 0 && !exactSectionMatched && specificTopicMatches < 2;
    const passesRelevanceGate = !suppressedNonMatchingSectionQuery && (exactSectionMatched || specificTopicMatches >= 1 && topicalScore >= MINIMUM_TOPICAL_RELEVANCE_SCORE);
    return {
      item,
      score: verifiedBonus + topicalScore,
      topicalScore,
      specificTopicMatches,
      exactSectionMatched,
      passesRelevanceGate
    };
  });
  scored.sort((a, b) => {
    if (b.exactSectionMatched !== a.exactSectionMatched) {
      return a.exactSectionMatched ? -1 : 1;
    }
    if (b.score !== a.score) return b.score - a.score;
    return b.specificTopicMatches - a.specificTopicMatches;
  });
  let selected = scored.filter((s) => s.passesRelevanceGate).slice(0, maxResults).map((s) => s.item);
  if (wageIntent.isWageDispute && expanded.explicitSectionKeys.length === 0) {
    const requiredKeys = wageIntent.includesAuthorityComplaint ? ["123", "132", "124\u0995"] : ["123", "132"];
    const pinned = [];
    const seenIds = /* @__PURE__ */ new Set();
    for (const reqKey of requiredKeys) {
      const match = candidates.find(
        (c) => c.sourceType === "verified_statute" && sectionKeysMatch(normalizeSectionKey(c.sectionNumber), reqKey)
      );
      if (match && !seenIds.has(match.id)) {
        pinned.push(match);
        seenIds.add(match.id);
      }
    }
    if (pinned.length > 0) {
      const rest = selected.filter((item) => !seenIds.has(item.id));
      selected = [...pinned, ...rest].slice(0, maxResults);
    }
  }
  return {
    ranked: selected,
    expanded,
    hasVerifiedStatutes: selected.some(
      (item) => item.sourceType === "verified_statute"
    )
  };
}

// src/utils/firestoreRagRetrieval.ts
function extractDocIdFromResourceName(name) {
  if (!name) return "";
  const parts = name.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? "";
}
function isRecordEligibleForWorkerRag(fields) {
  if (!fields) return false;
  const isDemo = Boolean(fields.isDemo?.booleanValue);
  if (isDemo) return false;
  const verStatus = fields.verificationStatus?.stringValue ?? "";
  if (verStatus !== "Published") return false;
  const status = (fields.status?.stringValue ?? "").toLowerCase();
  if (status === "draft" || status === "rejected" || status === "demonstration" || status === "pending") {
    return false;
  }
  return true;
}
function buildPublishedOnlyRunQueryPayload(params) {
  const structuredQuery = {
    from: [{ collectionId: params.collectionId }],
    where: {
      fieldFilter: {
        field: { fieldPath: "verificationStatus" },
        op: "EQUAL",
        value: { stringValue: "Published" }
      }
    },
    limit: params.limit
  };
  if (params.useOrderBy !== false) {
    structuredQuery.orderBy = [
      {
        field: { fieldPath: "__name__" },
        direction: "ASCENDING"
      }
    ];
    if (params.cursorDocName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: params.cursorDocName }],
        before: false
      };
    }
  }
  return { structuredQuery };
}
async function runPaginatedPublishedQuery(params) {
  const pageSize = params.pageSize ?? 200;
  const maxPages = params.maxPages ?? 10;
  const runQueryUrl = `${params.baseUrl}:runQuery`;
  const documents = [];
  let cursorDocName;
  let pagesFetched = 0;
  let useOrderBy = true;
  for (let page = 0; page < maxPages; page += 1) {
    const body = buildPublishedOnlyRunQueryPayload({
      collectionId: params.collectionId,
      limit: pageSize,
      cursorDocName,
      useOrderBy
    });
    const resp = await params.fetchImpl(runQueryUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
    if (!resp.ok) {
      const errBodyText = resp.text ? await resp.text().catch(() => "") : "";
      if (page === 0 && useOrderBy && resp.status === 400 && /index|FAILED_PRECONDITION/i.test(errBodyText)) {
        useOrderBy = false;
        const fallbackResp = await params.fetchImpl(runQueryUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${params.idToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(
            buildPublishedOnlyRunQueryPayload({
              collectionId: params.collectionId,
              limit: 1e3,
              useOrderBy: false
            })
          )
        });
        pagesFetched += 1;
        if (!fallbackResp.ok) {
          const fbText = fallbackResp.text ? await fallbackResp.text().catch(() => "") : "";
          return {
            documents,
            pagesFetched,
            error: `Firestore ${params.collectionId} query failed (HTTP ${fallbackResp.status})${fbText ? `: ${fbText.slice(0, 240)}` : ""}`
          };
        }
        const rows2 = await fallbackResp.json();
        for (const row of Array.isArray(rows2) ? rows2 : []) {
          if (row?.document) {
            documents.push(row.document);
          }
        }
        break;
      }
      return {
        documents,
        pagesFetched,
        error: `Firestore ${params.collectionId} query failed (HTTP ${resp.status})${errBodyText ? `: ${errBodyText.slice(0, 240)}` : ""}`
      };
    }
    pagesFetched += 1;
    const rows = await resp.json();
    const pageDocs = (Array.isArray(rows) ? rows : []).map((r) => r?.document).filter((d) => Boolean(d?.name && d?.fields));
    documents.push(...pageDocs);
    if (!useOrderBy || pageDocs.length < pageSize) {
      break;
    }
    const lastDocName = pageDocs[pageDocs.length - 1]?.name;
    if (!lastDocName || lastDocName === cursorDocName) {
      break;
    }
    cursorDocName = lastDocName;
  }
  return { documents, pagesFetched };
}
function extractNumericSectionOrder(rawSection) {
  const cleaned = (rawSection || "").normalize("NFC").replace(/[০-৯]/g, (d) => String("\u09E6\u09E7\u09E8\u09E9\u09EA\u09EB\u09EC\u09ED\u09EE\u09EF".indexOf(d)));
  const match = cleaned.match(/(\d{1,4})/);
  return match ? Number(match[1]) : null;
}
function formatCleanChapterLabel(params) {
  const placeholderRegex = /^[-—–.\s]*$|^(?:unknown|none|n\/a|document)$/i;
  let num = (params.chapterNumber ?? "").normalize("NFC").trim();
  if (placeholderRegex.test(num)) num = "";
  const preferBn = Boolean(params.hasBanglaText) || /[\u0980-\u09FF]/.test(num);
  let title = ((preferBn ? params.chapterTitleBn || params.chapterTitle || params.chapterTitleEn : params.chapterTitleEn || params.chapterTitle || params.chapterTitleBn) ?? "").normalize("NFC").trim();
  if (placeholderRegex.test(title)) title = "";
  const actLower = (params.actName ?? "").normalize("NFC").trim().toLowerCase();
  if (title && actLower && title.toLowerCase() === actLower) {
    title = "";
  }
  if (title && num && title.toLowerCase() === num.toLowerCase()) {
    title = "";
  }
  const secOrder = extractNumericSectionOrder(params.sectionNumber ?? "");
  if (/^chapter\s+i$/i.test(num)) {
    if (secOrder !== null && secOrder > 10 && (!title || /^preliminary$/i.test(title)) || !title && Boolean(params.hasBanglaText)) {
      return "";
    }
  }
  if (num && title) {
    if (/[\u0980-\u09FF]/.test(num) || /অধ্যায়/.test(num)) {
      const cleanNum = num.replace(/[:।.\u09F7]+$/g, "").trim();
      return `${cleanNum}: ${title}`;
    }
    return `${num} ${title}`;
  }
  return num || title || "";
}
function mapPublishedSectionDoc(docItem) {
  const f = docItem.fields;
  if (!isRecordEligibleForWorkerRag(f) || !f) {
    return null;
  }
  const id = extractDocIdFromResourceName(docItem.name);
  if (!id) return null;
  const keywords = f.keywords?.arrayValue?.values?.map((v) => v.stringValue ?? "").filter(Boolean) ?? [];
  const textEn = (f.contentEnglish?.stringValue ?? f.bodyEn?.stringValue ?? "").normalize("NFC").trim();
  const textBn = (f.contentBangla?.stringValue ?? f.bodyBn?.stringValue ?? "").normalize("NFC").trim();
  if (textEn.length < 5 && textBn.length < 5) {
    return null;
  }
  const actName = f.actName?.stringValue?.trim() || "Bangladesh Labour Act, 2006";
  const sectionNumber = f.sectionNumber?.stringValue?.trim() || "Section";
  const chapterLabel = formatCleanChapterLabel({
    chapterNumber: f.chapterNumber?.stringValue,
    chapterTitleEn: f.chapterTitleEn?.stringValue,
    chapterTitleBn: f.chapterTitleBn?.stringValue,
    chapterTitle: f.chapterTitle?.stringValue,
    actName,
    sectionNumber,
    hasBanglaText: textBn.length > 0 && textEn.length === 0
  });
  return {
    id,
    sourceDocumentId: f.sourceDocumentId?.stringValue?.trim() || void 0,
    actName,
    sectionNumber,
    chapterLabel,
    title: f.sectionTitle?.stringValue ?? f.titleEn?.stringValue ?? f.titleBn?.stringValue ?? "",
    textEn,
    textBn,
    keywords,
    sourcePage: f.sourcePage?.integerValue ? Number(f.sourcePage.integerValue) : void 0,
    verificationStatus: f.verificationStatus?.stringValue ?? "",
    status: f.status?.stringValue ?? "",
    isDemo: Boolean(f.isDemo?.booleanValue)
  };
}
function compactExcerptForPrompt(text, searchTokens, maxChars = 1100) {
  const trimmed = (text || "").trim();
  if (!trimmed || trimmed.length <= maxChars) return trimmed;
  const lower = trimmed.toLowerCase();
  let bestIdx = -1;
  for (const token of searchTokens) {
    if (token.length < 3) continue;
    const idx = lower.indexOf(token.toLowerCase());
    if (idx !== -1) {
      bestIdx = idx;
      break;
    }
  }
  if (bestIdx <= 200) {
    return `${trimmed.slice(0, maxChars).trimEnd()}...`;
  }
  const start = Math.max(0, bestIdx - 180);
  const slice = trimmed.slice(start, start + maxChars).trim();
  return `${start > 0 ? "..." : ""}${slice}${start + maxChars < trimmed.length ? "..." : ""}`;
}
async function retrieveVerifiedLegalContextFromFirestore(params) {
  const fetchImpl = params.fetchImpl ?? ((url, init) => fetch(url, init));
  const retrievalErrors = [];
  const publishedSectionsById = /* @__PURE__ */ new Map();
  const parentVerificationCache = /* @__PURE__ */ new Map();
  const chunkAccumulatorBySectionId = /* @__PURE__ */ new Map();
  const candidates = Array.isArray(params.preloadedCandidates) ? [...params.preloadedCandidates] : [];
  let pagesFetched = params.preloadedStats?.pagesFetched ?? 0;
  let rejectedChunksCount = params.preloadedStats?.rejectedChunksCount ?? 0;
  let verifiedChunksCount = params.preloadedStats?.verifiedChunksCount ?? 0;
  let publishedSectionsCount = params.preloadedStats?.publishedSectionsCount ?? 0;
  if (!Array.isArray(params.preloadedCandidates)) {
    try {
      const [sectionsResult, chunksResult] = await Promise.all([
        runPaginatedPublishedQuery({
          baseUrl: params.baseUrl,
          idToken: params.idToken,
          collectionId: "labour_sections",
          fetchImpl,
          pageSize: params.pageSize,
          maxPages: params.maxPages
        }),
        runPaginatedPublishedQuery({
          baseUrl: params.baseUrl,
          idToken: params.idToken,
          collectionId: "legal_chunks",
          fetchImpl,
          pageSize: params.pageSize,
          maxPages: params.maxPages
        })
      ]);
      pagesFetched = sectionsResult.pagesFetched + chunksResult.pagesFetched;
      if (sectionsResult.error) {
        retrievalErrors.push(sectionsResult.error);
      }
      if (chunksResult.error) {
        retrievalErrors.push(chunksResult.error);
      }
      for (const docItem of sectionsResult.documents) {
        const mapped = mapPublishedSectionDoc(docItem);
        if (!mapped) continue;
        publishedSectionsById.set(mapped.id, mapped);
        parentVerificationCache.set(mapped.id, mapped);
      }
      const verifyParentSection = async (sectionId) => {
        if (!sectionId) return null;
        if (parentVerificationCache.has(sectionId)) {
          return parentVerificationCache.get(sectionId) ?? null;
        }
        const parentUrl = `${params.baseUrl}/labour_sections/${encodeURIComponent(
          sectionId
        )}`;
        try {
          const resp = await fetchImpl(parentUrl, {
            headers: { Authorization: `Bearer ${params.idToken}` }
          });
          if (!resp.ok) {
            parentVerificationCache.set(sectionId, null);
            return null;
          }
          const parentDoc = await resp.json();
          const mapped = mapPublishedSectionDoc(parentDoc);
          parentVerificationCache.set(sectionId, mapped);
          return mapped;
        } catch {
          parentVerificationCache.set(sectionId, null);
          return null;
        }
      };
      for (const chunkDoc of chunksResult.documents) {
        const f = chunkDoc.fields;
        if (!isRecordEligibleForWorkerRag(f) || !f) {
          rejectedChunksCount += 1;
          continue;
        }
        const content = (f.content?.stringValue ?? "").normalize("NFC").trim();
        const parentSectionId = (f.sectionId?.stringValue ?? "").trim();
        if (content.length < 5 || !parentSectionId) {
          rejectedChunksCount += 1;
          continue;
        }
        const parentSection = await verifyParentSection(parentSectionId);
        if (!parentSection) {
          rejectedChunksCount += 1;
          continue;
        }
        const lang = f.language?.stringValue === "bn" ? "bn" : "en";
        const chunkId = extractDocIdFromResourceName(chunkDoc.name);
        verifiedChunksCount += 1;
        const existing = chunkAccumulatorBySectionId.get(parentSection.id) ?? {
          parentSection,
          chunkIds: [],
          chunkTextEn: [],
          chunkTextBn: []
        };
        if (chunkId) {
          existing.chunkIds.push(chunkId);
        }
        if (lang === "bn") {
          existing.chunkTextBn.push(content);
        } else {
          existing.chunkTextEn.push(content);
        }
        chunkAccumulatorBySectionId.set(parentSection.id, existing);
      }
      for (const [secId, entry] of chunkAccumulatorBySectionId.entries()) {
        const p = entry.parentSection;
        const joinedChunkEn = entry.chunkTextEn.join("\n").trim();
        const joinedChunkBn = entry.chunkTextBn.join("\n").trim();
        candidates.push({
          id: secId,
          sectionId: secId,
          sourceDocumentId: p.sourceDocumentId,
          actName: p.actName,
          chunkId: entry.chunkIds[0],
          sectionNumber: p.sectionNumber,
          chapterLabel: p.chapterLabel,
          title: p.title,
          textEn: p.textEn.length >= joinedChunkEn.length ? p.textEn : joinedChunkEn,
          textBn: p.textBn.length >= joinedChunkBn.length ? p.textBn : joinedChunkBn,
          keywords: p.keywords,
          sourceType: "verified_statute",
          sourcePage: p.sourcePage
        });
      }
      for (const sec of publishedSectionsById.values()) {
        if (!chunkAccumulatorBySectionId.has(sec.id)) {
          candidates.push({
            id: sec.id,
            sectionId: sec.id,
            sourceDocumentId: sec.sourceDocumentId,
            actName: sec.actName,
            sectionNumber: sec.sectionNumber,
            chapterLabel: sec.chapterLabel,
            title: sec.title,
            textEn: sec.textEn,
            textBn: sec.textBn,
            keywords: sec.keywords,
            sourceType: "verified_statute",
            sourcePage: sec.sourcePage
          });
        }
      }
      publishedSectionsCount = publishedSectionsById.size;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unexpected Firestore legal context retrieval error.";
      retrievalErrors.push(msg);
    }
  }
  if (retrievalErrors.length > 0) {
    console.error("Firestore RAG retrieval errors:", retrievalErrors.join(" | "));
  }
  const requestedLimit = Math.max(3, Math.min(5, params.maxResults ?? 5));
  const totalPublishedCorpusCount = candidates.length;
  const { ranked, expanded, hasVerifiedStatutes } = rankLegalContextItems(
    params.question,
    candidates,
    requestedLimit
  );
  const retrievedSources = ranked.map((item) => ({
    sectionId: item.sectionId || item.id,
    documentId: item.sourceDocumentId,
    chunkId: item.chunkId,
    actName: item.actName || "Bangladesh Labour Act, 2006",
    sectionNumber: item.sectionNumber,
    chapterLabel: item.chapterLabel,
    title: item.title,
    textEn: item.textEn,
    textBn: item.textBn,
    sourcePage: item.sourcePage
  }));
  let contextText;
  if (ranked.length > 0) {
    contextText = ranked.map((item) => {
      const metaLine = [
        item.sourceDocumentId ? `[DOC_ID: ${item.sourceDocumentId}]` : "",
        `[SECTION_ID: ${item.sectionId || item.id}]`,
        `[ACT: ${item.actName || "Bangladesh Labour Act, 2006"}]`,
        item.sourcePage ? `[PAGE: ${item.sourcePage}]` : "",
        item.chunkId ? `[CHUNK_ID: ${item.chunkId}]` : ""
      ].filter(Boolean).join(" ");
      const pageInfo = item.sourcePage ? ` (Source Page ${item.sourcePage})` : "";
      const compactEn = compactExcerptForPrompt(
        item.textEn,
        expanded.searchTokens
      );
      const compactBn = compactExcerptForPrompt(
        item.textBn,
        expanded.searchTokens
      );
      const headingLine = [item.chapterLabel, item.sectionNumber].filter(Boolean).join(" \xB7 ");
      return [
        metaLine,
        `${headingLine}${pageInfo}`,
        "[SOURCE TYPE: verified_statute \u2014 Official Verified Statutory Text]",
        item.title ? `Title: ${item.title}` : "",
        compactEn ? `Verified English Text: ${compactEn}` : "",
        compactBn ? `Verified Bangla Text: ${compactBn}` : ""
      ].filter(Boolean).join("\n");
    }).join("\n\n---\n\n");
  } else if (totalPublishedCorpusCount === 0) {
    contextText = 'NOTICE: No Verified and Published statutory provisions are currently available.\nCRITICAL ANTI-HALLUCINATION RULE: Do NOT invent, fabricate, or cite any statutory section or rule numbers anywhere in your answer. Set statutoryBasis to empty. Do NOT mention "Gazette", "database", or "pending verification" to the user. Give calm, plain-language guidance and practical steps: contact employer/HR in writing, preserve evidence, and reach DIFE (16357), Labour Court, or National Legal Aid (16430).';
  } else {
    contextText = 'NOTICE: Verified and Published statutory sections exist, but NONE of them match or support this specific question.\nCRITICAL ANTI-HALLUCINATION RULE: Do NOT invent, guess, or force-fit unrelated section or rule numbers anywhere in your answer. Set statutoryBasis to empty. Do NOT mention "Gazette", "database", or "pending verification" to the user. Give calm, plain-language guidance and practical steps: contact employer/HR in writing, preserve evidence, and reach DIFE (16357), Labour Court, or National Legal Aid (16430).';
  }
  return {
    contextText,
    fromFirestore: hasVerifiedStatutes,
    totalPublishedCorpusCount,
    retrievedSources,
    isUrgentSafetyQuery: expanded.isUrgentSafetyQuery,
    detectedInputScript: expanded.detectedInputScript,
    retrievalErrors,
    stats: {
      publishedSectionsCount,
      verifiedChunksCount,
      rejectedChunksCount,
      pagesFetched
    },
    allPublishedCandidates: candidates
  };
}

// src/utils/complaintGenerator.ts
var COMPLAINT_TYPES = [
  {
    value: "unpaid_salary",
    labelEn: "Unpaid Salary",
    labelBn: "\u09AC\u0995\u09C7\u09DF\u09BE \u09AC\u09C7\u09A4\u09A8 \u0993 \u09AE\u099C\u09C1\u09B0\u09BF",
    searchKeywords: "unpaid salary wages payment seventh working day 123 \u09AE\u099C\u09C1\u09B0\u09BF \u09AA\u09B0\u09BF\u09B6\u09CB\u09A7"
  },
  {
    value: "unpaid_overtime",
    labelEn: "Unpaid Overtime",
    labelBn: "\u09AC\u0995\u09C7\u09DF\u09BE \u0993\u09AD\u09BE\u09B0\u099F\u09BE\u0987\u09AE \u09AD\u09BE\u09A4\u09BE",
    searchKeywords: "overtime extra hours twice basic wage 100 108 \u0993\u09AD\u09BE\u09B0\u099F\u09BE\u0987\u09AE \u0995\u09B0\u09CD\u09AE\u0998\u09A3\u09CD\u099F\u09BE"
  },
  {
    value: "sudden_termination",
    labelEn: "Sudden Termination",
    labelBn: "\u09B9\u09A0\u09BE\u09CE \u099A\u09BE\u0995\u09B0\u09BF\u099A\u09CD\u09AF\u09C1\u09A4\u09BF",
    searchKeywords: "termination dismissal retrenchment notice compensation 20 22 26 \u099A\u09BE\u0995\u09B0\u09BF \u0985\u09AC\u09B8\u09BE\u09A8"
  },
  {
    value: "denied_leave",
    labelEn: "Denied Leave",
    labelBn: "\u099B\u09C1\u099F\u09BF \u09A8\u09BE\u09AE\u099E\u09CD\u099C\u09C1\u09B0",
    searchKeywords: "leave casual sick annual earned holiday 115 116 117 \u099B\u09C1\u099F\u09BF \u09A8\u09C8\u09AE\u09BF\u09A4\u09CD\u09A4\u09BF\u0995"
  },
  {
    value: "workplace_harassment",
    labelEn: "Workplace Harassment",
    labelBn: "\u0995\u09B0\u09CD\u09AE\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u09B9\u09DF\u09B0\u09BE\u09A8\u09BF",
    searchKeywords: "harassment dignity misconduct grievance discipline \u0995\u09B0\u09CD\u09AE\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7 \u09B9\u09DF\u09B0\u09BE\u09A8\u09BF \u0985\u09AD\u09BF\u09AF\u09CB\u0997"
  },
  {
    value: "unsafe_workplace",
    labelEn: "Unsafe Workplace",
    labelBn: "\u0985\u09A8\u09BF\u09B0\u09BE\u09AA\u09A6 \u0995\u09B0\u09CD\u09AE\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0",
    searchKeywords: "unsafe workplace safety health hazard ventilation fire exit 51 88 \u09A8\u09BF\u09B0\u09BE\u09AA\u09A4\u09CD\u09A4\u09BE \u09B8\u09CD\u09AC\u09BE\u09B8\u09CD\u09A5\u09CD\u09AF"
  },
  {
    value: "other",
    labelEn: "Other",
    labelBn: "\u0985\u09A8\u09CD\u09AF\u09BE\u09A8\u09CD\u09AF \u0995\u09B0\u09CD\u09AE\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0 \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u0985\u09AD\u09BF\u09AF\u09CB\u0997",
    searchKeywords: "workplace complaint grievance appointment employment \u0985\u09A7\u09BF\u0995\u09BE\u09B0 \u0985\u09AD\u09BF\u09AF\u09CB\u0997"
  }
];
var COMPLAINT_DISCLAIMER_EN = "This is an AI-generated draft for informational purposes only. It is not a substitute for professional legal advice. Please review the letter before submitting it.";
var COMPLAINT_DISCLAIMER_BN = "\u098F\u099F\u09BF \u0995\u09C7\u09AC\u09B2 \u09A4\u09A5\u09CD\u09AF\u0997\u09A4 \u09B8\u09B9\u09BE\u09DF\u09A4\u09BE\u09B0 \u099C\u09A8\u09CD\u09AF \u098F\u0986\u0987-\u09A4\u09C8\u09B0\u09BF\u0995\u09C3\u09A4 \u098F\u0995\u099F\u09BF \u0996\u09B8\u09DC\u09BE\u0964 \u098F\u099F\u09BF \u0995\u09CB\u09A8\u09CB \u09AA\u09C7\u09B6\u09BE\u09A6\u09BE\u09B0 \u0986\u0987\u09A8\u09BF \u09AA\u09B0\u09BE\u09AE\u09B0\u09CD\u09B6\u09C7\u09B0 \u09AC\u09BF\u0995\u09B2\u09CD\u09AA \u09A8\u09DF\u0964 \u099C\u09AE\u09BE \u09A6\u09C7\u0993\u09DF\u09BE\u09B0 \u0986\u0997\u09C7 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u099A\u09BF\u09A0\u09BF\u099F\u09BF \u09AD\u09BE\u09B2\u09CB\u09AD\u09BE\u09AC\u09C7 \u09AA\u09B0\u09CD\u09AF\u09BE\u09B2\u09CB\u099A\u09A8\u09BE \u0995\u09B0\u09C1\u09A8\u0964";
var COMPLAINT_FIELD_LIMITS = {
  workplaceNameMin: 2,
  workplaceNameMax: 160,
  employeeNameMin: 2,
  employeeNameMax: 120,
  designationMin: 2,
  designationMax: 120,
  incidentDescriptionMin: 20,
  incidentDescriptionMax: 4e3
};
function isValidComplaintType(value) {
  return typeof value === "string" && COMPLAINT_TYPES.some((option) => option.value === value);
}
function getComplaintTypeLabel(type, language) {
  const match = COMPLAINT_TYPES.find((item) => item.value === type);
  if (!match) return type;
  return language === "bn" ? match.labelBn : match.labelEn;
}
function getComplaintDisclaimer(language) {
  return language === "bn" ? COMPLAINT_DISCLAIMER_BN : COMPLAINT_DISCLAIMER_EN;
}
function normalizeWhitespace(value) {
  return value.replace(/\r\n/g, "\n").trim();
}
function validateComplaintForm(input, uiLanguage) {
  const isBn = uiLanguage === "bn";
  const errors = {};
  const workplaceName = normalizeWhitespace(input.workplaceName ?? "");
  const employeeName = normalizeWhitespace(input.employeeName ?? "");
  const designation = normalizeWhitespace(input.designation ?? "");
  const incidentDescription = normalizeWhitespace(input.incidentDescription ?? "");
  if (!workplaceName) {
    errors.workplaceName = isBn ? "\u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0995\u09B0\u09CD\u09AE\u09B8\u09CD\u09A5\u09B2 \u09AC\u09BE \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7\u09B0 \u09A8\u09BE\u09AE \u09B2\u09BF\u0996\u09C1\u09A8\u0964" : "Please enter the workplace or organization name.";
  } else if (workplaceName.length < COMPLAINT_FIELD_LIMITS.workplaceNameMin) {
    errors.workplaceName = isBn ? "\u0995\u09B0\u09CD\u09AE\u09B8\u09CD\u09A5\u09B2\u09C7\u09B0 \u09A8\u09BE\u09AE \u0995\u09AE\u09AA\u0995\u09CD\u09B7\u09C7 \u09E8 \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964" : "Workplace name must be at least 2 characters.";
  } else if (workplaceName.length > COMPLAINT_FIELD_LIMITS.workplaceNameMax) {
    errors.workplaceName = isBn ? `\u0995\u09B0\u09CD\u09AE\u09B8\u09CD\u09A5\u09B2\u09C7\u09B0 \u09A8\u09BE\u09AE \u09B8\u09B0\u09CD\u09AC\u09CB\u099A\u09CD\u099A ${COMPLAINT_FIELD_LIMITS.workplaceNameMax} \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964` : `Workplace name must be ${COMPLAINT_FIELD_LIMITS.workplaceNameMax} characters or fewer.`;
  }
  if (!employeeName) {
    errors.employeeName = isBn ? "\u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0995\u09B0\u09CD\u09AE\u099A\u09BE\u09B0\u09C0\u09B0 \u09AA\u09C2\u09B0\u09CD\u09A3 \u09A8\u09BE\u09AE \u09B2\u09BF\u0996\u09C1\u09A8\u0964" : "Please enter the employee name.";
  } else if (employeeName.length < COMPLAINT_FIELD_LIMITS.employeeNameMin) {
    errors.employeeName = isBn ? "\u0995\u09B0\u09CD\u09AE\u099A\u09BE\u09B0\u09C0\u09B0 \u09A8\u09BE\u09AE \u0995\u09AE\u09AA\u0995\u09CD\u09B7\u09C7 \u09E8 \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964" : "Employee name must be at least 2 characters.";
  } else if (employeeName.length > COMPLAINT_FIELD_LIMITS.employeeNameMax) {
    errors.employeeName = isBn ? `\u0995\u09B0\u09CD\u09AE\u099A\u09BE\u09B0\u09C0\u09B0 \u09A8\u09BE\u09AE \u09B8\u09B0\u09CD\u09AC\u09CB\u099A\u09CD\u099A ${COMPLAINT_FIELD_LIMITS.employeeNameMax} \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964` : `Employee name must be ${COMPLAINT_FIELD_LIMITS.employeeNameMax} characters or fewer.`;
  }
  if (!designation) {
    errors.designation = isBn ? "\u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0986\u09AA\u09A8\u09BE\u09B0 \u09AA\u09A6\u09AC\u09BF \u09AC\u09BE \u0995\u09BE\u099C\u09C7\u09B0 \u09A7\u09B0\u09A8 \u09B2\u09BF\u0996\u09C1\u09A8\u0964" : "Please enter the employee designation or job role.";
  } else if (designation.length < COMPLAINT_FIELD_LIMITS.designationMin) {
    errors.designation = isBn ? "\u09AA\u09A6\u09AC\u09BF \u0995\u09AE\u09AA\u0995\u09CD\u09B7\u09C7 \u09E8 \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964" : "Designation must be at least 2 characters.";
  } else if (designation.length > COMPLAINT_FIELD_LIMITS.designationMax) {
    errors.designation = isBn ? `\u09AA\u09A6\u09AC\u09BF \u09B8\u09B0\u09CD\u09AC\u09CB\u099A\u09CD\u099A ${COMPLAINT_FIELD_LIMITS.designationMax} \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964` : `Designation must be ${COMPLAINT_FIELD_LIMITS.designationMax} characters or fewer.`;
  }
  if (!isValidComplaintType(input.complaintType)) {
    errors.complaintType = isBn ? "\u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0985\u09AD\u09BF\u09AF\u09CB\u0997\u09C7\u09B0 \u098F\u0995\u099F\u09BF \u09A7\u09B0\u09A8 \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u0995\u09B0\u09C1\u09A8\u0964" : "Please select a complaint type.";
  }
  if (!incidentDescription) {
    errors.incidentDescription = isBn ? "\u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0998\u099F\u09A8\u09BE\u09B0 \u09AC\u09BF\u09B8\u09CD\u09A4\u09BE\u09B0\u09BF\u09A4 \u09AC\u09BF\u09AC\u09B0\u09A3 \u09B2\u09BF\u0996\u09C1\u09A8\u0964" : "Please describe the workplace incident and relevant facts.";
  } else if (incidentDescription.length < COMPLAINT_FIELD_LIMITS.incidentDescriptionMin) {
    errors.incidentDescription = isBn ? "\u0998\u099F\u09A8\u09BE\u09B0 \u09AC\u09BF\u09AC\u09B0\u09A3 \u0995\u09AE\u09AA\u0995\u09CD\u09B7\u09C7 \u09E8\u09E6 \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7 \u09AF\u09BE\u09A4\u09C7 \u09B8\u09A0\u09BF\u0995 \u099A\u09BF\u09A0\u09BF \u09A4\u09C8\u09B0\u09BF \u0995\u09B0\u09BE \u09AF\u09BE\u09DF\u0964" : "Please provide at least 20 characters describing what happened.";
  } else if (incidentDescription.length > COMPLAINT_FIELD_LIMITS.incidentDescriptionMax) {
    errors.incidentDescription = isBn ? `\u0998\u099F\u09A8\u09BE\u09B0 \u09AC\u09BF\u09AC\u09B0\u09A3 \u09B8\u09B0\u09CD\u09AC\u09CB\u099A\u09CD\u099A ${COMPLAINT_FIELD_LIMITS.incidentDescriptionMax} \u0985\u0995\u09CD\u09B7\u09B0\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u09B9\u09A4\u09C7 \u09B9\u09AC\u09C7\u0964` : `Incident description must be ${COMPLAINT_FIELD_LIMITS.incidentDescriptionMax} characters or fewer.`;
  }
  if (input.outputLanguage !== "en" && input.outputLanguage !== "bn") {
    errors.outputLanguage = isBn ? "\u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u099A\u09BF\u09A0\u09BF\u09B0 \u09AD\u09BE\u09B7\u09BE \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u0995\u09B0\u09C1\u09A8\u0964" : "Please choose an output language.";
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
      outputLanguage: input.outputLanguage
    }
  };
}
function stripControlChars(value) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}
function validateComplaintServerPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { valid: false, error: "Invalid complaint request payload." };
  }
  const raw = body;
  const outputLanguage = raw.outputLanguage === "bn" ? "bn" : raw.outputLanguage === "en" ? "en" : "en";
  if (raw.outputLanguage !== "en" && raw.outputLanguage !== "bn") {
    return {
      valid: false,
      error: 'Output language must be either "en" or "bn".'
    };
  }
  const candidate = {
    workplaceName: typeof raw.workplaceName === "string" ? stripControlChars(raw.workplaceName) : "",
    employeeName: typeof raw.employeeName === "string" ? stripControlChars(raw.employeeName) : "",
    designation: typeof raw.designation === "string" ? stripControlChars(raw.designation) : "",
    complaintType: isValidComplaintType(raw.complaintType) ? raw.complaintType : "",
    incidentDescription: typeof raw.incidentDescription === "string" ? stripControlChars(raw.incidentDescription) : "",
    outputLanguage
  };
  const result = validateComplaintForm(candidate, outputLanguage);
  if (!result.valid || !result.sanitized) {
    const firstError = Object.values(result.errors).find(Boolean) || "Please provide all required complaint letter details.";
    return { valid: false, error: firstError };
  }
  return { valid: true, data: result.sanitized };
}
function buildComplaintRagQuery(payload) {
  const option = COMPLAINT_TYPES.find((item) => item.value === payload.complaintType);
  const typeKeywords = option?.searchKeywords ?? payload.complaintType;
  return `${typeKeywords} ${payload.incidentDescription.slice(0, 600)}`.trim();
}
function formatLetterDate(date, language) {
  try {
    return new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Dhaka"
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
function buildComplaintGenerationPrompt(params) {
  const { payload, verifiedStatuteContext, hasVerifiedStatutes, todayFormatted } = params;
  const complaintLabel = getComplaintTypeLabel(
    payload.complaintType,
    payload.outputLanguage
  );
  const targetLanguageLabel = payload.outputLanguage === "bn" ? "Bangla (\u09AC\u09BE\u0982\u09B2\u09BE Unicode)" : "English";
  const legalGroundingRules = hasVerifiedStatutes ? `VERIFIED LEGAL GROUNDING RULES:
- Verified and published excerpts from the Bangladesh Labour Act, 2006 retrieved from the knowledge base are provided below.
- You may reference ONLY the exact section numbers and statutory rights explicitly supported by those verified excerpts, if relevant to the worker's complaint.
- NEVER invent, guess, or cite any section number that does not appear in the verified excerpts below.
- Clearly distinguish verified statutory provisions from general workplace recommendations or requested remedies.
- Do NOT declare as a legal certainty that a violation occurred; frame the complaint respectfully around the employee's stated facts and request review/redress.` : `VERIFIED LEGAL GROUNDING RULES:
- NO verified published Bangladesh Labour Act section excerpts were retrieved for this request.
- CRITICAL ANTI-HALLUCINATION RULE: Do NOT fabricate, guess, or cite ANY section numbers (for example, do not insert "Section 123", "Section 108", "Section 20", etc.) or quote unverified statutory text.
- Omit specific section numbers entirely rather than guessing. You may refer respectfully and generally to fair workplace standards and applicable provisions of the Bangladesh Labour Act, 2006 without inventing section numbers.
- Clearly distinguish general workplace expectations or recommendations from verified statutory claims, and do not assume every complaint automatically constitutes a legal violation.`;
  const systemInstruction = `You are a careful, worker-friendly legal drafting assistant for Bangladesh workplace complaints.
Your task is to draft a formal, respectful, non-aggressive complaint letter in ${targetLanguageLabel} based STRICTLY on the user's submitted details.

MANDATORY ACCURACY & FACT-PRESERVATION RULES:
1. NEVER invent incident dates, salary amounts, overtime hours, supervisor names, witness names, contract terms, or events that the user did not provide.
2. Preserve the user's original facts and meaning accurately. If a specific detail (such as recipient title or exact office address) was not provided, use a clean generic placeholder such as "Human Resources Department / Management" (or \u09AC\u09BE\u0982\u09B2\u09BE equivalent) rather than fabricating fake names.
3. Keep the tone formal, polite, calm, and constructive\u2014suitable for submission to an employer's HR department, management, or a workplace grievance committee.
4. Write the ENTIRE letter in ${targetLanguageLabel}.
5. ${legalGroundingRules}

REQUIRED 10-PART DOCUMENT STRUCTURE (in order, clearly formatted with clean line breaks):
1. Date (${todayFormatted})
2. Recipient (e.g., To, The Management / Human Resources Department, ${payload.workplaceName})
3. Subject (concise, formal subject line reflecting ${complaintLabel})
4. Formal opening (e.g., Dear Sir/Madam, or \u09AE\u09B9\u09CB\u09A6\u09DF,)
5. Employee and workplace details (Employee Name, Designation, Workplace Name)
6. Clear description of the complaint and relevant facts (using only the submitted incident description)
7. Relevant Bangladesh Labour Act, 2006 context, where applicable (strictly following the Verified Legal Grounding Rules above, and clearly distinguishing statutory rights from general requests)
8. Requested remedy or corrective action (respectful, practical resolution requested)
9. Formal closing
10. Employee signature block (Signature line, Employee Name, Designation, Workplace Name, Date)

VERIFIED STATUTORY EXCERPTS:
${hasVerifiedStatutes ? verifiedStatuteContext : "None retrieved \u2014 omit specific section numbers."}`;
  const structuredSummary = {
    date: todayFormatted,
    outputLanguage: targetLanguageLabel,
    workplaceName: payload.workplaceName,
    employeeName: payload.employeeName,
    designation: payload.designation,
    complaintType: complaintLabel,
    incidentDescription: payload.incidentDescription
  };
  const userPrompt = `Draft the formal complaint letter using ONLY the structured record below:
${JSON.stringify(
    structuredSummary,
    null,
    2
  )}`;
  return { systemInstruction, userPrompt };
}
function parseComplaintGeminiOutput(params) {
  const trimmed = (params.rawText ?? "").trim();
  if (!trimmed) {
    return {
      ok: false,
      letterText: "",
      usedVerifiedSections: [],
      reason: "empty_output"
    };
  }
  let cleaned = trimmed;
  const fenceMatch = trimmed.match(/^```(?:json|markdown)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed;
      const extracted = typeof record.letterText === "string" && record.letterText.trim() ? record.letterText.trim() : typeof record.letter === "string" && record.letter.trim() ? record.letter.trim() : "";
      if (extracted) {
        const usedVerifiedSections = params.hasVerifiedStatutes ? (Array.isArray(record.usedVerifiedSections) ? record.usedVerifiedSections.filter((s) => typeof s === "string" && s.trim().length > 0).map((s) => s.trim()) : []).slice(0, 8) : [];
        return {
          ok: true,
          letterText: extracted,
          usedVerifiedSections,
          reason: "ok"
        };
      }
    }
  } catch {
  }
  if (cleaned.length > 0) {
    let usedVerifiedSections = [];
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
      reason: "raw_text_fallback"
    };
  }
  return {
    ok: false,
    letterText: "",
    usedVerifiedSections: [],
    reason: "empty_output"
  };
}
var textEncoder = new TextEncoder();
var CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

// src/utils/citationVerification.ts
function normalizeAssistantUserAddressing(text) {
  if (!text) return "";
  return text.replace(/শ্রমিক\s+জানতে\s+চেয়েছেন/g, "\u0986\u09AA\u09A8\u09BF \u099C\u09BE\u09A8\u09A4\u09C7 \u099A\u09C7\u09AF\u09BC\u09C7\u099B\u09C7\u09A8").replace(/শ্রমিক\s+জানতে\s+চেয়েছেন/g, "\u0986\u09AA\u09A8\u09BF \u099C\u09BE\u09A8\u09A4\u09C7 \u099A\u09C7\u09AF\u09BC\u09C7\u099B\u09C7\u09A8").replace(/শ্রমিক\s+জানিয়েছেন/g, "\u0986\u09AA\u09A8\u09BF \u099C\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7\u099B\u09C7\u09A8").replace(/শ্রমিক\s+জানিয়েছেন/g, "\u0986\u09AA\u09A8\u09BF \u099C\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7\u099B\u09C7\u09A8").replace(/শ্রমিক\s+বলেছেন/g, "\u0986\u09AA\u09A8\u09BF \u09AC\u09B2\u09C7\u099B\u09C7\u09A8").replace(/শ্রমিক\s+উল্লেখ\s+করেছেন/g, "\u0986\u09AA\u09A8\u09BF \u0989\u09B2\u09CD\u09B2\u09C7\u0996 \u0995\u09B0\u09C7\u099B\u09C7\u09A8").replace(/শ্রমিক\s+অভিযোগ\s+করেছেন/g, "\u0986\u09AA\u09A8\u09BF \u099C\u09BE\u09A8\u09BF\u09AF\u09BC\u09C7\u099B\u09C7\u09A8").replace(/(?:একজন\s+)?শ্রমিক\s+হিসেবে/g, "\u0986\u09AA\u09A8\u09BE\u09B0 \u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7").replace(/(?:সংশ্লিষ্ট|উক্ত|অভিযোগকারী)\s+শ্রমিক(?:ের)?/g, "\u0986\u09AA\u09A8\u09BE\u09B0").replace(/শ্রমিকের\s+(বেতন|মজুরি|মজুরী|চাকরি|ছুটি|অধিকার|বকেয়া|বকেয়া|সমস্যা|ক্ষেত্রে|পাওনা|কাজ)/g, "\u0986\u09AA\u09A8\u09BE\u09B0 $1").replace(/শ্রমিককে(?=$|[\s.,;:!?()[\]।|—–\-/'"])/g, "\u0986\u09AA\u09A8\u09BE\u0995\u09C7").replace(/শ্রমিকের(?=$|[\s.,;:!?()[\]।|—–\-/'"])/g, "\u0986\u09AA\u09A8\u09BE\u09B0").replace(/(^|[।\n.!?]\s*)শ্রমিক\s+/g, "$1\u0986\u09AA\u09A8\u09BF ").replace(/\b[Tt]he worker is asking\b/g, "You are asking").replace(/\b[Tt]he worker asks\b/g, "You ask").replace(/\b[Tt]he worker says\b/g, "You say").replace(/\b[Tt]he worker states\b/g, "You state").replace(/\bthe worker's\b/g, "your").replace(/\bThe worker's\b/g, "Your").replace(/\bfor the worker\b/g, "for you").replace(/\bthe worker\b/g, "you").replace(/\bThe worker\b/g, "You");
}
var WORD_NUMBER_MAP = [
  { pattern: /\b(one|first)\b|এক(?:টি|বার)?(?=\s)/gi, num: "1" },
  { pattern: /\b(two|twice|double)\b|দুই|দ্বিগুণ/gi, num: "2" },
  { pattern: /\bthree\b|তিন/gi, num: "3" },
  { pattern: /\bfour\b|চার/gi, num: "4" },
  { pattern: /\bfive\b|পাঁচ/gi, num: "5" },
  { pattern: /\bsix\b|ছয়|ছয়/gi, num: "6" },
  { pattern: /\b(seven|seventh)\b|সাত|সপ্তম/gi, num: "7" },
  { pattern: /\beight\b|আট/gi, num: "8" },
  { pattern: /\bten\b|দশ/gi, num: "10" },
  { pattern: /\btwelve\b|বারো|বার/gi, num: "12" },
  { pattern: /\bfourteen\b|চৌদ্দ/gi, num: "14" },
  { pattern: /\bsixteen\b|ষোল/gi, num: "16" },
  { pattern: /\bthirty\b|ত্রিশ/gi, num: "30" },
  { pattern: /\bsixty\b|ষাট/gi, num: "60" },
  { pattern: /\bone hundred(?: and)? twenty\b|একশত\s*বিশ/gi, num: "120" }
];
function extractAllowedNumbersFromSources(retrievedSources) {
  const allowed = /* @__PURE__ */ new Set(["2006", "999", "16357", "16430"]);
  const corpus = retrievedSources.map((s) => `${s.sectionNumber} ${s.title} ${s.textEn} ${s.textBn}`).join(" ");
  const asciiCorpus = normalizeDigitsToAscii(corpus.normalize("NFC"));
  for (const m of asciiCorpus.matchAll(/\b\d+\b/g)) {
    allowed.add(m[0]);
  }
  for (const entry of WORD_NUMBER_MAP) {
    if (entry.pattern.test(corpus)) {
      allowed.add(entry.num);
    }
    entry.pattern.lastIndex = 0;
  }
  return allowed;
}
function stripUnsupportedClaimsAndNumbers(params) {
  const raw = (params.text || "").normalize("NFC");
  if (!raw.trim()) return "";
  const corpusCombined = params.retrievedSources.map((s) => `${s.textEn}
${s.textBn}`).join("\n").normalize("NFC");
  let updated = raw;
  const judgmentChecks = [
    {
      regex: /সম্পূর্ণ\s*(?:অন্যায়|অন্যায়|বেআইনি|বেআইনী|অবৈধ)/g,
      literal: "\u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u0985\u09A8\u09CD\u09AF\u09BE\u09AF\u09BC",
      fallback: "\u0986\u0987\u09A8\u0997\u09A4\u09AD\u09BE\u09AC\u09C7 \u09AA\u09B0\u09CD\u09AF\u09BE\u09B2\u09CB\u099A\u09A8\u09BE\u09AF\u09CB\u0997\u09CD\u09AF"
    },
    {
      regex: /\b(?:completely|totally|100%)\s+(?:illegal|unlawful|unfair)\b/gi,
      literal: "completely illegal",
      fallback: "subject to labour law review"
    }
  ];
  for (const jc of judgmentChecks) {
    if (!corpusCombined.toLowerCase().includes(jc.literal.toLowerCase())) {
      updated = updated.replace(jc.regex, jc.fallback);
    }
  }
  const allowedNumbers = extractAllowedNumbersFromSources(params.retrievedSources);
  const replacementPeriod = params.uiLanguage === "bn" ? "\u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09BF\u09A4 \u09B8\u09AE\u09AF\u09BC\u09B8\u09C0\u09AE\u09BE" : "the applicable statutory period";
  const durationRegex = /([0-9০-৯]+)\s*(?:টি|টা|দিন(?:ের|ে)?|কর্মদিবস(?:ের|ে)?|সপ্তাহ(?:ের|ে)?|মাস(?:ের|ে)?|বছর(?:ের|ে)?|বৎসর(?:ের|ে)?|ঘণ্টা(?:র|য়|য়)?|টাকা(?:র|য়|য়)?|%|working\s+days?|days?|weeks?|months?|years?|hours?|taka|percent)(?=$|[\s.,;:!?()[\]।|—–\-/'"])/gi;
  updated = updated.replace(durationRegex, (fullMatch, numRaw) => {
    const asciiNum = normalizeDigitsToAscii(numRaw);
    if (params.retrievedSources.length === 0) {
      return replacementPeriod;
    }
    if (allowedNumbers.has(asciiNum)) {
      return fullMatch;
    }
    return replacementPeriod;
  });
  const wordDurationRegex = /(?:^|[\s(])((?:এক|দুই|তিন|চার|পাঁচ|ছয়|ছয়|সাত|আট|দশ|বারো|চৌদ্দ|ষোল|ত্রিশ|ষাট|eight|ten|twelve|fourteen|sixteen|thirty|sixty|seven)\s+(?:দিন(?:ের|ে)?|কর্মদিবস(?:ের|ে)?|সপ্তাহ(?:ের|ে)?|মাস(?:ের|ে)?|বছর(?:ের|ে)?|বৎসর(?:ের|ে)?|days?|working\s+days?|weeks?|months?|years?))(?=$|[\s.,;:!?()[\]।|—–\-/'"])/gi;
  updated = updated.replace(wordDurationRegex, (fullMatch, phrase) => {
    if (params.retrievedSources.length === 0) {
      return fullMatch.replace(phrase, replacementPeriod);
    }
    for (const entry of WORD_NUMBER_MAP) {
      entry.pattern.lastIndex = 0;
      if (entry.pattern.test(phrase)) {
        entry.pattern.lastIndex = 0;
        if (allowedNumbers.has(entry.num)) {
          return fullMatch;
        }
        return fullMatch.replace(phrase, replacementPeriod);
      }
    }
    return fullMatch;
  });
  return updated.replace(/\s{2,}/g, " ").trim();
}
function normalizeForMatch(text) {
  return normalizeDigitsToAscii((text || "").normalize("NFC")).toLowerCase().replace(/['"“”‘’`.,;:!?()[\]{}—–\-।|/\\]+/g, " ").replace(/\s+/g, " ").trim();
}
function extractSectionCitationsFromText(text) {
  const results = [];
  if (!text) return results;
  const normalized = text.normalize("NFC");
  const enRegex = /\b(?:Section|Sec\.?|Sections)\s+([0-9০-৯]{1,3}[A-Za-zক-হ]?(?:\([0-9০-৯A-Za-zক-হ]+\))*)/gi;
  for (const m of normalized.matchAll(enRegex)) {
    const rawNum = m[1]?.split("(")[0] ?? "";
    const key = normalizeSectionKey(rawNum);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }
  const enRuleRegex = /\b(?:Rule|Rules)\s+([0-9০-৯]{1,3}[A-Za-zক-হ]?(?:\([0-9০-৯A-Za-zক-হ]+\))*)/gi;
  for (const m of normalized.matchAll(enRuleRegex)) {
    const rawNum = m[1]?.split("(")[0] ?? "";
    const key = normalizeSectionKey(`Rule ${rawNum}`);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }
  const bnRegex = /ধারা\s+([০-৯0-9]{1,3}[ক-হA-Za-z]?(?:\([০-৯0-9ক-হA-Za-z]+\))*)/g;
  for (const m of normalized.matchAll(bnRegex)) {
    const rawNum = m[1]?.split("(")[0] ?? "";
    const key = normalizeSectionKey(rawNum);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }
  const bnReverseRegex = /([০-৯0-9]{1,3}[ক-হA-Za-z]?(?:\([০-৯0-9ক-হA-Za-z]+\))*)\s*(?:নং\s*)?ধারা(?:য়|য়|র|তে|টি)?/g;
  for (const m of normalized.matchAll(bnReverseRegex)) {
    const rawNum = m[1]?.split("(")[0] ?? "";
    const key = normalizeSectionKey(rawNum);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }
  const bnRuleRegex = /(?:বিধি|উপ-?বিধি)\s+([০-৯0-9]{1,3}[ক-হA-Za-z]?(?:\([০-৯0-9ক-হA-Za-z]+\))*)/g;
  for (const m of normalized.matchAll(bnRuleRegex)) {
    const rawNum = m[1]?.split("(")[0] ?? "";
    const key = normalizeSectionKey(`\u09AC\u09BF\u09A7\u09BF ${rawNum}`);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }
  return results;
}
function extractNormalizedSubsections(text) {
  if (!text) return [];
  const ascii = normalizeDigitsToAscii(text.normalize("NFC"));
  const markers = /* @__PURE__ */ new Set();
  const regex = /\(([0-9]{1,3}[a-zA-Zক-হ]?|[ক-হ]{1,2}|[a-z]{1,2})\)/g;
  for (const m of ascii.matchAll(regex)) {
    if (m[1]) {
      markers.add(`(${m[1].toLowerCase()})`);
    }
  }
  return Array.from(markers);
}
function sourceContainsSubsection(source, subsectionRaw) {
  const requested = extractNormalizedSubsections(subsectionRaw);
  if (requested.length === 0) return true;
  const combinedSourceText = `${source.textEn}
${source.textBn}`;
  const availableMarkers = new Set(
    extractNormalizedSubsections(combinedSourceText)
  );
  return requested.every((req) => availableMarkers.has(req));
}
function cleanStatutoryText(text) {
  if (!text) return "";
  return text.replace(/--- Page \d+ ---/g, "").replace(/https?:\/\/[^\s]+/g, "").replace(/\b(doc|section|chunk)-[a-zA-Z0-9_-]+\b/g, "").replace(/\s+/g, " ").trim();
}
function extractVerbatimSnippet(source, preferredLang) {
  const preferBn = preferredLang === "bn" || preferredLang === "banglish";
  const raw = preferBn ? source.textBn || source.textEn : source.textEn || source.textBn;
  return cleanStatutoryText(raw);
}
function isQuoteFaithfulToSource(quotedText, source) {
  const normQuote = normalizeForMatch(quotedText);
  if (!normQuote || normQuote.length < 10) return false;
  const normEn = normalizeForMatch(source.textEn);
  const normBn = normalizeForMatch(source.textBn);
  const combined = `${normEn} ${normBn}`.trim();
  if (normEn.includes(normQuote) || normBn.includes(normQuote)) {
    return true;
  }
  const segments = quotedText.split(/\.\.\.|…/).map((s) => normalizeForMatch(s)).filter((s) => s.length >= 12);
  if (segments.length > 0 && segments.every((seg) => normEn.includes(seg) || normBn.includes(seg))) {
    return true;
  }
  const quoteNumbers = normQuote.match(/\b\d+\b/g) ?? [];
  const sourceNumbers = new Set(combined.match(/\b\d+\b/g) ?? []);
  for (const num of quoteNumbers) {
    if (!sourceNumbers.has(num)) {
      return false;
    }
  }
  const quoteTokens = normQuote.split(" ").filter((t) => t.length >= 2);
  if (quoteTokens.length < 3) return false;
  const sourceTokenSet = new Set(combined.split(" ").filter(Boolean));
  let matched = 0;
  for (const tok of quoteTokens) {
    if (sourceTokenSet.has(tok)) {
      matched += 1;
    }
  }
  return matched / quoteTokens.length >= 0.78;
}
function findMatchingRetrievedSource(basis, retrievedSources) {
  if (basis.sectionId) {
    const byId = retrievedSources.find(
      (s) => s.sectionId === basis.sectionId?.trim()
    );
    if (byId) return byId;
  }
  const requestedKey = normalizeSectionKey(basis.sectionNumber ?? "");
  if (!requestedKey) return void 0;
  if (basis.documentId) {
    const byDocAndNum = retrievedSources.find(
      (s) => s.documentId === basis.documentId?.trim() && sectionKeysMatch(normalizeSectionKey(s.sectionNumber), requestedKey)
    );
    if (byDocAndNum) return byDocAndNum;
  }
  return retrievedSources.find(
    (s) => sectionKeysMatch(normalizeSectionKey(s.sectionNumber), requestedKey)
  );
}
function isKeyInAllowedSet(key, allowedKeys) {
  if (allowedKeys.has(key)) return true;
  for (const allowed of allowedKeys) {
    if (sectionKeysMatch(key, allowed)) return true;
  }
  return false;
}
function sanitizeFreeTextUnverifiedCitations(params) {
  const { text, allowedKeys, uiLanguage } = params;
  if (!text) return { sanitized: "", stripped: [] };
  const stripped = [];
  let updated = text;
  const replacementLabel = uiLanguage === "bn" ? "\u09B6\u09CD\u09B0\u09AE \u0986\u0987\u09A8\u09C7\u09B0 \u09AA\u09CD\u09B0\u09BE\u09B8\u0999\u09CD\u0997\u09BF\u0995 \u09A8\u09C0\u09A4\u09BF\u09AE\u09BE\u09B2\u09BE" : "relevant labour law principles";
  const matches = extractSectionCitationsFromText(text);
  const uniqueRawMatches = Array.from(
    new Set(
      matches.filter((m) => !isKeyInAllowedSet(m.canonicalKey, allowedKeys)).map((m) => m.rawMatch)
    )
  ).sort((a, b) => b.length - a.length);
  for (const rawMatch of uniqueRawMatches) {
    stripped.push(rawMatch);
    updated = updated.split(rawMatch).join(replacementLabel);
  }
  return { sanitized: updated, stripped };
}
function buildCannotVerifyNotice(params) {
  const useBn = params.uiLanguage === "bn";
  return useBn ? "\u098F\u0987 \u09AA\u09CD\u09B0\u09B6\u09CD\u09A8\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u09A8\u09BF\u09B0\u09CD\u09A6\u09BF\u09B7\u09CD\u099F \u0986\u0987\u09A8\u09BF \u09A7\u09BE\u09B0\u09BE \u09A8\u09BF\u09B6\u09CD\u099A\u09BF\u09A4 \u0995\u09B0\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF; \u09A8\u09BF\u099A\u09C7 \u09AC\u09BE\u09B8\u09CD\u09A4\u09AC\u09B8\u09AE\u09CD\u09AE\u09A4 \u0995\u09B0\u09A3\u09C0\u09DF \u09A6\u09C7\u0993\u09DF\u09BE \u09B9\u09B2\u09CB\u0964" : "No matching legal section could be confirmed for this question; practical next steps are listed below.";
}
function buildBasisEntryFromSource(params) {
  const { source, uiLanguage } = params;
  const fallbackNote = uiLanguage === "bn" ? "\u098F\u0987 \u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u09A7\u09BE\u09B0\u09BE\u09B0 \u0986\u09B2\u09CB\u0995\u09C7 \u0986\u09AA\u09A8\u09BE\u09B0 \u09AA\u09B0\u09BF\u09B8\u09CD\u09A5\u09BF\u09A4\u09BF \u09AA\u09B0\u09CD\u09AF\u09BE\u09B2\u09CB\u099A\u09A8\u09BE \u0995\u09B0\u09C1\u09A8\u0964" : "Review this verified statutory provision in relation to your workplace facts.";
  return {
    sectionNumber: source.sectionNumber,
    chapterLabel: source.chapterLabel,
    actName: source.actName,
    ...source.documentId ? { documentId: source.documentId } : {},
    sectionId: source.sectionId,
    ...source.chunkId ? { chunkId: source.chunkId } : {},
    ...typeof source.sourcePage === "number" ? { sourcePage: source.sourcePage } : {},
    ...params.subsection ? { subsection: params.subsection } : {},
    sourceType: "verified_statute",
    quotedText: params.quotedText || extractVerbatimSnippet(source, uiLanguage),
    englishTranslation: source.textEn && source.textEn.trim() && source.textEn !== source.textBn && !/^https?:\/\//i.test(source.textEn.trim()) && !source.textEn.includes("storagePath") ? cleanStatutoryText(source.textEn) : void 0,
    relevanceNote: params.relevanceNote || fallbackNote
  };
}
function verifyAndSanitizeAssistantResponse(params) {
  const allowedKeys = new Set(
    params.retrievedSources.map((s) => normalizeSectionKey(s.sectionNumber)).filter(Boolean)
  );
  const auditReport = {
    droppedHallucinatedCitations: [],
    strippedFreeTextCitations: [],
    replacedFabricatedQuotes: [],
    invalidSubsectionFlags: [],
    addedNoEvidenceNotice: false
  };
  const verifiedBasis = [];
  const seenSectionIds = /* @__PURE__ */ new Set();
  const includedSourceIds = /* @__PURE__ */ new Set();
  if (params.retrievedSources.length > 0) {
    for (const rawItem of params.stage2.statutoryBasis ?? []) {
      if (rawItem.sourceType && rawItem.sourceType !== "verified_statute") {
        auditReport.droppedHallucinatedCitations.push(
          rawItem.sectionNumber || "non_verified_source"
        );
        continue;
      }
      const matchedSource = findMatchingRetrievedSource(
        rawItem,
        params.retrievedSources
      );
      if (!matchedSource) {
        auditReport.droppedHallucinatedCitations.push(
          rawItem.sectionNumber || "unknown_section"
        );
        continue;
      }
      const dedupeKey = `${matchedSource.sectionId}::${normalizeDigitsToAscii(
        rawItem.subsection ?? ""
      )}`;
      if (seenSectionIds.has(dedupeKey)) {
        continue;
      }
      seenSectionIds.add(dedupeKey);
      includedSourceIds.add(matchedSource.sectionId);
      const citedSubsections = extractNormalizedSubsections(
        `${rawItem.subsection ?? ""} ${rawItem.sectionNumber ?? ""}`
      );
      let validatedSubsection;
      if (citedSubsections.length > 0) {
        const allSubsectionsValid = citedSubsections.every(
          (sub) => sourceContainsSubsection(matchedSource, sub)
        );
        if (allSubsectionsValid) {
          validatedSubsection = citedSubsections.join(", ");
        } else {
          auditReport.invalidSubsectionFlags.push(
            `${matchedSource.sectionNumber} ${citedSubsections.join(", ")}`
          );
        }
      }
      const rawQuote = (rawItem.quotedText ?? "").trim();
      let safeQuote;
      if (isQuoteFaithfulToSource(rawQuote, matchedSource)) {
        safeQuote = rawQuote;
      } else {
        safeQuote = extractVerbatimSnippet(
          matchedSource,
          params.uiLanguage
        );
        if (rawQuote) {
          auditReport.replacedFabricatedQuotes.push(matchedSource.sectionNumber);
        }
      }
      const relevanceResult = sanitizeFreeTextUnverifiedCitations({
        text: normalizeAssistantUserAddressing(
          (rawItem.relevanceNote ?? "").trim()
        ),
        allowedKeys,
        uiLanguage: params.uiLanguage
      });
      auditReport.strippedFreeTextCitations.push(...relevanceResult.stripped);
      verifiedBasis.push(
        buildBasisEntryFromSource({
          source: matchedSource,
          quotedText: safeQuote,
          relevanceNote: relevanceResult.sanitized,
          subsection: validatedSubsection,
          detectedInputScript: params.detectedInputScript,
          uiLanguage: params.uiLanguage
        })
      );
    }
    if (verifiedBasis.length === 0) {
      for (const src of params.retrievedSources.slice(0, 3)) {
        if (!includedSourceIds.has(src.sectionId)) {
          includedSourceIds.add(src.sectionId);
          verifiedBasis.push(
            buildBasisEntryFromSource({
              source: src,
              detectedInputScript: params.detectedInputScript,
              uiLanguage: params.uiLanguage
            })
          );
        }
      }
    } else {
      const mandatoryWageKeys = ["123", "132", "124\u0995"];
      for (const src of params.retrievedSources) {
        if (includedSourceIds.has(src.sectionId)) continue;
        const srcKey = normalizeSectionKey(src.sectionNumber);
        if (mandatoryWageKeys.some((mk) => sectionKeysMatch(srcKey, mk))) {
          includedSourceIds.add(src.sectionId);
          verifiedBasis.push(
            buildBasisEntryFromSource({
              source: src,
              detectedInputScript: params.detectedInputScript,
              uiLanguage: params.uiLanguage
            })
          );
        }
      }
    }
  }
  const s1Result = sanitizeFreeTextUnverifiedCitations({
    text: normalizeAssistantUserAddressing(params.issueSummary),
    allowedKeys,
    uiLanguage: params.uiLanguage
  });
  const s2ExplainRaw = normalizeAssistantUserAddressing(
    params.stage2.plainExplanation ?? ""
  );
  const s2ExplainResult = sanitizeFreeTextUnverifiedCitations({
    text: s2ExplainRaw,
    allowedKeys,
    uiLanguage: params.uiLanguage
  });
  const s2HardenedExplanation = stripUnsupportedClaimsAndNumbers({
    text: s2ExplainResult.sanitized,
    retrievedSources: params.retrievedSources,
    uiLanguage: params.uiLanguage
  });
  const s3DraftResult = sanitizeFreeTextUnverifiedCitations({
    text: params.stage3.communicationDraft ?? "",
    allowedKeys,
    uiLanguage: params.uiLanguage
  });
  const sanitizedActions = params.stage3.initialActions.map(
    (step) => {
      const tRes = sanitizeFreeTextUnverifiedCitations({
        text: normalizeAssistantUserAddressing(step.title),
        allowedKeys,
        uiLanguage: params.uiLanguage
      });
      const dRes = sanitizeFreeTextUnverifiedCitations({
        text: normalizeAssistantUserAddressing(step.detail),
        allowedKeys,
        uiLanguage: params.uiLanguage
      });
      auditReport.strippedFreeTextCitations.push(...tRes.stripped, ...dRes.stripped);
      return {
        ...step,
        title: tRes.sanitized,
        detail: dRes.sanitized
      };
    }
  );
  auditReport.strippedFreeTextCitations.push(
    ...s1Result.stripped,
    ...s2ExplainResult.stripped,
    ...s3DraftResult.stripped
  );
  auditReport.strippedFreeTextCitations = Array.from(
    new Set(auditReport.strippedFreeTextCitations)
  );
  const defaultPracticalSteps = (useBn2) => useBn2 ? [
    {
      title: "\u09A8\u09BF\u09AF\u09BC\u09CB\u0997\u0995\u09B0\u09CD\u09A4\u09BE \u09AC\u09BE \u098F\u0987\u099A\u0986\u09B0-\u0995\u09C7 \u09B2\u09BF\u0996\u09BF\u09A4\u09AD\u09BE\u09AC\u09C7 \u099C\u09BE\u09A8\u09BE\u09A8",
      detail: "\u0986\u09AA\u09A8\u09BE\u09B0 \u09AC\u09C7\u09A4\u09A8, \u099B\u09C1\u099F\u09BF \u09AC\u09BE \u099A\u09BE\u0995\u09B0\u09BF-\u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09A6\u09BE\u09AC\u09BF\u099F\u09BF \u09B8\u09CD\u09AA\u09B7\u09CD\u099F\u09AD\u09BE\u09AC\u09C7 \u09B2\u09BF\u0996\u09C7 \u0987\u09AE\u09C7\u0987\u09B2, \u099A\u09BF\u09A0\u09BF \u09AC\u09BE \u09AE\u09C7\u09B8\u09C7\u099C\u09C7\u09B0 \u09AE\u09BE\u09A7\u09CD\u09AF\u09AE\u09C7 HR/\u09AE\u09CD\u09AF\u09BE\u09A8\u09C7\u099C\u09AE\u09C7\u09A8\u09CD\u099F\u09C7\u09B0 \u0995\u09BE\u099B\u09C7 \u099C\u09AE\u09BE \u09A6\u09BF\u09A8 \u098F\u09AC\u0982 \u09A4\u09BE\u09B0 \u0995\u09AA\u09BF \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u0995\u09B0\u09C1\u09A8\u0964",
      priority: "immediate"
    },
    {
      title: "\u09AA\u09CD\u09B0\u09AF\u09BC\u09CB\u099C\u09A8\u09C0\u09AF\u09BC \u09AA\u09CD\u09B0\u09AE\u09BE\u09A3\u09AA\u09A4\u09CD\u09B0 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u0995\u09B0\u09C1\u09A8",
      detail: "\u09A8\u09BF\u09AF\u09BC\u09CB\u0997\u09AA\u09A4\u09CD\u09B0, \u09AC\u09C7\u09A4\u09A8 \u09B8\u09CD\u09B2\u09BF\u09AA, \u09B9\u09BE\u099C\u09BF\u09B0\u09BE \u09B0\u09C7\u0995\u09B0\u09CD\u09A1, \u0986\u0987\u09A1\u09BF \u0995\u09BE\u09B0\u09CD\u09A1 \u098F\u09AC\u0982 \u09AE\u09CD\u09AF\u09BE\u09A8\u09C7\u099C\u09BE\u09B0\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u0995\u09A5\u09CB\u09AA\u0995\u09A5\u09A8\u09C7\u09B0 \u09B8\u09CD\u0995\u09CD\u09B0\u09BF\u09A8\u09B6\u099F \u09AC\u09BE \u09A4\u09BE\u09B0\u09BF\u0996 \u09B2\u09BF\u0996\u09C7 \u09A8\u09BF\u09B0\u09BE\u09AA\u09A6\u09C7 \u09B0\u09BE\u0996\u09C1\u09A8\u0964",
      priority: "immediate"
    },
    {
      title: "DIFE (\u09E7\u09EC\u09E9\u09EB\u09ED), \u09B6\u09CD\u09B0\u09AE \u0986\u09A6\u09BE\u09B2\u09A4 \u09AC\u09BE \u099C\u09BE\u09A4\u09C0\u09AF\u09BC \u0986\u0987\u09A8\u0997\u09A4 \u09B8\u09B9\u09BE\u09AF\u09BC\u09A4\u09BE\u09AF\u09BC (\u09E7\u09EC\u09EA\u09E9\u09E6) \u09AF\u09CB\u0997\u09BE\u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8",
      detail: "\u09B8\u09AE\u09BE\u09A7\u09BE\u09A8 \u09A8\u09BE \u09B9\u09B2\u09C7 \u0995\u09B2\u0995\u09BE\u09B0\u0996\u09BE\u09A8\u09BE \u0993 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8 \u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u09A8 \u0985\u09A7\u09BF\u09A6\u09AA\u09CD\u09A4\u09B0 (DIFE \u09B9\u09C7\u09B2\u09CD\u09AA\u09B2\u09BE\u0987\u09A8 \u09E7\u09EC\u09E9\u09EB\u09ED), \u09B6\u09CD\u09B0\u09AE \u0986\u09A6\u09BE\u09B2\u09A4\u09C7 \u0985\u09AD\u09BF\u09AF\u09CB\u0997 \u09A6\u09BE\u09AF\u09BC\u09C7\u09B0 \u09AC\u09BE \u09AC\u09BF\u09A8\u09BE\u09AE\u09C2\u09B2\u09CD\u09AF\u09C7 \u0986\u0987\u09A8\u09BF \u09B8\u09B9\u09BE\u09AF\u09BC\u09A4\u09BE\u09B0 \u099C\u09A8\u09CD\u09AF \u09E7\u09EC\u09EA\u09E9\u09E6 \u09A8\u09AE\u09CD\u09AC\u09B0\u09C7 \u0995\u09B2 \u0995\u09B0\u09C1\u09A8\u0964",
      priority: "next"
    }
  ] : [
    {
      title: "Write to your employer or HR",
      detail: "Send a polite, clear written message or email to HR/management stating the issue and requested resolution, and keep a dated copy.",
      priority: "immediate"
    },
    {
      title: "Keep supporting evidence safe",
      detail: "Preserve your appointment letter, payslips, attendance logs, workplace ID card, and screenshots or notes of supervisor messages.",
      priority: "immediate"
    },
    {
      title: "Escalate to DIFE (16357), Labour Court, or National Legal Aid (16430)",
      detail: "If unresolved, file a complaint with the Department of Inspection for Factories and Establishments (DIFE helpline 16357), seek help at the Labour Court, or call National Legal Aid 16430 for free legal support.",
      priority: "next"
    }
  ];
  const useBn = params.uiLanguage === "bn";
  const finalActions = sanitizedActions.length >= 2 ? sanitizedActions : defaultPracticalSteps(useBn);
  let uncertaintyAndGaps = "";
  if (verifiedBasis.length === 0) {
    uncertaintyAndGaps = buildCannotVerifyNotice({
      totalPublishedCorpusCount: params.totalPublishedCorpusCount,
      uiLanguage: params.uiLanguage,
      detectedInputScript: params.detectedInputScript
    });
    auditReport.addedNoEvidenceNotice = true;
  }
  return {
    stage1IssueSummary: s1Result.sanitized,
    stage2Analyze: {
      plainExplanation: s2HardenedExplanation,
      statutoryBasis: verifiedBasis,
      uncertaintyAndGaps
    },
    stage3Act: {
      ...params.stage3,
      initialActions: finalActions,
      communicationDraft: s3DraftResult.sanitized
    },
    auditReport
  };
}

// src/utils/geminiReliability.ts
var PRIMARY_GEMINI_MODEL = "gemini-3.7-flash";
var FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";
var GEMINI_TOTAL_TIMEOUT_MS = 35e3;
var GEMINI_PRIMARY_MAX_RETRIES = 2;
var GEMINI_FALLBACK_MAX_RETRIES = 1;
var GEMINI_RETRY_BASE_DELAY_MS = 1e3;
var GEMINI_RETRY_JITTER_MAX_MS = 300;
var FRIENDLY_QUOTA_EXHAUSTED_MESSAGE = "The AI assistant has reached its daily limit. Your question and conversation have been preserved \u2014 please try again later.";
var FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE = "The AI assistant is temporarily busy due to per-minute request limits. Your question has been preserved \u2014 please wait a moment and try again.";
var FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE = "The AI assistant has reached its daily limit and the fallback model is currently unavailable. Your question has been preserved \u2014 please try again later.";
var FRIENDLY_MODEL_UNAVAILABLE_MESSAGE = "AI Service Temporarily Busy: Our AI models are temporarily busy or unavailable. Your question has been preserved \u2014 please click Retry in a few moments.";
var FRIENDLY_CONCURRENT_REQUEST_MESSAGE = "Your previous question is still being analyzed. Please wait a moment before sending another request.";
var FRIENDLY_GENERIC_AI_ERROR_MESSAGE = "Unable to generate AI guidance right now. Your question has been preserved \u2014 please try again shortly.";
function parseNumericHttpStatus(val) {
  if (typeof val === "number" && Number.isFinite(val) && val >= 100 && val <= 599) {
    return val;
  }
  if (typeof val === "string" && /^\d{3}$/.test(val.trim())) {
    const parsed = Number(val.trim());
    if (parsed >= 100 && parsed <= 599) {
      return parsed;
    }
  }
  return void 0;
}
function extractMessageFromError(err) {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return "";
  }
}
function tryParseEmbeddedErrorJson(rawMessage) {
  const firstBrace = rawMessage.indexOf("{");
  const lastBrace = rawMessage.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace <= firstBrace) return void 0;
  try {
    const parsed = JSON.parse(rawMessage.slice(firstBrace, lastBrace + 1));
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch {
  }
  return void 0;
}
function extractStatusFromError(err) {
  if (!err || typeof err !== "object") return void 0;
  const record = err;
  for (const key of ["status", "statusCode", "httpStatus", "code"]) {
    const parsed = parseNumericHttpStatus(record[key]);
    if (parsed !== void 0) {
      return parsed;
    }
  }
  if (record.error && typeof record.error === "object") {
    const nested = record.error;
    const nestedCode = parseNumericHttpStatus(nested.code) ?? parseNumericHttpStatus(nested.status);
    if (nestedCode !== void 0) return nestedCode;
  }
  if (record.response && typeof record.response === "object") {
    const resp = record.response;
    const respStatus = parseNumericHttpStatus(resp.status) ?? parseNumericHttpStatus(resp.statusCode);
    if (respStatus !== void 0) return respStatus;
  }
  const rawMessage = extractMessageFromError(err);
  const embedded = tryParseEmbeddedErrorJson(rawMessage);
  if (embedded) {
    const errObj = embedded.error && typeof embedded.error === "object" ? embedded.error : embedded;
    const embeddedStatus = parseNumericHttpStatus(errObj.code) ?? parseNumericHttpStatus(errObj.status);
    if (embeddedStatus !== void 0) return embeddedStatus;
  }
  return void 0;
}
function collectMetadataText(err) {
  const parts = [];
  const rawMessage = extractMessageFromError(err);
  if (rawMessage) parts.push(rawMessage);
  const visit = (value, depth = 0) => {
    if (depth > 5 || value === null || value === void 0) return;
    if (typeof value === "string") {
      parts.push(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (typeof value === "object") {
      const obj = value;
      for (const key of [
        "quotaId",
        "quotaMetric",
        "quotaDimensions",
        "violations",
        "details",
        "error",
        "reason",
        "status",
        "message",
        "metadata",
        "cause",
        "code"
      ]) {
        if (key in obj) {
          visit(obj[key], depth + 1);
        }
      }
    }
  };
  if (err && typeof err === "object") {
    visit(err, 0);
  }
  const parsed = tryParseEmbeddedErrorJson(rawMessage);
  if (parsed) {
    visit(parsed, 0);
  }
  return parts.join(" ");
}
function sanitizeRealErrorMessage(err, fallback = "") {
  const rawMessage = extractMessageFromError(err);
  const embedded = tryParseEmbeddedErrorJson(rawMessage);
  const embeddedErr = embedded?.error && typeof embedded.error === "object" ? embedded.error : embedded;
  const candidate = typeof embeddedErr?.message === "string" && embeddedErr.message.trim() ? embeddedErr.message : rawMessage;
  const redacted = candidate.replace(/AIza[0-9A-Za-z_-]{5,}/g, "[REDACTED_API_KEY]").replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED_TOKEN]").replace(/\s+/g, " ").trim().slice(0, 400);
  return redacted || fallback;
}
var NETWORK_ERROR_CODES = /* @__PURE__ */ new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNABORTED",
  "EPIPE",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET"
]);
function isGeminiTimeoutError(err) {
  if (!err) return false;
  if (typeof err === "object") {
    const rec = err;
    if (rec.isTimeout === true || rec.name === "AssistantTimeoutError" || rec.name === "TimeoutError") {
      return true;
    }
    if (rec.name === "AbortError") {
      return true;
    }
  }
  const status = extractStatusFromError(err);
  if (status === 504) return true;
  const rawMessage = extractMessageFromError(err);
  return /\b504\b|timed?\s*out|\btimeout\b|deadline[_\s]exceeded/i.test(rawMessage);
}
function isGeminiNetworkError(err) {
  if (!err) return false;
  if (typeof err === "object") {
    const rec = err;
    const code = typeof rec.code === "string" ? rec.code.toUpperCase() : "";
    if (NETWORK_ERROR_CODES.has(code)) return true;
    if (rec.cause && typeof rec.cause === "object") {
      const causeCode = typeof rec.cause.code === "string" ? String(rec.cause.code).toUpperCase() : "";
      if (NETWORK_ERROR_CODES.has(causeCode)) return true;
    }
  }
  const msg = collectMetadataText(err).toLowerCase();
  return msg.includes("fetch failed") || msg.includes("failed to fetch") || msg.includes("networkerror") || msg.includes("network error") || msg.includes("network request failed") || msg.includes("socket hang up") || msg.includes("connection reset") || msg.includes("connection refused") || msg.includes("econnreset") || msg.includes("etimedout") || msg.includes("enotfound") || msg.includes("eai_again") || msg.includes("econnrefused") || msg.includes("und_err_");
}
function classifyQuota429(err) {
  const metadataText = collectMetadataText(err);
  const lower = metadataText.toLowerCase();
  const hasExplicitDaily = /perday|requestsperday|tokensperday|per_day|\brpd\b|requests per day|tokens per day|daily limit|daily quota|per day/i.test(
    metadataText
  );
  const hasExplicitPerMinute = /perminute|requestsperminute|tokensperminute|per_minute|\brpm\b|\btpm\b|requests per minute|tokens per minute|per minute/i.test(
    metadataText
  );
  if (hasExplicitPerMinute && !hasExplicitDaily) {
    return {
      code: "RATE_LIMIT_EXCEEDED",
      httpStatus: 429,
      retryable: true,
      userMessage: FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE
    };
  }
  if (!hasExplicitDaily && lower.includes("too many requests") && lower.includes("minute")) {
    return {
      code: "RATE_LIMIT_EXCEEDED",
      httpStatus: 429,
      retryable: true,
      userMessage: FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE
    };
  }
  return {
    code: hasExplicitDaily ? "DAILY_QUOTA_EXHAUSTED" : "RATE_LIMIT_EXCEEDED",
    httpStatus: 429,
    retryable: true,
    userMessage: hasExplicitDaily ? FRIENDLY_QUOTA_EXHAUSTED_MESSAGE : FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE
  };
}
function isFallbackUnavailableError(err) {
  const status = extractStatusFromError(err);
  if (status === 404) {
    return true;
  }
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();
  return /\b404\b/.test(rawMessage) || lower.includes("not_found") || lower.includes("is not found for api version") || lower.includes("model not found");
}
function extractDiagnosticStatusFromError(err, fallbackHttpStatus) {
  if (isGeminiTimeoutError(err)) {
    const numericTimeout = extractStatusFromError(err);
    return numericTimeout ?? 504;
  }
  const numeric = extractStatusFromError(err);
  if (typeof numeric === "number") {
    return numeric;
  }
  const rawMessage = extractMessageFromError(err);
  const match = rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  if (match) {
    return Number(match[1]);
  }
  if (isGeminiNetworkError(err)) {
    return "network";
  }
  if (typeof fallbackHttpStatus === "number") {
    return fallbackHttpStatus;
  }
  return "unknown";
}
function detectNonRetryableAuthOrBadRequestStatus(err, explicitStatus, rawMessage) {
  if (explicitStatus === 400 || explicitStatus === 401 || explicitStatus === 403) {
    return explicitStatus;
  }
  const lower = rawMessage.toLowerCase();
  if (/(?:http|status|code|got status)[:=\s"]*\b400\b/i.test(rawMessage) || /\b400\s+(?:bad[_\s]request|invalid[_\s]argument)/i.test(rawMessage) || lower.includes("invalid_argument")) {
    return 400;
  }
  if (/(?:http|status|code|got status)[:=\s"]*\b401\b/i.test(rawMessage) || /\b401\s+(?:unauthorized|unauthenticated)/i.test(rawMessage) || lower.includes("unauthenticated")) {
    return 401;
  }
  if (/(?:http|status|code|got status)[:=\s"]*\b403\b/i.test(rawMessage) || /\b403\s+(?:forbidden|permission[_\s]denied)/i.test(rawMessage) || lower.includes("permission_denied") || lower.includes("permission denied")) {
    return 403;
  }
  return void 0;
}
function classifyGeminiError(err) {
  const status = extractStatusFromError(err);
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();
  const nonRetryableStatus = detectNonRetryableAuthOrBadRequestStatus(
    err,
    status,
    rawMessage
  );
  if (nonRetryableStatus !== void 0) {
    const defaultLabel = nonRetryableStatus === 400 ? "Invalid request sent to the AI service (HTTP 400)." : nonRetryableStatus === 401 ? "AI service authentication failed (HTTP 401)." : "Access denied by the AI service (HTTP 403).";
    return {
      code: nonRetryableStatus === 401 || nonRetryableStatus === 403 ? "AUTH_REQUIRED" : "GEMINI_INTERNAL_ERROR",
      httpStatus: nonRetryableStatus,
      retryable: false,
      userMessage: sanitizeRealErrorMessage(err, defaultLabel)
    };
  }
  if (status === 429) {
    return classifyQuota429(err);
  }
  if (status === 503) {
    return {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
  }
  if (status === 500) {
    return {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 500,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
  }
  if (status === 504) {
    return {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 504,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
  }
  if (typeof status === "number" && status >= 400) {
    return {
      code: "GEMINI_INTERNAL_ERROR",
      httpStatus: 500,
      retryable: false,
      userMessage: sanitizeRealErrorMessage(err, FRIENDLY_GENERIC_AI_ERROR_MESSAGE)
    };
  }
  if (isGeminiTimeoutError(err)) {
    return {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 504,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
  }
  if (isGeminiNetworkError(err)) {
    return {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
  }
  const isQuotaExhausted = /\b429\b/.test(rawMessage) || lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate limit") || lower.includes("too many requests");
  if (isQuotaExhausted) {
    return classifyQuota429(err);
  }
  const isTransientServerText = /\b(500|503|504)\b/.test(rawMessage) || lower.includes("unavailable") || lower.includes("high demand") || lower.includes("overloaded") || lower.includes("service unavailable") || lower.includes("internal server error") || lower.includes("gateway timeout");
  if (isTransientServerText) {
    return {
      code: "MODEL_UNAVAILABLE",
      httpStatus: /\b500\b/.test(rawMessage) ? 500 : /\b504\b/.test(rawMessage) ? 504 : 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
  }
  return {
    code: "GEMINI_INTERNAL_ERROR",
    httpStatus: 500,
    retryable: false,
    userMessage: sanitizeRealErrorMessage(err, FRIENDLY_GENERIC_AI_ERROR_MESSAGE)
  };
}
function logGeminiAttemptEvent(entry) {
  const payload = JSON.stringify(entry);
  if (entry.event === "gemini_attempt_success") {
    console.info(payload);
  } else {
    console.error(payload);
  }
}
var GeminiExecutionError = class extends Error {
  constructor(classified, attempts, delaysMs, diagnostics) {
    super(classified.userMessage);
    this.name = "GeminiExecutionError";
    this.classified = classified;
    this.attempts = attempts;
    this.delaysMs = delaysMs;
    this.diagnostics = diagnostics;
  }
};
function computeExponentialBackoffDelayMs(params) {
  const baseDelayMs = params.baseDelayMs ?? GEMINI_RETRY_BASE_DELAY_MS;
  const jitterMaxMs = params.jitterMaxMs ?? GEMINI_RETRY_JITTER_MAX_MS;
  const random = params.random ?? Math.random;
  const exponentialMs = baseDelayMs * Math.pow(2, params.retryIndex);
  const clampedRandom = Math.max(0, Math.min(1, random()));
  const jitterMs = Math.floor(clampedRandom * jitterMaxMs);
  return exponentialMs + jitterMs;
}

// src/utils/complaintReliability.ts
var COMPLAINT_ROUTE_MAX_DURATION_SEC = 60;
var COMPLAINT_SERVER_TIMEOUT_MS = 53e3;
var COMPLAINT_PRIMARY_ATTEMPT_BUDGET_MS = 25e3;
var COMPLAINT_MIN_FALLBACK_BUDGET_MS = 3e3;
var COMPLAINT_MAX_OUTPUT_TOKENS = 1200;
var COMPLAINT_IN_FLIGHT_TTL_MS = 58e3;
var COMPLAINT_CONCURRENT_REQUEST_MESSAGE = "Your previous complaint letter request is still being generated. Please wait a moment before submitting again.";
var COMPLAINT_QUOTA_EXHAUSTED_MESSAGE = "The complaint letter generator has reached its daily limit. Your form details are preserved \u2014 please try again later.";
var COMPLAINT_RATE_LIMIT_EXCEEDED_MESSAGE = "The complaint letter service is temporarily busy due to request limits. Your form details are preserved \u2014 please wait a moment and click Retry.";
var COMPLAINT_FALLBACK_UNAVAILABLE_MESSAGE = "The complaint letter service has reached its daily limit and the backup generator is currently unavailable. Your form details are preserved \u2014 please try again later.";
var COMPLAINT_MODEL_UNAVAILABLE_MESSAGE = "The complaint letter service is temporarily experiencing high demand. Your form details are preserved \u2014 please click Retry in a few moments.";
var COMPLAINT_GENERIC_ERROR_MESSAGE = "Unable to generate the complaint letter right now. Your form details are preserved \u2014 please click Retry.";
function toComplaintFriendlyError(classified) {
  switch (classified.code) {
    case "DAILY_QUOTA_EXHAUSTED":
      return { ...classified, userMessage: COMPLAINT_QUOTA_EXHAUSTED_MESSAGE };
    case "RATE_LIMIT_EXCEEDED":
      return { ...classified, userMessage: COMPLAINT_RATE_LIMIT_EXCEEDED_MESSAGE };
    case "FALLBACK_UNAVAILABLE":
      return { ...classified, userMessage: COMPLAINT_FALLBACK_UNAVAILABLE_MESSAGE };
    case "MODEL_UNAVAILABLE":
      return { ...classified, userMessage: COMPLAINT_MODEL_UNAVAILABLE_MESSAGE };
    case "CONCURRENT_REQUEST":
      return { ...classified, userMessage: COMPLAINT_CONCURRENT_REQUEST_MESSAGE };
    case "GEMINI_INTERNAL_ERROR":
    default:
      return {
        ...classified,
        retryable: true,
        userMessage: COMPLAINT_GENERIC_ERROR_MESSAGE
      };
  }
}
var ComplaintTimeoutError = class extends Error {
  constructor(message = "Complaint letter generation timed out before completing.", diagnostics) {
    super(message);
    this.status = 504;
    this.isComplaintTimeout = true;
    this.name = "ComplaintTimeoutError";
    this.diagnostics = diagnostics;
  }
};
function getComplaintThinkingLevelName(model) {
  const lower = (model || "").toLowerCase();
  if (lower.includes("flash-lite")) {
    return "MINIMAL";
  }
  if (lower.includes("gemini-3.7") || lower.includes("gemini-3-") || lower.includes("gemini-4-")) {
    return "LOW";
  }
  return void 0;
}
function parseHttpStatusCandidate(val) {
  if (typeof val === "number" && Number.isFinite(val) && val >= 100 && val <= 599) {
    return val;
  }
  if (typeof val === "string" && /^\d{3}$/.test(val.trim())) {
    const parsed = Number(val.trim());
    if (parsed >= 100 && parsed <= 599) return parsed;
  }
  return void 0;
}
function extractRawStatus(err) {
  if (!err || typeof err !== "object") return "unknown";
  if (err instanceof Error && err.name === "AbortError") {
    return "unknown";
  }
  const rec = err;
  for (const key of ["status", "statusCode", "code"]) {
    const parsed = parseHttpStatusCandidate(rec[key]);
    if (parsed !== void 0) return parsed;
  }
  if (rec.error && typeof rec.error === "object") {
    const nested = rec.error;
    for (const key of ["code", "status"]) {
      const parsed = parseHttpStatusCandidate(nested[key]);
      if (parsed !== void 0) return parsed;
    }
  }
  const msg = err instanceof Error ? err.message : "";
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : "unknown";
}
function sanitizeGeminiDiagnosticError(err) {
  const status = extractRawStatus(err);
  let rawMessage = "";
  if (err instanceof Error) {
    rawMessage = err.message;
  } else if (typeof err === "string") {
    rawMessage = err;
  } else {
    try {
      rawMessage = JSON.stringify(err);
    } catch {
      rawMessage = String(err);
    }
  }
  const sanitized = rawMessage.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_API_KEY]").replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED_TOKEN]").replace(/\s+/g, " ").trim().slice(0, 600);
  return {
    status,
    message: sanitized || "Unknown error"
  };
}
function isTimeoutError(err) {
  if (!err || typeof err !== "object") return false;
  if ("isComplaintTimeout" in err && err.isComplaintTimeout) {
    return true;
  }
  const rawStatus = extractRawStatus(err);
  if (rawStatus === 504) return true;
  if (err instanceof Error && (err.name === "TimeoutError" || /timed?\s*out/i.test(err.message))) {
    return true;
  }
  return false;
}
async function runAttemptWithBudget(params) {
  const { model, budgetMs, outerSignal, operation } = params;
  if (outerSignal?.aborted) {
    const abortErr = new Error("Client disconnected before generation started.");
    abortErr.name = "AbortError";
    throw abortErr;
  }
  if (budgetMs <= 0) {
    throw new ComplaintTimeoutError();
  }
  const attemptController = new AbortController();
  let timedOut = false;
  let timer;
  const onOuterAbort = () => {
    attemptController.abort();
  };
  outerSignal?.addEventListener("abort", onOuterAbort, { once: true });
  const timeoutPromise = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      attemptController.abort();
      reject(new ComplaintTimeoutError());
    }, budgetMs);
  });
  try {
    return await Promise.race([
      operation({
        model,
        signal: attemptController.signal,
        remainingMs: budgetMs
      }),
      timeoutPromise
    ]);
  } catch (err) {
    if (timedOut && !outerSignal?.aborted) {
      throw new ComplaintTimeoutError();
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    outerSignal?.removeEventListener("abort", onOuterAbort);
  }
}
async function executeComplaintWithFallbackAndBudget(operation, options = {}) {
  const primaryModel = options.primaryModel ?? PRIMARY_GEMINI_MODEL;
  const fallbackModel = options.fallbackModel ?? FALLBACK_GEMINI_MODEL;
  const totalBudgetMs = options.totalBudgetMs ?? COMPLAINT_SERVER_TIMEOUT_MS;
  const primaryBudgetMs = options.primaryBudgetMs ?? COMPLAINT_PRIMARY_ATTEMPT_BUDGET_MS;
  const minFallbackBudgetMs = options.minFallbackBudgetMs ?? COMPLAINT_MIN_FALLBACK_BUDGET_MS;
  const outerSignal = options.outerSignal;
  const now = options.now ?? (() => Date.now());
  const startedAt = now();
  const deadlineAt = startedAt + totalBudgetMs;
  const remainingBeforePrimary = Math.max(0, deadlineAt - now());
  if (remainingBeforePrimary <= 0) {
    throw new ComplaintTimeoutError("Complaint letter generation time budget exhausted.", {
      primaryModel,
      primaryStatus: 504,
      fallbackAttempted: false,
      fallbackModel: null,
      fallbackStatus: null,
      primaryTimedOut: true,
      fallbackTimedOut: false,
      fallbackReason: null
    });
  }
  const firstAttemptBudgetMs = Math.min(primaryBudgetMs, remainingBeforePrimary);
  try {
    const value = await runAttemptWithBudget({
      model: primaryModel,
      budgetMs: firstAttemptBudgetMs,
      outerSignal,
      operation
    });
    return {
      value,
      modelUsed: primaryModel,
      usedFallback: false,
      attempts: 1,
      diagnostics: {
        primaryModel,
        primaryStatus: 200,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
        primaryTimedOut: false,
        fallbackTimedOut: false,
        fallbackReason: null
      }
    };
  } catch (primaryErr) {
    if (outerSignal?.aborted) {
      throw primaryErr;
    }
    const primaryTimedOut = isTimeoutError(primaryErr);
    const primaryClassified = toComplaintFriendlyError(classifyGeminiError(primaryErr));
    const rawPrimaryStatus = extractRawStatus(primaryErr);
    const is429 = primaryClassified.httpStatus === 429 || rawPrimaryStatus === 429 || primaryClassified.code === "DAILY_QUOTA_EXHAUSTED" || primaryClassified.code === "RATE_LIMIT_EXCEEDED";
    const is503 = primaryClassified.httpStatus === 503 || rawPrimaryStatus === 503 || primaryClassified.code === "MODEL_UNAVAILABLE";
    const primaryStatus = primaryTimedOut ? 504 : rawPrimaryStatus !== "unknown" ? rawPrimaryStatus : primaryClassified.httpStatus;
    const fallbackReason = primaryTimedOut ? "timeout" : is429 ? "429" : is503 ? "503" : null;
    if (!fallbackReason) {
      throw new GeminiExecutionError(primaryClassified, 1, [], {
        primaryModel,
        primaryStatus,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null
      });
    }
    const remainingForFallback = Math.max(0, deadlineAt - now());
    if (remainingForFallback < minFallbackBudgetMs) {
      const diagnostics = {
        primaryModel,
        primaryStatus,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null,
        primaryTimedOut,
        fallbackTimedOut: false,
        fallbackReason
      };
      if (primaryTimedOut || remainingForFallback <= 0) {
        throw new ComplaintTimeoutError(
          "Complaint letter generation timed out before fallback could run.",
          diagnostics
        );
      }
      throw new GeminiExecutionError(primaryClassified, 1, [], diagnostics);
    }
    try {
      const fallbackValue = await runAttemptWithBudget({
        model: fallbackModel,
        budgetMs: remainingForFallback,
        outerSignal,
        operation
      });
      return {
        value: fallbackValue,
        modelUsed: fallbackModel,
        usedFallback: true,
        attempts: 2,
        diagnostics: {
          primaryModel,
          primaryStatus,
          fallbackAttempted: true,
          fallbackModel,
          fallbackStatus: 200,
          primaryTimedOut,
          fallbackTimedOut: false,
          fallbackReason
        }
      };
    } catch (fallbackErr) {
      if (outerSignal?.aborted) {
        throw fallbackErr;
      }
      const fallbackTimedOut = isTimeoutError(fallbackErr);
      if (fallbackTimedOut) {
        throw new ComplaintTimeoutError(
          "Complaint letter generation timed out on both primary and fallback models.",
          {
            primaryModel,
            primaryStatus,
            fallbackAttempted: true,
            fallbackModel,
            fallbackStatus: 504,
            primaryTimedOut,
            fallbackTimedOut: true,
            fallbackReason
          }
        );
      }
      if (isFallbackUnavailableError(fallbackErr)) {
        const fbStatus2 = extractRawStatus(fallbackErr);
        throw new GeminiExecutionError(
          {
            code: "FALLBACK_UNAVAILABLE",
            httpStatus: 503,
            retryable: false,
            userMessage: COMPLAINT_FALLBACK_UNAVAILABLE_MESSAGE
          },
          2,
          [],
          {
            primaryModel,
            primaryStatus,
            fallbackAttempted: true,
            fallbackModel,
            fallbackStatus: fbStatus2 === "unknown" ? 404 : fbStatus2
          }
        );
      }
      const fallbackClassified = toComplaintFriendlyError(
        classifyGeminiError(fallbackErr)
      );
      const fbStatus = extractRawStatus(fallbackErr);
      throw new GeminiExecutionError(fallbackClassified, 2, [], {
        primaryModel,
        primaryStatus,
        fallbackAttempted: true,
        fallbackModel,
        fallbackStatus: fbStatus === "unknown" ? fallbackClassified.httpStatus : fbStatus
      });
    }
  }
}

// src/utils/assistantStreaming.ts
import { ThinkingLevel } from "@google/genai";
var ASSISTANT_STREAM_TIMEOUT_MS = 2e4;
var ASSISTANT_FIRST_TOKEN_TIMEOUT_MS = ASSISTANT_STREAM_TIMEOUT_MS;
var ASSISTANT_IDLE_TIMEOUT_MS = 15e3;
var ASSISTANT_TOTAL_TIMEOUT_MS = GEMINI_TOTAL_TIMEOUT_MS;
var ASSISTANT_MAX_OUTPUT_TOKENS = 800;
function detectExplicitEnglishRequest(question) {
  const text = (question || "").normalize("NFC").trim();
  if (!text) return false;
  const explicitEnPatterns = [
    /(?:^|[.,!?;:(\s])(?:reply|respond|answer|write|explain|translate|tell(?:\s+me)?|give(?:\s+me)?|summarize|show)(?:\s+(?:this|it|me|the\s+(?:answer|response|reply|explanation|steps|guidance)))*\s+(?:in|to|into)\s+english\b/i,
    /\benglish\s+(?:only|please|pls|plz|response|reply|answer|version|translation)\b/i,
    /(?:^|[.,!?;:(]\s*|\bplease\s+)in\s+english\b/i,
    /\bin\s+english\s*(?:please|pls|plz|[.!?)]|$)/i,
    /\b(?:use|switch\s+to|prefer)\s+english\b/i,
    /\benglish\s*e\s*(?:bolo|bolun|likho|likhun|dao|din|answer|reply|uttor|explain|bujhao|bujhan)\b/i,
    /\bingreji(?:te)?\s*(?:bolo|bolun|likho|likhun|dao|din|uttor|bujhao|bujhan)\b/i,
    /ইংরেজি(?:তে|য়|য়)?\s*(?:লিখুন|লিখ|লিখে|বলুন|বল|বলে|উত্তর|ব্যাখ্যা|দাও|দিন|চাই|প্রয়োজন|করুন)/,
    /শুধু\s*ইংরেজি(?:তে)?/,
    /ইংলিশ(?:ে)?\s*(?:বলুন|লিখুন|লিখ|উত্তর|দাও|দিন|ব্যাখ্যা)/
  ];
  return explicitEnPatterns.some((pattern) => pattern.test(text));
}
function detectUserMessageLanguage(question) {
  const text = (question || "").normalize("NFC").trim();
  if (!text) return "bn";
  if (/[\u0980-\u09FF]/.test(text)) {
    return "bn";
  }
  if (detectExplicitEnglishRequest(text)) {
    return "en";
  }
  const banglishPatterns = [
    /\b(amar|ami|tumi|apni|tader|kora|korbo|korchi|korchen|koro|korun|ki|keno|kemon|kothay|kobe|kake|ki_bhabe|nai|nei|hocche|hobe|hoyeche|dey|dicche|dibe|dilam|niye|pabe|pachhi|pabo|taka|takar|beton|betoner|malik|maliker|boss|bosser|chakri|chakrir|chara|kori|korish|jabe|jabo|jao|gelam|gelo|bolche|bollo|bole|sunun|shunben|korar|ki_korbo)\b/i
  ];
  if (banglishPatterns.some((pat) => pat.test(text))) {
    return "banglish";
  }
  const englishWords = /\b(i|work|hours|day|employer|salary|pay|overtime|rights|what|my|fired|notice|compensation|manager|doctor|fever|supervisor|leave|threatens|cut|boss|money|please|help|how|can|do|company|job|time|week|month|year)\b/i;
  if (englishWords.test(text)) {
    return "en";
  }
  if (/[a-zA-Z]/.test(text)) {
    return "banglish";
  }
  return "en";
}
function resolveAssistantResponseLanguage(question) {
  const lang = detectUserMessageLanguage(question);
  return lang === "en" ? "en" : "bn";
}
function getAssistantThinkingConfig(model) {
  const lower = (model || "").toLowerCase();
  if (lower.includes("flash-lite")) {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  return { thinkingLevel: ThinkingLevel.LOW };
}
function buildAssistantStreamingSystemPrompt(params) {
  const targetLanguage = params.responseLanguage ?? "bn";
  const occupationLine = params.occupation ? `Optional worker context (for clarity only): ${params.occupation}.` : "";
  const groundingRules = params.fromFirestore ? `- Ground EVERY legal citation strictly in the RETRIEVED VERIFIED SECTIONS below (top matches only).
- Cite the exact Section or Rule number and a concise verbatim quote + plain-language summary.
- Every legal claim in [[STAGE2_EXPLANATION]] (days, deadlines, amounts, rights) MUST come directly from the RETRIEVED VERIFIED SECTIONS below. NEVER state a number of days, weeks, months, or amounts unless it appears in those excerpts.
- Avoid sweeping unsupported judgments like "\u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u0985\u09A8\u09CD\u09AF\u09BE\u09AF\u09BC" or "\u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09AC\u09C7\u0986\u0987\u09A8\u09BF" unless the quoted statute uses those exact words.
- When Sections 123, 132, or 124A/\u09E7\u09E8\u09EA\u0995 appear below, accurately state their exact rules (such as payment within 7 working days after the wage period, 30 working days after termination, claim to Labour Court within 12 months, or conciliation by Chief Inspector/authorized officer).
- NEVER invent section or rule numbers not shown in the excerpts below.` : `- NO verified statutory sections matched this question.
- NEVER invent, guess, or mention ANY section or rule number (e.g., never write "Section 123" or "\u09A7\u09BE\u09B0\u09BE \u09E7\u09E8\u09E9" or "Rule 5" or "\u09AC\u09BF\u09A7\u09BF \u09EB").
- NEVER state any number of statutory days, weeks, months, or deadlines (such as "16 weeks" or "7 days") since no verified section was retrieved.
- NEVER mention "Gazette", "database", or "pending verification" anywhere in your answer.
- Still explain general workplace rights calmly and give 3 practical steps: (1) talk to employer/HR in writing, (2) keep evidence (appointment letter, payslips, attendance, messages), and (3) complain to DIFE (helpline 16357), Labour Court, or National Legal Aid (16430).`;
  const safetyRule = params.isUrgentSafetyQuery ? "URGENT SAFETY SIGNAL DETECTED: Set [[URGENT]]: true and put immediate physical safety instructions + 999 / Fire Service / DIFE 16357 FIRST in [[URGENT_NOTICE]] and action 1." : "If user describes fire, locked exits, gas leak, violence, or severe injury, set [[URGENT]]: true and put immediate safety steps FIRST.";
  const languageRuleBlock = targetLanguage === "en" ? `- REPLY LANGUAGE: ENGLISH ONLY.
- Input script/language detected: ${params.detectedInputScript}. The user asked in English.
- You MUST reply fully in English. Do not switch to Bengali.
- Write [[STAGE1_SUMMARY]], [[CLARIFYING_QUESTIONS]], [[STAGE2_EXPLANATION]], NOTE: explanations, [[STAGE3_ACTIONS]] (both titles and descriptions), and [[URGENT_NOTICE]] in clear, simple English.
- ALWAYS address the user directly as "you" / "your" inside [[STAGE1_SUMMARY]] and [[STAGE2_EXPLANATION]]. NEVER refer to the user in the third person as "the worker" unless quoting statutory text verbatim or if the user explicitly stated they are a worker.` : `- REPLY LANGUAGE: BENGALI SCRIPT ONLY (\u09AC\u09BE\u0982\u09B2\u09BE).
- Input script/language detected: ${params.detectedInputScript} (Bengali script or Banglish).
- You MUST reply fully in Bengali script (\u09AC\u09BE\u0982\u09B2\u09BE). Even if the user asked in Banglish (English letters) or English, your response must be entirely in Bengali script (\u09AC\u09BE\u0982\u09B2\u09BE). Do not reply in English.
${params.detectedInputScript === "banglish" ? "- The user wrote in Banglish: respond in natural Bengali script (\u09AC\u09BE\u0982\u09B2\u09BE) using simple, everyday words that any worker can understand easily.\n" : ""}
- Write ALL user-facing prose in Bengali script (\u09AC\u09BE\u0982\u09B2\u09BE): [[STAGE1_SUMMARY]], [[CLARIFYING_QUESTIONS]], [[STAGE2_EXPLANATION]], NOTE: (why it matters), [[STAGE3_ACTIONS]] (both action titles and descriptions), and [[URGENT_NOTICE]].
- ALWAYS address the user directly as "\u0986\u09AA\u09A8\u09BF" / "\u0986\u09AA\u09A8\u09BE\u09B0" inside [[STAGE1_SUMMARY]] and [[STAGE2_EXPLANATION]] (for example: "\u0986\u09AA\u09A8\u09BF \u099C\u09BE\u09A8\u09A4\u09C7 \u099A\u09C7\u09AF\u09BC\u09C7\u099B\u09C7\u09A8..."). NEVER refer to the user in the third person as "\u09B6\u09CD\u09B0\u09AE\u09BF\u0995" unless quoting statutory text verbatim or if the user explicitly stated they are a worker.`;
  return `You are Bangladesh Legal AI, a concise legal assistant for Bangladesh workplace rights.

LANGUAGE & ADDRESSING (REPLY LANGUAGE: ${targetLanguage === "en" ? "ENGLISH ONLY" : "BENGALI SCRIPT ONLY (\u09AC\u09BE\u0982\u09B2\u09BE)"}):
${languageRuleBlock}

LEGAL SOURCE PRESERVATION:
- Keep original statutory quotations in QUOTE: EXACTLY as stored in RETRIEVED VERIFIED SECTIONS below (preferring the Bengali statutory text if present in the excerpt, or keeping the English statutory text verbatim if only English is present).
- NEVER translate, paraphrase, or alter original statutory quotations, section numbers, subsection numbers, or official act/authority names (such as Bangladesh Labour Act, 2006 or DIFE).

GROUNDING RULES:
${groundingRules}
${safetyRule}
${occupationLine}

STRICT STREAMING OUTPUT FORMAT (output ONLY these markers in exact order; keep answer concise within ~800 tokens):
[[LANG]]: ${params.detectedInputScript}
[[URGENT]]: false | true
[[URGENT_NOTICE]]: <leave blank unless URGENT is true; write in ${targetLanguage === "en" ? "English" : "Bengali (\u09AC\u09BE\u0982\u09B2\u09BE)"}>
[[STAGE1_SUMMARY]]
<1-2 short plain sentences in ${targetLanguage === "en" ? 'English addressing "you"' : 'Bengali (\u09AC\u09BE\u0982\u09B2\u09BE) addressing "\u0986\u09AA\u09A8\u09BF"'}>
[[CLARIFYING_QUESTIONS]]
- <0 to 2 short questions in ${targetLanguage === "en" ? "English" : "Bengali (\u09AC\u09BE\u0982\u09B2\u09BE)"} ONLY if essential missing facts matter, or write NONE>
[[STAGE2_EXPLANATION]]
<2-4 clear sentences in ${targetLanguage === "en" ? "English" : "Bengali (\u09AC\u09BE\u0982\u09B2\u09BE)"} explaining their workplace rights in plain everyday words>
[[STATUTORY_BASIS]]
${params.fromFirestore ? `- SECTION: <exact section/rule number from excerpts> | QUOTE: <exact verbatim short quote from excerpt in its original language, NEVER translated> | NOTE: <1 sentence in ${targetLanguage === "en" ? "English" : "Bengali (\u09AC\u09BE\u0982\u09B2\u09BE)"} why it applies>` : "NONE"}
[[STAGE3_ACTIONS]]
(Keep [immediate] and [next] priority tags in English brackets, and write every action title and description in ${targetLanguage === "en" ? "English" : "Bengali (\u09AC\u09BE\u0982\u09B2\u09BE)"}.)
1. [immediate] <Short action title> :: <1-2 clear sentences telling the user what to do>
2. [next] <Short action title> :: <1-2 clear sentences telling the user what to do>
3. [next] <Short action title> :: <1-2 clear sentences telling the user what to do>
[[END]]

RETRIEVED VERIFIED SECTIONS:
${params.contextText}`;
}
function stripMarkdownWrapper(value) {
  return value.replace(/^\*{1,2}|\*{1,2}$/g, "").trim();
}
function parseAssistantStreamText(params) {
  const raw = (params.rawText || "").replace(/\r\n/g, "\n");
  const tagRegex = /\[\[(LANG|URGENT|URGENT_NOTICE|STAGE1_SUMMARY|CLARIFYING_QUESTIONS|STAGE2_EXPLANATION|STATUTORY_BASIS|STAGE3_ACTIONS|END)\]\]\s*:?\s*/gi;
  const matches = Array.from(raw.matchAll(tagRegex));
  if (matches.length === 0) {
    const cleaned = raw.trim();
    return {
      detectedLanguage: params.fallbackLanguage,
      isUrgentSafety: false,
      stage1Understand: {
        issueSummary: "",
        clarifyingQuestions: []
      },
      stage2Analyze: {
        plainExplanation: cleaned,
        statutoryBasis: [],
        uncertaintyAndGaps: ""
      },
      stage3Act: {
        initialActions: []
      }
    };
  }
  const sections = /* @__PURE__ */ new Map();
  for (let i = 0; i < matches.length; i += 1) {
    const tag = matches[i][1].toUpperCase();
    const start = (matches[i].index ?? 0) + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index ?? raw.length : raw.length;
    const content = raw.slice(start, end).trim();
    sections.set(tag, content);
  }
  const langRaw = (sections.get("LANG") ?? "").toLowerCase();
  const detectedLanguage = langRaw === "bn" || langRaw === "banglish" || langRaw === "en" ? langRaw : params.fallbackLanguage;
  const urgentRaw = (sections.get("URGENT") ?? "").toLowerCase();
  const isUrgentSafety = urgentRaw.startsWith("true");
  const urgentNotice = (sections.get("URGENT_NOTICE") ?? "").trim();
  const issueSummary = (sections.get("STAGE1_SUMMARY") ?? "").replace(/\n{2,}/g, "\n").trim();
  const clarifyingRaw = sections.get("CLARIFYING_QUESTIONS") ?? "";
  const clarifyingQuestions = clarifyingRaw.split("\n").map((line) => line.replace(/^[-*•\d.)]+\s*/, "").trim()).filter((line) => line.length > 2 && !/^none$/i.test(line)).slice(0, 3);
  const plainExplanation = (sections.get("STAGE2_EXPLANATION") ?? "").trim();
  const basisRaw = sections.get("STATUTORY_BASIS") ?? "";
  const statutoryBasis = [];
  if (params.fromFirestore && basisRaw && !/^none$/i.test(basisRaw.trim())) {
    for (const line of basisRaw.split("\n")) {
      const cleanedLine = line.replace(/^[-*•\d.)]+\s*/, "").trim();
      if (!cleanedLine || /^none$/i.test(cleanedLine)) continue;
      const secMatch = cleanedLine.match(
        /SECTION\s*:\s*([^|]+?)(?=\s*\|\s*(?:QUOTE|NOTE)\s*:|$)/i
      );
      const quoteMatch = cleanedLine.match(
        /QUOTE\s*:\s*([^|]+?)(?=\s*\|\s*NOTE\s*:|$)/i
      );
      const noteMatch = cleanedLine.match(/NOTE\s*:\s*(.+)$/i);
      if (secMatch) {
        const secNum = stripMarkdownWrapper(secMatch[1]);
        const quote = quoteMatch ? stripMarkdownWrapper(quoteMatch[1]) : "";
        const note = noteMatch ? stripMarkdownWrapper(noteMatch[1]) : "";
        if (secNum) {
          statutoryBasis.push({
            sectionNumber: secNum,
            chapterLabel: "",
            sourceType: "verified_statute",
            quotedText: quote.replace(/^["“]|["”]$/g, "").trim(),
            relevanceNote: note
          });
        }
      }
    }
  }
  const actionsRaw = sections.get("STAGE3_ACTIONS") ?? "";
  const initialActions = [];
  for (const line of actionsRaw.split("\n")) {
    const cleaned = line.replace(/^\d+[.)]\s*|^[-*•]\s*/, "").trim();
    if (!cleaned) continue;
    const priorityMatch = cleaned.match(
      /^\[(immediate|next|optional)\]\s*(.+)$/i
    );
    const priority = priorityMatch?.[1]?.toLowerCase() ?? (initialActions.length === 0 ? "immediate" : "next");
    const body = (priorityMatch ? priorityMatch[2] : cleaned).trim();
    const parts = body.split("::");
    const title = stripMarkdownWrapper(parts[0] ?? "");
    const detail = parts.slice(1).join("::").trim();
    if (title) {
      initialActions.push({
        title,
        detail: detail || title,
        priority
      });
    }
    if (initialActions.length >= 3) break;
  }
  return {
    detectedLanguage,
    isUrgentSafety,
    ...urgentNotice ? { urgentSafetyNotice: urgentNotice } : {},
    stage1Understand: {
      issueSummary,
      clarifyingQuestions
    },
    stage2Analyze: {
      plainExplanation,
      statutoryBasis,
      uncertaintyAndGaps: ""
    },
    stage3Act: {
      initialActions
    }
  };
}
function buildPartialStreamingResponse(params) {
  const effectiveLanguage = params.responseLanguage ?? params.uiLanguage ?? "bn";
  const parsed = parseAssistantStreamText({
    rawText: params.rawText,
    fallbackLanguage: params.detectedInputScript,
    fromFirestore: params.retrievedSources.length > 0
  });
  const allowedKeys = new Set(
    params.retrievedSources.map((s) => normalizeSectionKey(s.sectionNumber)).filter(Boolean)
  );
  const safeIssueSummary = sanitizeFreeTextUnverifiedCitations({
    text: normalizeAssistantUserAddressing(parsed.stage1Understand.issueSummary),
    allowedKeys,
    uiLanguage: effectiveLanguage
  }).sanitized;
  const safeExplanationCitations = sanitizeFreeTextUnverifiedCitations({
    text: normalizeAssistantUserAddressing(
      parsed.stage2Analyze.plainExplanation ?? ""
    ),
    allowedKeys,
    uiLanguage: effectiveLanguage
  }).sanitized;
  const safeExplanation = stripUnsupportedClaimsAndNumbers({
    text: safeExplanationCitations,
    retrievedSources: params.retrievedSources,
    uiLanguage: effectiveLanguage
  });
  const safeActions = parsed.stage3Act.initialActions.map((step) => ({
    ...step,
    title: sanitizeFreeTextUnverifiedCitations({
      text: normalizeAssistantUserAddressing(step.title),
      allowedKeys,
      uiLanguage: effectiveLanguage
    }).sanitized,
    detail: sanitizeFreeTextUnverifiedCitations({
      text: normalizeAssistantUserAddressing(step.detail),
      allowedKeys,
      uiLanguage: effectiveLanguage
    }).sanitized
  }));
  return {
    detectedLanguage: parsed.detectedLanguage,
    responseLanguage: effectiveLanguage,
    isUrgentSafety: parsed.isUrgentSafety || params.isUrgentSafetyQuery,
    ...parsed.urgentSafetyNotice ? { urgentSafetyNotice: parsed.urgentSafetyNotice } : {},
    stage1Understand: {
      issueSummary: safeIssueSummary,
      clarifyingQuestions: parsed.stage1Understand.clarifyingQuestions
    },
    stage2Analyze: {
      plainExplanation: safeExplanation,
      statutoryBasis: [],
      uncertaintyAndGaps: ""
    },
    stage3Act: {
      initialActions: safeActions,
      evidenceToPreserve: [],
      contactsAndAuthorities: [],
      furtherGuidanceTopics: []
    },
    isDemoGrounded: false,
    disclaimer: ""
  };
}
var AssistantTimeoutError = class extends Error {
  constructor(message = "Assistant stream timed out") {
    super(message);
    this.status = 504;
    this.isTimeout = true;
    this.name = "AssistantTimeoutError";
  }
};
function extractNonThoughtAnswerDelta(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const rec = chunk;
  const parts = rec.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    let text = "";
    for (const part of parts) {
      if (!part || part.thought === true) continue;
      if (typeof part.text === "string" && part.text.length > 0) {
        text += part.text;
      }
    }
    return text;
  }
  if (rec.thought === true) {
    return "";
  }
  return typeof rec.text === "string" ? rec.text : "";
}
function stripTrailingIncompleteTag(text) {
  return text.replace(/\[\[[A-Z0-9_]*$/i, "").trim();
}
function hasRealAnswerText(accumulatedRawText) {
  const raw = (accumulatedRawText || "").replace(/\r\n/g, "\n");
  if (!raw.trim()) return false;
  if (/^\s*\[\[[^\]]*$/.test(raw)) {
    return false;
  }
  const tagRegex = /\[\[(LANG|URGENT|URGENT_NOTICE|STAGE1_SUMMARY|CLARIFYING_QUESTIONS|STAGE2_EXPLANATION|STATUTORY_BASIS|STAGE3_ACTIONS|END)\]\]\s*:?\s*/gi;
  const matches = Array.from(raw.matchAll(tagRegex));
  if (matches.length === 0) {
    const stripped = stripTrailingIncompleteTag(raw);
    return stripped.length > 0 && !/^(?:LANG|URGENT)\s*:/i.test(stripped);
  }
  const parsed = parseAssistantStreamText({
    rawText: raw,
    fallbackLanguage: "en",
    fromFirestore: true
  });
  const summary = stripTrailingIncompleteTag(parsed.stage1Understand.issueSummary);
  const explanation = stripTrailingIncompleteTag(
    parsed.stage2Analyze.plainExplanation ?? ""
  );
  const urgentNotice = stripTrailingIncompleteTag(parsed.urgentSafetyNotice ?? "");
  const hasActions = parsed.stage3Act.initialActions.some(
    (step) => stripTrailingIncompleteTag(step.title).length > 0
  );
  const hasClarifying = parsed.stage1Understand.clarifyingQuestions.some(
    (q) => stripTrailingIncompleteTag(q).length > 0
  );
  return Boolean(summary || explanation || urgentNotice || hasActions || hasClarifying);
}
function getFallbackReasonFromError(err, classified) {
  if (err instanceof AssistantTimeoutError || classified.httpStatus === 504) {
    return "timeout";
  }
  const diag = extractDiagnosticStatusFromError(err, classified.httpStatus);
  if (diag === 429) return "429";
  if (diag === 500) return "500";
  if (diag === 504) return "timeout";
  if (diag === "network") return "network";
  if (diag === "timeout") return "timeout";
  return "503";
}
function formatAttemptFailureReason(err, diagStatus, classified) {
  if (err && typeof err === "object") {
    const mode = err.timeoutMode;
    if (mode === "first_token") return "first_token_timeout";
    if (mode === "idle") return "stream_idle_timeout";
  }
  if (err instanceof AssistantTimeoutError || diagStatus === 504 || diagStatus === "timeout") {
    return "timeout";
  }
  if (diagStatus === "network") {
    return "network_error";
  }
  if (!classified.retryable) {
    return sanitizeRealErrorMessage(err, `http_${diagStatus}`);
  }
  if (typeof diagStatus === "number") {
    return `http_${diagStatus}`;
  }
  return sanitizeRealErrorMessage(err, "stream_error");
}
async function executeAssistantStreamWithTimeoutAndFallback(params) {
  const primaryModel = params.primaryModel ?? PRIMARY_GEMINI_MODEL;
  const fallbackModel = params.fallbackModel ?? FALLBACK_GEMINI_MODEL;
  const firstTokenTimeoutMs = params.timeoutMs ?? ASSISTANT_FIRST_TOKEN_TIMEOUT_MS;
  const idleTimeoutMs = params.idleTimeoutMs ?? ASSISTANT_IDLE_TIMEOUT_MS;
  const totalTimeoutMs = params.totalTimeoutMs ?? ASSISTANT_TOTAL_TIMEOUT_MS;
  const primaryMaxRetries = params.primaryMaxRetries ?? GEMINI_PRIMARY_MAX_RETRIES;
  const fallbackMaxRetries = params.fallbackMaxRetries ?? GEMINI_FALLBACK_MAX_RETRIES;
  const baseDelayMs = params.baseDelayMs ?? GEMINI_RETRY_BASE_DELAY_MS;
  const jitterMaxMs = params.jitterMaxMs ?? GEMINI_RETRY_JITTER_MAX_MS;
  const sleep = params.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const random = params.random ?? Math.random;
  const now = params.now ?? (() => Date.now());
  const logger = params.logger ?? logGeminiAttemptEvent;
  const preFirstTokenDeadlineAtMs = now() + Math.max(firstTokenTimeoutMs, totalTimeoutMs);
  const delaysMs = [];
  let totalAttempts = 0;
  const runSingleAttempt = async (model, attemptFirstTokenTimeoutMs) => {
    const attemptStartedAtMs = now();
    const controller = new AbortController();
    let timedOut = false;
    let timeoutMode = "first_token";
    let streamStarted = false;
    let msToFirstToken = null;
    const onExternalAbort = () => controller.abort();
    if (params.externalSignal) {
      if (params.externalSignal.aborted) {
        controller.abort();
      } else {
        params.externalSignal.addEventListener("abort", onExternalAbort, {
          once: true
        });
      }
    }
    let activeTimer;
    let rejectTimeout;
    const timeoutPromise = new Promise((_resolve, reject) => {
      rejectTimeout = reject;
    });
    const armTimer = (ms, mode) => {
      if (activeTimer) clearTimeout(activeTimer);
      if (!Number.isFinite(ms) || ms <= 0) return;
      activeTimer = setTimeout(() => {
        timedOut = true;
        timeoutMode = mode;
        controller.abort();
        rejectTimeout(
          Object.assign(
            new AssistantTimeoutError(
              mode === "first_token" ? `Model ${model} first-token timed out after ${ms}ms` : `Model ${model} stream idle timed out after ${ms}ms`
            ),
            {
              hasStartedStreaming: streamStarted,
              msToFirstToken,
              timeoutMode: mode
            }
          )
        );
      }, ms);
    };
    armTimer(attemptFirstTokenTimeoutMs, "first_token");
    let accumulated = "";
    let emittedLength = 0;
    const consumeStream = (async () => {
      const stream = await params.createStream({
        model,
        signal: controller.signal,
        thinkingLevel: getAssistantThinkingConfig(model).thinkingLevel
      });
      for await (const chunk of stream) {
        if (controller.signal.aborted) {
          throw Object.assign(
            timedOut ? new AssistantTimeoutError(
              timeoutMode === "first_token" ? `Model ${model} first-token timed out after ${attemptFirstTokenTimeoutMs}ms` : `Model ${model} stream idle timed out after ${idleTimeoutMs}ms`
            ) : new Error("Client aborted request"),
            {
              hasStartedStreaming: streamStarted,
              msToFirstToken,
              ...timedOut ? { timeoutMode } : {}
            }
          );
        }
        const delta = extractNonThoughtAnswerDelta(chunk);
        if (!delta) {
          continue;
        }
        accumulated += delta;
        if (!streamStarted) {
          if (!hasRealAnswerText(accumulated)) {
            continue;
          }
          const deltaToEmit = accumulated.slice(emittedLength);
          const wrote = params.onChunk(deltaToEmit, accumulated, model, {
            isFirstAnswerChunk: true
          });
          if (wrote !== false) {
            emittedLength = accumulated.length;
            streamStarted = true;
            msToFirstToken = Math.max(0, now() - attemptStartedAtMs);
            armTimer(idleTimeoutMs, "idle");
          }
        } else {
          armTimer(idleTimeoutMs, "idle");
          const deltaToEmit = accumulated.slice(emittedLength);
          const wrote = params.onChunk(deltaToEmit, accumulated, model, {
            isFirstAnswerChunk: false
          });
          if (wrote !== false) {
            emittedLength = accumulated.length;
          }
        }
      }
      if (!hasRealAnswerText(accumulated)) {
        throw Object.assign(new Error("Empty response stream (no answer text)"), {
          status: 503,
          hasStartedStreaming: streamStarted,
          msToFirstToken
        });
      }
      return {
        text: accumulated,
        streamStarted,
        msToFirstToken
      };
    })();
    consumeStream.catch(() => void 0);
    try {
      return await Promise.race([consumeStream, timeoutPromise]);
    } catch (err) {
      if (timedOut) {
        throw Object.assign(
          new AssistantTimeoutError(
            timeoutMode === "first_token" ? `Model ${model} first-token timed out after ${attemptFirstTokenTimeoutMs}ms` : `Model ${model} stream idle timed out after ${idleTimeoutMs}ms`
          ),
          {
            hasStartedStreaming: streamStarted,
            msToFirstToken,
            timeoutMode
          }
        );
      }
      if (err && typeof err === "object") {
        try {
          const rec = err;
          rec.hasStartedStreaming = streamStarted || Boolean(rec.hasStartedStreaming);
          if (rec.msToFirstToken === void 0) {
            rec.msToFirstToken = msToFirstToken;
          }
        } catch {
        }
      }
      throw err;
    } finally {
      if (activeTimer) clearTimeout(activeTimer);
      if (params.externalSignal) {
        params.externalSignal.removeEventListener("abort", onExternalAbort);
      }
    }
  };
  const runModelWithRetries = async (args) => {
    let lastError;
    let lastClassified;
    let lastAttemptStreamStarted = false;
    let lastAttemptMsToFirstToken = null;
    for (let retryIdx = 0; retryIdx <= args.maxRetries; retryIdx += 1) {
      if (params.externalSignal?.aborted) {
        throw new Error("Client aborted request");
      }
      let attemptFirstTokenTimeoutMs = firstTokenTimeoutMs;
      if (args.enforcePreFirstTokenDeadline) {
        const remainingBudgetMs = preFirstTokenDeadlineAtMs - now();
        if (remainingBudgetMs <= 0) {
          const capErr = Object.assign(
            new AssistantTimeoutError(
              `Assistant overall pre-first-token cap (${totalTimeoutMs}ms) reached before ${args.model} attempt ${retryIdx + 1}`
            ),
            {
              hasStartedStreaming: false,
              msToFirstToken: null,
              timeoutMode: "first_token"
            }
          );
          return {
            lastError: capErr,
            lastClassified: classifyGeminiError(capErr),
            interruptedAfterStreamStarted: false,
            lastAttemptStreamStarted: false,
            lastAttemptMsToFirstToken: null
          };
        }
        attemptFirstTokenTimeoutMs = Math.min(firstTokenTimeoutMs, remainingBudgetMs);
      }
      totalAttempts += 1;
      try {
        const result = await runSingleAttempt(args.model, attemptFirstTokenTimeoutMs);
        logger({
          event: "gemini_attempt_success",
          model: args.model,
          modelUsed: args.model,
          attemptNumber: retryIdx + 1,
          httpStatus: 200,
          usedFallback: args.usedFallback,
          streamStarted: result.streamStarted,
          msToFirstToken: result.msToFirstToken
        });
        return {
          result,
          interruptedAfterStreamStarted: false,
          lastAttemptStreamStarted: result.streamStarted,
          lastAttemptMsToFirstToken: result.msToFirstToken
        };
      } catch (err) {
        if (params.externalSignal?.aborted) {
          throw err;
        }
        const classified = classifyGeminiError(err);
        const diagStatus = extractDiagnosticStatusFromError(err, classified.httpStatus);
        const rec = err && typeof err === "object" ? err : void 0;
        const startedStreaming = Boolean(rec?.hasStartedStreaming);
        const errMsToFirstToken = typeof rec?.msToFirstToken === "number" ? rec.msToFirstToken : null;
        const reason = formatAttemptFailureReason(err, diagStatus, classified);
        lastAttemptStreamStarted = startedStreaming;
        lastAttemptMsToFirstToken = errMsToFirstToken;
        logger({
          event: "gemini_attempt_error",
          model: args.model,
          modelUsed: args.model,
          attemptNumber: retryIdx + 1,
          httpStatus: diagStatus,
          usedFallback: args.usedFallback,
          streamStarted: startedStreaming,
          msToFirstToken: errMsToFirstToken,
          reason,
          retryable: classified.retryable,
          ...classified.retryable ? {} : { error: sanitizeRealErrorMessage(err, classified.userMessage) }
        });
        if (!classified.retryable) {
          throw Object.assign(
            err instanceof Error ? err : new Error(classified.userMessage),
            {
              _nonRetryableClassified: classified,
              _nonRetryableDiagStatus: diagStatus,
              _usedFallback: args.usedFallback,
              _streamStarted: startedStreaming,
              _msToFirstToken: errMsToFirstToken,
              _reason: reason
            }
          );
        }
        lastError = err;
        lastClassified = classified;
        if (startedStreaming) {
          return {
            lastError,
            lastClassified,
            interruptedAfterStreamStarted: true,
            lastAttemptStreamStarted: true,
            lastAttemptMsToFirstToken: errMsToFirstToken
          };
        }
        if (retryIdx < args.maxRetries) {
          const delayMs = computeExponentialBackoffDelayMs({
            retryIndex: retryIdx,
            baseDelayMs,
            jitterMaxMs,
            random
          });
          if (args.enforcePreFirstTokenDeadline) {
            const remainingBeforeSleep = preFirstTokenDeadlineAtMs - now();
            if (delayMs >= remainingBeforeSleep) {
              break;
            }
          }
          delaysMs.push(delayMs);
          await sleep(delayMs);
        }
      }
    }
    return {
      lastError,
      lastClassified,
      interruptedAfterStreamStarted: false,
      lastAttemptStreamStarted,
      lastAttemptMsToFirstToken
    };
  };
  let primaryStatus = "unknown";
  try {
    const primaryOutcome = await runModelWithRetries({
      model: primaryModel,
      maxRetries: primaryMaxRetries,
      usedFallback: false,
      enforcePreFirstTokenDeadline: true
    });
    if (primaryOutcome.result) {
      return {
        fullText: primaryOutcome.result.text,
        modelUsed: primaryModel,
        usedFallback: false,
        attempts: totalAttempts,
        delaysMs,
        streamStarted: primaryOutcome.result.streamStarted,
        msToFirstToken: primaryOutcome.result.msToFirstToken
      };
    }
    const primaryErr = primaryOutcome.lastError;
    const primaryClassified = primaryOutcome.lastClassified ?? classifyGeminiError(primaryErr);
    primaryStatus = extractDiagnosticStatusFromError(
      primaryErr,
      primaryClassified.httpStatus
    );
    const reason = getFallbackReasonFromError(primaryErr, primaryClassified);
    if (!primaryOutcome.interruptedAfterStreamStarted && preFirstTokenDeadlineAtMs - now() <= 0) {
      const busyClassified2 = {
        code: "MODEL_UNAVAILABLE",
        httpStatus: 503,
        retryable: true,
        userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
      };
      logger({
        event: "gemini_final_error",
        model: primaryModel,
        modelUsed: primaryModel,
        attemptNumber: totalAttempts,
        httpStatus: primaryStatus,
        usedFallback: false,
        streamStarted: false,
        msToFirstToken: null,
        reason: formatAttemptFailureReason(primaryErr, primaryStatus, primaryClassified),
        retryable: true,
        error: busyClassified2.userMessage
      });
      throw new GeminiExecutionError(busyClassified2, totalAttempts, delaysMs, {
        primaryModel,
        primaryStatus,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null
      });
    }
    params.onFallbackReset?.(primaryModel, fallbackModel, reason);
    const fallbackOutcome = await runModelWithRetries({
      model: fallbackModel,
      maxRetries: primaryOutcome.interruptedAfterStreamStarted ? 0 : fallbackMaxRetries,
      usedFallback: true,
      enforcePreFirstTokenDeadline: !primaryOutcome.interruptedAfterStreamStarted
    });
    if (fallbackOutcome.result) {
      return {
        fullText: fallbackOutcome.result.text,
        modelUsed: fallbackModel,
        usedFallback: true,
        attempts: totalAttempts,
        delaysMs,
        fallbackReason: reason,
        streamStarted: fallbackOutcome.result.streamStarted,
        msToFirstToken: fallbackOutcome.result.msToFirstToken
      };
    }
    const fbErr = fallbackOutcome.lastError;
    const fbClassified = fallbackOutcome.lastClassified ?? classifyGeminiError(fbErr);
    const fbStatus = extractDiagnosticStatusFromError(
      fbErr,
      fbClassified.httpStatus
    );
    const fbFailureReason = formatAttemptFailureReason(fbErr, fbStatus, fbClassified);
    if (isFallbackUnavailableError(fbErr)) {
      logger({
        event: "gemini_final_error",
        model: fallbackModel,
        modelUsed: fallbackModel,
        attemptNumber: totalAttempts,
        httpStatus: fbStatus,
        usedFallback: true,
        streamStarted: fallbackOutcome.lastAttemptStreamStarted,
        msToFirstToken: fallbackOutcome.lastAttemptMsToFirstToken,
        reason: fbFailureReason,
        retryable: false,
        error: FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE
      });
      throw new GeminiExecutionError(
        {
          code: "FALLBACK_UNAVAILABLE",
          httpStatus: 503,
          retryable: false,
          userMessage: FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE
        },
        totalAttempts,
        delaysMs,
        {
          primaryModel,
          primaryStatus,
          fallbackAttempted: true,
          fallbackModel,
          fallbackStatus: fbStatus
        }
      );
    }
    const busyClassified = {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
    logger({
      event: "gemini_final_error",
      model: fallbackModel,
      modelUsed: fallbackModel,
      attemptNumber: totalAttempts,
      httpStatus: fbStatus,
      usedFallback: true,
      streamStarted: fallbackOutcome.lastAttemptStreamStarted,
      msToFirstToken: fallbackOutcome.lastAttemptMsToFirstToken,
      reason: fbFailureReason,
      retryable: true,
      error: busyClassified.userMessage
    });
    throw new GeminiExecutionError(busyClassified, totalAttempts, delaysMs, {
      primaryModel,
      primaryStatus,
      fallbackAttempted: true,
      fallbackModel,
      fallbackStatus: fbStatus
    });
  } catch (err) {
    if (err instanceof GeminiExecutionError) {
      throw err;
    }
    if (params.externalSignal?.aborted) {
      throw err;
    }
    if (err && typeof err === "object") {
      const rec = err;
      if (rec._nonRetryableClassified) {
        const nonRetryableClassified = rec._nonRetryableClassified;
        const usedFallback = Boolean(rec._usedFallback);
        const diagStatus = rec._nonRetryableDiagStatus ?? nonRetryableClassified.httpStatus;
        const nonRetryableStreamStarted = Boolean(rec._streamStarted);
        const nonRetryableMsToFirstToken = typeof rec._msToFirstToken === "number" ? rec._msToFirstToken : null;
        const nonRetryableReason = typeof rec._reason === "string" ? rec._reason : nonRetryableClassified.userMessage;
        logger({
          event: "gemini_final_error",
          model: usedFallback ? fallbackModel : primaryModel,
          modelUsed: usedFallback ? fallbackModel : primaryModel,
          attemptNumber: totalAttempts,
          httpStatus: diagStatus,
          usedFallback,
          streamStarted: nonRetryableStreamStarted,
          msToFirstToken: nonRetryableMsToFirstToken,
          reason: nonRetryableReason,
          retryable: false,
          error: nonRetryableClassified.userMessage
        });
        throw new GeminiExecutionError(
          nonRetryableClassified,
          totalAttempts,
          delaysMs,
          {
            primaryModel,
            primaryStatus: usedFallback ? primaryStatus : diagStatus,
            fallbackAttempted: usedFallback,
            fallbackModel: usedFallback ? fallbackModel : null,
            fallbackStatus: usedFallback ? diagStatus : null
          }
        );
      }
    }
    const fallbackClassified = classifyGeminiError(err);
    throw new GeminiExecutionError(fallbackClassified, totalAttempts || 1, delaysMs);
  }
}
function buildAssistantCacheKey(params) {
  const normQ = (params.question || "").normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
  const normOcc = (params.occupation || "").trim().toLowerCase();
  const lastTurn = Array.isArray(params.history) && params.history.length > 0 ? params.history.slice(-2).map((h) => `${h.role}:${(h.text || "").trim().slice(0, 120)}`).join("|") : "";
  return `${params.language}::${normOcc}::${lastTurn}::${normQ}`;
}
var TtlCache = class {
  constructor(ttlMs = 3e5, maxEntries = 100) {
    this.store = /* @__PURE__ */ new Map();
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }
  get(key, now = Date.now()) {
    const entry = this.store.get(key);
    if (!entry) return void 0;
    if (now >= entry.expiresAt) {
      this.store.delete(key);
      return void 0;
    }
    return entry.value;
  }
  set(key, value, now = Date.now()) {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== void 0) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: now + this.ttlMs });
  }
  clear() {
    this.store.clear();
  }
};
function buildDefaultLazyGuidanceDetails(params) {
  const useBn = params.language !== "en";
  const sectionHintEn = params.statutorySectionLabels && params.statutorySectionLabels.length > 0 ? ` (${params.statutorySectionLabels.slice(0, 2).join(", ")})` : "";
  const sectionHintBn = params.statutorySectionLabels && params.statutorySectionLabels.length > 0 ? ` (${params.statutorySectionLabels.slice(0, 2).join(", ")})` : "";
  if (useBn) {
    return {
      evidenceToPreserve: [
        "\u09A8\u09BF\u09AF\u09BC\u09CB\u0997\u09AA\u09A4\u09CD\u09B0, \u09AA\u09B0\u09BF\u099A\u09AF\u09BC\u09AA\u09A4\u09CD\u09B0 (ID \u0995\u09BE\u09B0\u09CD\u09A1) \u0993 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BF\u09B8 \u09AC\u0987\u09AF\u09BC\u09C7\u09B0 \u099B\u09AC\u09BF \u09AC\u09BE \u0995\u09AA\u09BF",
        "\u09AC\u09C7\u09A4\u09A8 \u09B8\u09CD\u09B2\u09BF\u09AA, \u09AC\u09CD\u09AF\u09BE\u0982\u0995/\u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u09AC\u09CD\u09AF\u09BE\u0982\u0995\u09BF\u0982 \u09B2\u09C7\u09A8\u09A6\u09C7\u09A8 \u0993 \u09B9\u09BE\u099C\u09BF\u09B0\u09BE \u0995\u09BE\u09B0\u09CD\u09A1\u09C7\u09B0 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1",
        "\u09B8\u09C1\u09AA\u09BE\u09B0\u09AD\u09BE\u0987\u099C\u09BE\u09B0 \u09AC\u09BE HR-\u098F\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09AE\u09C7\u09B8\u09C7\u099C, \u0987\u09AE\u09C7\u0987\u09B2 \u0993 \u09A4\u09BE\u09B0\u09BF\u0996\u09C7\u09B0 \u09B2\u09BF\u0996\u09BF\u09A4 \u09A8\u09CB\u099F"
      ],
      contactsAndAuthorities: [
        "\u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7\u09B0 \u09AE\u09BE\u09A8\u09AC\u09B8\u09AE\u09CD\u09AA\u09A6 (HR) \u09AC\u09BE \u09AC\u09CD\u09AF\u09AC\u09B8\u09CD\u09A5\u09BE\u09AA\u09A8\u09BE \u09AC\u09BF\u09AD\u09BE\u0997 (\u09B2\u09BF\u0996\u09BF\u09A4 \u0986\u09AC\u09C7\u09A6\u09A8)",
        "\u0995\u09B2\u0995\u09BE\u09B0\u0996\u09BE\u09A8\u09BE \u0993 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8 \u09AA\u09B0\u09BF\u09A6\u09B0\u09CD\u09B6\u09A8 \u0985\u09A7\u09BF\u09A6\u09AA\u09CD\u09A4\u09B0 (DIFE) \u09B9\u09C7\u09B2\u09CD\u09AA\u09B2\u09BE\u0987\u09A8: \u09E7\u09EC\u09E9\u09EB\u09ED",
        "\u099C\u09BE\u09A4\u09C0\u09AF\u09BC \u0986\u0987\u09A8\u0997\u09A4 \u09B8\u09B9\u09BE\u09AF\u09BC\u09A4\u09BE \u09AA\u09CD\u09B0\u09A6\u09BE\u09A8 \u09B8\u0982\u09B8\u09CD\u09A5\u09BE (\u09AC\u09BF\u09A8\u09BE\u09AE\u09C2\u09B2\u09CD\u09AF\u09C7 \u0986\u0987\u09A8\u09BF \u09AA\u09B0\u09BE\u09AE\u09B0\u09CD\u09B6): \u09E7\u09EC\u09EA\u09E9\u09E6",
        "\u09B8\u09CD\u09A5\u09BE\u09A8\u09C0\u09AF\u09BC \u09B6\u09CD\u09B0\u09AE \u0986\u09A6\u09BE\u09B2\u09A4 (\u09AA\u09CD\u09B0\u09BE\u09A5\u09AE\u09BF\u0995 \u09B8\u09AE\u09BE\u09A7\u09BE\u09A8 \u09A8\u09BE \u09B9\u09B2\u09C7 \u0986\u09A8\u09C1\u09B7\u09CD\u09A0\u09BE\u09A8\u09BF\u0995 \u0985\u09AD\u09BF\u09AF\u09CB\u0997)"
      ],
      communicationDraft: `\u09AC\u09B0\u09BE\u09AC\u09B0,
\u09AE\u09BE\u09A8\u09AC\u09B8\u09AE\u09CD\u09AA\u09A6 \u09AC\u09BF\u09AD\u09BE\u0997 / \u09AC\u09CD\u09AF\u09AC\u09B8\u09CD\u09A5\u09BE\u09AA\u0995

\u09AC\u09BF\u09B7\u09AF\u09BC: \u0995\u09B0\u09CD\u09AE\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7\u09B0 \u09AA\u09CD\u09B0\u09BE\u09AA\u09CD\u09AF \u0985\u09A7\u09BF\u0995\u09BE\u09B0 \u0993 \u09AC\u0995\u09C7\u09AF\u09BC\u09BE \u09AC\u09BF\u09B7\u09AF\u09BC\u09C7 \u0986\u09AC\u09C7\u09A6\u09A8\u0964

\u09AE\u09B9\u09CB\u09A6\u09AF\u09BC,
\u09AC\u09BF\u09A8\u09C0\u09A4 \u09A8\u09BF\u09AC\u09C7\u09A6\u09A8 \u098F\u0987 \u09AF\u09C7, \u0986\u09AE\u09BF \u0986\u09AA\u09A8\u09BE\u09B0 \u09AA\u09CD\u09B0\u09A4\u09BF\u09B7\u09CD\u09A0\u09BE\u09A8\u09C7 \u0995\u09B0\u09CD\u09AE\u09B0\u09A4 \u09A5\u09BE\u0995\u09BE\u0995\u09BE\u09B2\u09C7 \u0986\u09AE\u09BE\u09B0 ${params.issueSummary || "\u0995\u09B0\u09CD\u09AE\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7\u09B0 \u09AA\u09CD\u09B0\u09BE\u09AA\u09CD\u09AF \u0985\u09A7\u09BF\u0995\u09BE\u09B0"}${sectionHintBn} \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09AC\u09BF\u09B7\u09AF\u09BC\u099F\u09BF \u098F\u0996\u09A8\u09CB \u09A8\u09BF\u09B7\u09CD\u09AA\u09A4\u09CD\u09A4\u09BF \u09B9\u09AF\u09BC\u09A8\u09BF\u0964 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u09AC\u09BF\u09B7\u09AF\u09BC\u099F\u09BF \u09AA\u09B0\u09CD\u09AF\u09BE\u09B2\u09CB\u099A\u09A8\u09BE \u0995\u09B0\u09C7 \u09A6\u09CD\u09B0\u09C1\u09A4 \u09B8\u09AE\u09BE\u09A7\u09BE\u09A8\u09C7\u09B0 \u09AC\u09CD\u09AF\u09AC\u09B8\u09CD\u09A5\u09BE \u0997\u09CD\u09B0\u09B9\u09A3 \u0995\u09B0\u09BE\u09B0 \u0985\u09A8\u09C1\u09B0\u09CB\u09A7 \u099C\u09BE\u09A8\u09BE\u099A\u09CD\u099B\u09BF\u0964

\u09A7\u09A8\u09CD\u09AF\u09AC\u09BE\u09A6\u09BE\u09A8\u09CD\u09A4\u09C7,
[\u0986\u09AA\u09A8\u09BE\u09B0 \u09A8\u09BE\u09AE \u0993 \u09AA\u09A6\u09AC\u09BF]
[\u09A4\u09BE\u09B0\u09BF\u0996]`,
      furtherGuidanceTopics: [
        "DIFE-\u09A4\u09C7 \u0985\u09AD\u09BF\u09AF\u09CB\u0997 \u0995\u09B0\u09A4\u09C7 \u0995\u09C0 \u0995\u09C0 \u0995\u09BE\u0997\u099C \u09B2\u09BE\u0997\u09C7?",
        "HR \u0989\u09A4\u09CD\u09A4\u09B0 \u09A8\u09BE \u09A6\u09BF\u09B2\u09C7 \u09AA\u09B0\u09AC\u09B0\u09CD\u09A4\u09C0 \u0986\u0987\u09A8\u09BF \u09AA\u09A6\u0995\u09CD\u09B7\u09C7\u09AA \u0995\u09C0?"
      ]
    };
  }
  return {
    evidenceToPreserve: [
      "Appointment letter, employee ID card, and contract copies",
      "Payslips, salary bank/bKash statements, and attendance/overtime logs",
      "Screenshots of messages/emails with HR or supervisors and dated notes"
    ],
    contactsAndAuthorities: [
      "Employer HR / Management (written request with receipt or email copy)",
      "DIFE Helpline (Department of Inspection for Factories and Establishments): 16357",
      "National Legal Aid Services Organization (free legal help): 16430",
      "Local Labour Court (for formal claims if unresolved)"
    ],
    communicationDraft: `Subject: Request for Resolution Regarding Workplace Rights

Dear HR / Management,

I am writing to respectfully bring to your attention the matter regarding: ${params.issueSummary || "my workplace entitlements"}${sectionHintEn}. Kindly review my records and provide a written update and resolution at your earliest convenience.

Thank you,
[Your Name & Employee ID]
[Date]`,
    furtherGuidanceTopics: [
      "What documents do I need to file a DIFE complaint?",
      "What if HR does not respond to my written notice?"
    ]
  };
}

// server.ts
var activeAssistantQueries = /* @__PURE__ */ new Map();
var ASSISTANT_IN_FLIGHT_TTL_MS = 45e3;
var assistantResponseCache = new TtlCache(5 * 6e4, 120);
var assistantDetailsCache = new TtlCache(10 * 6e4, 120);
var publishedCorpusCache = new TtlCache(6e4, 2);
var activeComplaintQueries = /* @__PURE__ */ new Map();
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var projectRoot = fs.existsSync(path.resolve(__dirname, "package.json")) ? __dirname : path.resolve(__dirname, "..");
var PORT = Number(process.env.PORT || 3e3);
var isProduction = process.env.NODE_ENV === "production";
function loadFirebaseConfig() {
  const possiblePaths = [
    path.resolve(process.cwd(), "firebase-applet-config.json"),
    path.resolve(__dirname, "firebase-applet-config.json"),
    path.resolve(__dirname, "..", "firebase-applet-config.json")
  ];
  for (const configPath of possiblePaths) {
    if (fs.existsSync(configPath)) {
      try {
        const raw = fs.readFileSync(configPath, "utf-8");
        return JSON.parse(raw);
      } catch (err) {
        console.warn("Failed parsing firebase-applet-config.json:", err);
      }
    }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || "bangladesh-legal-ai",
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || "ai-studio-bangladeshlegala-7bd2e0ae-9997-4734-bc6b-59458e091b04"
  };
}
var firebaseConfig = loadFirebaseConfig();
var firestoreDatabaseId = firebaseConfig.firestoreDatabaseId?.trim() || process.env.FIRESTORE_DATABASE_ID || "ai-studio-bangladeshlegala-7bd2e0ae-9997-4734-bc6b-59458e091b04";
var adminApp;
try {
  adminApp = getApps().length ? getApp() : initializeApp({ projectId: firebaseConfig.projectId || "bangladesh-legal-ai" });
} catch (err) {
  console.warn("Firebase Admin initialization fallback:", err);
  adminApp = getApps()[0] || initializeApp({ projectId: "bangladesh-legal-ai" });
}
var adminAuth = getAuth(adminApp);
var BOOTSTRAPPED_ADMIN_EMAIL = "ss6170025@gmail.com";
async function resolveVerifiedRoleFromFirestore(uid, email, emailVerified, idToken) {
  if (!emailVerified) {
    return "user";
  }
  if (email?.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return "admin";
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/users/${encodeURIComponent(uid)}`;
  try {
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` }
    });
    if (resp.ok) {
      const docJson = await resp.json();
      if (docJson.fields?.role?.stringValue === "admin") {
        return "admin";
      }
    }
  } catch (err) {
    console.warn("Firestore role lookup fallback check:", err);
  }
  return "user";
}
async function fetchRelevantLegalContext(idToken, question) {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
  const cachedCorpus = publishedCorpusCache.get("published_corpus");
  const result = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl,
    idToken,
    question,
    maxResults: 5,
    ...cachedCorpus ? {
      preloadedCandidates: cachedCorpus.candidates,
      preloadedStats: cachedCorpus.stats
    } : {}
  });
  if (!cachedCorpus && result.retrievalErrors.length === 0 && Array.isArray(result.allPublishedCandidates)) {
    publishedCorpusCache.set("published_corpus", {
      candidates: result.allPublishedCandidates,
      stats: result.stats
    });
  }
  return result;
}
function isTrustedOrigin(origin) {
  if (!origin) return false;
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && origin === appUrl) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host.endsWith(".run.app") || host.endsWith(".web.app") || host.endsWith(".firebaseapp.com") || host.endsWith(".vercel.app");
  } catch {
    return false;
  }
}
var app = express();
app.use((req, _res, next) => {
  const matchedPath = req.headers["x-matched-path"];
  if (typeof matchedPath === "string" && matchedPath.startsWith("/api")) {
    const originalQuery = req.url.includes("?") ? req.url.substring(req.url.indexOf("?")) : "";
    req.url = matchedPath + originalQuery;
  }
  next();
});
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (typeof origin === "string" && isTrustedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});
app.use(express.json({ limit: "1mb" }));
var upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_LEGAL_PDF_BYTES,
    files: 1
  }
});
async function requireAdminMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Administrator authentication is required."
    });
    return;
  }
  const idToken = authHeader.slice("Bearer ".length).trim();
  try {
    const decodedToken = await adminAuth.verifyIdToken(idToken);
    if (!decodedToken.email_verified) {
      res.status(403).json({
        error: "Please verify your email address before uploading or extracting legal documents."
      });
      return;
    }
    const verifiedRole = await resolveVerifiedRoleFromFirestore(
      decodedToken.uid,
      decodedToken.email,
      Boolean(decodedToken.email_verified),
      idToken
    );
    if (verifiedRole !== "admin") {
      res.status(403).json({
        error: "Access denied: Only verified Administrators can extract or manage legal PDF documents."
      });
      return;
    }
    next();
  } catch {
    res.status(401).json({
      error: "Invalid or expired Firebase authentication token."
    });
  }
}
app.get("/ocr-assets/tessdata/ben.traineddata.gz", (_req, res) => {
  res.sendFile(
    path.resolve(
      projectRoot,
      "node_modules/@tesseract.js-data/ben/4.0.0_best_int/ben.traineddata.gz"
    )
  );
});
app.get("/ocr-assets/tessdata/eng.traineddata.gz", (_req, res) => {
  res.sendFile(
    path.resolve(
      projectRoot,
      "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"
    )
  );
});
app.get("/ocr-assets/worker.min.js", (_req, res) => {
  res.sendFile(
    path.resolve(projectRoot, "node_modules/tesseract.js/dist/worker.min.js")
  );
});
app.use(
  "/ocr-assets/core",
  express.static(path.resolve(projectRoot, "node_modules/tesseract.js-core"))
);
app.get("/pdf-assets/pdf.worker.min.mjs", (_req, res) => {
  res.sendFile(
    path.resolve(projectRoot, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs")
  );
});
app.use(
  "/pdf-assets/cmaps",
  express.static(path.resolve(projectRoot, "node_modules/pdfjs-dist/cmaps"))
);
app.use(
  "/pdf-assets/standard_fonts",
  express.static(
    path.resolve(projectRoot, "node_modules/pdfjs-dist/standard_fonts")
  )
);
app.get(["/api/health", "/health"], (_req, res) => {
  res.json({
    status: "ok",
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    firebaseProjectId: firebaseConfig.projectId,
    firebaseAuthVerified: true,
    runtime: process.version,
    pdfExtractorReady: true,
    maxPdfBytes: MAX_LEGAL_PDF_BYTES
  });
});
app.post(
  ["/api/admin/documents/extract-pdf", "/admin/documents/extract-pdf"],
  requireAdminMiddleware,
  (req, res, next) => {
    upload.single("file")(req, res, (err) => {
      if (err) {
        const message = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE" ? "PDF file exceeds the 15 MB maximum upload limit." : err instanceof Error ? err.message : "Invalid PDF upload request.";
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    const uploadedFile = req.file;
    if (!uploadedFile || !Buffer.isBuffer(uploadedFile.buffer) || uploadedFile.buffer.length === 0) {
      res.status(400).json({ error: "Please attach a valid non-empty PDF file to extract." });
      return;
    }
    const headerAscii = uploadedFile.buffer.subarray(0, 8).toString("ascii");
    const validation = validatePdfUploadMeta({
      fileName: uploadedFile.originalname || "document.pdf",
      mimeType: uploadedFile.mimetype,
      sizeBytes: uploadedFile.size || uploadedFile.buffer.length,
      headerAscii
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const requestedActName = typeof req.body?.actName === "string" ? req.body.actName.trim().slice(0, 200) : void 0;
    const requestedDocumentType = isValidLegalDocumentType(
      req.body?.documentType
    ) ? req.body.documentType : void 0;
    const cMapDir = path.resolve(projectRoot, "node_modules/pdfjs-dist/cmaps");
    const standardFontsDir = path.resolve(
      projectRoot,
      "node_modules/pdfjs-dist/standard_fonts"
    );
    const cMapUrl = fs.existsSync(cMapDir) ? pathToFileURL(cMapDir + path.sep).href : void 0;
    const standardFontDataUrl = fs.existsSync(standardFontsDir) ? pathToFileURL(standardFontsDir + path.sep).href : void 0;
    let loadingTask = null;
    try {
      loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(uploadedFile.buffer),
        ...cMapUrl ? { cMapUrl, cMapPacked: true } : {},
        ...standardFontDataUrl ? { standardFontDataUrl } : {},
        useSystemFonts: true,
        disableFontFace: true,
        verbosity: 0
      });
      const pdfDoc = await loadingTask.promise;
      const pageCount = Math.max(
        1,
        Math.min(Number(pdfDoc.numPages) || 0, 2e3)
      );
      const pages = [];
      for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
        const page = await pdfDoc.getPage(pageNum);
        const content = await page.getTextContent();
        const rawItems = Array.isArray(content?.items) ? content.items : [];
        const lines = [];
        let currentLine = "";
        let lastY = null;
        for (const item of rawItems) {
          if (!item || typeof item !== "object" || !("str" in item)) {
            continue;
          }
          const textItem = item;
          const itemStr = typeof textItem.str === "string" ? textItem.str : "";
          const yPos = Array.isArray(textItem.transform) && typeof textItem.transform[5] === "number" ? Math.round(textItem.transform[5]) : null;
          if (lastY !== null && yPos !== null && Math.abs(yPos - lastY) > 3 && currentLine.trim()) {
            lines.push(currentLine.trimEnd());
            currentLine = "";
          }
          currentLine += itemStr;
          if (textItem.hasEOL) {
            if (currentLine.trim()) {
              lines.push(currentLine.trimEnd());
            }
            currentLine = "";
          } else if (itemStr && !itemStr.endsWith(" ")) {
            currentLine += " ";
          }
          if (yPos !== null) {
            lastY = yPos;
          }
        }
        if (currentLine.trim()) {
          lines.push(currentLine.trimEnd());
        }
        const pageText = lines.join("\n").replace(/ {2,}/g, " ").normalize("NFC").trim();
        const pageAnalysis = analyzePageEncodingQuality({
          pageNumber: pageNum,
          text: pageText
        });
        pages.push({
          pageNumber: pageNum,
          text: pageText,
          extractionMethod: "Native PDF Text",
          hasCorruptedBangla: pageAnalysis.hasCorruptedBangla,
          hadCorruptedNativeText: pageAnalysis.hasCorruptedBangla,
          needsOcrFallback: pageAnalysis.needsOcrFallback,
          ...pageAnalysis.reason ? { corruptedReason: pageAnalysis.reason } : {}
        });
      }
      const parsed = parseExtractedLegalPages(pages, {
        fallbackTitle: requestedActName,
        documentType: requestedDocumentType
      });
      const hasText = pages.some((p) => p.text.trim().length > 0);
      const ocrFallbackRequiredPages = pages.filter((p) => p.needsOcrFallback).map((p) => p.pageNumber);
      const fileSha256 = crypto.createHash("sha256").update(uploadedFile.buffer).digest("hex");
      const ocrWarning = !hasText ? "No selectable text layer was detected in this PDF (scanned PDF). Running free Tesseract.js OCR (ben+eng) fallback." : parsed.encodingReport.hasCorruptedBangla ? parsed.encodingReport.warningMessage : void 0;
      res.json({
        fileName: sanitizeStorageFileName(uploadedFile.originalname || "document.pdf"),
        fileSizeBytes: uploadedFile.size || uploadedFile.buffer.length,
        fileSha256,
        pageCount,
        actName: parsed.actName,
        ...requestedDocumentType ? { documentType: requestedDocumentType } : {},
        sourceLanguage: parsed.sourceLanguage,
        fullText: parsed.fullText,
        textTruncatedForFirestore: parsed.fullText.length > 4e5,
        pages,
        ocrFallbackRequiredPages,
        sections: Array.isArray(parsed.sections) ? parsed.sections : [],
        encodingReport: parsed.encodingReport,
        ...ocrWarning ? { ocrWarning } : {}
      });
    } catch (error) {
      console.error("PDF extraction failed:", error);
      const errMessage = error instanceof Error && /password/i.test(error.message) ? "This PDF appears to be password-protected or encrypted. Upload an unencrypted PDF document." : "Unable to extract text from this PDF. Verify the file is a valid, unencrypted PDF document.";
      res.status(422).json({
        error: errMessage
      });
    } finally {
      if (loadingTask) {
        await loadingTask.destroy().catch(() => void 0);
      }
    }
  }
);
app.post(["/api/assistant/query", "/assistant/query"], async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Authentication required. Please sign in or create an account to use the AI Legal Assistant."
    });
    return;
  }
  const idToken = authHeader.slice("Bearer ".length).trim();
  let decodedToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(idToken);
  } catch {
    res.status(401).json({
      error: "Invalid or expired Firebase authentication token. Please sign in again."
    });
    return;
  }
  const verifiedRole = await resolveVerifiedRoleFromFirestore(
    decodedToken.uid,
    decodedToken.email,
    Boolean(decodedToken.email_verified),
    idToken
  );
  const {
    question,
    occupation,
    history = [],
    stream = true
  } = req.body ?? {};
  if (typeof question !== "string" || !question.trim()) {
    res.status(400).json({ error: "Please describe your workplace question or issue." });
    return;
  }
  const safeQuestion = question.trim().slice(0, 3e3);
  const responseLanguage = resolveAssistantResponseLanguage(safeQuestion);
  const safeOccupation = typeof occupation === "string" && occupation.trim() ? occupation.trim().slice(0, 100) : void 0;
  const wantsStream = stream !== false && (req.headers.accept?.includes("text/event-stream") || stream === true);
  const cacheKey = buildAssistantCacheKey({
    question: safeQuestion,
    language: responseLanguage,
    occupation: safeOccupation,
    history: Array.isArray(history) ? history : []
  });
  const cachedPayload = assistantResponseCache.get(cacheKey);
  if (cachedPayload) {
    const responsePayload = {
      ...cachedPayload,
      verifiedUserRole: verifiedRole,
      cached: true
    };
    if (wantsStream) {
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();
      res.write(
        `data: ${JSON.stringify({ type: "complete", response: responsePayload })}

`
      );
      res.end();
    } else {
      res.json(responsePayload);
    }
    return;
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: "AI Legal Assistant service is temporarily unconfigured on the server. Please try again later.",
      errorCode: "GEMINI_INTERNAL_ERROR",
      retryable: false
    });
    return;
  }
  const nowMs = Date.now();
  const existingStartedAt = activeAssistantQueries.get(decodedToken.uid);
  if (typeof existingStartedAt === "number" && nowMs - existingStartedAt < ASSISTANT_IN_FLIGHT_TTL_MS) {
    res.status(429).json({
      error: FRIENDLY_CONCURRENT_REQUEST_MESSAGE,
      errorCode: "CONCURRENT_REQUEST",
      retryable: false
    });
    return;
  }
  const requestId = crypto.randomUUID();
  activeAssistantQueries.set(decodedToken.uid, nowMs);
  const clientAbortController = new AbortController();
  req.on("close", () => {
    if (!res.writableEnded) {
      clientAbortController.abort();
    }
  });
  const sendSseEvent = (payload) => {
    if (!wantsStream || res.writableEnded || clientAbortController.signal.aborted) {
      return false;
    }
    res.write(`data: ${JSON.stringify(payload)}

`);
    return true;
  };
  if (wantsStream) {
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    sendSseEvent({
      type: "status",
      phase: "searching",
      message: responseLanguage === "bn" ? "\u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u0986\u0987\u09A8 \u0996\u09CB\u0981\u099C\u09BE \u09B9\u099A\u09CD\u099B\u09C7..." : "Searching verified law..."
    });
  }
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
    const {
      contextText,
      fromFirestore,
      totalPublishedCorpusCount,
      retrievedSources,
      isUrgentSafetyQuery,
      detectedInputScript,
      retrievalErrors
    } = await fetchRelevantLegalContext(idToken, safeQuestion);
    if (retrievalErrors.length > 0) {
      console.error(
        "[Assistant RAG] Published statute retrieval encountered errors:",
        retrievalErrors.join("; ")
      );
    }
    sendSseEvent({
      type: "status",
      phase: "writing",
      message: responseLanguage === "bn" ? "\u0989\u09A4\u09CD\u09A4\u09B0 \u09B2\u09C7\u0996\u09BE \u09B9\u099A\u09CD\u099B\u09C7..." : "Writing answer..."
    });
    const recentHistory = Array.isArray(history) ? history.slice(-4).map(
      (msg) => `${msg.role === "user" ? "User" : "Assistant"}: ${String(
        msg.text ?? ""
      ).slice(0, 600)}`
    ).join("\n") : "";
    const systemInstruction = buildAssistantStreamingSystemPrompt({
      detectedInputScript,
      uiLanguage: responseLanguage,
      responseLanguage,
      fromFirestore,
      isUrgentSafetyQuery,
      occupation: safeOccupation,
      contextText
    });
    const prompt = recentHistory ? `Previous conversation:
${recentHistory}

Current question: ${safeQuestion}` : safeQuestion;
    let lastPartialEmitAt = 0;
    const streamResult = await executeAssistantStreamWithTimeoutAndFallback({
      primaryModel: PRIMARY_GEMINI_MODEL,
      fallbackModel: FALLBACK_GEMINI_MODEL,
      timeoutMs: ASSISTANT_STREAM_TIMEOUT_MS,
      idleTimeoutMs: ASSISTANT_IDLE_TIMEOUT_MS,
      totalTimeoutMs: ASSISTANT_TOTAL_TIMEOUT_MS,
      externalSignal: clientAbortController.signal,
      logger: (entry) => {
        const logPayload = JSON.stringify({
          requestId,
          event: entry.event,
          modelUsed: entry.modelUsed ?? entry.model,
          attemptNumber: entry.attemptNumber,
          httpStatus: entry.httpStatus,
          usedFallback: entry.usedFallback,
          streamStarted: entry.streamStarted ?? false,
          msToFirstToken: entry.msToFirstToken ?? null,
          ...entry.reason ? { reason: entry.reason } : {},
          ...entry.error ? { error: entry.error } : {}
        });
        if (entry.event === "gemini_attempt_success") {
          console.info(logPayload);
        } else {
          console.error(logPayload);
        }
      },
      createStream: ({ model, signal, thinkingLevel }) => ai.models.generateContentStream({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          maxOutputTokens: ASSISTANT_MAX_OUTPUT_TOKENS,
          thinkingConfig: {
            thinkingLevel: thinkingLevel ?? getAssistantThinkingConfig(model).thinkingLevel
          },
          abortSignal: signal
        }
      }),
      onFallbackReset: (_from, _to, reason) => {
        lastPartialEmitAt = 0;
        sendSseEvent({
          type: "reset",
          reason
        });
      },
      onChunk: (_delta, accumulated, _model, meta) => {
        if (!wantsStream) return false;
        const partial = buildPartialStreamingResponse({
          rawText: accumulated,
          uiLanguage: responseLanguage,
          responseLanguage,
          detectedInputScript,
          retrievedSources,
          isUrgentSafetyQuery
        });
        const hasVisibleAnswer = Boolean(
          partial.stage1Understand.issueSummary.trim() || partial.stage2Analyze.plainExplanation.trim() || partial.stage3Act.initialActions.length > 0 || partial.urgentSafetyNotice?.trim()
        );
        if (!hasVisibleAnswer) {
          return false;
        }
        const now = Date.now();
        if (!meta?.isFirstAnswerChunk && now - lastPartialEmitAt < 45) {
          return false;
        }
        lastPartialEmitAt = now;
        return sendSseEvent({ type: "partial", response: partial });
      }
    });
    console.info(
      JSON.stringify({
        event: "assistant_gemini_stream_success",
        requestId,
        modelUsed: streamResult.modelUsed,
        attemptNumber: streamResult.attempts,
        httpStatus: 200,
        usedFallback: streamResult.usedFallback,
        streamStarted: streamResult.streamStarted,
        msToFirstToken: streamResult.msToFirstToken,
        fallbackReason: streamResult.fallbackReason ?? null,
        retrievedSourceCount: retrievedSources.length
      })
    );
    const parsed = parseAssistantStreamText({
      rawText: streamResult.fullText,
      fallbackLanguage: detectedInputScript,
      fromFirestore
    });
    const rawIssueSummary = parsed.stage1Understand.issueSummary.trim() || (responseLanguage === "bn" ? "\u0986\u09AA\u09A8\u09BE\u09B0 \u0995\u09B0\u09CD\u09AE\u0995\u09CD\u09B7\u09C7\u09A4\u09CD\u09B0\u09C7\u09B0 \u0985\u09A7\u09BF\u0995\u09BE\u09B0 \u09B8\u0982\u0995\u09CD\u09B0\u09BE\u09A8\u09CD\u09A4 \u09AA\u09CD\u09B0\u09B6\u09CD\u09A8\u0964" : "Your workplace rights inquiry under Bangladesh labour law.");
    const verified = verifyAndSanitizeAssistantResponse({
      issueSummary: rawIssueSummary,
      stage2: parsed.stage2Analyze,
      stage3: {
        initialActions: parsed.stage3Act.initialActions,
        evidenceToPreserve: [],
        contactsAndAuthorities: [],
        communicationDraft: "",
        furtherGuidanceTopics: []
      },
      retrievedSources,
      totalPublishedCorpusCount,
      retrievalErrors,
      uiLanguage: responseLanguage,
      detectedInputScript
    });
    if (verified.auditReport.droppedHallucinatedCitations.length > 0 || verified.auditReport.strippedFreeTextCitations.length > 0 || verified.auditReport.replacedFabricatedQuotes.length > 0 || verified.auditReport.invalidSubsectionFlags.length > 0) {
      console.info(
        JSON.stringify({
          event: "assistant_citation_audit_sanitized",
          requestId,
          retrievedSourceCount: retrievedSources.length,
          verifiedBasisCount: verified.stage2Analyze.statutoryBasis.length,
          droppedCount: verified.auditReport.droppedHallucinatedCitations.length,
          strippedFreeTextCount: verified.auditReport.strippedFreeTextCitations.length,
          replacedQuotesCount: verified.auditReport.replacedFabricatedQuotes.length,
          invalidSubsectionCount: verified.auditReport.invalidSubsectionFlags.length
        })
      );
    }
    const stage1Understand = {
      issueSummary: verified.stage1IssueSummary,
      clarifyingQuestions: parsed.stage1Understand.clarifyingQuestions
    };
    const stage2Analyze = verified.stage2Analyze;
    const stage3Act = verified.stage3Act;
    const isUrgentSafety = Boolean(parsed.isUrgentSafety) || isUrgentSafetyQuery;
    const disclaimer = responseLanguage === "bn" ? LEGAL_DISCLAIMER_BN : LEGAL_DISCLAIMER_EN;
    const finalPayload = {
      answer: `${stage1Understand.issueSummary}

${stage2Analyze.plainExplanation}`,
      detectedLanguage: parsed.detectedLanguage || detectedInputScript,
      responseLanguage,
      isUrgentSafety,
      urgentSafetyNotice: parsed.urgentSafetyNotice?.trim() || void 0,
      stage1Understand,
      stage2Analyze,
      stage3Act,
      isDemoGrounded: false,
      disclaimer,
      verifiedUserRole: verifiedRole
    };
    assistantResponseCache.set(cacheKey, finalPayload);
    if (wantsStream) {
      sendSseEvent({ type: "complete", response: finalPayload });
      res.end();
    } else {
      res.json(finalPayload);
    }
  } catch (error) {
    if (clientAbortController.signal.aborted && res.writableEnded) {
      return;
    }
    const classified = error instanceof GeminiExecutionError ? error.classified : classifyGeminiError(error);
    const attempts = error instanceof GeminiExecutionError ? error.attempts : 1;
    const diagnostics = error instanceof GeminiExecutionError ? error.diagnostics : void 0;
    const usedFallback = Boolean(diagnostics?.fallbackAttempted);
    const modelUsed = diagnostics?.fallbackModel ?? diagnostics?.primaryModel ?? PRIMARY_GEMINI_MODEL;
    const loggedHttpStatus = usedFallback ? diagnostics?.fallbackStatus ?? classified.httpStatus : diagnostics?.primaryStatus ?? classified.httpStatus;
    console.error(
      JSON.stringify({
        event: "assistant_gemini_error",
        requestId,
        modelUsed,
        attemptNumber: attempts,
        httpStatus: loggedHttpStatus,
        usedFallback,
        finalCode: classified.code,
        retryable: classified.retryable,
        error: classified.userMessage
      })
    );
    if (wantsStream && res.headersSent) {
      sendSseEvent({
        type: "error",
        status: classified.httpStatus,
        error: classified.userMessage,
        errorCode: classified.code,
        retryable: classified.retryable
      });
      res.end();
    } else {
      res.status(classified.httpStatus).json({
        error: classified.userMessage,
        errorCode: classified.code,
        retryable: classified.retryable
      });
    }
  } finally {
    activeAssistantQueries.delete(decodedToken.uid);
  }
});
app.post(["/api/assistant/details", "/assistant/details"], async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Authentication required."
    });
    return;
  }
  const idToken = authHeader.slice("Bearer ".length).trim();
  try {
    await adminAuth.verifyIdToken(idToken);
  } catch {
    res.status(401).json({
      error: "Invalid or expired Firebase authentication token."
    });
    return;
  }
  const {
    question = "",
    issueSummary = "",
    detectedLanguage = "en",
    statutorySections = []
  } = req.body ?? {};
  const rawQuestion = String(question || "").trim();
  const responseLanguage = rawQuestion ? resolveAssistantResponseLanguage(rawQuestion) : detectExplicitEnglishRequest(String(issueSummary || "")) ? "en" : "bn";
  const safeIssueSummary = String(issueSummary || question || "").trim().slice(0, 500);
  const safeSections = Array.isArray(statutorySections) ? statutorySections.map((s) => String(s ?? "").trim()).filter(Boolean).slice(0, 5) : [];
  const detailsKey = `${responseLanguage}::${safeSections.join(",")}::${safeIssueSummary.toLowerCase()}`;
  const cached = assistantDetailsCache.get(detailsKey);
  if (cached) {
    res.json(cached);
    return;
  }
  const fallbackDetails = buildDefaultLazyGuidanceDetails({
    language: responseLanguage,
    detectedInputScript: detectedLanguage === "bn" || detectedLanguage === "banglish" ? detectedLanguage : "en",
    issueSummary: safeIssueSummary,
    statutorySectionLabels: safeSections
  });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    assistantDetailsCache.set(detailsKey, fallbackDetails);
    res.json(fallbackDetails);
    return;
  }
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
    const useBn = responseLanguage === "bn";
    const allowedKeys = new Set(
      safeSections.map((s) => normalizeSectionKey(s)).filter(Boolean)
    );
    const sectionContext = safeSections.length > 0 ? `Verified sections already confirmed: ${safeSections.join(", ")}. Keep these exact section numbers/terminology untouched if referenced.` : "NO verified section numbers exist. NEVER cite or invent any Section/Rule/\u09A7\u09BE\u09B0\u09BE/\u09AC\u09BF\u09A7\u09BF number.";
    const detailsPrompt = `Situation: ${safeIssueSummary}
Output Language: ${useBn ? "Simple Bengali (\u09AC\u09BE\u0982\u09B2\u09BE) ONLY. Write EVERY item in evidenceToPreserve, contactsAndAuthorities, communicationDraft, and furtherGuidanceTopics in clear Bengali (preserve official names like DIFE, HR, and helpline numbers 16357 / 16430 as needed)." : "English ONLY."}
${sectionContext}

Return compact JSON with:
- evidenceToPreserve (3 short bullet strings)
- contactsAndAuthorities (3-4 strings including HR, DIFE 16357, National Legal Aid 16430, Labour Court)
- communicationDraft (short polite written message template for employer/HR)
- furtherGuidanceTopics (2 short follow-up questions)`;
    const detailsController = new AbortController();
    const timer = setTimeout(() => detailsController.abort(), 1e4);
    try {
      const result = await ai.models.generateContent({
        model: FALLBACK_GEMINI_MODEL,
        contents: detailsPrompt,
        config: {
          maxOutputTokens: 480,
          thinkingConfig: getAssistantThinkingConfig(FALLBACK_GEMINI_MODEL),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              evidenceToPreserve: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              contactsAndAuthorities: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              communicationDraft: { type: Type.STRING },
              furtherGuidanceTopics: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              }
            },
            required: [
              "evidenceToPreserve",
              "contactsAndAuthorities",
              "communicationDraft",
              "furtherGuidanceTopics"
            ]
          },
          abortSignal: detailsController.signal
        }
      });
      const parsed = JSON.parse((result.text ?? "{}").trim());
      const safeDraft = sanitizeFreeTextUnverifiedCitations({
        text: String(parsed.communicationDraft ?? "").trim() || fallbackDetails.communicationDraft,
        allowedKeys,
        uiLanguage: responseLanguage
      }).sanitized;
      const finalDetails = {
        evidenceToPreserve: Array.isArray(parsed.evidenceToPreserve) && parsed.evidenceToPreserve.length > 0 ? parsed.evidenceToPreserve.slice(0, 4).map((x) => String(x)) : fallbackDetails.evidenceToPreserve,
        contactsAndAuthorities: Array.isArray(parsed.contactsAndAuthorities) && parsed.contactsAndAuthorities.length > 0 ? parsed.contactsAndAuthorities.slice(0, 5).map((x) => String(x)) : fallbackDetails.contactsAndAuthorities,
        communicationDraft: safeDraft,
        furtherGuidanceTopics: Array.isArray(parsed.furtherGuidanceTopics) && parsed.furtherGuidanceTopics.length > 0 ? parsed.furtherGuidanceTopics.slice(0, 3).map((x) => String(x)) : fallbackDetails.furtherGuidanceTopics
      };
      assistantDetailsCache.set(detailsKey, finalDetails);
      res.json(finalDetails);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    assistantDetailsCache.set(detailsKey, fallbackDetails);
    res.json(fallbackDetails);
  }
});
async function fetchPublishedStatutesForComplaint(params) {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2e3);
  try {
    const headers = {
      "Content-Type": "application/json"
    };
    if (params.idToken) {
      headers.Authorization = `Bearer ${params.idToken}`;
    }
    const resp = await fetch(`${baseUrl}:runQuery`, {
      method: "POST",
      headers,
      body: JSON.stringify(
        buildPublishedOnlyRunQueryPayload({
          collectionId: "labour_sections",
          limit: 150,
          useOrderBy: false
        })
      ),
      signal: controller.signal
    });
    if (!resp.ok) {
      return { contextText: "", hasVerifiedStatutes: false };
    }
    const rows = await resp.json();
    const candidates = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const docItem = row?.document;
      const f = docItem?.fields;
      if (!docItem || !isRecordEligibleForWorkerRag(f) || !f) continue;
      const nameParts = (docItem.name ?? "").split("/").filter(Boolean);
      const docId = nameParts[nameParts.length - 1] ?? "";
      if (!docId) continue;
      const keywords = f.keywords?.arrayValue?.values?.map((v) => v.stringValue ?? "").filter(Boolean) ?? [];
      candidates.push({
        id: docId,
        sectionId: docId,
        sourceDocumentId: f.sourceDocumentId?.stringValue?.trim() || void 0,
        actName: f.actName?.stringValue?.trim() || "Bangladesh Labour Act, 2006",
        sectionNumber: f.sectionNumber?.stringValue ?? "Section",
        chapterLabel: `${f.chapterNumber?.stringValue ?? ""} ${f.chapterTitleEn?.stringValue ?? f.chapterTitle?.stringValue ?? ""}`.trim(),
        title: f.sectionTitle?.stringValue ?? f.titleEn?.stringValue ?? f.titleBn?.stringValue ?? "",
        textEn: f.contentEnglish?.stringValue ?? f.bodyEn?.stringValue ?? "",
        textBn: f.contentBangla?.stringValue ?? f.bodyBn?.stringValue ?? "",
        keywords,
        sourceType: "verified_statute",
        sourcePage: f.sourcePage?.integerValue ? Number(f.sourcePage.integerValue) : void 0
      });
    }
    if (candidates.length === 0) {
      return { contextText: "", hasVerifiedStatutes: false };
    }
    const { ranked, hasVerifiedStatutes } = rankLegalContextItems(
      params.ragQuery,
      candidates,
      6
    );
    if (!hasVerifiedStatutes || ranked.length === 0) {
      return { contextText: "", hasVerifiedStatutes: false };
    }
    const contextText = ranked.map(
      (item) => [
        `[SECTION_ID: ${item.sectionId || item.id}] [ACT: ${item.actName || "Bangladesh Labour Act, 2006"}]${item.sourcePage ? ` [PAGE: ${item.sourcePage}]` : ""}`,
        `${item.chapterLabel} \xB7 ${item.sectionNumber}`,
        item.title ? `Title: ${item.title}` : "",
        item.textEn ? `English Text: ${item.textEn}` : "",
        item.textBn ? `Bangla Text: ${item.textBn}` : ""
      ].filter(Boolean).join("\n")
    ).join("\n\n---\n\n");
    return { contextText, hasVerifiedStatutes: true };
  } catch {
    return { contextText: "", hasVerifiedStatutes: false };
  } finally {
    clearTimeout(timer);
  }
}
app.post(["/api/complaint/generate", "/complaint/generate"], async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  req.setTimeout?.(COMPLAINT_ROUTE_MAX_DURATION_SEC * 1e3);
  res.setTimeout?.(COMPLAINT_ROUTE_MAX_DURATION_SEC * 1e3);
  let callerKeyToClear;
  try {
    const validation = validateComplaintServerPayload(req.body);
    if (!validation.valid) {
      res.status(400).json({
        error: validation.error,
        code: "INVALID_INPUT",
        errorCode: "INVALID_INPUT",
        retryable: false
      });
      return;
    }
    const payload = validation.data;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: "Complaint Letter Generator AI service is temporarily unconfigured on the server. Please try again later.",
        code: "GEMINI_INTERNAL_ERROR",
        errorCode: "GEMINI_INTERNAL_ERROR",
        retryable: false
      });
      return;
    }
    let optionalIdToken;
    const callerKey = `ip:${(typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0].trim() : req.ip) || "anonymous"}`;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const candidateToken = authHeader.slice("Bearer ".length).trim();
      if (candidateToken) {
        try {
          const decoded = await adminAuth.verifyIdToken(candidateToken);
          optionalIdToken = candidateToken;
          callerKeyToClear = `uid:${decoded.uid}`;
        } catch {
          callerKeyToClear = callerKey;
        }
      } else {
        callerKeyToClear = callerKey;
      }
    } else {
      callerKeyToClear = callerKey;
    }
    const activeKey = callerKeyToClear;
    const nowMs = Date.now();
    const existingStart = activeComplaintQueries.get(activeKey);
    if (typeof existingStart === "number" && nowMs - existingStart < COMPLAINT_IN_FLIGHT_TTL_MS) {
      res.status(429).json({
        error: COMPLAINT_CONCURRENT_REQUEST_MESSAGE,
        code: "CONCURRENT_REQUEST",
        errorCode: "CONCURRENT_REQUEST",
        retryable: false
      });
      return;
    }
    const requestId = crypto.randomUUID();
    const requestStartedAt = Date.now();
    activeComplaintQueries.set(activeKey, nowMs);
    const attemptLog = [];
    const activeAttemptRef = { current: null };
    let currentStage = "rag";
    let ragDurationMs = 0;
    const requestAbortController = new AbortController();
    const onResClose = () => {
      if (!res.writableEnded) {
        requestAbortController.abort();
      }
    };
    res.on("close", onResClose);
    let latestDiagnostics = {
      primaryModel: PRIMARY_GEMINI_MODEL,
      primaryStatus: "unknown",
      fallbackAttempted: false,
      fallbackModel: null,
      fallbackStatus: null,
      primaryTimedOut: false,
      fallbackTimedOut: false,
      fallbackReason: null
    };
    try {
      const ragStartedAt = Date.now();
      const ragQuery = buildComplaintRagQuery(payload);
      const { contextText, hasVerifiedStatutes } = await fetchPublishedStatutesForComplaint({
        ragQuery,
        idToken: optionalIdToken
      });
      ragDurationMs = Date.now() - ragStartedAt;
      const todayFormatted = formatLetterDate(/* @__PURE__ */ new Date(), payload.outputLanguage);
      const { systemInstruction, userPrompt } = buildComplaintGenerationPrompt({
        payload,
        verifiedStatuteContext: contextText,
        hasVerifiedStatutes,
        todayFormatted
      });
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build"
          }
        }
      });
      currentStage = "gemini";
      const remainingServerBudgetMs = Math.max(
        5e3,
        COMPLAINT_SERVER_TIMEOUT_MS - ragDurationMs
      );
      let attemptCounter = 0;
      const { value: response, diagnostics } = await executeComplaintWithFallbackAndBudget(
        async ({ model, signal }) => {
          attemptCounter += 1;
          const attemptNo = attemptCounter;
          const attemptStartedAt = Date.now();
          activeAttemptRef.current = {
            model,
            attempt: attemptNo,
            startedAt: attemptStartedAt
          };
          const thinkingLevelName = getComplaintThinkingLevelName(model);
          const thinkingConfig = thinkingLevelName === "LOW" ? { thinkingLevel: ThinkingLevel2.LOW } : thinkingLevelName === "MINIMAL" ? { thinkingLevel: ThinkingLevel2.MINIMAL } : void 0;
          try {
            const resObj = await ai.models.generateContent({
              model,
              contents: userPrompt,
              config: {
                abortSignal: signal,
                systemInstruction,
                ...thinkingConfig ? { thinkingConfig } : {},
                maxOutputTokens: COMPLAINT_MAX_OUTPUT_TOKENS
              }
            });
            activeAttemptRef.current = null;
            attemptLog.push({
              model,
              attempt: attemptNo,
              status: 200,
              durationMs: Date.now() - attemptStartedAt
            });
            return resObj;
          } catch (attemptErr) {
            activeAttemptRef.current = null;
            const diagnostic = sanitizeGeminiDiagnosticError(attemptErr);
            const rawStatus = diagnostic.status !== "unknown" ? diagnostic.status : attemptErr instanceof Error && attemptErr.name === "AbortError" ? "aborted" : "error";
            const durationMs = Date.now() - attemptStartedAt;
            attemptLog.push({
              model,
              attempt: attemptNo,
              status: rawStatus,
              durationMs,
              errorMessage: diagnostic.message
            });
            console.error(
              JSON.stringify({
                event: "complaint_gemini_attempt_error",
                requestId,
                model,
                attempt: attemptNo,
                status: rawStatus,
                message: diagnostic.message,
                durationMs
              })
            );
            throw attemptErr;
          }
        },
        {
          primaryModel: PRIMARY_GEMINI_MODEL,
          fallbackModel: FALLBACK_GEMINI_MODEL,
          totalBudgetMs: remainingServerBudgetMs,
          outerSignal: requestAbortController.signal
        }
      );
      latestDiagnostics = diagnostics;
      currentStage = "parse";
      const firstCandidate = response.candidates?.[0];
      const fallbackPartsText = Array.isArray(firstCandidate?.content?.parts) ? firstCandidate.content.parts.filter(
        (p) => typeof p.text === "string" && !p.thought
      ).map((p) => p.text ?? "").join("") : "";
      const rawText = (response.text ?? fallbackPartsText ?? "").trim();
      const parsedResult = parseComplaintGeminiOutput({
        rawText,
        hasVerifiedStatutes
      });
      if (!parsedResult.ok) {
        res.status(502).json({
          error: "The AI service returned an incomplete letter draft. Your form details are preserved \u2014 please click Retry.",
          code: "GEMINI_INTERNAL_ERROR",
          errorCode: "GEMINI_INTERNAL_ERROR",
          retryable: true
        });
        return;
      }
      console.info(
        JSON.stringify({
          event: "complaint_gemini_success",
          requestId,
          complaintType: payload.complaintType,
          outputLanguage: payload.outputLanguage,
          primaryModel: diagnostics.primaryModel,
          primaryStatus: diagnostics.primaryStatus,
          fallbackAttempted: diagnostics.fallbackAttempted,
          fallbackModel: diagnostics.fallbackModel,
          fallbackStatus: diagnostics.fallbackStatus,
          fallbackReason: diagnostics.fallbackReason,
          ragDurationMs,
          totalDurationMs: Date.now() - requestStartedAt,
          attemptLog,
          finalCode: "OK",
          httpStatus: 200
        })
      );
      res.json({
        letter: parsedResult.letterText,
        letterText: parsedResult.letterText,
        outputLanguage: payload.outputLanguage,
        disclaimer: getComplaintDisclaimer(payload.outputLanguage),
        hasVerifiedStatutes,
        usedVerifiedSections: parsedResult.usedVerifiedSections
      });
    } catch (innerError) {
      const isTimeout = Boolean(
        innerError instanceof ComplaintTimeoutError || innerError && typeof innerError === "object" && "isComplaintTimeout" in innerError && innerError.isComplaintTimeout
      );
      const totalDurationMs = Date.now() - requestStartedAt;
      if (isTimeout) {
        const timeoutDiagnostics = innerError instanceof ComplaintTimeoutError && innerError.diagnostics ? innerError.diagnostics : latestDiagnostics;
        const currentAttempt = activeAttemptRef.current;
        const inFlightSnapshot = currentAttempt ? {
          model: currentAttempt.model,
          attempt: currentAttempt.attempt,
          elapsedMs: Date.now() - currentAttempt.startedAt
        } : null;
        console.error(
          JSON.stringify({
            event: "complaint_gemini_timeout",
            requestId,
            complaintType: payload.complaintType,
            outputLanguage: payload.outputLanguage,
            timedOutAtStage: currentStage,
            primaryModel: timeoutDiagnostics.primaryModel,
            primaryStatus: timeoutDiagnostics.primaryStatus,
            fallbackAttempted: timeoutDiagnostics.fallbackAttempted,
            fallbackModel: timeoutDiagnostics.fallbackModel,
            fallbackStatus: timeoutDiagnostics.fallbackStatus,
            fallbackReason: timeoutDiagnostics.fallbackReason,
            ragDurationMs,
            totalDurationMs,
            attemptLog,
            inFlightAttempt: inFlightSnapshot,
            finalCode: "MODEL_UNAVAILABLE",
            httpStatus: 504
          })
        );
        if (!res.headersSent) {
          res.status(504).json({
            error: "The letter generation request took longer than 55 seconds and was stopped. Your details have been preserved \u2014 please click Retry.",
            code: "MODEL_UNAVAILABLE",
            errorCode: "MODEL_UNAVAILABLE",
            retryable: true
          });
        }
        return;
      }
      const rawClassified = innerError instanceof GeminiExecutionError ? innerError.classified : classifyGeminiError(innerError);
      const classified = toComplaintFriendlyError(rawClassified);
      const attempts = innerError instanceof GeminiExecutionError ? innerError.attempts : 1;
      const diagnostics = innerError instanceof GeminiExecutionError && innerError.diagnostics ? innerError.diagnostics : latestDiagnostics;
      console.error(
        JSON.stringify({
          event: "complaint_gemini_error",
          requestId,
          complaintType: payload.complaintType,
          outputLanguage: payload.outputLanguage,
          stage: currentStage,
          primaryModel: diagnostics.primaryModel,
          primaryStatus: diagnostics.primaryStatus,
          fallbackAttempted: diagnostics.fallbackAttempted,
          fallbackModel: diagnostics.fallbackModel,
          fallbackStatus: diagnostics.fallbackStatus,
          finalCode: classified.code,
          httpStatus: classified.httpStatus,
          attempts,
          ragDurationMs,
          totalDurationMs,
          attemptLog
        })
      );
      if (!res.headersSent) {
        res.status(classified.httpStatus).json({
          error: classified.userMessage,
          code: classified.code,
          errorCode: classified.code,
          retryable: classified.retryable
        });
      }
    } finally {
      res.off("close", onResClose);
    }
  } catch (outerErr) {
    console.error(
      "Unhandled outer error in /api/complaint/generate:",
      outerErr instanceof Error ? outerErr.message : outerErr
    );
    if (!res.headersSent) {
      res.status(500).json({
        error: "An unexpected server error occurred while processing the complaint letter. Your form details are preserved \u2014 please click Retry.",
        code: "INTERNAL_ERROR",
        errorCode: "INTERNAL_ERROR",
        retryable: true
      });
    }
  } finally {
    if (callerKeyToClear) {
      activeComplaintQueries.delete(callerKeyToClear);
    }
  }
});
app.use("/api", (req, res) => {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});
app.use(
  (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status = typeof err?.status === "number" ? err.status : typeof err?.statusCode === "number" ? err.statusCode : 500;
    const message = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE" ? "PDF file exceeds the 15 MB maximum upload limit." : err instanceof Error && err.message ? err.message : "Unexpected server error.";
    if (req.path.startsWith("/api")) {
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
      return;
    }
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
);
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(projectRoot, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  const httpServer = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Bangladesh Legal AI server running on http://0.0.0.0:${PORT}`);
  });
  httpServer.requestTimeout = 3e5;
  httpServer.headersTimeout = 65e3;
}
if (!process.env.VERCEL && process.env.NODE_ENV !== "test") {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
  });
}
var server_default = app;
export {
  app,
  server_default as default
};
