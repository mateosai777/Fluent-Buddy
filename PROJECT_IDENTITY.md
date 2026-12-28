# PROJECT_IDENTITY.md — Pełna Specyfikacja Techniczna, Katalog Funkcji i Plan Aplikacji Fluent Buddy

> **Nazwa aplikacji:** Fluent Buddy – AI English Speaking Coach  
> **Identyfikator Apletu (Applet ID):** `a29ff582-22cd-4735-bce4-1c4fa047887d`  
> **Wersja specyfikacji:** `v3.31.0` (Build `4300`, `APP_BUILD_LABEL = '271226-2320'`)  
> **Ostatnia aktualizacja:** `2026-12-27`  
> **Zasada nadrzędna wydań:** Każda zmiana w aplikacji **musi zwiększać numer wersji** (`/src/version.ts` + `RELEASE_HISTORY` + manifesty) oraz **wysyłać najnowszą wersję ze zmianami na GitHub (`mateosai777/Fluent-Buddy`, gałąź `main`)**.  
> **Punkty przywracania (Archiwa wydań `.tar.gz`):** `/backups/releases/fluent_buddy_v<VERSION>_build<NUMBER>_<TIMESTAMP>.tar.gz` oraz archiwum bazowe `/backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz` ([`/BACKUP_2026-12-02_01-38.md`](./BACKUP_2026-12-02_01-38.md))  
> **Powiązane dokumenty identyfikacyjne:**  
> - [`/CLAUDE.md`](./CLAUDE.md) — Instrukcje systemowe, inwarianty architektoniczne i protokół odtworzenia aplikacji 1:1 dla AI  
> - [`/TODO.md`](./TODO.md) — Chronologiczny dziennik budowy aplikacji (Etapy 1–31) + Instrukcja Odtworzenia Krok po Kroku  
> - [`/README.md`](./README.md) — Przewodnik konfiguracji użytkownika, 6 Filarów Szybkiej Nauki, Trybu Samochodowego i personalizacji promptów  
> - [`/INSTALACJA_ANDROID_S22.md`](./INSTALACJA_ANDROID_S22.md) — Instrukcja instalacji `FluentBuddy-Android.apk` na Samsung Galaxy S22 oraz aktywacji w Android Auto (Audi A4 B9.5 2023 MIB3)  
> - [`/install.md`](./install.md) — Instrukcja instalacji PWA (Desktop, Android APK, iOS)

---

## Spis Treści

1. [Metryczka i Tożsamość Aplikacji (App Identity Card)](#1-metryczka-i-tożsamość-aplikacji-app-identity-card)
2. [Kompletne Drzewo Plików Projektu (Complete Directory Tree)](#2-kompletne-drzewo-plików-projektu-complete-directory-tree)
3. [Katalog Kontraktów API Backendu (Endpointy REST / SSE + Auth OTA)](#3-katalog-kontraktów-api-backendu-15-endpointów-rest--sse)
4. [Szczegółowy Opis Wszystkich Plików i Funkcji (Backend & Frontend)](#4-szczegółowy-opis-wszystkich-plików-i-funkcji-backend--frontend)
5. [Schemat Przechowywania Danych (`localStorage`, `sessionStorage`, Backup JSON v3)](#5-schemat-przechowywania-danych-localstorage-sessionstorage-backup-json-v3)
6. [Specyfikacja Kluczowych Algorytmów (Audio VAD, Jednolity Silnik `answerScore.ts`, SRS + A0, Shadowing WPM, `hadSpeech`, IELTS Band & Radar CEFR)](#6-specyfikacja-kluczowych-algorytmów-audio-vad-srs-ocena-wymowy-f1lcs-shadowing-wpm-ielts-band--radar-cefr)
7. [Plan Aplikacji i Mapa Rozwoju Kolejnych Funkcji (Application Blueprint & Roadmap)](#7-plan-aplikacji-i-mapa-rozwoju-kolejnych-funkcji-application-blueprint--roadmap)

---

## 1. Metryczka i Tożsamość Aplikacji (App Identity Card)

| Parametr | Wartość / Specyfikacja |
| :--- | :--- |
| **Nazwa produktu** | **Fluent Buddy – AI English Speaking Coach** |
| **Główny cel biznesowy** | Nauka płynnego, naturalnego mówienia po angielsku (poziomy CEFR `A1`–`C2` + oddzielny poziom `A0`) bez tłumaczenia w głowie, z możliwością wtrącania polskich słów podczas rozmowy (*Gentle Word Recovery PL→EN* + mikro-drille *Say It Right*), treningiem *Shadowing WPM*, inteligentnymi powtórkami SRS (baza **1 295 zwrotów**), Trybem Samochodowym z Android Auto, Symulatorem Egzaminu Ustnego na Czas (IELTS / FCE / Job Interview STAR), 40 scenariuszami ról oraz raportem egzaminacyjnym z Radarem Bogactwa Słownictwa CEFR. |
| **Architektura uruchomieniowa** | Full-Stack Single-Port Node.js (`server.ts` na porcie `3000`): Express 4 obsługuje trasy `/api/*`, a w trybie deweloperskim montuje `vite.middlewares` (w produkcji serwuje katalog `dist/`). |
| **Frontend Stack** | React `19.0.0`, TypeScript `5.8`, Vite `6.2`, Tailwind CSS `4.1` (`@tailwindcss/vite`), `lucide-react` (ikony), `vite-plugin-pwa` (Progressive Web App). |
| **Backend & Dual-AI Stack** | Node.js + Express + `tsx` + Hybryda **Groq LPU Cloud (`api.groq.com/openai/v1`)** ↔ **Google Gemini (`@google/genai ^1.29.0`)** z automatycznym dwukierunkowym failoverem (`aiProvider: 'auto' | 'groq' | 'gemini'`). |
| **Modele Groq LPU („Voice Turbo”)** | • **STT Audio (EN+PL):** `whisper-large-v3-turbo` (~150 ms, multipart WAV, z filtrem `no_speech_prob` i halucynacji napisów)<br>• **Konwersacja SSE / Analiza:** `llama-3.3-70b-versatile` (domyślny, ~600+ tok/s), `llama-3.1-8b-instant` (ultraszybki czat i detektor słów PL→EN ~120 ms), `deepseek-r1-distill-llama-70b`, `qwen-qwq-32b`, `gemma2-9b-it`. |
| **Domyślne modele Gemini** | Podstawowy (`DEFAULT_PRIMARY_MODEL`): **`gemini-3.5-flash-lite`**<br>Zapasowy (`DEFAULT_FALLBACK_MODEL`): **`gemini-3.1-flash-lite`**<br>Pełna pula zdrowych modeli (automatycznie rankowana wg opóźnień przez `model-benchmark.ts` w trybie `Auto Hybrid`): `['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-pro-preview', 'gemini-4-hydrogen']`. |
| **Wycofane modele (zablokowane)** | `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro`, `gemini-2.0-*`, `gemini-1.5-*`, `gemini-3.5-transcribe` — automatycznie mapowane przez `normalizeGeminiModel()` w `server/buddy/model-quota.ts`. |
| **Języki interfejsu (i18n)** | Polski (`pl` – domyślny) oraz Angielski (`en`), przełączane w locie bez przeładowania strony (`LanguageContext.tsx`). |
| **Uprawnienia przeglądarki** | `microphone` (`metadata.json` -> `requestFramePermissions: ["microphone"]`). |

---

## 2. Kompletne Drzewo Plików Projektu (Complete Directory Tree)

Poniżej znajduje się pełna struktura katalogów i wszystkich 54 plików składających się na aplikację:

```text
/ (Workspace Root)
├── CLAUDE.md                                  # Instrukcje architektoniczne i reguły kontynuacji dla Claude AI / Asystentów AI
├── PROJECT_IDENTITY.md                        # Niniejszy dokument: pełna specyfikacja techniczna, API, funkcje i algorytmy
├── README.md                                  # Dokumentacja użytkownika: konfiguracja Groq/Gemini, ustawienia, personalizacja promptów
├── TODO.md                                    # Pełny dziennik zmian (Etapy 1–30) z datami i godzinami
├── install.md                                 # Instrukcja instalacji PWA na komputerze, Androidzie (.apk) i iOS
├── metadata.json                              # Konfiguracja apletu AI Studio (nazwa, opis, uprawnienia mikrofonu)
├── package.json                               # Definicja zależności i skryptów (dev, build, start, lint)
├── tsconfig.json                              # Konfiguracja TypeScript (ES2022, bundler, react-jsx)
├── vite.config.ts                             # Konfiguracja Vite 6 + Tailwind CSS 4 + VitePWA (manifest + Workbox)
├── index.html                                 # Szablon HTML (tytuł, meta OG, czcionki Google Fonts: Inter & JetBrains Mono)
├── .env.example                               # Wzór zmiennych środowiskowych (GEMINI_API_KEY, APP_URL)
├── .gitignore                                 # Ignorowane pliki Git
├── server.ts                                  # Główny serwer Express (port 3000, rate-limiter, 12 endpointów /api/*, Vite middleware)
│
├── public/                                    # Zasoby statyczne PWA
│   └── icon.svg                               # Ikona wektorowa aplikacji (używana przez manifest PWA)
│
├── server/                                    # Warstwa serwerowa silnika AI Buddy (Groq LPU + Google Gemini)
│   ├── prompts/
│   │   ├── buddy.system.txt                   # Główny prompt systemowy rozmowy ("FRIEND FIRST. LANGUAGE COMPANION SECOND")
│   │   └── buddy.analyst.txt                  # Prompt systemowy analityka po sesji (zwracający ustrukturyzowany JSON)
│   │
│   └── buddy/
│       ├── model-quota.ts                     # Centralny moduł modeli Gemini, rejestr limitów 429/404, normalizacja modeli, helpery
│       ├── groq.service.ts                    # Klient Groq LPU (whisper-large-v3-turbo STT, Llama 3.3 70B SSE/JSON, weryfikacja gsk_...)
│       ├── buddy.types.ts                     # Interfejsy TypeScript backendu (BuddySettings, AIProvider, ExamSimulationConfig, itd.)
│       ├── buddy.settings.ts                  # Walidator i domyślne wartości ustawień BuddySettings na serwerze
│       ├── buddy.prompt.ts                    # Dwuwarstwowy builder promptu + formatCompactMemory() + kontekst scenariusza/egzaminu
│       ├── buddy.word-recovery.ts             # Silnik Gentle Word Recovery (230+ słów + 650 zwrotów + detektor AI Groq 8B / Gemini)
│       ├── buddy.service.ts                   # Hybrydowy silnik czatu na żywo (Groq LPU <-> Gemini SSE streaming + scalanie historii)
│       └── buddy.analyst.ts                   # Asynchroniczny analityk rozmowy po sesji (Groq LPU <-> Gemini fallback)
│
└── src/                                       # Warstwa kliencka (React 19 + TypeScript)
    ├── main.tsx                               # Punkt montowania React (<StrictMode><App /></StrictMode>)
    ├── index.css                              # Arkusz stylów Tailwind CSS 4 (@import "tailwindcss"; + custom utilities)
    ├── types.ts                               # Główne typy aplikacji (UserPreferences z aiProvider/groqApiKey/groqModel, PhraseItem, itd.)
    ├── App.tsx                                # Korzeń aplikacji: stan globalny, synchronizacja ustawień/SRS, symulator egzaminu, Backup JSON v3
    │
    ├── types/
    │   └── buddy.ts                           # Typy i stałe domyślne Buddy'ego na frontendzie (ExamSimulationConfig, ActiveScenarioContext)
    │
    ├── i18n/
    │   ├── translations.ts                    # Słownik wszystkich tekstów UI w języku polskim (pl) i angielskim (en)
    │   └── LanguageContext.tsx                # Kontekst Reacta udostępniający funkcję t(key, params), lang oraz setLang
    │
    ├── hooks/
    │   ├── useBuddySettings.ts                # Hook Reacta synchronizujący BuddySettings z localStorage (fluent-buddy-settings-v1)
    │   └── useBuddyMemory.ts                  # Hook Reacta zarządzający pamięcią długoterminową (fluent-buddy-memory-v1)
    │
    ├── utils/
    │   └── storage.ts                         # Stałe domyślne (aiProvider: 'auto', groqModel: 'llama-3.3-70b-versatile'), 40 scenariuszy, SRS
    │
    ├── data/                                  # Wbudowana baza 1 295 zwrotów (16 plików tematycznych/poziomowych + indeks z 194 korektami CEFR)
    │   ├── index.ts                           # Eksport ALL_PHRASES (1 295 zwrotów), CEFR_RECALIBRATED_LEVEL_OVERRIDES (194), isSingleWordEntry(), getPhraseLevel()
    │   ├── phrasesA1.ts                       # 50 podstawowych zwrotów poziomu A1 (id: a1_1 .. a1_50)
    │   ├── phrasesA1Pack2.ts                  # +100 codziennych zwrotów A1 (Pack 2)
    │   ├── phrasesA1Confidence.ts             # +35 zwrotów pewności siebie i pytań A1 (v3.31.0)
    │   ├── phrasesA2.ts                       # 50 zwrotów poziomu A2 (id: a2_1 .. a2_50)
    │   ├── phrasesA2Pack2.ts                  # +100 codziennych zwrotów A2 (Pack 2; poprawione a2_p2_34)
    │   ├── phrasesA2Confidence.ts             # +35 zwrotów pewności siebie i pytań A2 (v3.31.0)
    │   ├── phrasesB1.ts                       # 50 zwrotów poziomu B1 (id: b1_1 .. b1_50)
    │   ├── phrasesB1Pack2.ts                  # +100 codziennych zwrotów B1 (Pack 2)
    │   ├── phrasesB1Confidence.ts             # +35 zwrotów pewności siebie i pytań B1 (v3.31.0)
    │   ├── phrasesB2.ts                       # 50 zwrotów poziomu B2 (id: b2_1 .. b2_50)
    │   ├── pack2Everyday.ts                   # Zwroty kategorii Everyday (A1–C1)
    │   ├── pack2Business.ts                   # Zwroty kategorii Business (A1–C2)
    │   ├── pack2Travel.ts                     # Zwroty kategorii Travel (A1–C1)
    │   ├── pack2Social.ts                     # Zwroty kategorii Social (A1–C1)
    │   ├── pack2Work.ts                       # Zwroty kategorii Work (A1–C2)
    │   └── pack2Personal.ts                   # Zwroty kategorii Personal (A1–C1)
    │
    ├── services/
    │   ├── voiceCapture.ts                    # Nagrywanie Web Audio API (16 kHz mono WAV, kalibracja szumu, VAD, SNR confidence)
    │   ├── buddyApi.ts                        # Klient HTTP i SSE do komunikacji z /api/buddy/* (automatyczna propagacja kluczy Groq + Gemini)
    │   ├── buddyStorage.ts                    # Odczyt, walidacja i zapis fluent-buddy-settings-v1 oraz fluent-buddy-memory-v1
    │   ├── aiService.ts                       # TTS (speakText, createStreamingSpeaker), verifyGeminiApiKey, verifyGroqKeyServer, fetchAvailableGroqModels
    │   ├── voiceCatalog.ts                    # 10 kuratorowanych profili lektorów (VOICE_PRESETS) + klasyfikacja głosów urządzenia
    │   ├── teachers.ts                        # Prompty 6 osobowości (PERSONALITY_PROMPTS), CORRECTION_INSTRUCTIONS, EXAMINER_MODIFIERS
    │   └── analysis.ts                        # Silnik oceniania sesji (EXAMINER_SCORING_CONFIG, WPM, analyzeLexicalAndExamProfile: Radar CEFR + IELTS Band)
    │
    ├── components/
    │   ├── Header.tsx                         # Górny pasek aplikacji (logo, selektor CEFR, przełącznik PL/EN, Dark Mode, Ustawienia)
    │   ├── BottomNav.tsx                      # Dolny pasek nawigacji (Start, AI Buddy, Trening, Scenariusze, Zwroty z badge SRS, Raporty)
    │   ├── AiAvatar.tsx                       # Kompaktowy pasek awatara AI Buddy z wizualizacją stanu (mówi / słucha / myśli)
    │   ├── BuddySettings.tsx                  # Komponent konfiguracji Buddy Settings + edytor zainteresowań + Eksport/Import JSON
    │   ├── StrictnessThresholdsEditor.tsx     # Edytor progów % dla 3 kolorów oceny wymowy (Czerwony / Żółty / Zielony) i minimalnego STT
    │   ├── ReportView.tsx                     # Raport sesji (Examiner Score, Arkusz 4 kryteriów IELTS Band 4.0-9.0, Radar Słownictwa CEFR, zamienniki A1->B2)
    │   └── TranscriptView.tsx                 # Widok transkryptu rozmowy z podświetlaniem błędów inline i filtrami kategorii
    │
    └── views/
        ├── CarDriverView.tsx                  # Tryb Samochodowy (HUD, OLED 0 nitów, Trener 3x/0.80x + synonimy AI + Kotwice PL po 2. błędzie, Radio w trasie bez SRS, Android Auto Audi MIB3, Info o trybach)
        ├── DashboardView.tsx                  # Widok Start (kafelek „Tryb samochodowy”, dzienny cel minut, streak, skrót do AI Buddy, Zwrot Dnia, licznik SRS)
        ├── AiBuddyView.tsx                    # Widok rozmowy z AI Buddy (Groq/Gemini SSE, Dual-Track poprawki na żywo, Hands-Free WAV+VAD, Timer Egzaminu, Mikro-Drill „🎙️ Powtórz”)
        ├── DailyPracticeView.tsx              # Widok 5-krokowego treningu dziennego + Power Drill z osobistych błędów i słów PL→EN
        ├── PhrasebookView.tsx                 # Widok Moje Zwroty (890 zwrotów, SRS, licznik „Osłuchano w Radiu: X×”, tryb „🎧 Shadowing” WPM, test wymowy, CSV)
        ├── ScenariosView.tsx                  # Symulator Egzaminu Ustnego na Czas (IELTS / FCE / Job Interview STAR) + 40 scenariuszy (A1–B2)
        ├── CustomTopicsView.tsx               # Widok generatora własnych tematów AI (/api/topics/generate z obsługą Groq/Gemini)
        ├── AnalyticsView.tsx                  # Widok historii raportów sesji z wykresem trendów SVG (Wynik / WPM / Błędy)
        └── SettingsView.tsx                   # Widok Ustawień (1. Podstawowe / 2. Zaawansowane, Karta Groq LPU, Klucz Gemini, OTA 1-Klik, PAT [✓] repo, głosy TTS, suwak ciszy)
```

---

## 3. Katalog Kontraktów API Backendu (15 Endpointów REST / SSE)

Wszystkie trasy API znajdują się w `server.ts`, są chronione limiterem `apiRateLimiter` (60 żądań / 60 sekund na IP) oraz przyjmują ładunek JSON do `512kb` (dla nagrań audio WAV Base64).

### 3.1. `POST /api/buddy/chat/stream` (Główny endpoint rozmowy — Server-Sent Events, Hybryda Groq LPU ↔ Gemini)
- **Plik wykonawczy:** `server/buddy/buddy.service.ts` -> `streamBuddyReply()`
- **Wejście (`BuddyChatRequest`):**
  ```json
  {
    "message": "Yesterday I went to sklep and bought a new samochód.",
    "history": [{ "role": "user" | "model", "content": "..." }],
    "settings": { "cefrLevel": "A2", "correctionMode": "soft", "personality": "friendly", "wordRecoveryEnabled": true, "memoryEnabled": true, "analysisEnabled": true, "englishVariant": "American", "useCustomPrompt": false, "customPrompt": "" },
    "memory": { "interests": [], "recurringMistakes": [], "wordReplacements": [], "sessionSummaries": [], "lastUpdated": "..." },
    "scenarioContext": { "id": "...", "title": "...", "goal": "...", "keyPhrases": [], "mode": "scenario" | "custom_topic" | "mistake_drill" | "exam_simulation", "examConfig": { "examType": "ielts_part2_3", "durationSeconds": 180, "cueCardTitle": "...", "cueCardBullets": ["..."] } },
    "apiKey": "opcjonalny-klucz-gemini",
    "primaryModel": "gemini-3.1-flash-lite",
    "fallbackModel": "gemini-3.8-flash",
    "aiProvider": "auto",
    "groqApiKey": "gsk_...",
    "groqModel": "llama-3.3-70b-versatile"
  }
  ```
- **Strumień wyjściowy SSE (`text/event-stream`):**
  - Token tekstu: `data: {"type":"chunk","text":"Oh, nice! Did you say "}\n\n`
  - Koniec strumienia + odzyskane słowa PL→EN: `data: {"type":"done","reply":"pełna odpowiedź","recoveredWordPairs":[{"polishWord":"sklep","englishWord":"shop / store","contextSentence":"..."}]}\n\n`
  - Błąd: `data: {"type":"error","error":"komunikat"}\n\n`
- **Działanie hybrydowe:** Jeśli `aiProvider` to `'auto'` lub `'groq'` i podano klucz `groqApiKey` (`gsk_...`), strumieniowanie wykonuje się przez Groq LPU (`streamGroqChatCompletion` w ~250 ms do pierwszego tokenu). W razie błędu Groq automatycznie przełącza na łańcuch Google Gemini (`buildHealthyModelChain`). Jeśli wybrano Gemini i wystąpi błąd `429 RESOURCE_EXHAUSTED`, zapytanie jest automatycznie przejmowane przez Groq LPU.

### 3.2. `POST /api/buddy/chat` (Synchroniczny fallback rozmowy JSON, Hybryda Groq LPU ↔ Gemini)
- **Plik wykonawczy:** `server/buddy/buddy.service.ts` -> `generateBuddyReply()`
- **Wejście:** identyczne jak `/api/buddy/chat/stream`.
- **Wyjście (`BuddyChatResponse`):** `{ "reply": "...", "recoveredWordPairs": [...] }`.

### 3.3. `POST /api/buddy/transcribe-bilingual` (Dwujęzyczna transkrypcja audio 16 kHz WAV EN + PL: Groq `whisper-large-v3-turbo` ↔ Gemini Audio)
- **Plik wykonawczy:** `server.ts` + `server/buddy/groq.service.ts` -> `transcribeAudioWithGroqWhisper()`
- **Wejście:**
  ```json
  {
    "audioBase64": "UklGRiQAAABXQVZFZm10...",
    "mimeType": "audio/wav",
    "apiKey": "opcjonalny",
    "primaryModel": "gemini-3.1-flash-lite",
    "fallbackModel": "gemini-3.8-flash",
    "aiProvider": "auto",
    "groqApiKey": "gsk_..."
  }
  ```
- **Działanie:**
  1. Szybka bramka PCM `isLikelySilentWav(audioBuffer)` sprawdza RMS i peak próbek 16-bit PCM w `<1 ms`. Jeśli nagranie to cisza/szum tła (`rms < 0.0045` i `peak < 0.022`), natychmiast zwraca `{ "transcript": "" }` bez wywołania AI.
  2. **Ścieżka 1 (Groq LPU Whisper Turbo):** Gdy dostępny jest klucz Groq (`aiProvider !== 'gemini'`), wysyła plik WAV do `https://api.groq.com/openai/v1/audio/transcriptions` na model **`whisper-large-v3-turbo`** (`response_format: verbose_json`, `temperature: 0.0`). Sprawdza `no_speech_prob` segmentów oraz filtruje halucynacje napisów (`SUBTITLE_HALLUCINATION_PATTERNS`).
  3. **Ścieżka 2 (Google Gemini Audio Fallback):** Gdy brak klucza Groq lub wybrano `gemini`, wysyła `inlineData` (`audio/wav`) do łańcucha modeli Gemini `buildHealthyModelChain` z `temperature: 0.0` i instrukcją zachowania słów angielskich po angielsku, a słów polskich po polsku.
- **Wyjście:** `{ "transcript": "Yesterday I went to sklep", "provider": "groq-whisper-v3-turbo" }`.

### 3.4. `POST /api/buddy/analyze` (Asynchroniczny Language Analyst po zakończeniu rozmowy — Hybryda Groq ↔ Gemini)
- **Plik wykonawczy:** `server/buddy/buddy.analyst.ts` -> `analyzeBuddyConversation()`
- **Wejście:** `{ "transcript": [{ "role": "user"|"model", "content": "..." }], "settings": BuddySettings, "apiKey": "...", "primaryModel": "...", "fallbackModel": "...", "aiProvider": "auto", "groqApiKey": "...", "groqModel": "..." }`.
- **Wyjście (`BuddyAnalystReport`):**
  ```json
  {
    "summary": "2-3 zdania podsumowania po polsku",
    "positive_observations": ["Pochwała 1 po polsku", "Pochwała 2 po polsku"],
    "recurring_mistakes": [
      {
        "pattern": "Grammar: Past Simple tense",
        "original": "Yesterday I go to work",
        "correction": "Yesterday I went to work",
        "category": "grammar",
        "explanation": "Wyjaśnienie po polsku",
        "severity": "medium"
      }
    ],
    "polish_word_replacements": [{ "polishWord": "sklep", "englishWord": "shop", "contextSentence": "..." }],
    "useful_expressions": [{ "phrase": "...", "translation": "...", "example": "..." }],
    "suggested_cefr_adjustments": "Ocena dopasowania poziomu po polsku"
  }
  ```

### 3.5. `POST /api/buddy/hints` (Podpowiedzi odpowiedzi na żywo „💡 Podpowiedź” — Hybryda Groq ↔ Gemini)
- **Plik wykonawczy:** `server.ts`
- **Wejście:** `{ "history": [...], "cefrLevel": "A2", "scenarioContext": {...}, "apiKey": "...", "aiProvider": "auto", "groqApiKey": "...", "groqModel": "..." }`.
- **Wyjście:** `{ "hints": [{ "reply": "Naturalna odpowiedź EN", "translation": "Tłumaczenie PL", "tip": "Krótka wskazówka PL" }] }` (2 propozycje).

### 3.6. `POST /api/buddy/translate-phrase` (Tłumaczenie zaznaczonego słowa/zwrotu do Phrasebooka — Hybryda Groq ↔ Gemini)
- **Plik wykonawczy:** `server.ts`
- **Wejście:** `{ "phrase": "piece of cake", "contextSentence": "The exam was a piece of cake.", "cefrLevel": "B1", "apiKey": "...", "aiProvider": "auto", "groqApiKey": "..." }`.
- **Wyjście:** `{ "phrase": "piece of cake", "translation": "bułka z masłem", "context": "Idiom używany, gdy coś jest bardzo łatwe", "example": "The exam was a piece of cake." }`.

### 3.7. `POST /api/buddy/translate-message` (Tłumaczenie pełnego dymka wiadomości na język polski — Hybryda Groq ↔ Gemini)
- **Plik wykonawczy:** `server.ts`
- **Wejście:** `{ "text": "Pełna wypowiedź z czatu...", "apiKey": "...", "aiProvider": "auto", "groqApiKey": "..." }`.
- **Wyjście:** `{ "translation": "Naturalne polskie tłumaczenie całej wiadomości..." }`.

### 3.8. `POST /api/topics/generate` (Generator AI Własnych Tematów Konwersacji — Hybryda Groq ↔ Gemini)
- **Plik wykonawczy:** `server.ts`
- **Wejście:** `{ "topicName": "Negocjacje podwyżki w IT", "level": "B2", "apiKey": "...", "aiProvider": "auto", "groqApiKey": "..." }`.
- **Wyjście:** `{ "description": "...", "phrases": ["5 zwrotów EN"], "phraseTranslations": ["5 tłumaczeń PL"], "questions": ["3 pytania konwersacyjne EN"] }`.

### 3.9. `POST /api/verify-key` (Walidacja klucza Google Gemini API na żywo w Ustawieniach)
- **Plik wykonawczy:** `server.ts`
- **Wejście:** `{ "apiKey": "AIzaSy...", "model": "gemini-3.1-flash-lite" }`.
- **Wyjście:** `{ "valid": true, "usingEnvKey": false, "availableModels": ["gemini-3.1-flash-lite", ...] }`.

### 3.10. `GET /api/models` oraz `POST /api/models` (Pobieranie listy wspieranych modeli czatowych Gemini)
- **Plik wykonawczy:** `server.ts` (filtruje modele za pomocą `isSupportedChatModel()` z `server/buddy/model-quota.ts`).
- **Wyjście:** `{ "models": ["gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-4-hydrogen", ...] }`.

### 3.11. `POST /api/verify-groq-key` (Walidacja darmowego klucza Groq LPU API `gsk_...` na żywo w Ustawieniach)
- **Plik wykonawczy:** `server.ts` + `server/buddy/groq.service.ts` -> `verifyGroqApiKey()`
- **Wejście:** `{ "groqApiKey": "gsk_...", "model": "llama-3.3-70b-versatile" }`.
- **Wyjście:** `{ "valid": true, "availableModels": ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", ...] }`.

### 3.12. `GET /api/groq/models` oraz `POST /api/groq/models` (Pobieranie listy modeli czatowych Groq LPU)
- **Plik wykonawczy:** `server.ts` + `server/buddy/groq.service.ts` -> `fetchGroqChatModels()`
- **Wyjście:** `{ "models": ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "deepseek-r1-distill-llama-70b", "qwen-qwq-32b", "gemma2-9b-it"] }`.

### 3.13. `POST /api/buddy/realtime-correction` (Dwutorowa poprawa błędów na żywo w rozmowie z AI Buddy)
- **Plik wykonawczy:** `server.ts` + `server/buddy/buddy.service.ts` -> `analyzeRealtimeCorrection()`
- **Wejście:** `{ "message": "...", "history": [...], "settings": BuddySettings, "apiKey": "...", "aiProvider": "auto", "groqApiKey": "...", "groqModel": "..." }`.
- **Wyjście (`realtimeCorrection`):** Ocenia wypowiedź użytkownika równolegle do głównego czatu: akceptuje naturalne synonimy o tym samym sensie (`✓ Poprawnie i naturalnie`), a przy błędach lub niejasnym zdaniu zwraca pełną poprawną wersję zdania, wyjaśnienie po polsku i listę poprawek.

### 3.14. `POST /api/buddy/car-synonym-check` (Szybka ocena semantyczna synonimów w Trybie Samochodowym)
- **Plik wykonawczy:** `server.ts` -> `generateWithFallback()`
- **Wejście:** `{ "targetPhrase": "I'll call you back later.", "polishTranslation": "Oddzwonię do Ciebie później.", "userSpoken": "I'll get back to you", "examinerLevel": "low"|"medium"|"high", "cefrLevel": "B1", ... }`.
- **Wyjście:** `{ "accepted": true, "scorePct": 92, "kind": "synonym"|"exact"|"different_meaning"|"unclear", "praiseHintPl": "Poprawny naturalny synonim o tym samym znaczeniu", "usedModel": "..." }`.
- **Działanie w UI (`CarDriverView.tsx`):** Wywoływany tylko wtedy, gdy lokalny matcher słów zwróci wynik poniżej progu; limit czasu klienta `4500 ms`. Przy `accepted: true` kierowca otrzymuje zaliczenie bez 3 karnych rund powtórek i słyszy raz wariant z fiszki jako ciekawostkę.

### 3.15. `POST /api/buddy/phrase-memory-hook` (Generator AI dla Kotwicy Pamięciowej, Polskiej Pułapki i 3 Wariantów)
- **Plik wykonawczy:** `server.ts` -> `generateWithFallback()`
- **Wejście:** `{ "phrase": "...", "translation": "...", "cefrLevel": "B1", "example": "...", ... }`.
- **Wyjście:** Wzbogacone `memoryHook`, `polishTrap`, `breathChunks` i 3 warianty podstawieniowe buforowane w `localStorage` (m.in. `fluent_buddy_car_memory_hooks_v1` dla Trybu Samochodowego).

### 3.16. `POST /api/buddy/benchmark-models` (Automatyczny benchmark opóźnień modeli dla Auto Hybrid)
- **Plik wykonawczy:** `server.ts` + `server/buddy/model-benchmark.ts` -> `benchmarkAvailableModels()`
- **Działanie:** Równolegle sonduje skonfigurowane modele Groq LPU i Google Gemini (limit `4500 ms`), zapisuje wynik w pamięci (TTL `10 min`) i udostępnia ranking dla automatycznego routingu `aiProvider: 'auto'` w `buddy.service.ts` (wybór najszybszego zdrowego modelu).
- **Wyjście:** `{ "testedAt": ..., "ttlMs": 600000, "results": [...], "fastestOverall": { "provider": "gemini"|"groq", "model": "...", "latencyMs": 410 }, "fastestGeminiModel": "...", "fastestGroqModel": "..." }`.

---

## 4. Szczegółowy Opis Wszystkich Plików i Funkcji (Backend & Frontend)

### 4.1. Moduły Backendowe (`server.ts` i `server/buddy/*`)

#### `server/buddy/groq.service.ts` — Klient Ultraszybkiego Silnika Groq LPU („Voice Turbo”)
- `DEFAULT_GROQ_CHAT_MODEL` = `'llama-3.3-70b-versatile'`, `FAST_GROQ_CHAT_MODEL` = `'llama-3.1-8b-instant'`, `DEFAULT_GROQ_STT_MODEL` = `'whisper-large-v3-turbo'`.
- `resolveGroqApiKey(clientKey)`: zwraca klucz przesłany z klienta (`gsk_...`) lub `process.env.GROQ_API_KEY`.
- `normalizeGroqModel(model)`: waliduje nazwę modelu Groq i odrzuca modele nieczatowe (`whisper`, `tts`, `guard`).
- `verifyGroqApiKey(apiKey, testModel)`: weryfikuje klucz `gsk_...` przeciwko `/openai/v1/models` oraz wykonuje 1-tokenowy ping czatowy.
- `fetchGroqChatModels(apiKey)`: pobiera listę modeli z konta Groq i sortuje według priorytetu konwersacyjnego.
- `generateGroqChatCompletion(options)`: synchroniczne wywołanie `/openai/v1/chat/completions` z obsługą `jsonMode: true` (`response_format: { type: 'json_object' }`) i automatycznym fallbackiem z `llama-3.3-70b-versatile` na `llama-3.1-8b-instant`.
- `streamGroqChatCompletion(options, callbacks)`: strumieniowe wywołanie SSE (`stream: true`) z watchdogiem pierwszego tokenu (`9s`) i kolejnych chunków (`8s`).
- `transcribeAudioWithGroqWhisper({ apiKey, audioBuffer, mimeType })`: buduje natywny `FormData` z plikiem `speech.wav`, wywołuje `whisper-large-v3-turbo` (`verbose_json`), odrzuca segmenty szumu (`avg_no_speech_prob > 0.78`) oraz znane halucynacje napisów (`SUBTITLE_HALLUCINATION_PATTERNS`).

#### `server/buddy/model-quota.ts` — Centralny Rejestr Modeli, Limitów 429 i Narzędzi Gemini
- `DEFAULT_PRIMARY_MODEL` = `'gemini-3.1-flash-lite'`, `DEFAULT_FALLBACK_MODEL` = `'gemini-3.8-flash'`.
- `DEFAULT_GEMINI_MODELS`: domyślna lista zdrowych modeli czatowych.
- `RETIRED_MODEL_MAP`: mapa przekierowująca wycofane modele (`gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`, `gemini-3.5-transcribe`) na aktualne odpowiedniki.
- `normalizeGeminiModel(model, fallback)`: oczyszcza nazwę modelu (usuwa prefiks `models/`) i podmienia wycofane modele.
- `isSupportedChatModel(rawName)`: zwraca `true` wyłącznie dla aktualnych modeli konwersacyjnych Gemini (odrzuca `2.5/2.0/1.5`, `image`, `tts`, `embedding`, `aqa`, `veo`, `imagen`, `lyria`, `audio`, `robotics`, `computer-use`, `deep-research`, `transcribe`, `live`, `omni`, `nano-banana`).
- `createGeminiClient(apiKey)`: tworzy instancję `new GoogleGenAI({ apiKey })`.
- `sanitizeModelConfig(modelName, config)`: dopasowuje `thinkingConfig` do generacji modelu (dla serii `gemini-3*` i `gemini-4*` konwertuje `thinkingBudget: 0` na `ThinkingLevel.MINIMAL` lub `ThinkingLevel.LOW`).
- `safeParseJson(rawText, fallback)`: bezpiecznie wyciąga i parsuje obiekt JSON z odpowiedzi modelu (usuwa znaczniki ` ```json `).
- `withTimeout(promise, ms, label)`: opakowuje dowolny Promise w twardy limit czasu z `clearTimeout`.
- `isQuotaOrRateLimitError(err)` / `isDailyQuotaExhaustedError(err)` / `isModelNotFoundError(err)`: klasyfikatory błędów `429` i `404`.
- `recordModelError(apiKey, modelName, err)`: nakłada blokadę czasową (cooldown: **30 minut** dla dziennego limitu `429 PerDay` oraz `404`; **60 sekund** dla chwilowego limitu RPM `429`) przypisaną do skrótu klucza API (`getKeyFingerprint`).
- `buildHealthyModelChain(apiKey, candidates)`: filtruje duplikaty, normalizuje nazwy i zwraca listę modeli niebędących na cooldownie.

#### `server/buddy/buddy.word-recovery.ts` — Silnik Gentle Word Recovery (PL → EN)
- `COMMON_POLISH_TO_ENGLISH_DICTIONARY`: wbudowany słownik 230+ najczęstszych polskich słów z naturalnymi odpowiednikami angielskimi.
- `stripPolishDiacritics(input)`: zamienia `ą, ć, ę, ł, ń, ó, ś, ź, ż` na `a, c, e, l, n, o, s, z, z`.
- `getFullDictionary()`: łączy na starcie słownik 230+ słów z bazą 650 zwrotów (`ALL_PHRASES` z `src/data/index.ts`) i tworzy zoptymalizowany indeks O(1) (`EXACT_SINGLE_WORD_MAP` oraz `MULTI_WORD_ENTRIES`).
- `detectPolishWordsInUserMessage(userMessage)` i `extractRecoveredWordPairs(userMessage, buddyReply)`: szybka ekstrakcja słownikowa i kontekstowa.
- `detectPolishWordsWithAI({ userMessage, apiKey, primaryModel, fallbackModel, groqApiKey, aiProvider })`: równoległy detektor AI, który przy aktywnym kluczu Groq używa ultraszybkiego modelu **`llama-3.1-8b-instant`** (~120 ms, `jsonMode: true`), a wpp. `gemini-3.1-flash-lite` (`ThinkingLevel.MINIMAL`).

#### `server/buddy/buddy.prompt.ts` — Dwuwarstwowy Builder Promptu
- `formatCompactMemory(memory)`: kompresuje pamięć `BuddyMemory` do kilku zwięzłych linijek.
- `buildBuddyPrompt(settings, memory, scenarioContext)`: łączy `server/prompts/buddy.system.txt` (lub `settings.customPrompt`) z instrukcją osobowości z `PERSONALITY_PROMPTS`, blokiem `# ACTIVE USER CONFIGURATION`, `# ACTIVE SCENARIO / ROLEPLAY CONTEXT` (w tym regułami egzaminatora dla `mode === 'exam_simulation'`) oraz `# USER MEMORY`.

#### `server/buddy/buddy.service.ts` — Hybrydowy Silnik Konwersacji na Żywo (Groq LPU ↔ Gemini)
- `buildNormalizedContents(history, message)`: przycina historię do ostatnich 10 wiadomości i scala sąsiadujące wiadomości tej samej roli.
- `generateBuddyReply(...)` i `streamBuddyReply(..., callbacks)`: obsługują dwukierunkowy failover pomiędzy Groq LPU (`llama-3.3-70b-versatile`) a Google Gemini (`buildHealthyModelChain`) oraz równoległą ekstrakcję słów PL→EN (`extractRecoveredWordPairs` + `detectPolishWordsWithAI`).

#### `server/buddy/buddy.analyst.ts` — Asynchroniczny Language Analyst
- `analyzeBuddyConversation(...)`: wywoływany po zakończeniu sesji; analizuje cały transkrypt rozmowy (przez Groq LPU `jsonMode` lub Gemini `ANALYST_SCHEMA`), kategoryzuje błędy (`grammar`, `vocabulary`, `collocation`, `style`), generuje polskie wyjaśnienia i łączy wynik z wykrytymi w transkrypcie parami słów PL→EN.

---

### 4.2. Moduły Frontendowe (`src/*`)

#### `src/App.tsx` — Główny Kontener Stanu i Koordynator Przepływów
- **Zarządzane stany:** `activeTab`, `activeScenario`, `chatMessages` (utrwalane w `sessionStorage`), `buddySettings` (`useBuddySettings`), `buddyMemory` (`useBuddyMemory`), `preferences` (z синхronizacją `fluent_buddy_api_key` i `fluent_buddy_groq_api_key`), `stats`, `phrases` (650+ zwrotów), `scenarios`, `topics`, `sessions`, `selectedSessionId`.
- **Kluczowe handlery:**
  - `updatePreferences` / `handleUpdateBuddySettings` / `handleResetBuddySettings`: dwukierunkowa synchronizacja między `preferences` a `buddySettings`.
  - `handleAddPhrase` / `handleSavePhraseFromChat` / `handleSavePhraseFromReport`: ujednolicony zapis zwrotu do słownika z ustawieniem `nextReviewAt = dzisiaj`.
  - `handlePracticePhraseSuccess(phraseId, englishPhrase)`: zwiększa `correctUses`, wylicza kolejny interwał SRS (`1 → 3 → 7 → 14 → 30 dni`) oraz awansuje słowo w `BuddyMemory`.
  - `handleSyncRecoveredWords(pairs)`: zapisuje polskie słowa wyłapane w rozmowie z AI Buddy jednocześnie w `BuddyMemory` i na górze listy `My Phrasebook` (`nextReviewAt = dzisiaj`).
  - `handleStartScenarioSession` / `handleStartExamSimulation` / `handleStartCustomTopicSession` / `handleStartMistakeDrill`: czyści okno czatu, ustawia `activeScenario` (dla egzaminu z `mode: 'exam_simulation'` i `examConfig`) z `autoStartGreeting: true` i przełącza na zakładkę `buddy`.
  - `handleExportBackup` / `handleImportBackup`: eksportuje i importuje pełną kopię zapasową JSON (`version: 3`, z celowym wykluczeniem `apiKey` oraz `groqApiKey` ze względów bezpieczeństwa).

#### `src/services/analysis.ts` — Silnik Oceniania Egzaminacyjnego, IELTS Band (4.0–9.0) i Radaru Bogactwa Słownictwa CEFR
- `EXAMINER_SCORING_CONFIG`: konfiguracja dla trybów `low` (próg zdania 60 pkt), `medium` (70 pkt, standard B1/B2 FCE) oraz `high` (80 pkt, rygor C1 IELTS/CAE).
- `analyzeSessionMessages(messages, examinerLevel, externalMistakes)`: wylicza `overallScore (0–100)`, `avgWpm`, `avgConfidence` oraz `fluencyMarkersDetected`.
- `analyzeLexicalAndExamProfile(messages, mistakes, avgWpm, avgConfidence)` (**Filar 4 i Filar 5**):
  - Klasyfikuje każde wypowiedziane przez użytkownika angielskie słowo do jednego z 4 poziomów leksykalnych CEFR (**`A1`**, **`A2`**, **`B1`**, **`B2+`**) i wylicza rozkład procentowy (`cefrDistribution`), różnorodność leksykalną (`lexicalDiversityPercent = uniqueWords / totalWords`) oraz dominujący poziom słownictwa (`lexicalLevelBadge`).
  - Wykrywa nadużywane proste słowa poziomu A1 (`OVERUSED_A1_UPGRADES`: *good, bad, very, big, important, happy, think, like, thing, problem, many, hard*) i podpowiada dla nich naturalne zamienniki poziomu B1/B2+ z przyciskiem dodania jednym kliknięciem do **Moich Zwrotów**.
  - Oblicza oficjalny 4-kryteriowy arkusz egzaminacyjny (`examCriteria`: **Fluency & Coherence**, **Lexical Resource**, **Grammatical Range & Accuracy**, **Pronunciation & Intelligibility**) w skali `0–100%` oraz przelicza go na wynik **IELTS Speaking Band (`4.0` – `9.0` co `0.5`)** i poziom CEFR (`A1`–`C1+`).

#### `src/views/AiBuddyView.tsx` — Ekran Rozmowy z AI Buddy
- Obsługuje 3 tryby wejścia (Mikrofon `VoiceCaptureSession` 16 kHz WAV, Tryb Hands-Free z buforem anty-echo 550 ms, Klawiatura tekstowa).
- Wyświetla:
  - Odznakę **`⚡ Groq LPU Turbo`** przy awatarze oraz szybki przełącznik silnika (`Auto Hybrid` / `Groq LPU` / `Gemini`) w szufladzie *Konfiguruj*.
  - **Symulator Egzaminu Ustnego na Czas (`exam_simulation`):** żywy licznik odliczający czas (`⏱ MM:SS` z przyciskiem Pauza/Wznów) oraz kartę egzaminacyjną (**Cue Card**) z listą punktów i docelowych zwrotów.
  - **Mikro-Drill „🎙️ Powtórz” (Say It Right)** na zielonej karcie **„Chodziło Ci o...”**: pozwala jednym kliknięciem wymówić na głos każde odzyskane angielskie słowo przed kontynuacją rozmowy, weryfikuje wymowę i pokazuje wynik `%`.

#### `src/views/PhrasebookView.tsx` — Widok Moje Zwroty (650+ Zwrotów, SRS, 3-Kolorowy Trener Wymowy i Tryb „🎧 Shadowing”)
- Zawiera przełącznik **„Ukryj angielski zwrot”** (Active Recall), 3-kolorowy test wymowy (`evaluatePronunciationAttempt` F1+LCS) oraz przycisk **„🎧 Shadowing”** (**Filar 3**):
  - Kliknięcie **„🎧 Shadowing”** najpierw odtwarza wzorzec lektora TTS, a ułamek sekundy po jego zakończeniu automatycznie otwiera mikrofon.
  - Po nagraniu wylicza **Shadowing — Rytm i Tempo WPM**: porównuje tempo użytkownika (`userWpm`) z docelowym tempem native speakera (`targetNativeWpm = 125 WPM`) i rysuje wizualny pasek zgodności rytmu (`rhythmMatchPercent 0–100%`).

#### `src/views/ScenariosView.tsx` — Symulator Egzaminu Ustnego na Czas & 40 Scenariuszy Ról
- Zawiera górną sekcję **„Symulator Egzaminu Ustnego i Rekrutacji na Czas”** (**Filar 4**) z 3 gotowymi egzaminami:
  1. **IELTS Speaking Part 2 & 3 (Cue Card — 3:00 min)**
  2. **Cambridge B2 First — FCE Speaking (2:30 min)**
  3. **International Job Interview — STAR Method (4:00 min)**
- Poniżej wyświetla 40 scenariuszy konwersacyjnych (po 10 na poziom `A1`–`B2`) z dymkami tłumaczeń zwrotów i auto-startem.

#### `src/views/DailyPracticeView.tsx` — 5-Krokowy Trening Dzienny + Personal Memory Power Drill
- W krokach 1–3 prowadzi rozgrzewkę wymowy, a w krokach 4–5 trening budowania własnych zdań ze zwrotem + niebieską kartę **„Power Drill z Twoich rozmów z AI Buddy”** (**Filar 2**), która wyświetla osobiste słowa PL→EN (`buddyMemory.wordReplacements`) i błędy gramatyczne (`buddyMemory.recurringMistakes`) użytkownika jako bonusowe wyzwanie.

---

## 5. Schemat Przechowywania Danych (`localStorage`, `sessionStorage`, Backup JSON v3)

| Klucz Storage | Typ Storage | Zarządzany przez | Opis zawartości |
| :--- | :--- | :--- | :--- |
| `fluent-buddy-settings-v1` | `localStorage` | `useBuddySettings.ts` / `buddyStorage.ts` | Obiekt `BuddySettings`: `cefrLevel`, `correctionMode` (`off`\|`soft`\|`balanced`\|`strict`), `personality`, `wordRecoveryEnabled`, `memoryEnabled`, `analysisEnabled`, `englishVariant`, `customPrompt`, `useCustomPrompt`. |
| `fluent-buddy-memory-v1` | `localStorage` | `useBuddyMemory.ts` / `buddyStorage.ts` | Obiekt `BuddyMemory`: `interests` (string[]), `recurringMistakes`, `wordReplacements` (pary PL→EN z `frequency` i `mastery`), `sessionSummaries`, `cefrProgressNote`, `lastUpdated`. |
| `fluent_buddy_preferences` | `localStorage` | `App.tsx` / `storage.ts` | Obiekt `UserPreferences`: `name`, `level`, `dailyGoalMinutes`, `accent`, `correctionIntensity`, `personality`, `examinerLevel`, `examinerThresholds`, `darkMode`, `uiLanguage` (`pl`\|`en`), `completedScenarioIds`, `apiKey`, `primaryModel`, `fallbackModel`, `aiProvider` (`auto`\|`groq`\|`gemini`), `groqApiKey`, `groqModel`, `silenceTimeoutSeconds` (`1.0–6.0`), `speechRate`, `speechPitch`, `selectedVoiceURI`. |
| `fluent_buddy_api_key` | `localStorage` | `App.tsx` / `SettingsView.tsx` / `buddyApi.ts` | Czysty ciąg znaków klucza Google Gemini API użytkownika (synchronizowany z `preferences.apiKey`, pomijany w eksporcie JSON). |
| `fluent_buddy_groq_api_key` | `localStorage` | `App.tsx` / `SettingsView.tsx` / `buddyApi.ts` | Czysty ciąg znaków darmowego klucza Groq LPU API (`gsk_...`, synchronizowany z `preferences.groqApiKey`, pomijany w eksporcie JSON). |
| `fluent_buddy_phrases` | `localStorage` | `App.tsx` | Tablica `PhraseItem[]` (890 wbudowanych zwrotów + własne zwroty użytkownika + słowa PL→EN z rozmów i raportów) wraz z polami SRS (`status`, `correctUses`, `srsIntervalDays`, `nextReviewAt`, `lastPracticedAt`) oraz licznikiem pasywnego osłuchania w trybie Radio w trasie (`passiveExposureCount`, `lastPassiveExposureAt`). |
| `fluent_buddy_car_radio_personalization_v1` | `localStorage` | `CarDriverView.tsx` | Pełna konfiguracja trybów jazdy (*Trener Interaktywny* / *Radio w trasie*), czasów pauzy/odpowiedzi, długości trasy, wstępów PL, wariantu Virtual Cockpit i opcji wygaszenia OLED. |
| `fluent_buddy_car_interactive_seen_ids_v1` / `fluent_buddy_car_radio_seen_ids_v1` / `fluent_buddy_car_mode_seen_ids_v1` | `localStorage` | `CarDriverView.tsx` | Oddzielone dla *Trenera Interaktywnego* i *Radia w trasie* listy ID ukończonych zwrotów (plus wspólna pamięć resetu) gwarantujące brak powtórek w kolejnej serii dopóki w puli są nieprzerobione zwroty. |
| `fluent_buddy_stats` | `localStorage` | `App.tsx` | Obiekt `DailyStats`: `streakDays`, `minutesToday`, `phrasesMastered`, `conversationsCompleted`, `confidenceScore`, `lastActiveDate` (`YYYY-MM-DD`). |
| `fluent_buddy_topics` | `localStorage` | `App.tsx` | Tablica `CustomTopicItem[]` wygenerowanych przez AI własnych tematów rozmów. |
| `fluent_buddy_sessions` | `localStorage` | `App.tsx` | Tablica `ConversationSession[]` z pełnymi raportami, transkryptami, wynikami Language Analyst oraz zapisami tras Trenera Interaktywnego (`carDriveBreakdown`). |
| `fluent_buddy_scenarios` | `localStorage` | `App.tsx` | Tablica 40 scenariuszy konwersacyjnych `ScenarioItem[]` (po 10 na poziom `A1`, `A2`, `B1`, `B2`). |
| `fluent_buddy_hide_english` | `localStorage` | `PhrasebookView.tsx` | Flaga `"1"` / `"0"` stanu suwaka *„Ukryj angielski zwrot”* w Moich Zwrotach. |
| `fluent_buddy_active_chat` | `sessionStorage` | `App.tsx` | Tablica ostatnich 50 wiadomości `ConversationMessage[]` bieżącej rozmowy z AI Buddy (chroni czat przy przełączaniu zakładek). |

---

## 6. Specyfikacja Kluczowych Algorytmów (Audio VAD, SRS, Ocena Wymowy F1+LCS, Shadowing WPM, IELTS Band & Radar CEFR)

### 6.1. Algorytm Spaced Repetition System (SRS) — `src/utils/storage.ts`
- **Drabina interwałów (`SRS_INTERVAL_LADDER`):** `[1, 3, 7, 14, 30]` dni.
- Po każdym poprawnym ćwiczeniu wymowy, shadowingu, mikro-drillu „Say It Right” lub użyciu zwrotu w zdaniu (`handlePracticePhraseSuccess`):
  1. `correctUses` rośnie o `+1`.
  2. Status fiszki awansuje: `correctUses >= 5` → `'Mastered'`, `correctUses >= 2` → `'Familiar'`, wpp. `'Learning'`.
  3. `computeNextSrsState(currentIntervalDays)` przesuwa interwał na kolejny stopień drabiny i ustawia `nextReviewAt = dzisiaj + nextIntervalDays` (w formacie `YYYY-MM-DD`).

### 6.2. Algorytm 3-Kolorowej Oceny Wymowy (F1 + LCS + Rozwijanie Skrótów) — `src/views/PhrasebookView.tsx`
1. **Normalizacja i ekspansja skrótów (`expandContractions`):** Zamienia tekst na małe litery, usuwa interpunkcję i rozwija 35 angielskich skrótów (`I'm` → `i am`, `won't` → `will not`, itd.).
2. **Obliczenie pokrycia i szyku słów:** `recall`, `precision`, `f1Ratio = (2 * recall * precision) / (recall + precision)` oraz `orderRatio = computeLcsLength(targetWords, spokenWords) / targetWords.length`.
3. **Przypisanie koloru wg `StrictnessThresholdConfig`:** `green` (`passed = true`), `yellow` (`Blisko`), `red` (`Do poprawy`).

### 6.3. Algorytm Paska Rytmu i Tempa w Trybie „🎧 Shadowing” — `src/views/PhrasebookView.tsx`
1. Po odtworzeniu wzorca TTS użytkownik powtarza zwrot do mikrofonu, a czas trwania wypowiedzi mierzony jest jako `durationSec = Math.max(0.8, (performance.now() - speechStartedAt) / 1000)`.
2. Wyliczane jest tempo użytkownika: `userWpm = Math.round((spokenWordsCount / durationSec) * 60)` (w przedziale `40–240 WPM`) i porównywane z wzorcowym tempem native speakera `targetNativeWpm = 125 WPM`.
3. Zgodność rytmu wyliczana jest ze wzoru: `rhythmMatchPercent = Math.max(20, Math.min(100, Math.round(100 - (Math.abs(userWpm - targetNativeWpm) / targetNativeWpm) * 85)))`.

### 6.4. Algorytm Radaru Bogactwa Słownictwa CEFR i 4-Kryteriowej Oceny IELTS Band (4.0–9.0) — `src/services/analysis.ts`
1. **Radar Bogactwa Słownictwa CEFR (`classifyWordCefr`):**
   - Tokenizuje wszystkie wypowiedzi użytkownika (`messages.filter(m => m.role === 'user')`).
   - Każde słowo klasyfikuje do koszyka **`B2+`** (lista `B2_PLUS_VOCABULARY` lub słowa `>= 9` liter), **`B1`** (lista `B1_VOCABULARY` lub słowa `7–8` liter), **`A2`** (lista `A2_VOCABULARY` lub słowa `5–6` liter spoza listy A1) albo **`A1`** (podstawowe słowa funkcyjne i słownik `BASIC_A1_WORDS`).
   - Wylicza procentowy udział każdego poziomu (`a1Percent`, `a2Percent`, `b1Percent`, `b2PlusPercent`) oraz wskaźnik różnorodności słownictwa `lexicalDiversityPercent = Math.round((uniqueWords.size / totalWords) * 100)`.
2. **Detektor Nadużywanych Prostych Słów A1 (`overusedBasicWords`):**
   - Zlicza wystąpienia 12 najczęstszych podstawowych słów A1 (`good`, `bad`, `very`, `big`, `important`, `happy`, `think`, `like`, `thing`, `problem`, `many`, `hard`) i zwraca dla nich gotowe zamienniki poziomu B1/B2+ z przykładowym zdaniem.
3. **4-Kryteriowy Arkusz Egzaminacyjny i IELTS Band (`4.0` – `9.0`):**
   - **Fluency & Coherence (`0–100`):** funkcja tempa `avgWpm` (optymalnie `105–155 WPM`), liczby użytych łączników dyskursu (`Fluency Markers`) oraz średniej długości wypowiedzi.
   - **Lexical Resource (`0–100`):** funkcja udziału słownictwa `B1 + B2+`, różnorodności leksykalnej (`lexicalDiversityPercent`) minus kary za błędy `vocabulary`/`collocation`.
   - **Grammatical Range & Accuracy (`0–100`):** bazowe `86 pkt` minus ważone kary za błędy `grammar` i `style` plus bonus za zdania złożone.
   - **Pronunciation & Intelligibility (`0–100`):** funkcja `avgConfidence` (SNR / STT Confidence).
   - Średnia z 4 kryteriów (`avgCriteria`) jest przeliczana na oficjalny wynik **IELTS Speaking Band** w krokach co `0.5` (`Math.round((4.0 + ((avgCriteria - 35) / 60) * 5.0) * 2) / 2`, w zakresie `4.0–9.0`) oraz odpowiadający mu poziom CEFR (`A2` → `B1` → `B2` → `C1` → `C1+`).

---

## 7. Plan Aplikacji, Status Modułów (Etapy 1–28) i Instrukcja Odtworzenia 1:1

### 7.1. Status Zrealizowanych Modułów (Etapy 1–31 — 100% UKOŃCZONE w `v3.31.0`, Build `4300`)
- [x] **Moduł 1:** Responsywny interfejs Mobile-First + Dark Mode + Dwujęzyczność (`PL` / `EN`) + **Studio Wyglądu (`AppearanceSettingsCard.tsx`)** z 7 skórkami, własnymi kolorami RGB/HEX, suwakami czcionek oraz konfiguracją widoczności i kolejności zakładek na dolnym pasku nawigacji (`bottomNavIds`, w tym przełącznik zakładki `🚗 Kierowca` bez zduplikowanego baneru nagłówkowego).
- [x] **Moduł 2:** Czat AI Buddy ze streamingiem SSE, kolejką TTS zdanie po zdaniu (z poprawionym `isPolishSegment()` w `v3.30.3`), czystym nagrywaniem 16 kHz WAV + VAD, suwakiem ciszy `1,0s–6,0s`, przyciskiem **Mikrofon na stałe**, klikalnymi słowami do powtórek, tłumaczem dymków oraz **Dwutorową Poprawą Błędów na Żywo (`POST /api/buddy/realtime-correction`)** z filtrami anty-halucynacyjnymi i uczciwą akceptacją synonimów.
- [x] **Moduł 3:** Silnik Gentle Word Recovery (słownik 230+ słów + **1 295 zwrotów** + równoległy detektor AI Groq / Gemini) z kartą „Chodziło Ci o...”, mikro-drillem głosowym **„🎙️ Powtórz” (Say It Right)** i automatycznym zapisem do SRS (pojedyncze słowa trafiają automatycznie na poziom **`A0`**).
- [x] **Moduł 4:** Hybrydowy silnik AI **Groq LPU („Voice Turbo”: `whisper-large-v3-turbo` + `llama-3.3-70b-versatile`, `temp 0.55`) ↔ Google Gemini (`temp 0.60`)** z centralnym rejestrem limitów 429 (`server/buddy/model-quota.ts`), benchmarkiem `Auto Hybrid` (bez małego modelu 8B) i dwukierunkowym failoverem.
- [x] **Moduł 5:** Rozbudowana baza **1 295 zwrotów** (`A1: 357`, `A2: 339`, `B1: 341`, `B2: 220`, `C1: 33`, `C2: 5` + **194 zweryfikowane korekty CEFR** bez martwych ID i duplikatów; w tym nowe pakiety pewności siebie `phrases*Confidence.ts` `+105` A1–B1) oraz oddzielny poziom **`A0` (pojedyncze słowa)** z zawsze widocznym wyborem w *Moich Zwrotach* (`A0 słowa (N · M dziś)` + import CSV/JSON), *Trybie samochodowym* (`Start Trasy` z trwałym mieszaniem i auto-oznaczaniem „Już umiem” za 1. razem) oraz *Fast-Talk*.
- [x] **Moduł 6:** **Symulator Egzaminu Ustnego i Rekrutacji na Czas** (IELTS Speaking Part 2 & 3, Cambridge B2 First FCE, Job Interview STAR z żywym zegarem i Cue Card) + 40 Scenariuszy ról + Generator AI Własnych Tematów + Trening Błędów (`mistake_drill`) + **Personal Memory Power Drill** w Treningu Dziennym.
- [x] **Moduł 7:** Asynchroniczny Language Analyst po sesji, **Arkusz Oceny Egzaminacyjnej (IELTS Band 4.0–9.0 w 4 kryteriach)**, **Radar Bogactwa Słownictwa CEFR (`A1`→`B2+`) z detektorem nadużywanych słów A1**, interaktywny transkrypt z filtrami błędów oraz wykresy trendów SVG.
- [x] **Moduł 8:** Pełna kopia zapasowa Eksport/Import JSON (`version: 3`), Eksport fiszek do CSV (Anki), wysyłka **1-Klik na GitHub** (`AppUpdateCard.tsx` z mutexem SHA i kontrolą uprawnień tokenu PAT `[✓] repo`) oraz automatyczne archiwa wydań `.tar.gz` w `/backups/releases/`.
- [x] **Moduł 9 (Etap 19 — 6 Filarów Szybkiego Przyswajania Mowy przy Minimalnym Wysiłku z przełącznikami ON/OFF w Ustawieniach):**
  1. **Filar 1 (`enablePillar1AudioCoach`):** Tryb **„🎧 Słuchawki w Kieszeni” (Hands-Free Audio Coach — Styl Pimsleur)** w `HandsFreeAudioCoachModal.tsx`.
  2. **Filar 2 (`enablePillar2PatternDrill`):** Metoda **„🧩 Klocków Lego — 3 Warianty” (Pattern Chunking — Styl Glossika / Speak.com)** w `PhraseLowFrictionDrawer.tsx` i `lowFrictionEngine.ts` (ze suwakiem rygoru wymowy i opcją ręcznego zaliczenia po 2 próbach).
  3. **Filar 3 (`enablePillar3IntraSessionRecall`):** Algorytm **„🔄 Pętla 5-25-120” (Ultra-Short Intra-Session Spaced Recall)** w `FastTalkChallenge.tsx` i `HandsFreeAudioCoachModal.tsx`.
  4. **Filar 4 (`enablePillar4PreChatPriming`):** **„🔥 Misja 3 Zwrotów w Czacie z AI Buddy” (Pre-Chat Priming & Active Production Transfer)** w `AiBuddyView.tsx`, `buddy.prompt.ts` (`mode === 'srs_priming'`) i `App.tsx`.
  5. **Filar 5 (`enablePillar5Espresso90s`):** **„⚡ Espresso 90 sekund” (1-Kliknięciowy Sprint Głosowy na Dashboardzie)** w `DashboardView.tsx`, `DailyPracticeView.tsx` i `FastTalkChallenge.tsx`.
  6. **Filar 6 (`enablePillar6MemoryHooks`):** **„🧠 Kotwica Pamięciowa AI, Rytm Oddechowy & Pułapka Polaka”** w `PhraseLowFrictionDrawer.tsx` oraz endpoint `POST /api/buddy/phrase-memory-hook`.
- [x] **Moduł 10 (Etapy 20–21, 24 — Natywny Kontener Android APK, System GitHub OTA, Praca w Tle i `STREAM_MUSIC`):**
  - Jedno źródło prawdy o wersji w `src/version.ts` (`APP_VERSION = '3.28.0'`, `APP_BUILD_NUMBER = 4090`, `APP_BUILD_LABEL = '201226-1230'`).
  - Kompilator `/android-apk/build-apk.sh` budujący i podpisujący `public/FluentBuddy-Android.apk` (`package="app.fluentbuddy.s22"`) za pomocą AAPT2, D8 i `apksigner` z trwałym kluczem `/android-apk/release-keystore.jks`, publikujący manifest `/public/version.json` i tworzący archiwum `/backups/releases/`.
  - Natywne sterowanie głośnością przyciskami bocznymi Samsunga S22 na kanale `AudioManager.STREAM_MUSIC`, przekierowanie pobierania `.apk` do zewnętrznej przeglądarki Androida, pełny `Foreground Service` + `webView.resumeTimers()` oraz silnik timerów Web Worker (`src/utils/backgroundTimer.ts`) do nieprzerwanej pracy po zablokowaniu ekranu.
- [x] **Moduł 11 (Etapy 22–28 — Tryb Samochodowy „Kierowca” `CarDriverView.tsx`, Android Auto Audi A4 B9.5 2023 MIB3, „Radio w trasie”, Quick Wins & Raporty Tras z Powtórkami):**
  - **Atomowa synchronizacja głos-ekran (`runIdRef` + `activeHudEntry`), Wariant B na Virtual Cockpit i Info o trybach:** tekst na ekranie zmienia się dopiero w ułamku sekundy przed wywołaniem TTS; czytelny układ 1–4 bez zduplikowanych opcji czasu oraz przycisk `Info o trybach` rozwijający pełną instrukcję każdego trybu.
  - **Quick Win #1 — Rozdzielenie SRS dla „Radia w trasie” vs „Trenera Interaktywnego”:** bierne słuchanie w `Radio w trasie` inkrementuje wyłącznie `passiveExposureCount` / `lastPassiveExposureAt` (*„Osłuchano w Radiu: X×”* w Moich Zwrotach) bez przesuwania kalendarza SRS i bez oznaczania zwrotu jako `Mastered`. Po zakończonej jeździe przycisk **`„ZALICZ TERAZ GŁOSEM W TRENERZE (N)”`** pozwala natychmiast przetestować odsłuchane zwroty mówieniem.
  - **Quick Win #2 — Akceptacja synonimów w Trybie samochodowym (`POST /api/buddy/car-synonym-check`):** gdy lokalne dopasowanie słów wypadnie poniżej progu, szybka ocena semantyczna (limit `4.5 s`) zalicza wypowiedź o tym samym znaczeniu bez 3 karnych rund powtórek i odtwarza raz docelowy zwrot z fiszki jako ciekawostkę.
  - **Raporty Tras Trenera Interaktywnego + Powtórki Trudnych Zwrotów w Aucie + Rozdzielone Losowanie Bez Powtórek (Etapy 27–28):** każda zakończona, przerwana lub opuszczona trasa automatycznie zapisuje sesję (`carDriveBreakdown`) z dokładną transkrypcją STT każdego podejścia, wynikiem `%`, WPM, błędami i synonimami. W `ReportView.tsx` dostępne są filtry oraz przyciski **`„Powtórz trudne zwroty w aucie”`** i **`„Tylko niezaliczone”`** (ładowane z ręcznym startem), usunięto zbędną głosową Kotwicę Pamięciową przed `0.80x`, a kolejka `buildDriveQueue()` wykorzystuje oddzielne historie trybów, pełne tasowanie Fisher–Yates i oddzielny wybór `A0`.
  - **Pełna integracja z Android Auto, wyciszanie radia FM/DAB i wygaszenie OLED Black (`0 nitów`):** usługa `CarMediaBrowserService.java`, obsługa przycisków na kierownicy Audi (`Next/Prev`, `Play/Pause`), `AUDIOFOCUS_GAIN` na `USAGE_MEDIA` + `CONTENT_TYPE_MUSIC` z nośnym strumieniem PCM `±1 LSB` oraz blokada uśpienia przy czarnym ekranie OLED.

### 7.2. Skrócona Lista Kontrolna Odtworzenia Aplikacji 1:1 (System Reconstruction Checklist)
Pełna instrukcja krok po kroku znajduje się w **[`/TODO.md` (Sekcja 4)](./TODO.md)** oraz **[`/CLAUDE.md` (Sekcja 1)](./CLAUDE.md)**:
1. **Przywrócenie z archiwum wydania (1 komenda):** `tar -xzf backups/releases/fluent_buddy_v3.28.0_build4090_*.tar.gz -C /` oraz `npm install`.
2. **Konfiguracja kluczy API (`.env`):** `GEMINI_API_KEY` (wymagany) oraz `GROQ_API_KEY` (opcjonalny dla trybu „Voice Turbo” `<1s`).
3. **Weryfikacja TypeScript i bundla produkcyjnego:** `npm run lint && npm run build`.
4. **Budowa i podpisanie natywnego pakietu Android APK (`v3.28.0`, Build `4090`):** `bash android-apk/build-apk.sh` (generuje `public/FluentBuddy-Android.apk`, `public/version.json` oraz snapshot w `backups/releases/`).
5. **Uruchomienie serwera full-stack Express + Vite (Port 3000):** `npm run dev` (dev) lub `npm start` (produkcja).

