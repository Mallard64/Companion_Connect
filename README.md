# Companion Connect

A mobile-first AI companion and peer-support app that helps people cope with loneliness and social anxiety — 24/7 supportive conversation, guided journaling, and gentle daily challenges, built with privacy in mind.

> Mental Health / Social Impact project — Felix Deng, Redmond High School.

![screenshot placeholder](docs/screenshot.png)
<!-- Replace with a real screenshot or demo GIF of the chat + journal screens. -->

---

## What it does

- **AI companion chat** — an always-available companion you can talk to, with a configurable personality.
- **Guided journaling** — write entries and reflect over time.
- **Gamified challenges** — small daily prompts and streaks to build healthy habits.
- **Accounts & profiles** — email auth and per-user profiles backed by Supabase, protected by Row-Level Security.
- **Native mobile build** — packaged for iOS via Capacitor (speech recognition, haptics, local notifications, status bar).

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
| Testing | Vitest (unit), Cypress (e2e) |

---

## Run it locally

The primary app lives in `ai-chat-app/`.

```bash
cd ai-chat-app
npm install
npm run dev        # Vite dev server
```

Create `ai-chat-app/.env` (see variables below), then deploy the edge function so chat works:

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

### Environment variables

Client (`.env`, exposed to the browser — safe, public by design):

| Variable | Purpose |
|----------|---------|
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Public anon key (RLS enforces access) |

Server-side secret (set via `supabase secrets set`, **never** committed):

| Variable | Purpose |
|----------|---------|
| `OPENAI_API_KEY` | OpenAI key, used only inside the edge function |

---

## Database

Supabase Postgres with Row-Level Security. Profiles are created automatically on sign-up via a trigger:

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

## What I learned

- Keeping secrets out of a client bundle: moving the OpenAI key behind a Supabase Edge Function and constraining it (model allow-list, token cap) instead of trusting the client.
- Supabase Auth + Row-Level Security, and driving profile creation from a database trigger.
- Wrapping a web app as a native iOS app with Capacitor and its native plugins.

## Future improvements

- Consolidate to a single deployment target (the repo currently keeps both a Supabase-Edge-Function variant and a Netlify-Function variant).
- Add rate-limiting / per-user quotas on the edge function.
- Broaden automated test coverage (unit + e2e scaffolding exists but is thin).

## Honest limits

- This is a student competition project, not a production service. The peer-support and some companion features are early-stage.
- Two app variants (`ai-chat-app/` and `ai-chat-app-netlify/`) exist from experimenting with hosting; `ai-chat-app/` is the primary one.
- No public demo link yet.
