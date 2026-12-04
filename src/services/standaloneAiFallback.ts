/**
 * Standalone Direct HTTPS AI Engine for Compiled Android APK (https://fluentbuddy.local)
 * Used ONLY when the app runs as an offline-bundled native Android APK without an Express backend.
 * Uses ONLY the user's own Gemini or Groq API key configured in Settings (zero hardcoded keys).
 */

import type { AIProvider } from '../types';

interface DirectAiParams {
  prompt: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  apiKey?: string;
  groqApiKey?: string;
  aiProvider?: AIProvider;
  primaryModel?: string;
  groqModel?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export function safeJsonParseStandalone<T>(raw: string, fallback: T): T {
  try {
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as T;
      } catch {
        // ignore
      }
    }
    return fallback;
  }
}

export async function callStandaloneAiDirect(
  params: DirectAiParams
): Promise<{ text: string; usedModel: string }> {
  const groqKey = (params.groqApiKey || '').trim();
  const geminiKey = (params.apiKey || '').trim();
  const provider = params.aiProvider || 'auto';

  if (!groqKey && !geminiKey) {
    throw new Error(
      'W samodzielnej aplikacji .APK dodaj własny klucz API (Gemini lub Groq) w zakładce Ustawienia, aby korzystać z rozmów AI online. Wszystkie 890 zwrotów, fiszki, Audio Coach, Espresso i Fast-Talk działają również w 100% offline!'
    );
  }

  const preferGroq = (provider === 'groq' || provider === 'auto') && Boolean(groqKey);

  const tryGroq = async () => {
    const model = params.groqModel || 'llama-3.3-70b-versatile';
    const messages: Array<{ role: string; content: string }> = [];
    if (params.systemInstruction) {
      messages.push({ role: 'system', content: params.systemInstruction });
    }
    if (params.history?.length) {
      for (const h of params.history.slice(-16)) {
        messages.push({
          role: h.role === 'model' ? 'assistant' : 'user',
          content: h.text
        });
      }
    }
    messages.push({ role: 'user', content: params.prompt });

    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: params.temperature ?? 0.6,
      max_tokens: params.maxTokens ?? 700
    };
    if (params.jsonMode) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqKey}`
      },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Groq HTTP ${res.status}`);
    }
    const text = String(data?.choices?.[0]?.message?.content || '').trim();
    if (!text) throw new Error('Groq returned empty response');
    return { text, usedModel: `groq:${model}` };
  };

  const tryGemini = async () => {
    const model = (params.primaryModel || 'gemini-2.5-flash').replace(/^models\//, '');
    const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];
    if (params.history?.length) {
      for (const h of params.history.slice(-16)) {
        contents.push({
          role: h.role === 'model' ? 'model' : 'user',
          parts: [{ text: h.text }]
        });
      }
    }
    contents.push({ role: 'user', parts: [{ text: params.prompt }] });

    const payload: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: params.temperature ?? 0.6,
        maxOutputTokens: params.maxTokens ?? 700,
        ...(params.jsonMode ? { responseMimeType: 'application/json' } : {})
      }
    };
    if (params.systemInstruction) {
      payload.systemInstruction = {
        parts: [{ text: params.systemInstruction }]
      };
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
    }
    const text = String(
      data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('') || ''
    ).trim();
    if (!text) throw new Error('Gemini returned empty response');
    return { text, usedModel: model };
  };

  let lastErr: any = null;
  if (preferGroq) {
    try {
      return await tryGroq();
    } catch (e) {
      lastErr = e;
    }
  }
  if (geminiKey) {
    try {
      return await tryGemini();
    } catch (e) {
      lastErr = e;
    }
  }
  if (!preferGroq && groqKey) {
    try {
      return await tryGroq();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Nie udało się połączyć z modelem AI. Sprawdź klucz API i połączenie z internetem.');
}

export async function verifyGeminiKeyStandalone(apiKey: string): Promise<{
  valid: boolean;
  error?: string;
  models?: string[];
}> {
  try {
    const clean = apiKey.trim();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(clean)}`
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { valid: false, error: data?.error?.message || `Błąd weryfikacji klucza Gemini (${res.status})` };
    }
    const models = Array.isArray(data?.models)
      ? data.models
          .map((m: any) => String(m?.name || '').replace(/^models\//, ''))
          .filter((n: string) => n.startsWith('gemini-'))
          .slice(0, 12)
      : [];
    return { valid: true, models: models.length ? models : undefined };
  } catch (e: any) {
    return { valid: false, error: e?.message || 'Brak połączenia z internetem.' };
  }
}

export async function verifyGroqKeyStandalone(groqApiKey: string): Promise<{
  valid: boolean;
  error?: string;
  models?: string[];
}> {
  try {
    const clean = groqApiKey.trim();
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${clean}` }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { valid: false, error: data?.error?.message || `Nieprawidłowy klucz Groq (${res.status})` };
    }
    const models = Array.isArray(data?.data)
      ? data.data.map((m: any) => String(m?.id || '')).filter(Boolean).slice(0, 12)
      : [];
    return { valid: true, models: models.length ? models : undefined };
  } catch (e: any) {
    return { valid: false, error: e?.message || 'Brak połączenia z internetem.' };
  }
}
