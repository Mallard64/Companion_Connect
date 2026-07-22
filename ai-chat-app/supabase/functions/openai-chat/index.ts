// Supabase Edge Function: openai-chat
//
// Server-side proxy for OpenAI Chat Completions. The OpenAI API key lives here
// as a secret (never in the client bundle). The app calls this function with
// the Supabase anon key; the function forwards the request to OpenAI and
// returns OpenAI's response verbatim so client-side parsing stays unchanged.
//
// Deploy:  supabase functions deploy openai-chat
// Secret:  supabase secrets set OPENAI_API_KEY=sk-...

const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

// Restrict which models can be requested so a leaked anon key can't be used
// to run up expensive models on your account.
const ALLOWED_MODELS = new Set(["gpt-3.5-turbo", "gpt-4o-mini"]);
const MAX_TOKENS_CAP = 500;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }
  if (!OPENAI_API_KEY) {
    return json({ error: "Server misconfigured: missing OPENAI_API_KEY" }, 500);
  }

  let body: {
    model?: string;
    messages?: unknown;
    max_tokens?: number;
    temperature?: number;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const model = typeof body.model === "string" ? body.model : "gpt-3.5-turbo";
  if (!ALLOWED_MODELS.has(model)) {
    return json({ error: `Model not allowed: ${model}` }, 400);
  }
  if (!Array.isArray(body.messages)) {
    return json({ error: "`messages` must be an array" }, 400);
  }

  const payload = {
    model,
    messages: body.messages,
    max_tokens: Math.min(
      typeof body.max_tokens === "number" ? body.max_tokens : 200,
      MAX_TOKENS_CAP,
    ),
    temperature: typeof body.temperature === "number" ? body.temperature : 0.7,
  };

  const openaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify(payload),
  });

  // Pass OpenAI's response (and status) straight through.
  const text = await openaiRes.text();
  return new Response(text, {
    status: openaiRes.status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
