# Companion Connect

A mobile-first AI companion and peer-support app that helps people cope with loneliness and social anxiety — 24/7 supportive conversation, guided journaling, and gentle daily challenges, built with privacy in mind.

Built by a student team and shipped to the iOS App Store. Through August 2025 it reached 2,000+ users across 4 countries and peaked at 500+ daily users. See [Honest limits](#honest-limits) for what that does and does not mean about the engineering.

## Demo

<video src="https://github.com/user-attachments/assets/77a8c5c4-4c92-443e-be58-af8eab8d31dc" controls muted width="360"></video>

▶️ [Watch the demo](docs/companion-connect-chat.mp4) — a short walkthrough of the AI companion chat.

---

## What it does

- **AI companion chat** — an always-available companion you can talk to, with a configurable personality.
- **Guided journaling** — write entries and reflect over time.
- **Gamified challenges** — small daily prompts and streaks to build healthy habits.
- **Accounts & local-first state** — profile, chat history, mood history and challenge progress are written on-device via Capacitor Preferences under per-user keys, then pushed to Supabase Postgres by a debounced background sync behind email auth and Row-Level Security. Note: that auth + sync layer shipped in the App Store build; **`main` is the later security-hardening pass** and currently carries only the on-device half plus the Edge Function proxy. Reconciling the two is outstanding work.
- **Native mobile build** — packaged for iOS via Capacitor (Preferences storage); speech input uses the browser Web Speech API.

---

## Security architecture (the important part)

The OpenAI API key is **never shipped in the client**. All AI requests go through a **Supabase Edge Function** (`openai-chat`) that holds the key as a server-side secret and forwards requests to OpenAI.

- The mobile app calls the edge function using only the **public Supabase anon key**.
- The function enforces a **model allow-list** (`gpt-3.5-turbo`, `gpt-4o-mini`) and a **max-token cap**, so a leaked anon key can't run up expensive models.
- OpenAI's response is passed through verbatim, so client-side parsing stays unchanged.

```
App (anon key)  ──►  Supabase Edge Function  ──►  OpenAI API
                     (holds OPENAI_API_KEY,        (never exposed
                      allow-list + token cap)       to the client)
```

Relevant code:
- `ai-chat-app/supabase/functions/openai-chat/index.ts` — the server-side proxy.
- `ai-chat-app/src/lib/aiProxy.ts` — the client helper that calls it.

---

## Tech stack

| Layer | Tech |
|-------|------|
| UI | Ionic React, React 19, TypeScript |
| Build | Vite |
| Native | Capacitor (iOS) |
| Backend | Supabase — Postgres, Auth, Edge Functions (Deno) |
| AI | OpenAI Chat Completions (proxied) |
| Testing | Vitest + Cypress — scaffolding only, see [Honest limits](#honest-limits) |

---

## Run it locally

The primary app lives in `ai-chat-app/`.

```bash
cd ai-chat-app
npm install
npm run dev        # Vite dev server
```

Copy `ai-chat-app/.env.example` to `ai-chat-app/.env` and fill it in, then deploy the edge function so chat works:

```bash
# from ai-chat-app/
supabase functions deploy openai-chat
supabase secrets set OPENAI_API_KEY=sk-your-key
```

Build for iOS:

```bash
npm run build
npx cap sync ios
npx cap open ios   # opens Xcode
```

---

## Database

This schema backs the Supabase-authenticated App Store build. `main` itself does
not talk to Postgres yet — see the note under *What it does*. Alongside
`profiles` the sync layer uses `user_settings`, `mood_history`, `user_badges` and
`challenge_progress`. Supabase Postgres with Row-Level Security; profiles are
created automatically on sign-up via a trigger:

```sql
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"   ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);

-- On new auth user, insert a profile row (username from metadata or email prefix).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, username)
  VALUES (new.id, COALESCE(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)));
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();
```

---

## Project structure

```
Companion_Connect/
├── ai-chat-app/              # Primary app (Ionic + React + Vite + Capacitor iOS)
│   ├── src/
│   │   ├── components/       # AIChatManager, journalManager, ChallengeGamification, Personality, ...
│   │   ├── pages/            # Tab1–Tab4 screens
│   │   ├── lib/aiProxy.ts    # Client → edge-function helper
│   │   └── utils/            # storage + sync helpers
│   └── supabase/functions/openai-chat/   # Server-side OpenAI proxy (Deno)
├── ai-chat-app-netlify/      # Alternate deploy: same app with a Netlify Function proxy
├── website/                  # Landing site (Deno Fresh)
└── README.md
```

---

## Future improvements

- Add rate-limiting / per-user quotas on the edge function.
- Broaden automated test coverage (unit + e2e scaffolding exists but is thin).

## Honest limits

- **Real app, student-grade engineering.** This is not a demo: it shipped to the
  App Store and had real users (see the top of this README). What it is *not* is
  production-grade infrastructure — there is no rate limiting, no monitoring, no
  CI, and no on-call anyone. Read it as a portfolio and competition codebase,
  not as a service with production guarantees.
- **The branches have not been reconciled.** `main` is a security-hardening pass
  that moved the OpenAI key server-side into the Edge Function; the auth and
  Postgres sync layer shipped from a separate branch. Merging them — keeping the
  proxy, adding back auth — is the top outstanding task.
- **Automated tests are scaffolding, not a suite.** `src/setupTests.ts` plus the
  starter Cypress spec. No unit or e2e tests have been written yet.
- The peer-support and some companion features are early-stage.
- Two app variants (`ai-chat-app/` and `ai-chat-app-netlify/`) exist from experimenting with hosting; `ai-chat-app/` is the primary one.
