import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPdfServerResponse,
  isProxyHtmlOrGatewayError,
} from './apiClient';

test('isProxyHtmlOrGatewayError detects preview cookie check, warmup HTML, auth-bridge redirects, and gateway 5xx', () => {
  assert.equal(
    isProxyHtmlOrGatewayError({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      url: 'https://ais-dev.run.app/__cookie_check.html',
      rawBody: '<!DOCTYPE html><html><title>AI Studio</title></html>',
    }),
    true
  );

  assert.equal(
    isProxyHtmlOrGatewayError({
      status: 502,
      contentType: 'text/html',
      url: 'https://ais-pre.run.app/warmup.html',
      rawBody: '<html><body>Warming up...</body></html>',
    }),
    true
  );

  assert.equal(
    isProxyHtmlOrGatewayError({
      status: 302,
      contentType: 'text/plain',
      url: 'https://aistudio.google.com/applet-auth-bridge?next=...',
      rawBody: '',
    }),
    true
  );

  assert.equal(
    isProxyHtmlOrGatewayError({
      status: 401,
      contentType: 'application/json',
      url: 'https://ais-dev.run.app/api/admin/documents/extract-pdf',
      rawBody: '{"error":"Authentication required."}',
    }),
    false
  );
});

test('classifyPdfServerResponse routes HTML/proxy errors to client fallback while preserving strict 401/403/400/422 errors', () => {
  const htmlRes = classifyPdfServerResponse({
    ok: true,
    status: 200,
    contentType: 'text/html',
    url: 'https://ais-dev.run.app/__cookie_check.html',
    rawBody: '<!doctype html><html><body>checking cookie</body></html>',
  });
  assert.equal(htmlRes.ok, false);
  if (!htmlRes.ok) {
    assert.equal(htmlRes.isConnectivityOrProxyError, true);
  }

  for (const status of [400, 401, 403, 413, 422]) {
    const strictErr = classifyPdfServerResponse({
      ok: false,
      status,
      contentType: 'application/json',
      url: 'https://ais-dev.run.app/api/admin/documents/extract-pdf',
      rawBody: JSON.stringify({ error: `Strict error ${status}` }),
    });
    assert.equal(strictErr.ok, false);
    if (!strictErr.ok) {
      assert.equal(strictErr.isConnectivityOrProxyError, false);
      assert.equal(strictErr.errorMessage, `Strict error ${status}`);
    }
  }

  const validJson = classifyPdfServerResponse({
    ok: true,
    status: 200,
    contentType: 'application/json',
    url: 'https://ais-dev.run.app/api/admin/documents/extract-pdf',
    rawBody: JSON.stringify({
      fileName: 'law.pdf',
      fileSizeBytes: 2048,
      pageCount: 1,
      actName: 'Bangladesh Labour Act, 2006',
      sourceLanguage: 'en',
      fullText: '--- Page 1 ---\nSection 1.',
      pages: [{ pageNumber: 1, text: 'Section 1.' }],
      sections: [],
    }),
  });
  assert.equal(validJson.ok, true);
  if (validJson.ok) {
    assert.equal(validJson.data.extractionOrigin, 'server');
    assert.equal(validJson.data.pageCount, 1);
  }
});
