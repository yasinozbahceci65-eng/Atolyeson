# Project memory

## Product intent & audience

- Expo (React Native) mobile app with Supabase backend and Google OAuth authentication.
- App includes a feature that sends content (photo upload + description) directly to a WhatsApp chat at phone number `05537743488`.
- User communicates in Turkish; UI/interaction issues reported in Turkish; user is frustrated by repeated incomplete fixes — expects exact, tested results without collateral changes.

## Brand personality & voice

- Not yet inferred from design; assistant responses use direct, problem-solving tone in Turkish.

## Visual design & UX direction

- "Gönder" button must open WhatsApp directly to the specified number's chat — no OS share sheet / share menu ever.
- On mobile: launch WhatsApp app via direct link; on web: open WhatsApp Web link.
- Message body should include description and uploaded photo link when upload succeeds.
- Other screens, settings, and UI must not be touched.

## Decisions, constraints & rationale

- **Supabase credentials hardcoded into app code** instead of `.env`, because `.env` kept reverting to an old/default Bolt project on each session.
- **`||` fallback for env vars does not work in Expo** — Expo bakes `process.env` at build time; old truthy strings are not `undefined`, so fallbacks never trigger.
- Correct Supabase project reference: `lamqkcipsbrelfadikxb`.
- Only auth/connection code and WhatsApp-send code were modified; other screens left untouched.
- **Root cause of share menu bug**: upload-failure (or fallback) path called `Share.share`, which opens the OS share sheet instead of WhatsApp. Fix: remove `Share.share` entirely; use only direct WhatsApp URL (`wa.me/905537743488` with `?text=` for message body).
- `Share.share` must not appear anywhere in the WhatsApp send flow.

## Open questions & assumptions

- **Google OAuth provider in Supabase Dashboard** must be enabled with valid Google OAuth Client ID/Secret — verify in Dashboard → Authentication → Providers.
- Root cause of `.env` reverting to default project is unresolved (Bolt environment behavior); workaround is hardcoding, not a true fix.
- Whether hardcoded credentials are appropriate for production or should be migrated to a build-time config mechanism is unaddressed.
- WhatsApp deep link behavior may vary by platform/device; assistant cannot physically test WhatsApp launch in this environment.