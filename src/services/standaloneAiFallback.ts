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
      'W samodzielnej aplikacji .APK dodaj własny klucz API (Gemini lub Groq) w zakładce Ustawienia, aby korzystać z rozmów AI online. Wszystkie 1 295 zwrotów, fiszki, Audio Coach, Espresso i Fast-Talk działają również w 100% offline!'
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
    const model = (params.primaryModel || 'gemini-3.5-flash-lite').replace(/^models\//, '');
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

export async function transcribeAudioStandaloneDirect(params: {
  audioBase64: string;
  mimeType: string;
  apiKey?: string;
  groqApiKey?: string;
  aiProvider?: AIProvider;
}): Promise<{ transcript: string; usedModel?: string }> {
  const groqKey = (params.groqApiKey || '').trim();
  const geminiKey = (params.apiKey || '').trim();
  const provider = params.aiProvider || 'auto';

  if (!groqKey && !geminiKey) {
    throw new Error('NO_LOCAL_API_KEY');
  }

  const cleanB64 = params.audioBase64.replace(/^data:audio\/\w+;base64,/, '');
  const preferGroq = (provider === 'groq' || provider === 'auto') && Boolean(groqKey);

  const tryGroqWhisper = async () => {
    const binary = atob(cleanB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: params.mimeType || 'audio/wav' });
    const formData = new FormData();
    formData.append('file', blob, 'speech.wav');
    formData.append('model', 'whisper-large-v3-turbo');
    formData.append(
      'prompt',
      'Bilingual speech in English and Polish. Keep English words in English and Polish words in Polish exactly as spoken.'
    );
    formData.append('response_format', 'json');
    formData.append('temperature', '0');

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`
      },
      body: formData
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Groq Whisper HTTP ${res.status}`);
    }
    const transcript = String(data?.text || '').trim();
    return { transcript, usedModel: 'groq:whisper-large-v3-turbo' };
  };

  const tryGeminiAudio = async () => {
    const audioModels = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
    let lastAudioErr: any = null;
    for (const modelName of audioModels) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`;
      const payload = {
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: params.mimeType || 'audio/wav',
                  data: cleanB64
                }
              },
              {
                text:
                  'Transcribe the user speech in this audio clip verbatim. ' +
                  'The speaker is a Polish learner practicing English and may speak in English, Polish, or mix Polish words inside an English sentence. ' +
                  'Keep English words in English and Polish words in Polish (with proper Polish diacritics: ą, ć, ę, ł, ń, ó, ś, ź, ż). ' +
                  'Do NOT translate Polish words to English or vice versa. ' +
                  'If the audio contains only silence or background noise with no speech, return an empty string "". ' +
                  'Return ONLY the raw transcript text with no quotes or commentary.'
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 250
        }
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastAudioErr = new Error(data?.error?.message || `Gemini Audio (${modelName}) HTTP ${res.status}`);
        continue;
      }
      const raw = String(
        data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('') || ''
      )
        .trim()
        .replace(/^["'„”]+|["'„”]+$/g, '')
        .trim();
      const isSilencePlaceholder = /^(silence|cisza|brak mowy|no speech|\[silence\]|\(silence\)|""|'')$/i.test(
        raw
      );
      return {
        transcript: isSilencePlaceholder ? '' : raw,
        usedModel: modelName
      };
    }
    throw lastAudioErr || new Error('Gemini Audio failed');
  };

  let lastErr: any = null;
  if (preferGroq) {
    try {
      return await tryGroqWhisper();
    } catch (e) {
      lastErr = e;
    }
  }
  if (geminiKey) {
    try {
      return await tryGeminiAudio();
    } catch (e) {
      lastErr = e;
    }
  }
  if (!preferGroq && groqKey) {
    try {
      return await tryGroqWhisper();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Nie udało się rozpoznać mowy.');
}

