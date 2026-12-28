import express from 'express';
import http from 'http';
import { GoogleGenAI, Type } from '@google/genai';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { generateBuddyReply, streamBuddyReply } from './server/buddy/buddy.service';
import { validateBuddySettings } from './server/buddy/buddy.settings';
import { analyzeBuddyConversation } from './server/buddy/buddy.analyst';
import { analyzeRealtimeCorrection } from './server/buddy/buddy.realtime-correction';
import { benchmarkAvailableModels } from './server/buddy/model-benchmark';
import {
  DEFAULT_PRIMARY_MODEL,
  DEFAULT_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODELS,
  normalizeGeminiModel,
  isSupportedChatModel,
  createGeminiClient,
  sanitizeModelConfig,
  safeParseJson,
  markModelCooldown,
  selectAvailableModels
} from './server/buddy/model-quota';
import {
  DEFAULT_GROQ_MODELS,
  resolveGroqApiKey,
  verifyGroqApiKey,
  fetchGroqChatModels,
  transcribeAudioWithGroq,
  generateGroqChatCompletion
} from './server/buddy/groq.service';
import {
  APP_RELEASE_VERSION,
  APP_RELEASE_BUILD,
  generateOtaManifest,
  getGitStatusSummary,
  performGitCommitAndPush,
  pullUpdatesFromGitHubAndCompare,
  createPreGitHubReleaseBackup,
  listReleaseBackups
} from './server/otaUpdate.service';
import {
  getOtaAuthStatus,
  setupInitialOtaPasscode,
  verifyOtaPasscode,
  revokeOtaSessionToken,
  extractBearerToken,
  requireOtaAdmin,
  resolveConfinedPath,
  isAllowedOtaOrigin
} from './server/otaAuth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Lightweight per-IP sliding-window rate limiter for /api/* (60 requests / minute)
  const apiRateWindowMs = 60_000;
  const apiRateMax = 60;
  const rateBuckets = new Map<string, number[]>();

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    const ip = String(req.ip || req.socket?.remoteAddress || 'local');
    const now = Date.now();
    const timestamps = (rateBuckets.get(ip) || []).filter(ts => now - ts < apiRateWindowMs);
    if (timestamps.length >= apiRateMax) {
      return res.status(429).json({
        error: 'Zbyt wiele zapytań w ciągu minuty. Odczekaj chwilę i spróbuj ponownie.'
      });
    }
    timestamps.push(now);
    rateBuckets.set(ip, timestamps);
    if (rateBuckets.size > 500) {
      for (const [key, list] of rateBuckets.entries()) {
        if (list.every(ts => now - ts >= apiRateWindowMs)) {
          rateBuckets.delete(key);
        }
      }
    }
    next();
  });

  const PORT = process.env.PORT || 3000;

  // Dedicated Buddy Conversation Engine endpoint (/api/buddy/chat)
  app.post('/api/buddy/chat', async (req, res) => {
    try {
      const {
        message,
        history,
        settings,
        memory,
        scenarioContext,
        personality,
        customPrompt,
        useCustomPrompt,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body;

      if (
        typeof message !== 'string' ||
        !message.trim() ||
        message.length > 10000
      ) {
        return res.status(400).json({
          error: 'Invalid message'
        });
      }

      const validatedSettings = validateBuddySettings(settings);

      if (!validatedSettings) {
        return res.status(400).json({
          error: 'Invalid Buddy settings'
        });
      }

      if (
        history !== undefined &&
        (
          !Array.isArray(history) ||
          history.length > 100 ||
          history.some(
            (item: any) =>
              !item ||
              !['user', 'model'].includes(item.role) ||
              typeof item.text !== 'string' ||
              item.text.length > 10000
          )
        )
      ) {
        return res.status(400).json({
          error: 'Invalid conversation history'
        });
      }

      const result = await generateBuddyReply({
        message: message.trim(),
        history: history ?? [],
        settings: validatedSettings,
        memory: validatedSettings.memoryEnabled ? memory : undefined,
        scenarioContext,
        personality,
        customPrompt,
        useCustomPrompt: !!useCustomPrompt,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      });

      return res.json(result);
    } catch (error: any) {
      console.error('Buddy chat error:', error);
      return res.status(500).json({
        error: error.message || 'Buddy could not respond'
      });
    }
  });

  // Streaming Buddy Conversation Engine endpoint (/api/buddy/chat/stream — Server-Sent Events)
  app.post('/api/buddy/chat/stream', async (req, res) => {
    const {
      message,
      history,
      settings,
      memory,
      scenarioContext,
      personality,
      customPrompt,
      useCustomPrompt,
      apiKey,
      primaryModel,
      fallbackModel,
      aiProvider,
      groqApiKey,
      groqModel
    } = req.body || {};

    if (typeof message !== 'string' || !message.trim() || message.length > 10000) {
      return res.status(400).json({ error: 'Invalid message' });
    }

    const validatedSettings = validateBuddySettings(settings);
    if (!validatedSettings) {
      return res.status(400).json({ error: 'Invalid Buddy settings' });
    }

    if (
      history !== undefined &&
      (
        !Array.isArray(history) ||
        history.length > 100 ||
        history.some(
          (item: any) =>
            !item ||
            !['user', 'model'].includes(item.role) ||
            typeof item.text !== 'string' ||
            item.text.length > 10000
        )
      )
    ) {
      return res.status(400).json({ error: 'Invalid conversation history' });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const result = await streamBuddyReply(
        {
          message: message.trim(),
          history: history ?? [],
          settings: validatedSettings,
          memory: validatedSettings.memoryEnabled ? memory : undefined,
          scenarioContext,
          personality,
          customPrompt,
          useCustomPrompt: !!useCustomPrompt,
          apiKey,
          primaryModel,
          fallbackModel,
          aiProvider,
          groqApiKey,
          groqModel
        },
        {
          signal: abortController.signal,
          onChunk: (delta: string) => {
            writeEvent({ type: 'chunk', text: delta });
          }
        }
      );

      writeEvent({
        type: 'done',
        assistant: result.assistant,
        reply: result.reply,
        usedModel: result.usedModel,
        recoveredWords: result.recoveredWords || [],
        ...(result.realtimeCorrection ? { realtimeCorrection: result.realtimeCorrection } : {})
      });
    } catch (error: any) {
      if (!abortController.signal.aborted) {
        console.error('Buddy stream error:', error?.message || error);
        writeEvent({
          type: 'error',
          error: error?.message || 'Buddy could not respond'
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Standalone real-time error correction endpoint (/api/buddy/realtime-correction)
  app.post('/api/buddy/realtime-correction', async (req, res) => {
    try {
      const {
        message,
        history,
        settings,
        apiKey,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body || {};

      if (typeof message !== 'string' || !message.trim() || message.length > 10000) {
        return res.status(400).json({ error: 'Invalid message' });
      }

      const validatedSettings = validateBuddySettings(settings);
      if (!validatedSettings) {
        return res.status(400).json({ error: 'Invalid Buddy settings' });
      }

      const effectiveApiKey = (apiKey || process.env.GEMINI_API_KEY || '').trim();
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      const ai = effectiveApiKey ? createGeminiClient(effectiveApiKey) : null;

      const realtimeCorrection = await analyzeRealtimeCorrection({
        ai,
        userMessage: message.trim(),
        history: Array.isArray(history) ? history : [],
        settings: validatedSettings,
        apiKey: effectiveApiKey,
        aiProvider: aiProvider || 'auto',
        groqApiKey: effectiveGroqKey,
        groqModel
      });

      return res.json({ realtimeCorrection: realtimeCorrection || null });
    } catch (error: any) {
      console.error('Buddy realtime correction error:', error);
      return res.status(500).json({
        error: error?.message || 'Realtime correction failed'
      });
    }
  });

  // Automatic voice model speed benchmark (/api/buddy/benchmark-models)
  app.post('/api/buddy/benchmark-models', async (req, res) => {
    try {
      const { apiKey, groqApiKey, primaryModel, fallbackModel, groqModel, force } = req.body || {};
      const report = await benchmarkAvailableModels({
        geminiApiKey: typeof apiKey === 'string' ? apiKey : undefined,
        groqApiKey: typeof groqApiKey === 'string' ? groqApiKey : undefined,
        primaryModel: typeof primaryModel === 'string' ? primaryModel : undefined,
        fallbackModel: typeof fallbackModel === 'string' ? fallbackModel : undefined,
        groqModel: typeof groqModel === 'string' ? groqModel : undefined,
        force: Boolean(force)
      });
      return res.json(report);
    } catch (error: any) {
      console.error('Model benchmark error:', error);
      return res.status(500).json({
        error: error?.message || 'Nie udało się sprawdzić szybkości modeli.'
      });
    }
  });

  // Live Hint Generator endpoint (/api/buddy/hints) for "💡 Podpowiedź"
  app.post('/api/buddy/hints', async (req, res) => {
    try {
      const {
        history,
        cefrLevel,
        scenarioContext,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body;

      const effectiveApiKey = (apiKey || process.env.GEMINI_API_KEY || '').trim();
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      const lastModelMsg = Array.isArray(history)
        ? [...history].reverse().find((m: any) => m.role === 'model')?.text || ''
        : '';

      const fallbackHints = scenarioContext?.keyPhrases?.length
        ? scenarioContext.keyPhrases.slice(0, 2).map((kp: string) => ({
            english: kp,
            polish: `Użyj zwrotu ze scenariusza: "${kp}"`
          }))
        : [
            {
              english: "That's an interesting point! Personally, I think...",
              polish: 'To ciekawa uwaga! Osobiście myślę, że...'
            },
            {
              english: 'Could you tell me a bit more about that? Recently I...',
              polish: 'Czy mógłbyś powiedzieć o tym coś więcej? Ostatnio ja...'
            }
          ];

      if (!effectiveApiKey && !effectiveGroqKey) {
        return res.json({ hints: fallbackHints });
      }

      const ai = effectiveApiKey ? createGeminiClient(effectiveApiKey) : null;
      const prompt = `
You are helping a CEFR ${cefrLevel || 'A2'} English learner who is stuck during a conversation with Buddy.
${scenarioContext ? `Active Scenario: ${scenarioContext.title} (Goal: ${scenarioContext.goal}). Target phrases: ${scenarioContext.keyPhrases?.join(', ')}` : ''}
${lastModelMsg ? `Buddy's last message: "${lastModelMsg}"` : 'The learner wants to start the conversation naturally.'}

Provide exactly 2 natural, conversational English response suggestions at CEFR level ${cefrLevel || 'A2'} that the learner can say right now, along with their Polish translations.
Return ONLY valid JSON:
[
  {
    "english": "Natural English sentence at the learner's level",
    "polish": "Polskie tłumaczenie"
  },
  {
    "english": "Second natural English sentence option",
    "polish": "Polskie tłumaczenie drugiej opcji"
  }
]
      `.trim();

      const { response } = await generateWithFallback(
        ai,
        primaryModel || DEFAULT_PRIMARY_MODEL,
        fallbackModel || DEFAULT_FALLBACK_MODEL,
        {
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.6
          }
        },
        effectiveApiKey,
        { aiProvider, groqApiKey: effectiveGroqKey, groqModel }
      );

      const parsed = safeParseJson<any>(response.text || '[]', []);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.hints)
        ? parsed.hints
        : [];
      if (Array.isArray(list) && list.length > 0) {
        return res.json({
          hints: list.slice(0, 2).map((h: any) => ({
            english: String(h.english || ''),
            polish: String(h.polish || '')
          }))
        });
      }

      return res.json({ hints: fallbackHints });
    } catch (error) {
      return res.json({
        hints: [
          {
            english: "To be honest, I haven't thought about it that way before.",
            polish: 'Szczerze mówiąc, nie myślałem o tym wcześniej w ten sposób.'
          },
          {
            english: "In my experience, it really depends on the situation. What do you think?",
            polish: 'Z mojego doświadczenia wynika, że to zależy od sytuacji. A Ty jak myślisz?'
          }
        ]
      });
    }
  });

  // Tap-to-Translate & Save Phrase endpoint (/api/buddy/translate-phrase)
  app.post('/api/buddy/translate-phrase', async (req, res) => {
    try {
      const {
        selectedText,
        fullMessage,
        cefrLevel,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body;

      const effectiveApiKey = (apiKey || process.env.GEMINI_API_KEY || '').trim();
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      const targetPhrase = (selectedText || '').trim() || (fullMessage || '').split(/(?<=[.!?])\s+/)[0] || '';

      if (!effectiveApiKey && !effectiveGroqKey) {
        return res.json({
          phrase: targetPhrase,
          translation: 'Zwrot zapisany z rozmowy z AI Buddy',
          example: fullMessage || targetPhrase
        });
      }

      const ai = effectiveApiKey ? createGeminiClient(effectiveApiKey) : null;
      const prompt = selectedText
        ? `Translate the selected English phrase "${selectedText}" (from the context: "${fullMessage}") into natural Polish and provide a short example sentence at CEFR ${cefrLevel || 'A2'}.`
        : `Extract the single most useful conversational English expression or idiom from this message: "${fullMessage}", translate it into natural Polish, and provide a clean example sentence.`;

      const fullPrompt = `${prompt}
Return ONLY valid JSON:
{
  "phrase": "English expression or phrase",
  "translation": "Naturalne polskie tłumaczenie",
  "example": "Natural example sentence in English"
}`;

      const { response } = await generateWithFallback(
        ai,
        primaryModel || DEFAULT_PRIMARY_MODEL,
        fallbackModel || DEFAULT_FALLBACK_MODEL,
        {
          contents: fullPrompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.2
          }
        },
        effectiveApiKey,
        { aiProvider, groqApiKey: effectiveGroqKey, groqModel }
      );

      const parsed = safeParseJson<Record<string, any>>(response.text || '{}', {});
      return res.json({
        phrase: String(parsed.phrase || targetPhrase),
        translation: String(parsed.translation || 'Przydatny zwrot z rozmowy z Buddy'),
        example: String(parsed.example || fullMessage || targetPhrase)
      });
    } catch (error) {
      const fallbackText = (req.body?.selectedText || req.body?.fullMessage || '').trim();
      return res.json({
        phrase: fallbackText,
        translation: 'Zwrot zapisany z rozmowy z AI Buddy',
        example: req.body?.fullMessage || fallbackText
      });
    }
  });

  // Translate full chat message to Polish (/api/buddy/translate-message)
  app.post('/api/buddy/translate-message', async (req, res) => {
    try {
      const { text, apiKey, primaryModel, fallbackModel, aiProvider, groqApiKey, groqModel } = req.body || {};
      const cleanText = typeof text === 'string' ? text.trim() : '';

      if (!cleanText || cleanText.length > 2000) {
        return res.status(400).json({ error: 'Brak tekstu do przetłumaczenia.' });
      }

      const effectiveApiKey = (apiKey || process.env.GEMINI_API_KEY || '').trim();
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      if (!effectiveApiKey && !effectiveGroqKey) {
        return res.status(400).json({ error: 'Brak klucza API (Gemini lub Groq) do tłumaczenia.' });
      }

      const ai = effectiveApiKey ? createGeminiClient(effectiveApiKey) : null;
      const prompt = `Translate the following conversational message into natural, accurate Polish. Return ONLY the Polish translation text with no extra commentary, quotes, or prefixes.\n\nMessage:\n${cleanText}`;

      const { response } = await generateWithFallback(
        ai,
        primaryModel || DEFAULT_PRIMARY_MODEL,
        fallbackModel || DEFAULT_FALLBACK_MODEL,
        {
          contents: prompt,
          config: {
            temperature: 0.2,
            maxOutputTokens: 320
          }
        },
        effectiveApiKey,
        { aiProvider, groqApiKey: effectiveGroqKey, groqModel }
      );

      const translation = (response.text || '').trim();
      if (!translation) {
        return res.status(502).json({ error: 'Nie udało się przetłumaczyć wypowiedzi.' });
      }

      return res.json({ translation });
    } catch (error: any) {
      const rawMsg = String(error?.message || '');
      const cleanMsg = rawMsg.startsWith('{')
        ? 'Błąd modelu AI podczas tłumaczenia. Spróbuj ponownie.'
        : rawMsg || 'Błąd tłumaczenia wypowiedzi.';
      return res.status(500).json({ error: cleanMsg });
    }
  });

  function isLikelySilentWav(base64: string): boolean {
    try {
      const buf = Buffer.from(base64, 'base64');
      if (buf.length < 44) return true;
      if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
        return false; // Not standard RIFF/WAVE; let Gemini inspect it
      }
      const dataOffset = 44;
      const sampleCount = Math.floor((buf.length - dataOffset) / 2);
      if (sampleCount < 800) return true; // < 50 ms at 16 kHz

      let peak = 0;
      let sumSq = 0;
      // Stride by 2 samples for speed
      let counted = 0;
      for (let i = 0; i < sampleCount; i += 2) {
        const s = buf.readInt16LE(dataOffset + i * 2) / 32768;
        const abs = Math.abs(s);
        if (abs > peak) peak = abs;
        sumSq += s * s;
        counted++;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, counted));
      return peak < 0.01 && rms < 0.0025;
    } catch {
      return false;
    }
  }

  // Bilingual EN + PL Audio Transcription endpoint (/api/buddy/transcribe-bilingual)
  // Receives clean 16 kHz WAV (or WebM/MP4) directly from the user's mic with ZERO English-only STT bias.
  // Supports Groq Whisper Large v3 Turbo (<300ms) + Gemini multi-model failover.
  app.post('/api/buddy/transcribe-bilingual', async (req, res) => {
    try {
      const { audioBase64, mimeType, apiKey, groqApiKey, aiProvider } = req.body || {};

      if (typeof audioBase64 !== 'string' || audioBase64.length < 300) {
        return res.json({ transcript: '', usedModel: 'empty-audio' });
      }

      if (audioBase64.length > 4_000_000) {
        return res.status(413).json({
          error: 'Nagranie jest zbyt długie (maks. 30 sekund).',
          transcript: ''
        });
      }

      const rawMime = typeof mimeType === 'string' && mimeType.trim() ? mimeType.trim() : 'audio/wav';
      const cleanMimeType = rawMime.split(';')[0].trim() || 'audio/wav';

      if (cleanMimeType === 'audio/wav' && isLikelySilentWav(audioBase64)) {
        return res.json({ transcript: '', usedModel: 'silence-gate' });
      }

      const effectiveApiKey =
        (typeof apiKey === 'string' && apiKey.trim()) || process.env.GEMINI_API_KEY || '';
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      const provider = aiProvider || 'auto';

      if (!effectiveApiKey && !effectiveGroqKey) {
        return res.status(400).json({
          error: 'Brak klucza API (Gemini lub Groq). Skonfiguruj klucz w zakładce Ustawienia.',
          transcript: ''
        });
      }

      const attemptErrors: string[] = [];
      let lastErr: any = null;

      const preferGroqSttFirst =
        (provider === 'groq' || provider === 'auto') && Boolean(effectiveGroqKey);

      // 1. Try ultra-fast Groq Whisper Large v3 Turbo first when preferred
      if (preferGroqSttFirst) {
        try {
          const groqStt = await transcribeAudioWithGroq({
            audioBase64,
            mimeType: cleanMimeType,
            apiKey: effectiveGroqKey
          });
          return res.json({
            transcript: groqStt.transcript,
            usedModel: groqStt.usedModel
          });
        } catch (groqErr: any) {
          lastErr = groqErr;
          attemptErrors.push(`groq-whisper: ${String(groqErr?.message || groqErr).slice(0, 140)}`);
        }
      }

      // 2. Try Gemini audio transcription
      if (effectiveApiKey) {
        const ai = createGeminiClient(effectiveApiKey);
        const audioPart = {
          inlineData: {
            mimeType: cleanMimeType,
            data: audioBase64
          }
        };

        const transcribePrompt = [
          'Transcribe the exact human speech in this audio clip verbatim.',
          'CRITICAL SILENCE RULE: If there is NO clear human speech (only silence, room hum, static, breathing, or background clicks), respond with ONLY: __SILENCE__ — NEVER guess, invent, or hallucinate any words.',
          'Language context: The speaker is a Polish native speaker practicing English. They may speak English, Polish, or mix Polish words inside an English sentence.',
          'Rules:',
          '- Transcribe spoken English words in English.',
          '- Transcribe spoken Polish words accurately in Polish with exact Polish spelling and diacritics (ą, ć, ę, ł, ń, ó, ś, ź, ż).',
          '- NEVER translate Polish words into English and NEVER distort Polish sounds into English words.',
          '- Output ONLY the verbatim transcript (or __SILENCE__) with no quotes, labels, or explanations.'
        ].join('\n');

        const activeAudioModels = selectAvailableModels(effectiveApiKey, [
          'gemini-3.1-flash-lite',
          'gemini-3.8-flash',
          'gemini-3.5-flash-lite',
          'gemini-4-hydrogen'
        ]);

        for (const modelName of activeAudioModels) {
          const timeoutMs = modelName.startsWith('gemini-4-') ? 10000 : 8500;
          try {
            const config = sanitizeModelConfig(modelName, { temperature: 0.0 });

            const response = await Promise.race([
              ai.models.generateContent({
                model: modelName,
                contents: { parts: [audioPart, { text: transcribePrompt }] },
                ...(config ? { config } : {})
              }),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`Timeout (${modelName})`)), timeoutMs)
              )
            ]);

            const rawText = (response.text || '')
              .trim()
              .replace(/^["'„”]+|["'„”]+$/g, '')
              .replace(/\s+/g, ' ')
              .trim();

            if (
              !rawText ||
              rawText === '__SILENCE__' ||
              /^\[?(?:silence|noise|inaudible|background noise|music|blank_audio|no speech|cisza|szum)\]?\.?$/i.test(rawText)
            ) {
              return res.json({
                transcript: '',
                usedModel: modelName
              });
            }

            return res.json({
              transcript: rawText,
              usedModel: modelName
            });
          } catch (err: any) {
            lastErr = err;
            markModelCooldown(effectiveApiKey, modelName, err);
            const msg = String(err?.message || err);
            attemptErrors.push(`${modelName}: ${msg.slice(0, 140)}`);
            console.log(`[TranscribeBilingual] ${modelName} unavailable, switching to fallback.`);

            if (
              msg.includes('API_KEY_INVALID') ||
              msg.includes('API key not valid') ||
              msg.includes('PERMISSION_DENIED')
            ) {
              break;
            }
          }
        }
      }

      // 3. Cross-provider fallback: if Gemini was tried first and failed, try Groq Whisper
      if (!preferGroqSttFirst && effectiveGroqKey) {
        try {
          const groqStt = await transcribeAudioWithGroq({
            audioBase64,
            mimeType: cleanMimeType,
            apiKey: effectiveGroqKey
          });
          return res.json({
            transcript: groqStt.transcript,
            usedModel: groqStt.usedModel
          });
        } catch (groqErr: any) {
          lastErr = groqErr;
          attemptErrors.push(`groq-whisper: ${String(groqErr?.message || groqErr).slice(0, 140)}`);
        }
      }

      return res.status(502).json({
        error: lastErr?.message || 'Nie udało się rozpoznać mowy. Spróbuj ponownie.',
        details: attemptErrors,
        transcript: ''
      });
    } catch (error: any) {
      console.error('Bilingual transcribe error:', error?.message || error);
      return res.status(500).json({
        error: error?.message || 'Błąd transkrypcji audio.',
        transcript: ''
      });
    }
  });

  // Dedicated Custom Topic AI Module Generator (/api/topics/generate)
  app.post('/api/topics/generate', async (req, res) => {
    try {
      const {
        topic,
        description,
        cefrLevel,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body || {};

      const cleanTopic = typeof topic === 'string' ? topic.trim() : '';
      const cleanDesc = typeof description === 'string' ? description.trim() : '';

      if (!cleanTopic || cleanTopic.length > 200) {
        return res.status(400).json({ error: 'Podaj poprawny temat (maks. 200 znaków).' });
      }

      const effectiveApiKey = (typeof apiKey === 'string' && apiKey.trim()) || process.env.GEMINI_API_KEY || '';
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      if (!effectiveApiKey && !effectiveGroqKey) {
        return res.status(400).json({
          error: 'Brak skonfigurowanego klucza API (Gemini lub Groq). Dodaj klucz w Ustawieniach.'
        });
      }

      const ai = effectiveApiKey ? createGeminiClient(effectiveApiKey) : null;
      const level = typeof cefrLevel === 'string' && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(cefrLevel)
        ? cefrLevel
        : 'B1';

      const prompt = `Create a practical English speaking practice module for a Polish learner at CEFR level ${level}.
Topic: "${cleanTopic}"
${cleanDesc ? `Learner goal / context: "${cleanDesc}"` : ''}

Requirements:
- Write a concise, engaging 1-sentence English description of the practice module.
- Provide exactly 4 natural, high-utility spoken English phrases/expressions suited to CEFR ${level} for this exact topic, each with an accurate, natural Polish translation.
- Provide exactly 3 engaging open-ended English conversation starter questions at CEFR ${level} for this topic.
Return ONLY valid JSON:
{
  "description": "Concise 1-sentence English description",
  "phrases": [
    { "phrase": "English expression 1", "translation": "Polskie tłumaczenie 1" },
    { "phrase": "English expression 2", "translation": "Polskie tłumaczenie 2" },
    { "phrase": "English expression 3", "translation": "Polskie tłumaczenie 3" },
    { "phrase": "English expression 4", "translation": "Polskie tłumaczenie 4" }
  ],
  "questions": [
    "Open question 1?",
    "Open question 2?",
    "Open question 3?"
  ]
}`;

      const { response, usedModel } = await generateWithFallback(
        ai,
        primaryModel || DEFAULT_PRIMARY_MODEL,
        fallbackModel || DEFAULT_FALLBACK_MODEL,
        {
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.6
          }
        },
        effectiveApiKey,
        { aiProvider, groqApiKey: effectiveGroqKey, groqModel }
      );

      const parsed = safeParseJson<{
        description?: string;
        phrases?: Array<{ phrase?: string; translation?: string }>;
        questions?: string[];
      }>(response.text || '{}', {});

      const rawPhrases = Array.isArray(parsed.phrases)
        ? parsed.phrases
            .map(item => ({
              phrase: String(item?.phrase || '').trim(),
              translation: String(item?.translation || '').trim()
            }))
            .filter(item => item.phrase.length > 0)
        : [];

      const rawQuestions = Array.isArray(parsed.questions)
        ? parsed.questions.map(q => String(q || '').trim()).filter(Boolean)
        : [];

      if (rawPhrases.length === 0) {
        return res.status(502).json({
          error: 'Model zwrócił pustą listę zwrotów. Spróbuj ponownie.'
        });
      }

      const phraseTranslations: Record<string, string> = {};
      rawPhrases.forEach(p => {
        if (p.translation) phraseTranslations[p.phrase] = p.translation;
      });

      return res.json({
        topic: cleanTopic,
        description: String(parsed.description || cleanDesc || `Speaking practice module about ${cleanTopic}.`).trim(),
        phrases: rawPhrases.map(p => p.phrase),
        phraseTranslations,
        questions: rawQuestions.length > 0
          ? rawQuestions.slice(0, 4)
          : [`What interests you most about ${cleanTopic}?`],
        level,
        usedModel
      });
    } catch (error: any) {
      console.error('Topic generation error:', error);
      return res.status(500).json({
        error: error?.message || 'Błąd serwera podczas generowania tematu.'
      });
    }
  });

  // Dedicated Post-Session Language Analyst endpoint (/api/buddy/analyze)
  app.post('/api/buddy/analyze', async (req, res) => {
    try {
      const {
        messages,
        settings,
        examinerLevel,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body;

      const validatedSettings = validateBuddySettings(settings);
      if (!validatedSettings) {
        return res.status(400).json({ error: 'Invalid Buddy settings' });
      }

      if (!Array.isArray(messages)) {
        return res.status(400).json({ error: 'Invalid messages array' });
      }

      const report = await analyzeBuddyConversation({
        messages,
        settings: validatedSettings,
        examinerLevel,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      });

      return res.json(report);
    } catch (error: any) {
      console.error('Buddy analyst error:', error);
      return res.status(500).json({
        error: error.message || 'Buddy analyst failed'
      });
    }
  });

  // Fast-Talk Reflex Challenge AI Evaluator endpoint (/api/buddy/fast-talk-evaluate)
  app.post('/api/buddy/fast-talk-evaluate', async (req, res) => {
    try {
      const {
        items,
        challengeMode,
        secondsPerPhrase,
        cefrLevel,
        uiLanguage,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body || {};

      if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
        return res.status(400).json({ error: 'Invalid Fast-Talk items list' });
      }

      const effectiveApiKey = String(apiKey || process.env.GEMINI_API_KEY || '').trim();
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      const ai = effectiveApiKey ? createGeminiClient(effectiveApiKey) : null;

      const compactItems = items.map((it: any, idx: number) => ({
        index: idx,
        targetEnglish: String(it?.targetEnglish || '').slice(0, 180),
        polishTranslation: String(it?.polishTranslation || '').slice(0, 180),
        userSpoken: String(it?.userSpoken || '').slice(0, 220),
        reactionTimeSec: Number(it?.reactionTimeSec || secondsPerPhrase || 5),
        localScorePercent: Number(it?.localScorePercent || 0)
      }));

      const langLabel = uiLanguage === 'en' ? 'English' : 'Polish';
      const prompt = `You are an expert English speaking & reflex coach evaluating a timed "Fast-Talk Reflex Challenge" (${secondsPerPhrase || 5}s per phrase, CEFR level ${cefrLevel || 'B1'}, mode: ${challengeMode || 'pl_to_en'}).

For each item in the JSON array below, compare "userSpoken" (captured via Speech-to-Text under time pressure) with "targetEnglish" and "polishTranslation".
Important scoring rules:
1. If userSpoken is empty, award score: 0, status: "missed", and give a brief tip in ${langLabel}.
2. In "pl_to_en" (translate from Polish) or "cloze" mode, if the user said a different English phrase that is grammatically natural and conveys the EXACT same meaning as polishTranslation, award score: 85-100 and status: "synonym" or "perfect"!
3. Ignore minor Speech-to-Text punctuation/capitalization differences. If 1 small word or article was missed under time pressure, award score: 65-84 and status: "partial".
4. Return ONLY valid JSON matching this schema:
{
  "overallAiScore": 82,
  "reflexGrade": "A",
  "coachSummary": "2-3 encouraging, concrete sentences in ${langLabel} summarizing reflex speed, accuracy, and what to focus on next.",
  "strengths": ["1 short bullet in ${langLabel}", "2nd short bullet in ${langLabel}"],
  "focusAreas": ["1 short bullet in ${langLabel}", "2nd short bullet in ${langLabel}"],
  "evaluations": [
    {
      "index": 0,
      "score": 95,
      "status": "perfect",
      "feedback": "Short 1-sentence feedback in ${langLabel} (e.g. why it's great, or what synonym was recognized, or what word was missed).",
      "naturalAlternative": "Optional natural alternative or empty string"
    }
  ]
}

Items to evaluate:
${JSON.stringify(compactItems)}`;

      const { response, usedModel } = await generateWithFallback(
        ai,
        primaryModel || DEFAULT_PRIMARY_MODEL,
        fallbackModel || DEFAULT_FALLBACK_MODEL,
        {
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.3,
            maxOutputTokens: 1400
          }
        },
        effectiveApiKey,
        { aiProvider, groqApiKey: effectiveGroqKey, groqModel }
      );

      const parsed = safeParseJson<any>(response.text || '{}', {});
      return res.json({
        overallAiScore:
          typeof parsed.overallAiScore === 'number'
            ? Math.max(0, Math.min(100, Math.round(parsed.overallAiScore)))
            : null,
        reflexGrade: String(parsed.reflexGrade || '').trim() || null,
        coachSummary: String(parsed.coachSummary || '').trim(),
        strengths: Array.isArray(parsed.strengths)
          ? parsed.strengths.map((s: any) => String(s || '').trim()).filter(Boolean)
          : [],
        focusAreas: Array.isArray(parsed.focusAreas)
          ? parsed.focusAreas.map((s: any) => String(s || '').trim()).filter(Boolean)
          : [],
        evaluations: Array.isArray(parsed.evaluations) ? parsed.evaluations : [],
        usedModel
      });
    } catch (error: any) {
      console.error('Fast-Talk AI evaluation error:', error?.message || error);
      return res.status(500).json({
        error: error?.message || 'Nie udało się wygenerować oceny AI dla Fast-Talk.'
      });
    }
  });

  // Quick Win #2: Fast Car Mode Semantic Synonym Check (/api/buddy/car-synonym-check)
  app.post('/api/buddy/car-synonym-check', async (req, res) => {
    try {
      const {
        targetPhrase,
        polishTranslation,
        userSpoken,
        examinerLevel,
        cefrLevel,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body || {};

      const cleanTarget = String(targetPhrase || '').trim().slice(0, 240);
      const cleanPolish = String(polishTranslation || '').trim().slice(0, 240);
      const cleanSpoken = String(userSpoken || '').trim().slice(0, 300);

      if (!cleanTarget || !cleanSpoken) {
        return res.status(400).json({ error: 'targetPhrase and userSpoken are required' });
      }

      const effectiveApiKey = String(apiKey || process.env.GEMINI_API_KEY || '').trim();
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      if (!effectiveApiKey && !effectiveGroqKey) {
        return res.status(400).json({
          error: 'No AI API key configured for synonym verification.'
        });
      }

      const ai = effectiveApiKey ? createGeminiClient(effectiveApiKey) : null;
      const strictness =
        examinerLevel === 'high'
          ? 'HIGH (strict: must be grammatically clean English AND convey the exact same meaning)'
          : examinerLevel === 'low'
          ? 'LOW (lenient: accept natural spoken synonyms/paraphrases with the exact same core meaning even with a tiny missing article or Speech-to-Text slip)'
          : 'MEDIUM (balanced: accept any natural, grammatical English synonym or paraphrase conveying the exact same meaning; reject broken grammar or altered meaning)';

      const prompt = `You are a fast voice-mode English coach judging ONE spoken answer from a Polish driver (CEFR ${cefrLevel || 'B1'}).

Polish prompt given to driver: "${cleanPolish}"
Target card phrase: "${cleanTarget}"
Driver actually said (Speech-to-Text): "${cleanSpoken}"
Examiner strictness: ${strictness}

Task: Determine if the driver's spoken English sentence expresses the EXACT SAME communicative meaning as the Polish prompt / target card phrase using valid alternative words or synonyms (for example: "I'll get back to you" for "I'll call you back later", "Could you give me a hand?" for "Can you help me?", "I'm running late" for "I'll be late", "No worries" for "It's fine").

Strict rejection rules:
- Reject if the meaning is different, opposite, incomplete (missing core intent), or contains untranslated Polish words.
- Ignore missing capitalization or Speech-to-Text punctuation quirks.

Return ONLY valid JSON:
{
  "accepted": true or false,
  "scorePct": 0-100,
  "kind": "synonym" | "exact" | "different_meaning" | "unclear",
  "praiseHintPl": "Short max 10-word Polish note (e.g. 'Poprawny naturalny synonim o tym samym znaczeniu' or why it differed)"
}`;

      const { response, usedModel } = await generateWithFallback(
        ai,
        primaryModel || DEFAULT_PRIMARY_MODEL,
        fallbackModel || DEFAULT_FALLBACK_MODEL,
        {
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.1,
            maxOutputTokens: 220
          }
        },
        effectiveApiKey,
        { aiProvider, groqApiKey: effectiveGroqKey, groqModel }
      );

      const parsed = safeParseJson<any>(response.text || '{}', {});
      const accepted = Boolean(parsed.accepted);
      const rawScore =
        typeof parsed.scorePct === 'number' && Number.isFinite(parsed.scorePct)
          ? Math.round(parsed.scorePct)
          : accepted
          ? 90
          : 40;

      return res.json({
        accepted,
        scorePct: Math.max(0, Math.min(100, rawScore)),
        kind:
          parsed.kind === 'synonym' ||
          parsed.kind === 'exact' ||
          parsed.kind === 'different_meaning' ||
          parsed.kind === 'unclear'
            ? parsed.kind
            : accepted
            ? 'synonym'
            : 'different_meaning',
        praiseHintPl: String(parsed.praiseHintPl || '').trim(),
        usedModel
      });
    } catch (error: any) {
      console.error('Car synonym check error:', error?.message || error);
      return res.status(500).json({
        accepted: false,
        error: error?.message || 'Synonym check failed'
      });
    }
  });

  // Pillar 2 & Pillar 6: AI Memory Hook, Polish Trap & 3 Pattern Variants generator (/api/buddy/phrase-memory-hook)
  app.post('/api/buddy/phrase-memory-hook', async (req, res) => {
    try {
      const {
        phrase,
        translation,
        context,
        cefrLevel,
        apiKey,
        primaryModel,
        fallbackModel,
        aiProvider,
        groqApiKey,
        groqModel
      } = req.body || {};

      const cleanPhrase = String(phrase || '').trim().slice(0, 220);
      if (!cleanPhrase) {
        return res.status(400).json({ error: 'Phrase is required' });
      }

      const effectiveApiKey = String(apiKey || process.env.GEMINI_API_KEY || '').trim();
      const effectiveGroqKey = resolveGroqApiKey(groqApiKey);
      const ai = effectiveApiKey ? createGeminiClient(effectiveApiKey) : null;

      const prompt = `You are a cognitive linguist and English speaking coach for Polish learners (CEFR level ${cefrLevel || 'B1'}).
Target English phrase: "${cleanPhrase}"
Polish translation: "${String(translation || '').slice(0, 220)}"
Context: "${String(context || '').slice(0, 220)}"

Generate a zero-effort memory kit in JSON format containing:
1. "mentalImagePl": A vivid, concrete 1-sentence associative mental image or mnemonic in Polish so the learner remembers "${cleanPhrase}" after reading once.
2. "polishTrapWrong": The most common mistake or literal calque a Polish speaker might accidentally say instead (e.g. wrong preposition, literal translation).
3. "polishTrapExplanationPl": 1 short sentence in Polish explaining why English says it this way vs Polish.
4. "corePatternEn": The reusable structural core of this phrase (e.g. "I'm keen on + [verb-ing / noun]").
5. "variants": Exactly 3 short, natural everyday English sentences sharing the same structural core with different slots, each with its Polish translation and the swapped slot.

Return ONLY valid JSON matching this structure:
{
  "mentalImagePl": "...",
  "polishTrapWrong": "❌ ...",
  "polishTrapExplanationPl": "...",
  "corePatternEn": "...",
  "variants": [
    { "english": "...", "polish": "...", "slotHighlight": "..." },
    { "english": "...", "polish": "...", "slotHighlight": "..." },
    { "english": "...", "polish": "...", "slotHighlight": "..." }
  ]
}`;

      const { response, usedModel } = await generateWithFallback(
        ai,
        primaryModel || DEFAULT_PRIMARY_MODEL,
        fallbackModel || DEFAULT_FALLBACK_MODEL,
        {
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.4,
            maxOutputTokens: 750
          }
        },
        effectiveApiKey,
        { aiProvider, groqApiKey: effectiveGroqKey, groqModel }
      );

      const parsed = safeParseJson<any>(response.text || '{}', {});
      return res.json({
        mentalImagePl: String(parsed.mentalImagePl || '').trim(),
        polishTrapWrong: String(parsed.polishTrapWrong || '').trim(),
        polishTrapExplanationPl: String(parsed.polishTrapExplanationPl || '').trim(),
        corePatternEn: String(parsed.corePatternEn || '').trim(),
        variants: Array.isArray(parsed.variants) ? parsed.variants.slice(0, 3) : [],
        usedModel
      });
    } catch (error: any) {
      console.error('Phrase memory hook AI error:', error?.message || error);
      return res.status(500).json({
        error: error?.message || 'Nie udało się wygenerować kotwicy pamięciowej AI.'
      });
    }
  });

  // Helper to call generateContent with primaryModel, resilient Gemini multi-model fallback chain, and Groq LPU hybrid failover
  async function generateWithFallback(
    ai: GoogleGenAI | null,
    primaryModel: string,
    fallbackModel: string,
    params: { contents: any; config?: any },
    apiKey: string = '',
    groqOptions?: {
      aiProvider?: 'auto' | 'groq' | 'gemini';
      groqApiKey?: string;
      groqModel?: string;
    }
  ) {
    const cleanGroqKey = resolveGroqApiKey(groqOptions?.groqApiKey);
    const provider = groqOptions?.aiProvider || 'auto';
    const preferGroqFirst = (provider === 'groq' || provider === 'auto') && Boolean(cleanGroqKey);
    const jsonMode = params.config?.responseMimeType === 'application/json';
    const promptText = typeof params.contents === 'string' ? params.contents : JSON.stringify(params.contents);

    let lastErr: any = null;

    if (preferGroqFirst) {
      try {
        const groqRes = await generateGroqChatCompletion({
          apiKey: cleanGroqKey,
          primaryModel: groqOptions?.groqModel,
          messages: [{ role: 'user', content: promptText }],
          temperature: params.config?.temperature ?? 0.4,
          maxTokens: params.config?.maxOutputTokens ?? 600,
          jsonMode
        });
        return {
          response: { text: groqRes.text },
          usedModel: groqRes.usedModel
        };
      } catch (groqErr: any) {
        lastErr = groqErr;
      }
    }

    if (ai && apiKey) {
      const chain = selectAvailableModels(apiKey, [
        normalizeGeminiModel(primaryModel, DEFAULT_PRIMARY_MODEL),
        normalizeGeminiModel(fallbackModel, DEFAULT_FALLBACK_MODEL),
        'gemini-3.1-flash-lite',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-4-hydrogen'
      ]);

      for (const modelName of chain) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: params.contents,
            config: sanitizeModelConfig(modelName, params.config)
          });
          return { response, usedModel: modelName };
        } catch (err: any) {
          lastErr = err;
          markModelCooldown(apiKey, modelName, err);
          const msg = String(err?.message || '');
          console.log(`[generateWithFallback] ${modelName} unavailable, trying next fallback.`);
          if (
            msg.includes('API_KEY_INVALID') ||
            msg.includes('API key not valid') ||
            msg.includes('PERMISSION_DENIED') ||
            err?.status === 401 ||
            err?.status === 403
          ) {
            break;
          }
        }
      }
    }

    if (!preferGroqFirst && cleanGroqKey) {
      try {
        const groqRes = await generateGroqChatCompletion({
          apiKey: cleanGroqKey,
          primaryModel: groqOptions?.groqModel,
          messages: [{ role: 'user', content: promptText }],
          temperature: params.config?.temperature ?? 0.4,
          maxTokens: params.config?.maxOutputTokens ?? 600,
          jsonMode
        });
        return {
          response: { text: groqRes.text },
          usedModel: groqRes.usedModel
        };
      } catch (groqErr: any) {
        lastErr = groqErr;
      }
    }

    throw lastErr || new Error('Wszystkie modele AI (Gemini / Groq) zawiodły.');
  }

  // API endpoint for verifying API key (uses models.list() first so it doesn't fail on model-specific quota or token limits)
  app.post('/api/verify-key', async (req, res) => {
    try {
      const { apiKey, primaryModel } = req.body;
      const cleanedKey = typeof apiKey === 'string' ? apiKey.trim().replace(/^["']|["']$/g, '') : '';
      if (!cleanedKey) {
        return res.status(400).json({ success: false, error: 'Klucz API jest wymagany.' });
      }

      const ai = createGeminiClient(cleanedKey);

      // 1. Primary verification via ai.models.list() — validates key immediately without burning quota or failing on a specific model name
      try {
        const pager = await ai.models.list();
        const discovered: string[] = [];
        for await (const model of pager) {
          const rawName = (model.name || '').replace(/^models\//, '');
          if (isSupportedChatModel(rawName)) {
            discovered.push(rawName);
          }
        }
        const merged = Array.from(new Set([...DEFAULT_GEMINI_MODELS, ...discovered]));
        return res.json({ success: true, models: merged });
      } catch (listErr: any) {
        const listMsg = String(listErr?.message || '');
        const isInvalidKey =
          listMsg.includes('API_KEY_INVALID') ||
          listMsg.includes('API key not valid') ||
          listMsg.includes('INVALID_ARGUMENT');

        if (isInvalidKey) {
          return res.status(400).json({
            success: false,
            error: 'Klucz API jest nieprawidłowy (API_KEY_INVALID). Sprawdź, czy został skopiowany w całości z Google AI Studio.'
          });
        }

        // 2. Fallback: some restricted keys cannot list models, so try a tiny generateContent call
        const candidateModels = selectAvailableModels(cleanedKey, [
          normalizeGeminiModel(primaryModel, DEFAULT_PRIMARY_MODEL),
          'gemini-3.1-flash-lite',
          'gemini-3.8-flash',
          'gemini-4-hydrogen'
        ]);
        let lastErr: any = listErr;

        for (const modelName of candidateModels) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: 'Reply with OK'
            });
            if (response) {
              return res.json({ success: true, usedModel: modelName, models: DEFAULT_GEMINI_MODELS });
            }
          } catch (genErr: any) {
            lastErr = genErr;
            markModelCooldown(cleanedKey, modelName, genErr);
            const msg = String(genErr?.message || '');
            // 429 RESOURCE_EXHAUSTED means the API key IS valid, just temporarily rate-limited
            if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
              return res.json({
                success: true,
                models: DEFAULT_GEMINI_MODELS,
                warning: 'Klucz API jest poprawny, ale chwilowo przekroczono limit zapytań (429).'
              });
            }
            if (msg.includes('API_KEY_INVALID') || msg.includes('API key not valid')) {
              return res.status(400).json({
                success: false,
                error: 'Klucz API jest nieprawidłowy (API_KEY_INVALID).'
              });
            }
          }
        }

        return res.status(400).json({
          success: false,
          error: lastErr?.message || 'Nie udało się zweryfikować klucza API.'
        });
      }
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: error.message || 'Nieprawidłowy klucz API.'
      });
    }
  });

  // API endpoint for listing available Gemini models dynamically
  app.post('/api/models', async (req, res) => {
    try {
      const { apiKey } = req.body;
      const effectiveApiKey = apiKey || process.env.GEMINI_API_KEY;
      if (!effectiveApiKey) {
        return res.json({ models: DEFAULT_GEMINI_MODELS });
      }

      const ai = createGeminiClient(effectiveApiKey);
      const pager = await ai.models.list();
      const discovered: string[] = [];

      for await (const model of pager) {
        const rawName = (model.name || '').replace(/^models\//, '');
        if (isSupportedChatModel(rawName)) {
          discovered.push(rawName);
        }
      }

      const merged = Array.from(new Set([...DEFAULT_GEMINI_MODELS, ...discovered]));
      res.json({ models: merged });
    } catch (error: any) {
      console.warn('Could not list models from API, returning defaults:', error.message);
      res.json({ models: DEFAULT_GEMINI_MODELS });
    }
  });

  // API endpoint for verifying Groq API key (gsk_...)
  app.post('/api/verify-groq-key', async (req, res) => {
    try {
      const { groqApiKey, groqModel } = req.body || {};
      const result = await verifyGroqApiKey(groqApiKey, groqModel);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.json(result);
    } catch (error: any) {
      return res.status(400).json({
        success: false,
        models: DEFAULT_GROQ_MODELS,
        error: error?.message || 'Nieprawidłowy klucz Groq API.'
      });
    }
  });

  // API endpoint for listing available Groq chat models dynamically
  app.post('/api/groq/models', async (req, res) => {
    try {
      const { groqApiKey } = req.body || {};
      const models = await fetchGroqChatModels(groqApiKey);
      return res.json({ models });
    } catch {
      return res.json({ models: DEFAULT_GROQ_MODELS });
    }
  });

  app.get('/api/groq/models', async (_req, res) => {
    try {
      const models = await fetchGroqChatModels('');
      return res.json({ models });
    } catch {
      return res.json({ models: DEFAULT_GROQ_MODELS });
    }
  });

  // Direct signed Android APK binary download (Android 8.0-15)
  const serveAndroidApk = (_req: express.Request, res: express.Response) => {
    const candidates = [
      path.resolve(__dirname, 'public', 'FluentBuddy-Android.apk'),
      path.resolve(__dirname, 'android-apk', 'FluentBuddy-Android.apk'),
      path.resolve(__dirname, 'dist', 'FluentBuddy-Android.apk'),
      path.resolve(__dirname, 'public', 'FluentBuddy-Samsung-S22.apk'),
      path.resolve(__dirname, 'android-apk', 'FluentBuddy-Samsung-S22.apk'),
      path.resolve(__dirname, 'dist', 'FluentBuddy-Samsung-S22.apk')
    ];
    const apkPath = candidates.find(p => fs.existsSync(p));
    if (!apkPath) {
      return res.status(404).json({ error: 'Plik FluentBuddy-Android.apk nie został jeszcze zbudowany.' });
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="FluentBuddy-Android.apk"');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(apkPath);
  };

  app.get('/api/download/android-apk', serveAndroidApk);
  app.get('/FluentBuddy-Android.apk', serveAndroidApk);
  app.get('/FluentBuddy-Samsung-S22.apk', serveAndroidApk);

  // CORS middleware: strict allowlist for /api/app-update/* (never wildcard '*');
  // read-only /api/ota/* also allows https://fluentbuddy.local and same-host / *.run.app origins.
  app.use(['/api/ota', '/api/app-update'], (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (origin && isAllowedOtaOrigin(origin, req.headers.host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else if (origin && req.baseUrl === '/api/app-update') {
      return res.status(403).json({ error: 'Niedozwolone źródło żądania (CORS).' });
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Serve compiled dist/assets directly so /assets/*.js and /assets/*.css never fall through to Vite SPA index.html
  app.use('/assets', express.static(path.resolve(__dirname, 'dist', 'assets'), { fallthrough: true }));

  // 1. OTA Manifest endpoint (/api/ota/manifest and /ota-manifest.json)
  app.get(['/api/ota/manifest', '/ota-manifest.json'], async (_req, res) => {
    try {
      const manifest = await generateOtaManifest(__dirname);
      res.setHeader('Cache-Control', 'no-cache');
      return res.json(manifest);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Nie udało się wygenerować manifestu OTA.' });
    }
  });

  // 2. OTA Single File Download endpoint (/api/ota/file?path=...) for compiled Android APK differential update
  app.get('/api/ota/file', (req, res) => {
    const rawRel = String(req.query.path || '').trim().replace(/^\/+/, '');
    if (!rawRel || rawRel.includes('..') || rawRel.includes('\0')) {
      return res.status(400).json({ error: 'Invalid file path' });
    }
    const distDir = path.resolve(__dirname, 'dist');
    const pubDir = path.resolve(__dirname, 'public');
    const distFile = resolveConfinedPath(distDir, rawRel);
    const pubFile = resolveConfinedPath(pubDir, rawRel);
    if (!distFile || !pubFile) {
      return res.status(400).json({ error: 'Invalid file path' });
    }
    let target = fs.existsSync(distFile) ? distFile : fs.existsSync(pubFile) ? pubFile : null;

    // If an older chunk hash was requested (e.g. assets/AnalyticsView-OLDHASH.js), resolve the current matching chunk in dist/assets/
    if (!target && rawRel.startsWith('assets/')) {
      const baseName = path.basename(rawRel);
      const match = baseName.match(/^([A-Za-z0-9_]+)-[A-Za-z0-9_-]+\.(js|css)$/);
      const assetsDir = path.resolve(distDir, 'assets');
      if (match && fs.existsSync(assetsDir)) {
        const [, chunkPrefix, ext] = match;
        const candidate = fs
          .readdirSync(assetsDir)
          .find(f => f.startsWith(`${chunkPrefix}-`) && f.endsWith(`.${ext}`));
        if (candidate) {
          target = resolveConfinedPath(assetsDir, candidate);
        }
      }
    }

    if (!target) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(target);
  });

  // 3. App Update & GitHub Status endpoint (/api/app-update/status)
  app.get('/api/app-update/status', async (_req, res) => {
    try {
      const gitStatus = await getGitStatusSummary(__dirname);
      const manifest = await generateOtaManifest(__dirname);
      const apkAndroidFile = path.resolve(__dirname, 'public', 'FluentBuddy-Android.apk');
      const apkLegacyFile = path.resolve(__dirname, 'public', 'FluentBuddy-Samsung-S22.apk');
      const apkFile = fs.existsSync(apkAndroidFile) ? apkAndroidFile : apkLegacyFile;
      const apkStats = fs.existsSync(apkFile) ? fs.statSync(apkFile) : null;
      return res.json({
        version: manifest.version,
        buildNumber: manifest.buildNumber,
        buildLabel: manifest.buildLabel,
        git: gitStatus,
        trackedFilesCount: manifest.files.length,
        builtAt: manifest.builtAt,
        backups: listReleaseBackups(__dirname),
        apk: apkStats
          ? {
              exists: true,
              sizeBytes: apkStats.size,
              updatedAt: apkStats.mtime.toISOString()
            }
          : { exists: false, sizeBytes: 0, updatedAt: '' }
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Błąd odczytu statusu aktualizacji.' });
    }
  });

  // 3a. OTA Admin Auth endpoints (scrypt hashed passcode + in-memory Bearer token)
  app.get('/api/app-update/auth/status', (_req, res) => {
    return res.json(getOtaAuthStatus(__dirname));
  });

  app.post('/api/app-update/auth/setup', (req, res) => {
    const { passcode } = req.body || {};
    const result = setupInitialOtaPasscode(__dirname, passcode);
    if (!result.ok) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({ success: true, token: result.token });
  });

  app.post('/api/app-update/auth/login', (req, res) => {
    const { passcode } = req.body || {};
    const result = verifyOtaPasscode(__dirname, passcode);
    if (!result.ok) {
      return res.status(401).json({ success: false, error: result.error });
    }
    return res.json({ success: true, token: result.token });
  });

  app.post('/api/app-update/auth/logout', (req, res) => {
    revokeOtaSessionToken(extractBearerToken(req));
    return res.json({ success: true });
  });

  // 3b. Create Pre-GitHub Release Backup endpoint (/api/app-update/backup-before-push)
  app.post('/api/app-update/backup-before-push', requireOtaAdmin, async (req, res) => {
    try {
      const { previousVersionHint, remoteManifestJson } = req.body || {};
      const backup = await createPreGitHubReleaseBackup(__dirname, {
        previousVersionHint,
        remoteManifestJson
      });
      return res.json({
        success: true,
        backup,
        backups: listReleaseBackups(__dirname)
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Błąd tworzenia kopii zapasowej poprzedniego wydania.'
      });
    }
  });

  // 3c. Download Pre-GitHub Release Backup archive (/api/app-update/backup-download?file=...)
  app.get('/api/app-update/backup-download', requireOtaAdmin, (req, res) => {
    const fileName = path.basename(String(req.query.file || '').trim());
    if (!fileName || !fileName.endsWith('.tar.gz') || fileName.includes('..')) {
      return res.status(400).json({ error: 'Nieprawidłowa nazwa pliku kopii zapasowej.' });
    }
    const backupsDir = path.resolve(__dirname, 'backups', 'releases');
    const fullPath = resolveConfinedPath(backupsDir, fileName);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Plik kopii zapasowej nie istnieje.' });
    }
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.sendFile(fullPath);
  });

  // 4. Push Latest Files & Release to GitHub (/api/app-update/push-github)
  app.post('/api/app-update/push-github', requireOtaAdmin, async (req, res) => {
    try {
      const { repoUrl, branch, token, commitMessage, previousVersionHint } = req.body || {};
      const result = await performGitCommitAndPush(__dirname, {
        repoUrl,
        branch,
        token,
        commitMessage,
        previousVersionHint
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Błąd wysyłania aktualizacji na GitHub.'
      });
    }
  });

  // 5. Pull Updates from GitHub / Server, Replace Changed Files & Trigger App Restart (/api/app-update/run)
  app.post('/api/app-update/run', requireOtaAdmin, async (req, res) => {
    try {
      const { repoUrl, branch, token, clientFiles } = req.body || {};
      const result = await pullUpdatesFromGitHubAndCompare(__dirname, {
        repoUrl,
        branch,
        token,
        clientFiles
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Błąd pobierania aktualizacji.'
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Serve a zero-WebSocket /@vite/client shim so CSS injection and import.meta.hot work
    // cleanly without attempting to connect to a blocked HMR WebSocket port (24678).
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {}
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || !queryToInject) return url;
  return url.includes('?') ? url + '&' + queryToInject : url + '?' + queryToInject;
}
export class ErrorOverlay {}
`);
    });

    app.use(vite.middlewares);
  }

  httpServer.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Fluent Buddy server running on http://localhost:${PORT}`);
  });
}

startServer();
