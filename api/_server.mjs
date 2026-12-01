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
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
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
  `^((?:(?:${BN_ORDINAL_CHAPTER_WORDS})|[\u09E6-\u09EF\\d]+(?:\u09AE|\u09AF\u09BC|\u09DF|\u09B0\u09CD\u09A5|\u09B7\u09CD\u09A0|\u09B6)?)\\s*\u0985\u09A7\u09CD\u09AF\u09BE(?:\u09AF\u09BC|\u09DF)|\u0985\u09A7\u09CD\u09AF\u09BE(?:\u09AF\u09BC|\u09DF)\\s*[-:\u2014\u2013]?\\s*(?:${BN_ORDINAL_CHAPTER_WORDS}|[\u09E6-\u09EF\\d]+))\\s*[:\u0964.\u2014\u2013-]?\\s*(.*)$`
);
var EN_SECTION_WITH_PREFIX_REGEX = /^(?:Section|Sec\.?)\s+(\d+[A-Za-z]?)\s*[.:—–-]?\s*(.*)$/i;
var EN_SECTION_NUMBERED_REGEX = /^(\d+[A-Za-z]?)\.\s+([A-Z][^\n]{2,})$/;
var BN_SECTION_WITH_PREFIX_REGEX = /^ধারা\s+([০-৯\d]+[ক-হ]?)\s*[।|.:—–-]?\s*(.*)$/;
var BN_SECTION_NUMBERED_REGEX = /^([০-৯]+[ক-হ]?)\s*[।|.:]\s*[—–-]?\s*([^\n]{2,})$/;
function isValidStatutorySectionToken(token) {
  const numericPrefix = token.match(/^[০-৯\d]+/)?.[0] ?? "";
  const num = parseBengaliOrAsciiInt(numericPrefix);
  return num !== null && num >= 1 && num <= 450;
}
function splitInlineSectionHeadingAndBody(rawRest) {
  const trimmed = rawRest.trim();
  if (!trimmed) return { title: "" };
  const dashSplit = trimmed.match(
    /^(.{2,160}?[।|.])\s*[—–-]+\s*(.+)$/
  );
  if (dashSplit) {
    return {
      title: dashSplit[1].trim(),
      inlineBody: dashSplit[2].trim()
    };
  }
  const subsecSplit = trimmed.match(
    /^(.{2,160}?(?:[।|.]|\s))\s*(\((?:[০-৯\d]+)\)\s+.+)$/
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
  let currentChapterNumber = "Chapter I";
  let currentChapterTitle = actName || "Document";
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
      if (expectingChapterTitle) {
        const looksLikeSec = EN_SECTION_WITH_PREFIX_REGEX.test(line) || BN_SECTION_WITH_PREFIX_REGEX.test(line) || EN_SECTION_NUMBERED_REGEX.test(line) || BN_SECTION_NUMBERED_REGEX.test(line) && isValidStatutorySectionToken(
          line.match(BN_SECTION_NUMBERED_REGEX)?.[1] ?? ""
        );
        if (!looksLikeSec && !EN_CHAPTER_REGEX.test(line) && !BN_CHAPTER_REGEX.test(line)) {
          currentChapterTitle = line.slice(0, 200);
          expectingChapterTitle = false;
          continue;
        }
        expectingChapterTitle = false;
      }
      const enChapter = line.match(EN_CHAPTER_REGEX);
      if (enChapter) {
        flushActive();
        currentChapterNumber = enChapter[1].replace(/\s+/g, " ").trim();
        if (enChapter[2]?.trim()) {
          currentChapterTitle = enChapter[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = currentChapterNumber;
          expectingChapterTitle = true;
        }
        continue;
      }
      const bnChapter = line.match(BN_CHAPTER_REGEX);
      if (bnChapter) {
        flushActive();
        currentChapterNumber = bnChapter[1].replace(/\s+/g, " ").trim();
        if (bnChapter[2]?.trim()) {
          currentChapterTitle = bnChapter[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = currentChapterNumber;
          expectingChapterTitle = true;
        }
        continue;
      }
      const enSecPrefixed = line.match(EN_SECTION_WITH_PREFIX_REGEX);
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
      const bnSecPrefixed = line.match(BN_SECTION_WITH_PREFIX_REGEX);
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
      const enSecNum = line.match(EN_SECTION_NUMBERED_REGEX);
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
      const bnSecNum = line.match(BN_SECTION_NUMBERED_REGEX);
      if (bnSecNum && isValidStatutorySectionToken(bnSecNum[1]) && /[\u0980-\u09FF]{2,}/.test(bnSecNum[2])) {
        flushActive();
        const split = splitInlineSectionHeadingAndBody(bnSecNum[2]);
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: `\u09A7\u09BE\u09B0\u09BE ${bnSecNum[1]}`,
          sectionTitle: split.title.slice(0, 300),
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
  const sections = workingSections.map((sec, idx) => {
    const effectiveLines = sec.lines.length > 0 ? sec.lines : sec.sectionTitle !== sec.sectionNumber && sec.sectionTitle.length >= 12 ? [sec.sectionTitle] : [];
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
  );
  return {
    actName,
    sourceLanguage,
    fullText,
    sections,
    encodingReport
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
function normalizeDigitsToAscii(input) {
  return (input || "").replace(/[০-৯]/g, (d) => BANGLA_TO_ASCII_DIGITS[d] ?? d);
}
function normalizeSectionKey(raw) {
  const ascii = normalizeDigitsToAscii((raw || "").normalize("NFC")).trim();
  if (!ascii) return "";
  const match = ascii.match(
    /(?:section|sec\.?|sections|ধারা)\s*([0-9]{1,3}[a-zA-Zক-হ]?)/i
  );
  if (match) {
    return match[1].toLowerCase();
  }
  const bareMatch = ascii.match(/^([0-9]{1,3}[a-zA-Zক-হ]?)$/);
  return bareMatch ? bareMatch[1].toLowerCase() : "";
}
function extractExplicitSectionKeysFromQuery(query) {
  const ascii = normalizeDigitsToAscii((query || "").normalize("NFC"));
  const keys = /* @__PURE__ */ new Set();
  const regex = /(?:section|sec\.?|sections|ধারা)\s*([0-9]{1,3}[a-zA-Zক-হ]?)(?![0-9a-zA-Z])/gi;
  for (const m of ascii.matchAll(regex)) {
    if (m[1]) {
      keys.add(m[1].toLowerCase());
    }
  }
  return Array.from(keys);
}
var BANGLISH_SYNONYMS = [
  {
    patterns: [
      "beton",
      "betan",
      "mojuri",
      "mojury",
      "salary",
      "wage",
      "wages",
      "pay",
      "unpaid",
      "bokea",
      "bokeya",
      "\u09AC\u09C7\u09A4\u09A8",
      "\u09AE\u099C\u09C1\u09B0\u09BF",
      "\u09AC\u0995\u09C7\u09AF\u09BC\u09BE",
      "\u09AC\u0995\u09C7\u09DF\u09BE"
    ],
    expansions: [
      "wages",
      "wage",
      "salary",
      "payment",
      "seventh",
      "working day",
      "deduction",
      "\u09AE\u099C\u09C1\u09B0\u09BF",
      "\u09AC\u09C7\u09A4\u09A8",
      "\u09AA\u09B0\u09BF\u09B6\u09CB\u09A7",
      "\u09B8\u09AA\u09CD\u09A4\u09AE \u0995\u09B0\u09CD\u09AE\u09A6\u09BF\u09AC\u09B8",
      "\u09AC\u0995\u09C7\u09AF\u09BC\u09BE"
    ]
  },
  {
    patterns: [
      "overtime",
      "ot",
      "ghonta",
      "hours",
      "overwork",
      "\u0993\u09AD\u09BE\u09B0\u099F\u09BE\u0987\u09AE",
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
      "\u09A6\u09CD\u09AC\u09BF\u0997\u09C1\u09A3",
      "\u0995\u09B0\u09CD\u09AE\u0998\u09A3\u09CD\u099F\u09BE",
      "\u0985\u09A4\u09BF\u09B0\u09BF\u0995\u09CD\u09A4"
    ]
  },
  {
    patterns: [
      "chhuti",
      "chuti",
      "leave",
      "holiday",
      "sick",
      "osustho",
      "casual",
      "noimittik",
      "earned",
      "\u099B\u09C1\u099F\u09BF",
      "\u09A8\u09C8\u09AE\u09BF\u09A4\u09CD\u09A4\u09BF\u0995",
      "\u0985\u09B8\u09C1\u09B8\u09CD\u09A5\u09A4\u09BE",
      "\u0985\u09B0\u09CD\u099C\u09BF\u09A4"
    ],
    expansions: [
      "leave",
      "casual",
      "sick",
      "medical",
      "earned",
      "annual",
      "holiday",
      "festival",
      "\u099B\u09C1\u099F\u09BF",
      "\u09A8\u09C8\u09AE\u09BF\u09A4\u09CD\u09A4\u09BF\u0995",
      "\u0985\u09B8\u09C1\u09B8\u09CD\u09A5\u09A4\u09BE",
      "\u0985\u09B0\u09CD\u099C\u09BF\u09A4"
    ]
  },
  {
    patterns: [
      "chakri",
      "termination",
      "terminate",
      "fired",
      "chatai",
      "satai",
      "dismiss",
      "dismissal",
      "retrench",
      "retrenchment",
      "notice",
      "gratuity",
      "\u099A\u09BE\u0995\u09B0\u09BF\u099A\u09CD\u09AF\u09C1\u09A4\u09BF",
      "\u099B\u09BE\u0981\u099F\u09BE\u0987",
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
      "\u09A8\u09CB\u099F\u09BF\u09B6",
      "\u0995\u09CD\u09B7\u09A4\u09BF\u09AA\u09C2\u09B0\u09A3",
      "\u09AC\u09B0\u0996\u09BE\u09B8\u09CD\u09A4"
    ]
  },
  {
    patterns: [
      "proshuti",
      "maternity",
      "pregnant",
      "pregnancy",
      "delivery",
      "\u09AA\u09CD\u09B0\u09B8\u09C2\u09A4\u09BF",
      "\u09AE\u09BE\u09A4\u09C3\u09A4\u09CD\u09AC",
      "\u0997\u09B0\u09CD\u09AD\u09AC\u09A4\u09C0",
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
      "\u09B8\u09A8\u09CD\u09A4\u09BE\u09A8",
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
      "\u09A6\u09C1\u09B0\u09CD\u0998\u099F\u09A8\u09BE"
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
      "\u0985\u09AD\u09BF\u09AF\u09CB\u0997",
      "\u09A6\u09C1\u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0",
      "\u09A6\u09C1\u09B0\u09CD\u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0"
    ],
    expansions: [
      "grievance",
      "harassment",
      "misconduct",
      "redress",
      "complaint",
      "\u0985\u09AD\u09BF\u09AF\u09CB\u0997",
      "\u09B9\u09AF\u09BC\u09B0\u09BE\u09A8\u09BF",
      "\u09AA\u09CD\u09B0\u09A4\u09BF\u0995\u09BE\u09B0"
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
  "parbo",
  "parbona",
  "ki",
  "keno",
  "kivabe",
  "kibhabe",
  "kothay",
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
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function matchesPatternInText(textLower, rawTokens, pat) {
  const patLower = pat.toLowerCase();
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
  return text.normalize("NFC").toLowerCase().split(/[\s,.;:!?()"'\/\-—–।|[\]{}]+/).map((t) => t.trim()).filter(Boolean);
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
    "koto"
  ];
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  const hasBanglish = tokens.some((t) => banglishMarkers.includes(t));
  return hasBanglish ? "banglish" : "en";
}
function expandBilingualLegalQuery(query) {
  const trimmed = query.trim();
  const lower = trimmed.normalize("NFC").toLowerCase();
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
function rankLegalContextItems(query, candidates, maxResults = 8) {
  const expanded = expandBilingualLegalQuery(query);
  const meaningfulTokens = expanded.searchTokens.filter(
    (t) => t.length >= 2 && !QUERY_STOPWORDS.has(t) && !/^\d+$/.test(t)
  );
  const scored = candidates.map((item) => {
    const candidateSectionKey = normalizeSectionKey(item.sectionNumber);
    const titleLower = item.title.normalize("NFC").toLowerCase();
    const keywordsLower = item.keywords.map((k) => k.normalize("NFC").toLowerCase());
    const haystackText = [
      item.chapterLabel,
      item.title,
      item.textEn,
      item.textBn,
      ...item.keywords
    ].join(" ").normalize("NFC").toLowerCase();
    const haystackTokens = tokenizeWords(haystackText);
    const titleTokens = tokenizeWords(titleLower);
    let score = item.sourceType === "verified_statute" ? 5 : 0;
    let keywordMatches = 0;
    let exactSectionMatched = false;
    const normalizedQueryLower = expanded.original.normalize("NFC").toLowerCase();
    if (titleLower.length >= 4 && matchesPatternInText(normalizedQueryLower, tokenizeWords(normalizedQueryLower), titleLower)) {
      score += 18;
      keywordMatches += 2;
    } else {
      for (const kw of keywordsLower) {
        if (kw.includes(" ") && normalizedQueryLower.includes(kw)) {
          score += 12;
          keywordMatches += 1;
        }
      }
    }
    for (const reqKey of expanded.explicitSectionKeys) {
      if (candidateSectionKey && candidateSectionKey === reqKey) {
        score += 25;
        keywordMatches += 2;
        exactSectionMatched = true;
      }
    }
    for (const token of meaningfulTokens) {
      if (token.includes(" ")) {
        if (titleLower.includes(token)) {
          score += 9;
          keywordMatches += 1;
        } else if (haystackText.includes(token)) {
          score += 5;
          keywordMatches += 1;
        }
        continue;
      }
      if (matchesPatternInText(titleLower, titleTokens, token)) {
        score += 8;
        keywordMatches += 1;
      } else if (keywordsLower.some((k) => k === token || matchesPatternInText(k, [k], token))) {
        score += 6;
        keywordMatches += 1;
      } else if (matchesPatternInText(haystackText, haystackTokens, token)) {
        score += 4;
        keywordMatches += 1;
      }
    }
    const suppressedNonMatchingSectionQuery = expanded.explicitSectionKeys.length > 0 && !exactSectionMatched && keywordMatches < 2;
    return {
      item,
      score,
      keywordMatches: suppressedNonMatchingSectionQuery ? 0 : keywordMatches
    };
  });
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.keywordMatches - a.keywordMatches;
  });
  const selected = scored.filter((s) => s.keywordMatches > 0).slice(0, maxResults).map((s) => s.item);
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
  return {
    id,
    sourceDocumentId: f.sourceDocumentId?.stringValue?.trim() || void 0,
    actName: f.actName?.stringValue?.trim() || "Bangladesh Labour Act, 2006",
    sectionNumber: f.sectionNumber?.stringValue?.trim() || "Section",
    chapterLabel: `${f.chapterNumber?.stringValue ?? ""} ${f.chapterTitleEn?.stringValue ?? f.chapterTitle?.stringValue ?? ""}`.trim(),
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
async function retrieveVerifiedLegalContextFromFirestore(params) {
  const fetchImpl = params.fetchImpl ?? ((url, init) => fetch(url, init));
  const retrievalErrors = [];
  const publishedSectionsById = /* @__PURE__ */ new Map();
  const parentVerificationCache = /* @__PURE__ */ new Map();
  const chunkAccumulatorBySectionId = /* @__PURE__ */ new Map();
  const candidates = [];
  let pagesFetched = 0;
  let rejectedChunksCount = 0;
  let verifiedChunksCount = 0;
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
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unexpected Firestore legal context retrieval error.";
    retrievalErrors.push(msg);
  }
  if (retrievalErrors.length > 0) {
    console.error("Firestore RAG retrieval errors:", retrievalErrors.join(" | "));
  }
  const totalPublishedCorpusCount = candidates.length;
  const { ranked, expanded, hasVerifiedStatutes } = rankLegalContextItems(
    params.question,
    candidates,
    8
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
      return [
        metaLine,
        `${item.chapterLabel} \xB7 ${item.sectionNumber}${pageInfo}`,
        "[SOURCE TYPE: verified_statute \u2014 Official Verified Statutory Text]",
        item.title ? `Title: ${item.title}` : "",
        item.textEn ? `Verified English Text: ${item.textEn}` : "",
        item.textBn ? `Verified Bangla Text: ${item.textBn}` : ""
      ].filter(Boolean).join("\n");
    }).join("\n\n---\n\n");
  } else if (totalPublishedCorpusCount === 0) {
    contextText = "NOTICE: No Verified and Published statutory provisions are currently available in the database (all uploaded legal gazettes remain in Pending Verification).\nCRITICAL ANTI-HALLUCINATION RULE: Do NOT invent, fabricate, or cite any statutory sections, chapter numbers, subsections, or legal quotes. You MUST set statutoryBasis to an empty array [].\nIn uncertaintyAndGaps, explicitly state that you cannot verify the applicable statutory provision because official statutory text from the Bangladesh Gazette is currently pending human verification in the database.\nProvide general practical workplace guidance without claiming verified statutory citations.";
  } else {
    contextText = "NOTICE: Verified and Published statutory sections exist in the database, but NONE of them match or support this specific question.\nCRITICAL ANTI-HALLUCINATION RULE: Do NOT invent, guess, or force-fit unrelated statutory sections, chapter numbers, subsections, or legal quotes. You MUST set statutoryBasis to an empty array [].\nIn uncertaintyAndGaps and plainExplanation, explicitly state that you cannot verify an applicable statutory provision for this question from the currently verified legal documents.\nProvide general practical guidance without citing unverified or non-matching section numbers.";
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
      publishedSectionsCount: publishedSectionsById.size,
      verifiedChunksCount,
      rejectedChunksCount,
      pagesFetched
    }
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
  const bnRegex = /ধারা\s+([০-৯0-9]{1,3}[ক-হA-Za-z]?(?:\([০-৯0-9ক-হA-Za-z]+\))*)/g;
  for (const m of normalized.matchAll(bnRegex)) {
    const rawNum = m[1]?.split("(")[0] ?? "";
    const key = normalizeSectionKey(rawNum);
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
function extractVerbatimSnippet(source, preferredLang) {
  const preferBn = preferredLang === "bn" || preferredLang === "banglish";
  const raw = preferBn ? source.textBn || source.textEn : source.textEn || source.textBn;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 360) {
    return cleaned;
  }
  const sentenceCut = cleaned.slice(0, 360);
  const lastDelim = Math.max(
    sentenceCut.lastIndexOf("\u0964"),
    sentenceCut.lastIndexOf(".")
  );
  if (lastDelim > 120) {
    return sentenceCut.slice(0, lastDelim + 1).trim();
  }
  return `${sentenceCut.trim()}...`;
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
      (s) => s.documentId === basis.documentId?.trim() && normalizeSectionKey(s.sectionNumber) === requestedKey
    );
    if (byDocAndNum) return byDocAndNum;
  }
  return retrievedSources.find(
    (s) => normalizeSectionKey(s.sectionNumber) === requestedKey
  );
}
function sanitizeFreeTextUnverifiedCitations(params) {
  const { text, allowedKeys, uiLanguage } = params;
  if (!text) return { sanitized: "", stripped: [] };
  const stripped = [];
  let updated = text;
  const replacementLabel = uiLanguage === "bn" ? "\u09B6\u09CD\u09B0\u09AE \u0986\u0987\u09A8\u09C7\u09B0 \u09AA\u09CD\u09B0\u09BE\u09B8\u0999\u09CD\u0997\u09BF\u0995 \u09AC\u09BF\u09A7\u09BE\u09A8 (\u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u09A7\u09BE\u09B0\u09BE \u09A8\u09AE\u09CD\u09AC\u09B0 \u09A1\u09BE\u099F\u09BE\u09AC\u09C7\u09B8\u09C7 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF)" : "relevant labour law principles (specific section unverified)";
  const matches = extractSectionCitationsFromText(text);
  const uniqueRawMatches = Array.from(
    new Set(
      matches.filter((m) => !allowedKeys.has(m.canonicalKey)).map((m) => m.rawMatch)
    )
  ).sort((a, b) => b.length - a.length);
  for (const rawMatch of uniqueRawMatches) {
    stripped.push(rawMatch);
    updated = updated.split(rawMatch).join(replacementLabel);
  }
  return { sanitized: updated, stripped };
}
function buildCannotVerifyNotice(params) {
  const useBn = params.uiLanguage === "bn" || params.detectedInputScript !== "en";
  if (params.totalPublishedCorpusCount === 0) {
    return useBn ? "\u09B8\u09A4\u09B0\u09CD\u0995\u09A4\u09BE: \u09AC\u09B0\u09CD\u09A4\u09AE\u09BE\u09A8\u09C7 \u09A1\u09BE\u099F\u09BE\u09AC\u09C7\u09B8\u09C7 \u0995\u09CB\u09A8\u09CB \u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u0993 \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 (Verified & Published) \u0997\u09C7\u099C\u09C7\u099F \u09A7\u09BE\u09B0\u09BE \u09A8\u09C7\u0987, \u09A4\u09BE\u0987 \u098F\u0987 \u09AA\u09CD\u09B0\u09B6\u09CD\u09A8\u09C7 \u09AA\u09CD\u09B0\u09AF\u09CB\u099C\u09CD\u09AF \u09A8\u09BF\u09B0\u09CD\u09A6\u09BF\u09B7\u09CD\u099F \u0986\u0987\u09A8\u09BF \u09A7\u09BE\u09B0\u09BE \u09AF\u09BE\u099A\u09BE\u0987 \u0995\u09B0\u09BE \u09B8\u09AE\u09CD\u09AD\u09AC \u09B9\u099A\u09CD\u099B\u09C7 \u09A8\u09BE\u0964" : "Cannot verify applicable statutory provisions: no Verified and Published Bangladesh Gazette sections are currently available in the database (documents remain pending human verification).";
  }
  return useBn ? "\u09B8\u09A4\u09B0\u09CD\u0995\u09A4\u09BE: \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u0986\u0987\u09A8\u09BF \u09A8\u09A5\u09BF\u0997\u09C1\u09B2\u09CB\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u098F\u0987 \u09AA\u09CD\u09B0\u09B6\u09CD\u09A8\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF \u09AE\u09BF\u09B2 \u09A5\u09BE\u0995\u09BE \u0995\u09CB\u09A8\u09CB \u09AA\u09CD\u09B0\u09AF\u09CB\u099C\u09CD\u09AF \u09A7\u09BE\u09B0\u09BE \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF, \u09A4\u09BE\u0987 \u09A8\u09BF\u09B0\u09CD\u09A6\u09BF\u09B7\u09CD\u099F \u0986\u0987\u09A8\u09BF \u09A7\u09BE\u09B0\u09BE \u09AF\u09BE\u099A\u09BE\u0987 \u0995\u09B0\u09BE \u09B8\u09AE\u09CD\u09AD\u09AC \u09B9\u099A\u09CD\u099B\u09C7 \u09A8\u09BE\u0964" : "Cannot verify the applicable statutory provision: none of the Verified and Published legal documents in the database confirm a statutory provision for this specific question.";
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
          params.detectedInputScript
        );
        if (rawQuote) {
          auditReport.replacedFabricatedQuotes.push(matchedSource.sectionNumber);
        }
      }
      const relevanceResult = sanitizeFreeTextUnverifiedCitations({
        text: (rawItem.relevanceNote ?? "").trim(),
        allowedKeys,
        uiLanguage: params.uiLanguage
      });
      auditReport.strippedFreeTextCitations.push(...relevanceResult.stripped);
      verifiedBasis.push({
        sectionNumber: matchedSource.sectionNumber,
        chapterLabel: matchedSource.chapterLabel,
        actName: matchedSource.actName,
        ...matchedSource.documentId ? { documentId: matchedSource.documentId } : {},
        sectionId: matchedSource.sectionId,
        ...matchedSource.chunkId ? { chunkId: matchedSource.chunkId } : {},
        ...typeof matchedSource.sourcePage === "number" ? { sourcePage: matchedSource.sourcePage } : {},
        ...validatedSubsection ? { subsection: validatedSubsection } : {},
        sourceType: "verified_statute",
        quotedText: safeQuote,
        relevanceNote: relevanceResult.sanitized || (params.uiLanguage === "bn" ? "\u098F\u0987 \u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u09A7\u09BE\u09B0\u09BE\u09B0 \u0986\u09B2\u09CB\u0995\u09C7 \u0986\u09AA\u09A8\u09BE\u09B0 \u09AA\u09B0\u09BF\u09B8\u09CD\u09A5\u09BF\u09A4\u09BF \u09AA\u09B0\u09CD\u09AF\u09BE\u09B2\u09CB\u099A\u09A8\u09BE \u0995\u09B0\u09C1\u09A8\u0964" : "Review this verified statutory provision in relation to your workplace facts.")
      });
    }
  }
  const s1Result = sanitizeFreeTextUnverifiedCitations({
    text: params.issueSummary,
    allowedKeys,
    uiLanguage: params.uiLanguage
  });
  const s2ExplainResult = sanitizeFreeTextUnverifiedCitations({
    text: params.stage2.plainExplanation ?? "",
    allowedKeys,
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
        text: step.title,
        allowedKeys,
        uiLanguage: params.uiLanguage
      });
      const dRes = sanitizeFreeTextUnverifiedCitations({
        text: step.detail,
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
  const retrievalErrorNote = params.retrievalErrors.length > 0 && params.retrievedSources.length === 0 ? ` Verified Firestore retrieval notice: ${params.retrievalErrors[0]}.` : "";
  let uncertaintyAndGaps = (params.stage2.uncertaintyAndGaps ?? "").trim();
  if (verifiedBasis.length === 0) {
    const cannotVerifyMsg = buildCannotVerifyNotice({
      totalPublishedCorpusCount: params.totalPublishedCorpusCount,
      uiLanguage: params.uiLanguage,
      detectedInputScript: params.detectedInputScript
    });
    auditReport.addedNoEvidenceNotice = true;
    const alreadyStatesCannotVerify = /cannot verify|unable to verify|pending verification|যাচাই করা সম্ভব|যাচাইকৃত.*নেই|পাওয়া যায়নি/i.test(
      uncertaintyAndGaps
    );
    if (!alreadyStatesCannotVerify) {
      uncertaintyAndGaps = uncertaintyAndGaps ? `${cannotVerifyMsg} ${uncertaintyAndGaps}` : cannotVerifyMsg;
    } else if (!uncertaintyAndGaps) {
      uncertaintyAndGaps = cannotVerifyMsg;
    }
  } else if (!uncertaintyAndGaps) {
    uncertaintyAndGaps = params.uiLanguage === "bn" ? "\u0986\u09AA\u09A8\u09BE\u09B0 \u099A\u09BE\u0995\u09B0\u09BF\u09B0 \u099A\u09C1\u0995\u09CD\u09A4\u09BF \u0993 \u09AA\u09CD\u09B0\u09BE\u09B8\u0999\u09CD\u0997\u09BF\u0995 \u0995\u09BE\u0997\u099C\u09AA\u09A4\u09CD\u09B0\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09A4\u09A5\u09CD\u09AF \u09AF\u09BE\u099A\u09BE\u0987 \u0995\u09B0\u09C1\u09A8\u0964" : "Verify facts and dates against your employment contract and official workplace records.";
  }
  if (auditReport.invalidSubsectionFlags.length > 0) {
    uncertaintyAndGaps += ` Unverified subsection marker(s) omitted (${auditReport.invalidSubsectionFlags.join(
      ", "
    )}).`;
  }
  uncertaintyAndGaps = `${uncertaintyAndGaps}${retrievalErrorNote}`.trim();
  return {
    stage1IssueSummary: s1Result.sanitized,
    stage2Analyze: {
      plainExplanation: s2ExplainResult.sanitized,
      statutoryBasis: verifiedBasis,
      uncertaintyAndGaps
    },
    stage3Act: {
      ...params.stage3,
      initialActions: sanitizedActions,
      communicationDraft: s3DraftResult.sanitized
    },
    auditReport
  };
}

// src/utils/geminiReliability.ts
var PRIMARY_GEMINI_MODEL = "gemini-3.7-flash";
var FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";
var FRIENDLY_QUOTA_EXHAUSTED_MESSAGE = "The AI assistant has reached its daily limit. Your question and conversation have been preserved \u2014 please try again later.";
var FRIENDLY_RATE_LIMIT_EXCEEDED_MESSAGE = "The AI assistant is temporarily busy due to per-minute request limits. Your question has been preserved \u2014 please wait a moment and try again.";
var FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE = "The AI assistant has reached its daily limit and the fallback model is currently unavailable. Your question has been preserved \u2014 please try again later.";
var FRIENDLY_MODEL_UNAVAILABLE_MESSAGE = "The AI service is temporarily experiencing high demand. Your question has been preserved \u2014 please click Retry in a few moments.";
var FRIENDLY_CONCURRENT_REQUEST_MESSAGE = "Your previous question is still being analyzed. Please wait a moment before sending another request.";
var FRIENDLY_GENERIC_AI_ERROR_MESSAGE = "Unable to generate AI guidance right now. Your question has been preserved \u2014 please try again shortly.";
function parseNumericHttpStatus(val) {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === "string" && /^\d{3}$/.test(val.trim())) {
    return Number(val.trim());
  }
  return void 0;
}
function extractStatusFromError(err) {
  if (!err || typeof err !== "object") return void 0;
  const record = err;
  for (const key of ["status", "statusCode", "code"]) {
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
        "metadata"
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
  const firstBrace = rawMessage.indexOf("{");
  const lastBrace = rawMessage.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(rawMessage.slice(firstBrace, lastBrace + 1));
      visit(parsed, 0);
    } catch {
    }
  }
  return parts.join(" ");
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
    code: "DAILY_QUOTA_EXHAUSTED",
    httpStatus: 429,
    retryable: false,
    userMessage: FRIENDLY_QUOTA_EXHAUSTED_MESSAGE
  };
}
function isQuotaErrorCode(code) {
  return code === "DAILY_QUOTA_EXHAUSTED" || code === "RATE_LIMIT_EXCEEDED";
}
function isFallbackUnavailableError(err) {
  const status = extractStatusFromError(err);
  if (status === 403 || status === 404) {
    return true;
  }
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();
  return /\b403\b/.test(rawMessage) || /\b404\b/.test(rawMessage) || lower.includes("permission_denied") || lower.includes("permission denied") || lower.includes("not_found") || lower.includes("is not found for api version") || lower.includes("model not found");
}
function extractDiagnosticStatusFromError(err, fallbackHttpStatus) {
  const numeric = extractStatusFromError(err);
  if (typeof numeric === "number") {
    return numeric;
  }
  const rawMessage = extractMessageFromError(err);
  const match = rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  if (match) {
    return Number(match[1]);
  }
  if (typeof fallbackHttpStatus === "number") {
    return fallbackHttpStatus;
  }
  return "unknown";
}
function classifyGeminiError(err) {
  const status = extractStatusFromError(err);
  const rawMessage = extractMessageFromError(err);
  const lower = rawMessage.toLowerCase();
  if (status === 503) {
    return {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
  }
  if (status === 429) {
    return classifyQuota429(err);
  }
  if (typeof status === "number" && status >= 400 && status !== 429 && status !== 503) {
    return {
      code: "GEMINI_INTERNAL_ERROR",
      httpStatus: 500,
      retryable: false,
      userMessage: FRIENDLY_GENERIC_AI_ERROR_MESSAGE
    };
  }
  const isQuotaExhausted = /\b429\b/.test(rawMessage) || lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate limit") || lower.includes("too many requests");
  if (isQuotaExhausted) {
    return classifyQuota429(err);
  }
  const hasExplicitNon503StatusInMessage = (/(?:http|status|code|got status)[:=\s"]*\b(400|401|403|404|500|502|504)\b/i.test(
    rawMessage
  ) || /\b(400|401|403|404|500|502|504)\s+(?:bad[_\s]request|unauthorized|forbidden|permission[_\s]denied|not[_\s]found|internal|bad[_\s]gateway|gateway[_\s]timeout)/i.test(
    rawMessage
  )) && !/\b503\b/.test(rawMessage);
  const isUnavailable = !hasExplicitNon503StatusInMessage && (/\b503\b/.test(rawMessage) || lower.includes("unavailable") || lower.includes("high demand") || lower.includes("overloaded") || lower.includes("service unavailable"));
  if (isUnavailable) {
    return {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    };
  }
  return {
    code: "GEMINI_INTERNAL_ERROR",
    httpStatus: 500,
    retryable: false,
    userMessage: FRIENDLY_GENERIC_AI_ERROR_MESSAGE
  };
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
async function executeGeminiWithRetry(operation, options = {}) {
  const maxRetries = Math.min(Math.max(0, options.maxRetries ?? 2), 2);
  const baseDelayMs = options.baseDelayMs ?? 1e3;
  const jitterMaxMs = options.jitterMaxMs ?? 500;
  const sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const random = options.random ?? Math.random;
  const delaysMs = [];
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const value = await operation();
      return {
        value,
        attempts: attempt + 1,
        delaysMs
      };
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (classified.code !== "MODEL_UNAVAILABLE" || !classified.retryable) {
        throw new GeminiExecutionError(classified, attempt + 1, delaysMs);
      }
      if (attempt >= maxRetries) {
        throw new GeminiExecutionError(classified, attempt + 1, delaysMs);
      }
      const exponentialMs = baseDelayMs * Math.pow(2, attempt);
      const jitterMs = Math.floor(Math.max(0, Math.min(1, random())) * jitterMaxMs);
      const delayMs = exponentialMs + jitterMs;
      delaysMs.push(delayMs);
      await sleep(delayMs);
    }
  }
  throw new GeminiExecutionError(
    {
      code: "MODEL_UNAVAILABLE",
      httpStatus: 503,
      retryable: true,
      userMessage: FRIENDLY_MODEL_UNAVAILABLE_MESSAGE
    },
    maxRetries + 1,
    delaysMs
  );
}
async function executeGeminiWithQuotaFallback(operation, options = {}) {
  const primaryModel = options.primaryModel ?? PRIMARY_GEMINI_MODEL;
  const fallbackModel = options.fallbackModel ?? FALLBACK_GEMINI_MODEL;
  let lastPrimaryRawError;
  try {
    const primaryResult = await executeGeminiWithRetry(async () => {
      try {
        return await operation(primaryModel);
      } catch (primaryErr) {
        lastPrimaryRawError = primaryErr;
        throw primaryErr;
      }
    }, options);
    return {
      value: primaryResult.value,
      modelUsed: primaryModel,
      usedFallback: false,
      attempts: primaryResult.attempts,
      delaysMs: primaryResult.delaysMs,
      diagnostics: {
        primaryModel,
        primaryStatus: 200,
        fallbackAttempted: false,
        fallbackModel: null,
        fallbackStatus: null
      }
    };
  } catch (err) {
    if (!(err instanceof GeminiExecutionError)) {
      throw err;
    }
    const primaryStatus = extractDiagnosticStatusFromError(
      lastPrimaryRawError,
      err.classified.httpStatus
    );
    if (!isQuotaErrorCode(err.classified.code)) {
      throw new GeminiExecutionError(
        err.classified,
        err.attempts,
        err.delaysMs,
        {
          primaryModel,
          primaryStatus,
          fallbackAttempted: false,
          fallbackModel: null,
          fallbackStatus: null
        }
      );
    }
    try {
      const fallbackValue = await operation(fallbackModel);
      return {
        value: fallbackValue,
        modelUsed: fallbackModel,
        usedFallback: true,
        attempts: 2,
        delaysMs: [],
        diagnostics: {
          primaryModel,
          primaryStatus,
          fallbackAttempted: true,
          fallbackModel,
          fallbackStatus: 200
        }
      };
    } catch (fallbackErr) {
      if (isFallbackUnavailableError(fallbackErr)) {
        const fallbackStatus2 = extractDiagnosticStatusFromError(fallbackErr, 404);
        throw new GeminiExecutionError(
          {
            code: "FALLBACK_UNAVAILABLE",
            httpStatus: 503,
            retryable: false,
            userMessage: FRIENDLY_FALLBACK_UNAVAILABLE_MESSAGE
          },
          2,
          [],
          {
            primaryModel,
            primaryStatus,
            fallbackAttempted: true,
            fallbackModel,
            fallbackStatus: fallbackStatus2
          }
        );
      }
      const fallbackClassified = classifyGeminiError(fallbackErr);
      const fallbackStatus = extractDiagnosticStatusFromError(
        fallbackErr,
        fallbackClassified.httpStatus
      );
      throw new GeminiExecutionError(fallbackClassified, 2, [], {
        primaryModel,
        primaryStatus,
        fallbackAttempted: true,
        fallbackModel,
        fallbackStatus
      });
    }
  }
}

// server.ts
var activeAssistantQueries = /* @__PURE__ */ new Map();
var ASSISTANT_IN_FLIGHT_TTL_MS = 12e4;
var activeComplaintQueries = /* @__PURE__ */ new Map();
var COMPLAINT_IN_FLIGHT_TTL_MS = 35e3;
var COMPLAINT_SERVER_TIMEOUT_MS = 27500;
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
  return retrieveVerifiedLegalContextFromFirestore({
    baseUrl,
    idToken,
    question
  });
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
    language = "en",
    occupation,
    history = []
  } = req.body ?? {};
  if (typeof question !== "string" || !question.trim()) {
    res.status(400).json({ error: "Please describe your workplace question or issue." });
    return;
  }
  const safeQuestion = question.trim().slice(0, 3e3);
  const safeLanguage = language === "bn" ? "bn" : "en";
  const safeOccupation = typeof occupation === "string" && occupation.trim() ? occupation.trim().slice(0, 100) : void 0;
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
  let latestDiagnostics = {
    primaryModel: PRIMARY_GEMINI_MODEL,
    primaryStatus: "unknown",
    fallbackAttempted: false,
    fallbackModel: null,
    fallbackStatus: null
  };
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
    const recentHistory = Array.isArray(history) ? history.slice(-6).map(
      (msg) => `${msg.role === "user" ? "User" : "Assistant"}: ${String(
        msg.text ?? ""
      ).slice(0, 1e3)}`
    ).join("\n") : "";
    const occupationContext = safeOccupation ? `User optional profile context (for communication clarity only, never restrict rights): ${safeOccupation}.` : "";
    const systemInstruction = `You are Bangladesh Legal AI, a worker-centric legal information assistant helping workers, employees, and ordinary people understand their rights under the Bangladesh Labour Act, 2006 and take calm, practical next steps.

CRITICAL PRINCIPLES:
1. Language & Script Support: The user may write in English, Bangla (\u09AC\u09BE\u0982\u09B2\u09BE), or Banglish (Bengali written in Latin script, e.g., "amar beton dicche na").
   - Detected input script: ${detectedInputScript}. Selected UI language: ${safeLanguage === "bn" ? "Bangla (\u09AC\u09BE\u0982\u09B2\u09BE)" : "English"}.
   - If the user wrote in Bangla Unicode or Banglish, write clear, accessible Bangla (or match the selected UI language if they clearly requested English), avoiding dense legal jargon so an ordinary worker can understand every sentence.
2. Strict Grounding & Anti-Hallucination:
${fromFirestore ? '   - Base ALL legal citations strictly on the RETRIEVED LEGAL EXCERPTS below. Every statutoryBasis item must have sourceType: "verified_statute".\n   - NEVER invent section numbers, subsections, penalties, deadlines, or statutory text that are not explicitly present in the retrieved excerpts.\n   - For each statutoryBasis item, copy the exact actName, documentId (from [DOC_ID]), sectionId (from [SECTION_ID]), sourcePage (from [PAGE]), sectionNumber, chapterLabel, and only a subsection marker (if explicitly present in the excerpt).\n   - Keep "quotedText" strictly verbatim from the retrieved statutory text (do NOT paraphrase inside quotedText) and keep your plain-language explanation strictly separate in "relevanceNote" and "plainExplanation".\n   - If the retrieved excerpts only partially address the question or do not verify a specific claim, explicitly state what cannot be verified in "uncertaintyAndGaps".' : totalPublishedCorpusCount === 0 ? '   - NO official verified statutory provisions are available in the database yet (uploaded documents remain pending human verification).\n   - CRITICAL: You MUST set statutoryBasis to an empty array []. NEVER invent, recall from memory, or mention any statutory section numbers (e.g., do NOT write "Section 123" or "\u09A7\u09BE\u09B0\u09BE \u09E7\u09E8\u09E9") anywhere in your response.\n   - In uncertaintyAndGaps and plainExplanation, explicitly state that you cannot verify the applicable statutory provision because official Bangladesh Gazette provisions are currently pending verification in the database.\n   - Provide general practical workplace guidance without claiming verified statutory citations.' : "   - Published statutory documents exist in the database, but NONE of them match or verify an applicable provision for this specific question.\n   - CRITICAL: You MUST set statutoryBasis to an empty array []. NEVER invent, guess, or recall section numbers from memory anywhere in your response.\n   - In uncertaintyAndGaps and plainExplanation, explicitly state that you cannot verify an applicable statutory provision from the available Verified and Published legal documents.\n   - Provide safe, general practical guidance without citing unverified section numbers."}
   - Explicitly note missing facts or uncertainty in "uncertaintyAndGaps".
3. 3-Stage Response Structure:
   - Stage 1 (Understand): Summarize the main workplace issue in plain language ("issueSummary"). Include 0 to 3 short, essential "clarifyingQuestions" ONLY if missing facts materially change the legal position (e.g., permanent vs temporary status, length of service, written notice). Leave empty [] if enough detail is already provided.
   - Stage 2 (Analyze): Explain the relevant rights in everyday language ("plainExplanation"), list "statutoryBasis" items (leave empty [] if no verified statutes retrieved) with exact metadata, verbatim excerpt in "quotedText", and plain explanation in "relevanceNote". Fill "uncertaintyAndGaps" honestly.
   - Stage 3 (Act): Provide STRICTLY 2 or 3 prioritized "initialActions" right now (what to do first, what proof to save, or who to contact \u2014 do NOT overwhelm with 6+ steps). Also include concise "evidenceToPreserve", "contactsAndAuthorities" (such as Employer HR, DIFE helpline 16357, National Legal Aid 16430), an optional polite "communicationDraft" the worker can send to their employer if helpful, and 2\u20133 clickable "furtherGuidanceTopics" the user can ask next.
4. Immediate Physical Safety Rule:
   - ${isUrgentSafetyQuery ? "URGENT SAFETY SIGNAL DETECTED IN QUERY: Set isUrgentSafety=true and prioritize immediate physical safety, escaping danger, medical help, and emergency numbers (999 / Fire Service / DIFE 16357) BEFORE legal claims." : "If the user describes immediate physical danger (fire, locked exits, toxic gas, severe injury, electrocution, building hazard, or assault), set isUrgentSafety=true and put immediate physical safety instructions first in urgentSafetyNotice and initialActions[0]."}
${occupationContext}

RETRIEVED LEGAL EXCERPTS:
${contextText}`;
    const prompt = recentHistory ? `Previous conversation:
${recentHistory}

Current question: ${safeQuestion}` : safeQuestion;
    const { value: response, diagnostics } = await executeGeminiWithQuotaFallback(
      (model) => ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedLanguage: {
                type: Type.STRING,
                enum: ["en", "bn", "banglish"]
              },
              isUrgentSafety: { type: Type.BOOLEAN },
              urgentSafetyNotice: { type: Type.STRING },
              stage1Understand: {
                type: Type.OBJECT,
                properties: {
                  issueSummary: { type: Type.STRING },
                  clarifyingQuestions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  }
                },
                required: ["issueSummary", "clarifyingQuestions"]
              },
              stage2Analyze: {
                type: Type.OBJECT,
                properties: {
                  plainExplanation: { type: Type.STRING },
                  statutoryBasis: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        sectionNumber: { type: Type.STRING },
                        chapterLabel: { type: Type.STRING },
                        actName: { type: Type.STRING },
                        documentId: { type: Type.STRING },
                        sectionId: { type: Type.STRING },
                        sourcePage: { type: Type.INTEGER },
                        subsection: { type: Type.STRING },
                        sourceType: {
                          type: Type.STRING,
                          enum: ["verified_statute", "demonstration_excerpt"]
                        },
                        quotedText: { type: Type.STRING },
                        relevanceNote: { type: Type.STRING }
                      },
                      required: [
                        "sectionNumber",
                        "chapterLabel",
                        "sourceType",
                        "quotedText",
                        "relevanceNote"
                      ]
                    }
                  },
                  uncertaintyAndGaps: { type: Type.STRING }
                },
                required: [
                  "plainExplanation",
                  "statutoryBasis",
                  "uncertaintyAndGaps"
                ]
              },
              stage3Act: {
                type: Type.OBJECT,
                properties: {
                  initialActions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        detail: { type: Type.STRING },
                        priority: {
                          type: Type.STRING,
                          enum: ["immediate", "next", "optional"]
                        }
                      },
                      required: ["title", "detail", "priority"]
                    }
                  },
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
                  "initialActions",
                  "evidenceToPreserve",
                  "contactsAndAuthorities",
                  "furtherGuidanceTopics"
                ]
              }
            },
            required: [
              "detectedLanguage",
              "isUrgentSafety",
              "stage1Understand",
              "stage2Analyze",
              "stage3Act"
            ]
          }
        }
      }),
      {
        primaryModel: PRIMARY_GEMINI_MODEL,
        fallbackModel: FALLBACK_GEMINI_MODEL,
        maxRetries: 2,
        baseDelayMs: 1e3,
        jitterMaxMs: 500
      }
    );
    latestDiagnostics = diagnostics;
    console.info(
      JSON.stringify({
        event: "assistant_gemini_success",
        requestId,
        primaryModel: diagnostics.primaryModel,
        primaryStatus: diagnostics.primaryStatus,
        fallbackAttempted: diagnostics.fallbackAttempted,
        fallbackModel: diagnostics.fallbackModel,
        fallbackStatus: diagnostics.fallbackStatus,
        finalCode: "OK",
        httpStatus: 200
      })
    );
    const rawText = (response.text ?? "{}").trim();
    const parsed = JSON.parse(rawText);
    const rawIssueSummary = parsed.stage1Understand?.issueSummary?.trim() || "Workplace rights inquiry under the Bangladesh Labour Act, 2006.";
    const clarifyingQuestions = (parsed.stage1Understand?.clarifyingQuestions ?? []).slice(0, 3);
    const rawStage3 = {
      initialActions: (parsed.stage3Act?.initialActions ?? []).slice(0, 3),
      evidenceToPreserve: (parsed.stage3Act?.evidenceToPreserve ?? []).slice(0, 5),
      contactsAndAuthorities: (parsed.stage3Act?.contactsAndAuthorities ?? []).slice(0, 5),
      communicationDraft: parsed.stage3Act?.communicationDraft?.trim() || "",
      furtherGuidanceTopics: (parsed.stage3Act?.furtherGuidanceTopics ?? []).slice(0, 4)
    };
    const verified = verifyAndSanitizeAssistantResponse({
      issueSummary: rawIssueSummary,
      stage2: parsed.stage2Analyze ?? {},
      stage3: rawStage3,
      retrievedSources,
      totalPublishedCorpusCount,
      retrievalErrors,
      uiLanguage: safeLanguage,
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
      clarifyingQuestions
    };
    const stage2Analyze = verified.stage2Analyze;
    const stage3Act = verified.stage3Act;
    const isUrgentSafety = Boolean(parsed.isUrgentSafety) || isUrgentSafetyQuery;
    const disclaimer = safeLanguage === "bn" ? LEGAL_DISCLAIMER_BN : LEGAL_DISCLAIMER_EN;
    res.json({
      answer: `${stage1Understand.issueSummary}

${stage2Analyze.plainExplanation}`,
      detectedLanguage: parsed.detectedLanguage || detectedInputScript,
      isUrgentSafety,
      urgentSafetyNotice: parsed.urgentSafetyNotice?.trim() || void 0,
      stage1Understand,
      stage2Analyze,
      stage3Act,
      isDemoGrounded: false,
      disclaimer,
      verifiedUserRole: verifiedRole
    });
  } catch (error) {
    const classified = error instanceof GeminiExecutionError ? error.classified : classifyGeminiError(error);
    const attempts = error instanceof GeminiExecutionError ? error.attempts : 1;
    const diagnostics = error instanceof GeminiExecutionError && error.diagnostics ? error.diagnostics : latestDiagnostics;
    console.error(
      JSON.stringify({
        event: "assistant_gemini_error",
        requestId,
        primaryModel: diagnostics.primaryModel,
        primaryStatus: diagnostics.primaryStatus,
        fallbackAttempted: diagnostics.fallbackAttempted,
        fallbackModel: diagnostics.fallbackModel,
        fallbackStatus: diagnostics.fallbackStatus,
        finalCode: classified.code,
        httpStatus: classified.httpStatus,
        attempts
      })
    );
    res.status(classified.httpStatus).json({
      error: classified.userMessage,
      errorCode: classified.code,
      retryable: classified.retryable
    });
  } finally {
    activeAssistantQueries.delete(decodedToken.uid);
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
        error: FRIENDLY_CONCURRENT_REQUEST_MESSAGE,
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
    const geminiAbortController = new AbortController();
    let latestDiagnostics = {
      primaryModel: PRIMARY_GEMINI_MODEL,
      primaryStatus: "unknown",
      fallbackAttempted: false,
      fallbackModel: null,
      fallbackStatus: null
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
      let timeoutHandle;
      const timeoutPromise = new Promise((_resolve, reject) => {
        timeoutHandle = setTimeout(() => {
          geminiAbortController.abort();
          const err = new Error(
            "Complaint letter generation timed out before completing."
          );
          err.status = 504;
          err.isComplaintTimeout = true;
          reject(err);
        }, COMPLAINT_SERVER_TIMEOUT_MS);
      });
      let attemptCounter = 0;
      const generationPromise = executeGeminiWithQuotaFallback(
        async (model) => {
          attemptCounter += 1;
          const attemptNo = attemptCounter;
          const attemptStartedAt = Date.now();
          activeAttemptRef.current = {
            model,
            attempt: attemptNo,
            startedAt: attemptStartedAt
          };
          try {
            const resObj = await ai.models.generateContent({
              model,
              contents: userPrompt,
              config: {
                abortSignal: geminiAbortController.signal,
                systemInstruction,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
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
            const rawStatus = attemptErr?.status ?? attemptErr?.statusCode ?? (attemptErr instanceof Error && attemptErr.name === "AbortError" ? "aborted" : "error");
            attemptLog.push({
              model,
              attempt: attemptNo,
              status: rawStatus,
              durationMs: Date.now() - attemptStartedAt
            });
            throw attemptErr;
          }
        },
        {
          primaryModel: PRIMARY_GEMINI_MODEL,
          fallbackModel: FALLBACK_GEMINI_MODEL,
          maxRetries: 1,
          baseDelayMs: 600,
          jitterMaxMs: 300
        }
      );
      const { value: response, diagnostics } = await Promise.race([
        generationPromise,
        timeoutPromise
      ]).finally(() => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      });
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
        innerError && typeof innerError === "object" && "isComplaintTimeout" in innerError && innerError.isComplaintTimeout
      );
      const totalDurationMs = Date.now() - requestStartedAt;
      if (isTimeout) {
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
            ragDurationMs,
            totalDurationMs,
            attemptLog,
            inFlightAttempt: inFlightSnapshot,
            finalCode: "MODEL_UNAVAILABLE",
            httpStatus: 504
          })
        );
        res.status(504).json({
          error: "The letter generation request took longer than 30 seconds and was stopped. Your details have been preserved \u2014 please click Retry.",
          code: "MODEL_UNAVAILABLE",
          errorCode: "MODEL_UNAVAILABLE",
          retryable: true
        });
        return;
      }
      const classified = innerError instanceof GeminiExecutionError ? innerError.classified : classifyGeminiError(innerError);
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
      res.status(classified.httpStatus).json({
        error: classified.userMessage,
        code: classified.code,
        errorCode: classified.code,
        retryable: classified.retryable
      });
    }
  } catch (outerErr) {
    console.error(
      "Unhandled outer error in /api/complaint/generate:",
      outerErr instanceof Error ? outerErr.message : outerErr
    );
    res.status(500).json({
      error: "An unexpected server error occurred while processing the complaint letter. Your form details are preserved \u2014 please click Retry.",
      code: "INTERNAL_ERROR",
      errorCode: "INTERNAL_ERROR",
      retryable: true
    });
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
