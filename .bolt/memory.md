# Project memory

## Product intent & audience

- Expo (React Native) mobile app with Supabase backend and Google OAuth authentication.
- Feature: "Ustaya/Mimara Danış" screen sends content (photo upload + description) directly to a WhatsApp chat at phone number `05537743488`.
- User communicates in Turkish; expects exact, tested fixes with no collateral changes to other screens/settings.

## Brand personality & voice

- Not yet inferred from design; assistant uses direct, problem-solving Turkish tone.

## Visual design & UX direction

- "Gönder" button must open WhatsApp directly to the specified number — no OS share sheet ever (`Share.share` banned in the send flow).
- Message body: description plus a "Fotoğraf Linki:" line when upload succeeds; on failure previously showed "Fotoğraf yükleme bağlantısı oluşturulamadı." text.
- Mobile: launch WhatsApp app via direct link (`wa.me/905537743488?text=...`); web: WhatsApp Web link.
- Other screens, settings, and UI must not be touched.

## Decisions, constraints & rationale

- Supabase credentials hardcoded into app code (not `.env`) because `.env` kept reverting to a default Bolt project each session; `||` env fallbacks don't work in Expo (env baked at build time). Correct project ref: `lamqkcipsbrelfadikxb`.
- Photo upload root cause: SQL-created storage bucket existed in DB but was unknown to the Storage service, so uploads failed and no link was produced.
- Fix architecture (upload service / edge function): before upload, check bucket via Storage API and create it through the official endpoint if missing. Three-layer fallback: (1) server-side upload, (2) direct storage upload, (3) store photo in database and generate a working view link — link appended as "Fotoğraf Linki:".
- Table RLS/access permissions verified and data API schema cache refreshed; edge function deployed and validated.
- Only the Danış screen send flow was modified.

## Open questions & assumptions

- Google OAuth provider must be enabled in Supabase Dashboard with valid Client ID/Secret — unverified.
- `.env` reverting root cause unresolved; hardcoding is a workaround, production-appropriateness unaddressed.
- Assistant cannot physically test WhatsApp launch or photo-link delivery on device; awaiting user confirmation that the link now appears.
- If link still fails, presence/absence of the "bağlantı oluşturulamadı" text in the message is the diagnostic signal for where the residual fault lies.