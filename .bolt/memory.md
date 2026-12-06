# Project memory

## Product intent & audience

- Expo (React Native) mobile app with Supabase backend and Google OAuth authentication.
- "Ustaya/Mimara Danış" screens: user writes a description only; "Gönder" opens a WhatsApp chat directly with phone number `05537743488` (`wa.me/905537743488?text=...` on mobile; WhatsApp Web link on web).
- Photo upload feature **removed** from both Danış screens per user request (2024 iteration) — description is the only input. The "Not: Fotoğraf yüklenir..." footer note was also removed.
- User communicates in Turkish; expects exact, tested fixes with zero collateral changes; frustrated by repeated failures.

## Brand personality & voice

- Not yet inferred from design; assistant uses direct, accountable, problem-solving Turkish tone.

## Visual design & UX direction

- No share sheet ever (`Share.share` banned in the send flow) — must open WhatsApp chat screen directly.
- Message body is now just the description text (no photo link line).
- Only the two Danış screens were touched; all other screens/settings must remain untouched.

## Decisions, constraints & rationale

- Supabase credentials hardcoded in code (`.env` keeps reverting to Bolt defaults; Expo bakes env at build time). Project ref: `lamqkcipsbrelfadikxb`.
- Photo upload history (now moot for UI, but relevant if reintroduced): bucket issues (`consult-photos2` bucket via Storage endpoint), edge function deploy, DB-fallback insert path, "Fotoğraf yükleme bağlantısı oluşturulamadı." diagnostic text. All upload layers removed from Danış send flow.
- Rationale for removal: photo upload repeatedly failed for the user; removing it eliminates the failure point entirely.

## Open questions & assumptions

- Photo-upload failure saga resolved by removal; no verification needed for that path anymore.
- User should confirm WhatsApp opens correctly with description-only flow on device.
- Google OAuth provider must be enabled in Supabase Dashboard with valid Client ID/Secret — unverified.
- `.env` reverting root cause unresolved; hardcoding is a workaround.
- Assistant cannot test WhatsApp launch on device; needs user confirmation each iteration.