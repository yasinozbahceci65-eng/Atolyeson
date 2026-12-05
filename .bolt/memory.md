# Project memory

## Product intent & audience

- Expo (React Native) mobile app with Supabase backend and Google OAuth authentication.
- Feature: "Ustaya/Mimara Danış" screen sends content (photo upload + description) directly to a WhatsApp chat at phone number `05537743488`.
- User communicates in Turkish; frustrated by repeated failures, expects exact, tested fixes with zero collateral changes.

## Brand personality & voice

- Not yet inferred from design; assistant uses direct, accountable, problem-solving Turkish tone.

## Visual design & UX direction

- "Gönder" button must open WhatsApp directly to the specified number — no OS share sheet ever (`Share.share` banned in the send flow).
- Message body: description plus a "Fotoğraf Linki:" line on upload success; on failure shows "Fotoğraf yükleme bağlantısı oluşturulamadı." text (this failure text is the key diagnostic signal).
- Mobile: launch via `wa.me/905537743488?text=...`; web: WhatsApp Web link.
- Other screens, settings, and UI must not be touched.

## Decisions, constraints & rationale

- Supabase credentials hardcoded in code (`.env` keeps reverting to Bolt defaults; Expo bakes env at build time). Project ref: `lamqkcipsbrelfadikxb`.
- Photo upload root cause chain: SQL-created bucket unknown to Storage service → uploads failed; later, same-name bucket recreation blocked by existing DB record; data API schema issues broke fallback inserts.
- Current fix (latest iteration, only in Danış send flow): brand-new bucket `consult-photos2` created via official Storage endpoint; upload service retries once after 1.5s; final fallback writes photo directly to the database (bypassing data API) and always generates a working view link for the WhatsApp message. Removed obsolete direct-upload and data-API fallback layers.
- Edge function deployed and validated; only the Danış screen send flow modified.

## Open questions & assumptions

- **Active:** user reports the failure message still appears after the `consult-photos2` fix — unverified whether they tested after web refresh / latest deploy; awaiting retest result.
- If it still fails: check whether message includes "Fotoğraf Linki:", whether fallback DB insert path runs, and edge function logs for the new bucket.
- Google OAuth provider must be enabled in Supabase Dashboard with valid Client ID/Secret — unverified.
- `.env` reverting root cause unresolved; hardcoding is a workaround.
- Assistant cannot test WhatsApp launch or link delivery on device; needs user confirmation each iteration.