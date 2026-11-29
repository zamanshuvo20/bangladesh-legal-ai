# Security Specification & Payload-First TDD (`Bangladesh Legal AI`)

## 1. Data Invariants

1. **No Self-Assigned Role Escalation (`/users/{userId}`)**: New users registering via Firebase Auth can only create a profile with `role: "worker"` (except the bootstrapped admin email `ss6170025@gmail.com` when `email_verified == true`). Non-admins can never modify `role`, `uid`, `email`, or `createdAt`.
2. **PII Isolation (`/users`, `/authorized_lawyers`)**: Documents containing personal emails or Bar Council IDs can only be `get` by the document owner or a verified Admin, and `list` is strictly restricted to Admins.
3. **Public Content Gate (`/faqs`, `/labour_sections`)**: Public/unauthenticated visitors can only read `faqs` where `published == true` and `labour_sections` where `status in ['verified', 'demonstration']`. Drafts are visible only to verified Admins.
4. **Authorized Legal Research (`/ai_responses`, `/legal_chunks`)**: Only verified Admins or active `legal_professional` users can read/create AI research records, and `authorId` must equal `request.auth.uid`.
5. **Relational & Terminal State Integrity (`/validation_feedback`, `/ai_responses`)**: A `validation_feedback` document requires `exists()` on the referenced `ai_responses/{responseId}` document, `reviewerId == request.auth.uid`, and server timestamps (`request.time`).
6. **Temporal Integrity & Strict Allowlists**: Every document creation requires `createdAt == request.time`, every update requires `updatedAt == request.time`, and every write enforces `keys().hasAll(...) && keys().hasOnly(...)` or `affectedKeys().hasOnly(...)`.
7. **Page-Level Document Storage (`/legal_documents/{documentId}/pages/{pageId}`)**: Only verified Admins (`isAdmin()`) may read or write page documents; creates require `existsAfter(/databases/$(database)/documents/legal_documents/$(documentId))`, `incoming().documentId == documentId`, `incoming().createdBy == request.auth.uid`, and strict field bounds (`text.size() <= 50000`, `originalOcrText.size() <= 50000`, `editedText.size() <= 50000`).

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)

1. **Worker self-escalation on signup**: `POST /users/{uid}` with `{ role: "admin" }` by non-admin user -> DENIED.
2. **Worker role escalation on update**: `PATCH /users/{uid}` changing `role` from `"worker"` to `"legal_professional"` -> DENIED.
3. **Email spoofing admin check**: Request with `token.email == "ss6170025@gmail.com"` and `email_verified: false` attempting admin write -> DENIED.
4. **PII scraping (`users`)**: Worker calling `list` on `/users` -> DENIED.
5. **PII scraping (`authorized_lawyers`)**: Worker calling `list` or `get` on `/authorized_lawyers` -> DENIED.
6. **Shadow field injection (`faqs`)**: Admin write to `/faqs/{id}` with extra ghost field `{ isVerifiedByCourt: true }` -> DENIED (`hasOnly` rejects).
7. **Client timestamp forgery (`faqs`)**: Write to `/faqs/{id}` with backdated `createdAt` instead of `request.time` -> DENIED.
8. **Unpublished FAQ read by public**: Unauthenticated user reading `/faqs/{id}` where `published == false` -> DENIED.
9. **Draft Labour Section read by public**: Worker reading `/labour_sections/{id}` where `status == "draft"` -> DENIED.
10. **Worker creating AI response**: Worker creating `/ai_responses/{id}` -> DENIED (`isAuthorizedLawyer()` fails).
11. **Identity spoofing (`ai_responses`)**: Legal professional creating `/ai_responses/{id}` with `authorId: "another-uid"` -> DENIED.
12. **Orphaned validation feedback / page record**: Legal professional creating `/validation_feedback/{id}` referencing non-existent `responseId`, or user writing `/legal_documents/{docId}/pages/{pageId}` without Admin verification or parent document -> DENIED (`exists()` / `existsAfter()` / `isAdmin()` fails).
