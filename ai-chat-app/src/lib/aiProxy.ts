// Client-side helper for calling the OpenAI proxy (Supabase Edge Function).
//
// The OpenAI key is NOT in the client. Requests go to our own edge function,
// authenticated with the public Supabase anon key. The function response is
// returned as-is so call sites can keep parsing OpenAI's usual shape
// (`data.choices?.[0]?.message?.content`).

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export interface ChatMessage {
  role: string;
  content: string;
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  max_tokens?: number;
  temperature?: number;
}

/**
 * POST a chat-completion request to the server-side proxy.
 * Returns the raw fetch Response (OpenAI's payload passed through verbatim).
 */
export function chatCompletion(body: ChatCompletionRequest): Promise<Response> {
  return fetch(`${SUPABASE_URL}/functions/v1/openai-chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
}
