# CLAUDE.md — Instrukcje Architektoniczne i Kontekst Kontynuacji dla Claude AI / Asystentów AI

> **Projekt:** Fluent Buddy – AI English Speaking Coach  
> **Wersja architektury:** `v3.21.11` (Build `041226-1230`, Stan na: `2026-12-04`)  
> **Punkt przywracania (Backup archiwum przed Etapem 19):** `/backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz` (instrukcja przywrócenia 1 komendą w `/BACKUP_2026-12-02_01-38.md`)  
> **Przeznaczenie pliku:** Ten plik jest głównym punktem startowym dla **Claude AI (Claude Code / Sonnet / Opus)**, **Google AI Studio Build** oraz każdego innego inżyniera lub agenta AI po wyczyszczeniu kontekstu rozmowy (compaction / nowa sesja). Przeczytaj go w całości przed edycją jakiegokolwiek pliku.

---

## 1. Protokół Szybkiego Wznowienia Pracy (AI Recovery Protocol)

Gdy zaczynasz nową sesję lub przejmujesz projekt po zaniku historii rozmowy, wykonaj w kolejności:

1. **Przeczytaj ten plik (`/CLAUDE.md`)** — zawiera nienaruszalne reguły biznesowe i architektoniczne (sekcja 2), drzewo plików (sekcja 3) oraz instrukcje wdrażania nowych funkcji (sekcja 5).
2. **Przeczytaj `/PROJECT_IDENTITY.md`** — zawiera pełną specyfikację techniczną wszystkich 14 endpointów API, dokładny opis każdego pliku i funkcji, schematy `localStorage` / `sessionStorage`, opis 6 Filarów Szybkiego Przyswajania Mowy oraz wzory matematyczne algorytmów (VAD, SRS, Pętla 5-25-120, F1+LCS, Shadowing WPM, IELTS Band 4.0–9.0, CEFR Vocabulary Radar).
3. **Przeczytaj `/TODO.md`** — zawiera kompletną chronologiczną historię wszystkich 19 etapów budowy aplikacji wraz z datami i godzinami zmian.
4. **Sprawdź kompilację i typy:**
   - Weryfikacja TypeScript: `npm run lint` (`tsc --noEmit`)
   - Budowanie produkcyjne frontendu: `npm run build` (`vite build`)
   - Serwer deweloperski (Full-Stack Express + Vite middleware na porcie `3000`): `npm run dev` (`tsx server.ts`)
   - **Przywrócenie kopii zapasowej (w razie potrzeby):** `tar -xzf backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz` (szczegóły w `/BACKUP_2026-12-02_01-38.md`).

---

## 2. Nienaruszalne Reguły Projektowe (CRITICAL INVARIANTS — NIE ŁAMAĆ!)

Podczas jakiejkolwiek modyfikacji kodu **NIGDY nie cofaj i nie zmieniaj** poniższych decyzji wypracowanych z użytkownikiem:

### A. Okno Rozmowy z AI Buddy (`src/views/AiBuddyView.tsx`)
1. **Brak sztucznego powitania na starcie zwykłej rozmowy:** Czat uruchamia się czysty (`messages = []`). O aktywnym stylu informuje wyłącznie nagłówek przy awatarze: np. **`AI Buddy (Friendly)`** (oraz odznaka **`⚡ Groq LPU Turbo`**, gdy aktywny jest klucz Groq). Wyjątkiem jest tylko start scenariusza/tematu/treningu błędów/egzaminu ustnego z `autoStartGreeting: true`.
2. **Tylko przycisk „Nowa” (ikona kosza `Trash2`) do czyszczenia czatu:** W górnym pasku `AiBuddyView.tsx` obok przycisku **„Raport”** i **„Konfiguruj”** znajduje się wyłącznie przycisk **„Nowa”** (`onResetChat`). **Nie dodawaj** osobnego przycisku „Koniec rozmowy” (został celowo usunięty na polecenie użytkownika).
3. **Zachowanie rozmowy przy zmianie zakładek:** Stan `chatMessages` mieszka w `src/App.tsx` i zapisuje się w `sessionStorage` pod kluczem `fluent_buddy_active_chat`. Przełączenie zakładki na *Moje Zwroty* lub *Ustawienia* nie może kasować aktywnej rozmowy.
4. **Czyste nagrywanie audio 16 kHz WAV + AI Transkrypcja (EN + PL):**
   - W czacie AI Buddy (`AiBuddyView.tsx`) zarówno przycisk mikrofonu, jak i tryb **Hands-Free** korzystają **wyłącznie** z `VoiceCaptureSession` (`src/services/voiceCapture.ts` — Web Audio API, 16 kHz mono WAV, kalibracja szumu tła, bufor pre-speech 380 ms, odcinanie ogona ciszy `>500 ms` przed kodowaniem WAV, adaptacyjny VAD z suwakiem `1,0s–6,0s` co `0,2s`) oraz serwerowego endpointu `POST /api/buddy/transcribe-bilingual` (obsługującego `whisper-large-v3-turbo` na Groq LPU w ~150 ms lub fallback Gemini Audio).
   - **NIE używaj** przeglądarkowego `SpeechRecognition` (`en-US`) w głównym czacie AI Buddy, ponieważ przekręca ono polskie słowa wtrącane przez użytkownika na losowe angielskie wyrazy o podobnym brzmieniu (`SpeechRecognition` jest używane wyłącznie w celowanych mikro-drillach pojedynczego angielskiego słowa „🎙️ Powtórz” na karcie *Chodziło Ci o...* oraz w ćwiczeniach wymowy/shadowingu w *Moje Zwroty* i *Treningu Dziennym*).
   - **NIE przekazuj** podpowiedzi tekstu z przeglądarki (`browserHint`) do promptu transkrypcji, aby nie zatruwać modelu AI.
5. **Brak sztucznych metryk mowy dla wiadomości z klawiatury:** Wiadomości wpisane tekstowo na klawiaturze mają `wpm: undefined` i `speechConfidence: undefined`. Tylko wiadomości nagrane głosem otrzymują wyliczone `wpm` oraz `speechConfidence` (na podstawie SNR `0.72–0.98` z `VoiceCaptureSession`).
6. **Klikalne słowa, przycisk „Tłumacz” oraz Mikro-Drill „🎙️ Powtórz” (Say It Right):**
   - Każde słowo w wiadomościach `user` i `model` jest klikalne — zaznaczenie otwiera pasek z odsłuchem TTS i przyciskiem **„Dodaj do powtórek”** (zapisuje do `My Phrasebook` z `nextReviewAt = dzisiaj`).
   - Na końcu każdej wypowiedzi działa przycisk **„Tłumacz”** (`POST /api/buddy/translate-message`).
   - Na zielonej karcie **„Chodziło Ci o...”** przy każdym odzyskanym słowie PL→EN znajduje się przycisk **„🎙️ Powtórz”** (Filar 2: *Say It Right Micro-Drill*), który pozwala natychmiast wymówić na głos angielski odpowiednik i wyświetla procent dokładności (`%`) oraz zalicza słowo w SRS.
7. **Symulator Egzaminu Ustnego na Czas (`mode: 'exam_simulation'`):** Gdy aktywny scenariusz ma `mode === 'exam_simulation'` (`examConfig`), nad czatem wyświetla się żywy licznik odliczający czas (`⏱ MM:SS` z przyciskiem Pauza/Wznów) oraz oficjalna karta egzaminacyjna (**Cue Card**) z punktami do omówienia.

### B. Silnik Hybrydowy Groq LPU („Voice Turbo”) ↔ Google Gemini (`server/buddy/groq.service.ts` & `server/buddy/model-quota.ts`)
1. **Architektura Dual-Engine (`aiProvider: 'auto' | 'groq' | 'gemini'`):**
   - Plik `server/buddy/groq.service.ts` obsługuje ultraszybkie wywołania Groq LPU (`https://api.groq.com/openai/v1`):
     - **STT (Speech-to-Text):** `whisper-large-v3-turbo` (`transcribeAudioWithGroqWhisper`) z detekcją ciszy (`no_speech_prob > 0.78`) oraz filtrem halucynacji napisów Whispera (`SUBTITLE_HALLUCINATION_PATTERNS`).
     - **Chat & Streaming SSE:** `llama-3.3-70b-versatile` (domyślny), `llama-3.1-8b-instant` (używany również do błyskawicznego `detectPolishWordsWithAI` w ~120 ms), `deepseek-r1-distill-llama-70b`, `qwen-qwq-32b`, `gemma2-9b-it`.
   - Gdy `aiProvider === 'auto'` (Auto Hybrid) lub `'groq'` i dostępny jest klucz `groqApiKey` (`gsk_...` lub `process.env.GROQ_API_KEY`), rozmowa głosowa (`/api/buddy/chat/stream`, `/api/buddy/transcribe-bilingual`, `/api/buddy/hints`, `/api/buddy/translate-*`, `/api/buddy/analyze`, `/api/topics/generate`) wykonuje się priorytetowo przez Groq LPU, a w razie błędu lub braku klucza Groq **automatycznie i bezprzerwowo przełącza się na Google Gemini** (i odwrotnie: gdy Gemini zwróci `429 RESOURCE_EXHAUSTED`, automatycznie ratuje zapytanie przez Groq LPU).
2. **Jedyne źródło prawdy o modelach Gemini:** Plik `server/buddy/model-quota.ts` eksportuje `DEFAULT_PRIMARY_MODEL` (`gemini-3.1-flash-lite`), `DEFAULT_FALLBACK_MODEL` (`gemini-3.8-flash`), `DEFAULT_GEMINI_MODELS`, `RETIRED_MODEL_MAP`, `normalizeGeminiModel()`, `isSupportedChatModel()`, `createGeminiClient()`, `sanitizeModelConfig()`, `safeParseJson()`, `withTimeout()` oraz rejestr limitów `buildHealthyModelChain()` / `recordModelError()`.
3. **Zakaz używania wycofanych modeli Gemini:** Modele `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro`, `gemini-2.0-*`, `gemini-1.5-*` oraz `gemini-3.5-transcribe` są wycofane (zwracają `404 NOT_FOUND`). Funkcja `normalizeGeminiModel()` automatycznie mapuje je na aktualne modele (`gemini-3.1-flash-lite` / `gemini-3.8-flash`).
4. **Brak ponawiania tego samego modelu po błędzie 429 (`RESOURCE_EXHAUSTED`):** Gdy model Gemini zwróci `429` lub `404`, wywołaj `recordModelError(apiKey, modelName, err)` i **natychmiast przełącz na kolejny model** z `buildHealthyModelChain()` lub na Groq LPU. Nigdy nie rób `attempt 2/2` na tym samym modelu przy błędzie `429`.

### C. Moje Zwroty (`src/views/PhrasebookView.tsx`), Tryb „Shadowing” i Baza 650 Zwrotów (`src/data/*`)
1. **Stała kolejność kart na liście (ZERO re-sortowania po zaliczeniu!):** Kliknięcie **„Już umiem” (`Mastered`)** lub zaliczenie ćwiczenia wymowy / shadowingu na zielono **musi pozostawić fiszkę dokładnie w tym samym miejscu na liście**, podświetlić ją na zielono (bez przekreślania tekstu!) i pokazać przycisk **„Powtórz wymowę”**.
2. **Tryb „🎧 Shadowing” (Filar 3):** Obok przycisku *„Ćwicz wymowę”* na każdej karcie znajduje się przycisk **„🎧 Shadowing”**, który najpierw odtwarza wzorzec lektora TTS, a po jego zakończeniu automatycznie otwiera mikrofon i wylicza **Shadowing Rhythm Bar** (porównanie tempa użytkownika WPM z docelowym tempem native speakera `~125 WPM` oraz procent zgodności rytmu `0–100%`).
3. **Obsługa wszystkich poziomów CEFR (`A1`–`C2`):** Wbudowana baza 650 zwrotów ma przypisane poziomy `A1`–`B2`, natomiast własne zwroty użytkownika oraz słowa z czatu mogą mieć poziom `C1` lub `C2`. Zawsze używaj funkcji `matchesActivePhraseLevel(phrase, activeLevel)` z `src/data/index.ts` (dla użytkowników na `C1`/`C2` dopasowuje ona zarówno zwroty `C1`/`C2`, jak i bazę `B2`).
4. **3-kolorowa ocena wymowy (Czerwony / Żółty / Zielony) i edytor widełek:** Ocena wymowy w `PhrasebookView.tsx` używa dokładnego dopasowania słów (`evaluatePronunciationAttempt`: ekspansja skrótów `I'm` ↔ `I am`, LCS dla kolejności słów, miara F1) oraz progów z `StrictnessThresholdsEditor.tsx` zapisanych w `preferences.examinerThresholds`.
5. **Suwak „Ukryj angielski zwrot” (Active Recall):** Przełącznik ukrywa angielski zwrot i zdanie przykładowe, eksponując polskie tłumaczenie; zaliczenie wymowy na zielono automatycznie odsłania angielski tekst.

### D. Środowisko Wykonawcze (Runtime & Security Constraints)
1. **Port 3000 i iFrame:** Serwer Express (`server.ts`) z zamontowanym middleware Vite działa na porcie `3000`. Nigdy nie używaj `window.alert()`, `window.confirm()`, `window.prompt()` ani `window.open()` (aplikacja działa w iframe).
2. **Bezpieczeństwo kluczy API (Gemini & Groq):** Nigdy nie zapisuj `apiKey` ani `groqApiKey` w eksportowanym pliku kopii zapasowej JSON (`handleExportBackup` w `src/App.tsx`). Wszystkie wywołania Gemini i Groq odbywają się przez endpointy `/api/*` w `server.ts`.

### E. 6 Filarów Szybkiego Przyswajania Mowy przy Minimalnym Wysiłku (Etap 19 — Z możliwością wyłączenia każdego filaru w Ustawieniach)
Każdy z 6 filarów posiada swój niezależny przełącznik `boolean` w `preferences.appearance` (`AppearanceConfig` w `src/types.ts` i `src/utils/appearance.ts`), edytowalny w **Ustawienia → Studio Wyglądu → `⚡ 6 Filarów Szybkiej Nauki`** (`src/components/AppearanceSettingsCard.tsx`):
1. **Filar 1 (`enablePillar1AudioCoach`) — Tryb „🎧 Słuchawki w Kieszeni” (`src/components/HandsFreeAudioCoachModal.tsx`):** Pętla audio w stylu Pimsleura (Pytanie PL TTS → Pauza na odpowiedź użytkownika z ciągłym mikrofonem → Wzorzec EN TTS → 3s na głośne echo). Gdy `enablePillar1AudioCoach === false`, przyciski Audio Coacha są ukryte na Dashboardzie, w Treningu Dziennym i Moich Zwrotach.
2. **Filar 2 (`enablePillar2PatternDrill`) — Metoda „🧩 Klocków Lego — 3 Warianty” (`src/components/PhraseLowFrictionDrawer.tsx`, `src/utils/lowFrictionEngine.ts`):** Rozwijana szuflada na każdej fiszce prezentująca rdzeń zwrotu w 3 wariantach podstawieniowych (twierdzenie, inny kontekst, pytanie) z testem głosowym.
3. **Filar 3 (`enablePillar3IntraSessionRecall`) — Algorytm „🔄 Pętla 5-25-120” (`src/components/FastTalkChallenge.tsx`, `src/components/HandsFreeAudioCoachModal.tsx`):** Automatyczny powrót pominiętego lub błędnego zwrotu (`<65%`) w tej samej sesji za 2 karty (`currentIndex + 3`) oraz na końcu rundy.
4. **Filar 4 (`enablePillar4PreChatPriming`) — „🔥 Misja 3 Zwrotów w Czacie z AI Buddy” (`src/App.tsx`, `server/buddy/buddy.prompt.ts`, `src/views/AiBuddyView.tsx`):** Losuje 3 priorytetowe zwroty użytkownika z SRS / Gentle Word Recovery, przypina je nad czatem z polskimi tłumaczeniami i TTS (`mode: 'srs_priming'`), a AI Buddy tak prowadzi rozmowę, aby użytkownik naturalnie ich użył (nie wypowiadając ich pierwszy).
5. **Filar 5 (`enablePillar5Espresso90s`) — „⚡ Espresso 90 sekund” (`src/views/DashboardView.tsx`, `src/App.tsx`):** Przycisk 1-Click na ekranie Start, który automatycznie dobiera 5 najważniejszych zwrotów na dziś i od razu uruchamia 90-sekundowy sprint głosowy ze stałym mikrofonem.
6. **Filar 6 (`enablePillar6MemoryHooks`) — „🧠 Kotwica Pamięciowa AI, Rytm Oddechowy & Pułapka Polaka” (`src/components/PhraseLowFrictionDrawer.tsx`, `POST /api/buddy/phrase-memory-hook`):** Szuflada na fiszce pokazująca podział na grupy oddechowe `[A] • [B]`, skojarzenie obrazowe (Memory Hook) oraz kontrast `❌ Typowa kalka z polskiego` vs `✅ Naturalny zwrot native speakera` (+ wzbogacenie AI).

---

## 3. Pełne Drzewo Plików Projektu (File Tree)

```text
/
├── CLAUDE.md                                  # [AI CONTEXT] Główna instrukcja dla Claude AI i agentów kodujących
├── PROJECT_IDENTITY.md                        # [SPECIFICATION] Pełna dokumentacja techniczna, API, algorytmy i mapa funkcji
├── README.md                                  # [DOCS] Przewodnik użytkownika, konfiguracji ustawień i promptów
├── TODO.md                                    # [CHANGELOG] Chronologiczna historia 15 etapów budowy z datami i godzinami
├── install.md                                 # [DOCS] Instrukcja instalacji PWA (Web, Desktop, Android APK, iOS)
├── metadata.json                              # Metadane apletu AI Studio (nazwa, opis, uprawnienia microphone)
├── package.json                               # Zależności NPM i skrypty (dev: tsx server.ts, build: vite build, lint: tsc --noEmit)
├── tsconfig.json                              # Konfiguracja kompilatora TypeScript
├── vite.config.ts                             # Konfiguracja Vite 6 + React + Tailwind CSS 4 + VitePWA
├── index.html                                 # Punkt wejścia HTML (meta tagi SEO/OG, czcionki Inter / JetBrains Mono)
├── .env.example                               # Szablon zmiennych środowiskowych (GEMINI_API_KEY, APP_URL)
├── server.ts                                  # Główny serwer Express (12 endpointów /api/*, rate-limiter, integracja z Vite)
│
├── server/                                    # Moduły backendowe silnika AI Buddy (Gemini + Groq LPU Hybrid)
│   ├── prompts/
│   │   ├── buddy.system.txt                   # Bazowy prompt konwersacyjny Buddy'ego (Friend First + Gentle Word Recovery)
│   │   └── buddy.analyst.txt                  # Bazowy prompt dla asynchronicznego raportu Language Analyst po sesji
│   └── buddy/
│       ├── model-quota.ts                     # Centralny rejestr modeli Gemini, migracja modeli 2.5, cooldowny 429/404, helpery AI
│       ├── groq.service.ts                    # Integracja Groq LPU (whisper-large-v3-turbo STT, Llama 3.3 70B SSE/JSON, weryfikacja gsk_...)
│       ├── buddy.types.ts                     # Typy backendowe (BuddySettings, AIProvider, ExamSimulationConfig, BuddyAnalystReport)
│       ├── buddy.settings.ts                  # Walidacja i sanityzacja ustawień Buddy'ego na serwerze (validateBuddySettings)
│       ├── buddy.prompt.ts                    # Dwuwarstwowy generator promptu systemowego + formatCompactMemory()
│       ├── buddy.word-recovery.ts             # Słownik 230+ polskich słów + indeks 650 zwrotów + detektor AI (Groq 8B / Gemini 3.1-flash-lite)
│       ├── buddy.service.ts                   # Hybrydowy silnik rozmowy na żywo (Groq LPU <-> Gemini SSE streaming + ekstrakcja par PL→EN)
│       └── buddy.analyst.ts                   # Asynchroniczny analityk transkrypcji po zakończeniu rozmowy (Groq LPU <-> Gemini fallback)
│
└── src/                                       # Kod źródłowy aplikacji frontendowej (React 19 + TypeScript)
    ├── main.tsx                               # Inicjalizacja drzewa React DOM
    ├── index.css                              # Globalne style Tailwind CSS 4 (@import "tailwindcss";)
    ├── types.ts                               # Główne interfejsy TS (UserPreferences z aiProvider/groqApiKey/groqModel, PhraseItem, DailyStats)
    ├── App.tsx                                # Główny kontener stanu, synchronizacja ustawień/pamięci/SRS, symulator egzaminu, Backup JSON v3
    │
    ├── types/
    │   └── buddy.ts                           # Typy frontendowe Buddy'ego (BuddySettings, ExamSimulationConfig, ActiveScenarioContext, BuddyHintItem)
    │
    ├── i18n/
    │   ├── translations.ts                    # Pełny słownik tłumaczeń interfejsu PL / EN
    │   └── LanguageContext.tsx                # Provider React Context i hook useLanguage() (t, lang, setLang)
    │
    ├── hooks/
    │   ├── useBuddySettings.ts                # Hook zarządzający konfiguracją fluent-buddy-settings-v1 w localStorage
    │   └── useBuddyMemory.ts                  # Hook zarządzający pamięcią długoterminową fluent-buddy-memory-v1
    │
    ├── utils/
    │   └── storage.ts                         # Domyślne dane (DEFAULT_PREFERENCES z Groq/Auto, 40 scenariuszy INITIAL_SCENARIOS), algorytm SRS
    │
    ├── data/                                  # Wbudowana baza 650 zwrotów angielskich z tłumaczeniami i kontekstem
    │   ├── index.ts                           # Agregacja ALL_PHRASES (650 zwrotów), getPhraseLevel(), matchesActivePhraseLevel()
    │   ├── phrasesA1.ts                       # Pakiet 1: 50 podstawowych zwrotów A1
    │   ├── phrasesA2.ts                       # Pakiet 1: 50 zwrotów A2
    │   ├── phrasesB1.ts                       # Pakiet 1: 50 zwrotów B1
    │   ├── phrasesB2.ts                       # Pakiet 1: 50 zwrotów B2
    │   ├── pack2Everyday.ts                   # Pakiet 2: 75 codziennych zwrotów (A1–B2)
    │   ├── pack2Business.ts                   # Pakiet 2: 75 zwrotów biznesowych (A1–B2)
    │   ├── pack2Travel.ts                     # Pakiet 2: 75 zwrotów podróżniczych (A1–B2)
    │   ├── pack2Social.ts                     # Pakiet 2: 75 zwrotów towarzyskich (A1–B2)
    │   ├── pack2Work.ts                       # Pakiet 2: 75 zwrotów zawodowych (A1–B2)
    │   └── pack2Personal.ts                   # Pakiet 2: 75 zwrotów osobistych/emocjonalnych (A1–B2)
    │
    ├── services/
    │   ├── voiceCapture.ts                    # Web Audio API VoiceCaptureSession (16 kHz mono WAV, kalibracja szumu, VAD, obliczanie SNR confidence)
    │   ├── buddyApi.ts                        # Klient HTTP/SSE dla /api/buddy/* automatycznie dołączający klucze Gemini + Groq i aiProvider
    │   ├── buddyStorage.ts                    # Niskopoziomowy odczyt/zapis i sanityzacja fluent-buddy-settings-v1 oraz fluent-buddy-memory-v1
    │   ├── aiService.ts                       # Syntezator TTS, verifyGeminiApiKey, verifyGroqKeyServer, fetchAvailableGroqModels
    │   ├── voiceCatalog.ts                    # Katalog 10 profili głosowych + klasyfikacja głosów systemowych przeglądarki
    │   ├── teachers.ts                        # Definicje 6 osobowości (PERSONALITY_PROMPTS), CORRECTION_INSTRUCTIONS, EXAMINER_MODIFIERS
    │   └── analysis.ts                        # Punktacja egzaminacyjna, WPM, analyzeLexicalAndExamProfile() (Radar CEFR A1-B2+ & 4-kryteriowy IELTS Band)
    │
    ├── components/
    │   ├── Header.tsx                         # Górny pasek nawigacji z selektorem CEFR, przełącznikiem PL/EN, Dark Mode i Ustawieniami
    │   ├── BottomNav.tsx                      # Dolna nawigacja mobilna (6 zakładek + badge licznika powtórek SRS „Do powtórki dziś”)
    │   ├── AiAvatar.tsx                       # Kompaktowy pasek awatara AI Buddy z animacją mówienia/słuchania i etykietą osobowości
    │   ├── BuddySettings.tsx                  # Panel przełączników Buddy Settings, edytor zainteresowań oraz Eksport/Import kopii JSON
    │   ├── StrictnessThresholdsEditor.tsx     # Współdzielony edytor widełek % dla 3 kolorów oceny wymowy (Czerwony/Żółty/Zielony) i STT
    │   ├── ReportView.tsx                     # Raport Sesji (Examiner Score, Arkusz 4 kryteriów IELTS Band 4.0-9.0, Radar Słownictwa CEFR, zamienniki A1->B2)
    │   └── TranscriptView.tsx                 # Interaktywny transkrypt rozmowy z podświetlaniem błędów inline i filtrami kategorii
    │
    └── views/
        ├── DashboardView.tsx                  # Ekran główny (postęp dzienny, streak, karta AI Buddy, Zwrot Dnia, skróty do powtórek SRS i raportów)
        ├── AiBuddyView.tsx                    # Rozmowa z AI Buddy (Groq/Gemini SSE, Hands-Free WAV+VAD, Timer Egzaminu, Mikro-Drill „🎙️ Powtórz”)
        ├── DailyPracticeView.tsx              # 5-krokowy trening dzienny + Power Drill z osobistej pamięci błędów i słów PL→EN z rozmów
        ├── PhrasebookView.tsx                 # Moje Zwroty (650+ zwrotów, SRS, tryb „🎧 Shadowing” z paskiem rytmu WPM, 3-kolorowy test wymowy, CSV)
        ├── ScenariosView.tsx                  # Symulator Egzaminu Ustnego na Czas (IELTS / FCE / Job Interview STAR) + 40 scenariuszy (A1–B2)
        ├── CustomTopicsView.tsx               # Generator własnych tematów konwersacji przez AI (/api/topics/generate z obsługą Groq/Gemini)
        ├── AnalyticsView.tsx                  # Historia raportów sesji, wykres trendów SVG (Wynik / WPM / Błędy) i statystyki zbiorcze
        └── SettingsView.tsx                   # Pełny ekran ustawień (Karta Groq LPU Voice Turbo gsk_..., Klucz Gemini, głosy, suwak ciszy, progi)
```

---

## 4. Przepływ Danych i Architektura Stanu (`src/App.tsx`)

### 4.1. Dwukierunkowa synchronizacja ustawień i kluczy AI
Aplikacja posiada dwa obiekty konfiguracyjne w `localStorage`, które są **automatycznie synchronizowane w `src/App.tsx`**:
1. `fluent-buddy-settings-v1` (zarządzany przez `useBuddySettings` -> `buddySettings: BuddySettings`):
   - `cefrLevel`: `'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'`
   - `correctionMode`: `'off' | 'soft' | 'balanced' | 'strict'`
   - `englishVariant`: `'American' | 'British'`
   - `wordRecoveryEnabled`: `boolean`
   - `memoryEnabled`: `boolean`
   - `analysisEnabled`: `boolean`
2. `fluent_buddy_preferences` (zarządzany w `App.tsx` -> `preferences: UserPreferences`):
   - `level` ↔ zawsze równy `buddySettings.cefrLevel`
   - `accent` (`'american' | 'british'`) ↔ zawsze zsynchronizowany z `buddySettings.englishVariant`
   - `correctionIntensity` (`'off' | 'gentle' | 'balanced' | 'strict'`) ↔ zawsze zsynchronizowany z `buddySettings.correctionMode` (`soft` -> `gentle`, pozostałe 1:1)
   - `apiKey` ↔ zapisywany również w `fluent_buddy_api_key` (klucz Google Gemini API)
   - `groqApiKey` ↔ zapisywany również w `fluent_buddy_groq_api_key` (darmowy klucz Groq LPU `gsk_...`)
   - `aiProvider` (`'auto' | 'groq' | 'gemini'`) oraz `groqModel` (`'llama-3.3-70b-versatile'`) ↔ odczytywane bezpośrednio przez `getClientProviderConfig()` w `src/services/buddyApi.ts`

### 4.2. Cykl życia rozmowy głosowej i tekstu w `AiBuddyView.tsx`
1. **Nagrywanie głosu (`VoiceCaptureSession`):**
   - Użytkownik mówi po angielsku i może wtrącać polskie słowa (np. *"Yesterday I bought a new samochód"*).
   - Po wykryciu ciszy (wg suwaka `silenceTimeoutSeconds`: `1.0s – 6.0s`) `VoiceCaptureSession` odcina nadmiarowy ogon ciszy (`>500 ms`), koduje nagranie do 16 kHz mono WAV (Base64) i wylicza `estimatedConfidence` (na bazie SNR).
2. **Dwujęzyczna transkrypcja (`POST /api/buddy/transcribe-bilingual`):**
   - Błyskawiczna bramka PCM `isLikelySilentWav` odrzuca ciszę w `<1 ms`.
   - Gdy aktywny jest silnik Groq (`aiProvider: 'auto' | 'groq'` z kluczem `gsk_...`), plik WAV trafia do **`whisper-large-v3-turbo`** na Groq LPU (~150 ms) z filtrem `no_speech_prob` i halucynacji napisów; w razie braku klucza Groq lub błędu płynnie przełącza się na model Gemini Audio.
3. **Odpowiedź AI Buddy (`POST /api/buddy/chat/stream` — SSE):**
   - Równolegle ze strumieniowaniem odpowiedzi modelu (Groq `llama-3.3-70b-versatile` lub Gemini `gemini-3.1-flash-lite` z automatycznym wzajemnym failoverem) serwer uruchamia detektor słów PL→EN (`extractRecoveredWordPairs` + `detectPolishWordsWithAI` na Groq `llama-3.1-8b-instant` lub Gemini `gemini-3.1-flash-lite`).
   - Klient odbiera tokeny w czasie rzeczywistym (`onChunk`), a `createStreamingSpeaker()` czyta kolejne zdania głosem lektora od razu po wykryciu kropki/znaku zapytania.
   - Po zakończeniu strumienia (`onDone`) wyłapane pary PL→EN wyświetlają się na zielonej karcie **„Chodziło Ci o...”** (wraz z przyciskiem **„🎙️ Powtórz”** do natychmiastowego mikro-drillu głosowego) oraz trafiają przez `handleSyncRecoveredWords` bezpośrednio do **My Phrasebook** (`nextReviewAt = dzisiaj`) i **`fluent-buddy-memory-v1`**.
4. **Zakończenie sesji i Raport (`handleFinish` -> `POST /api/buddy/analyze`):**
   - Kliknięcie przycisku **„Raport”** kończy sesję, oblicza lokalne metryki (`analyzeSessionMessages` oraz `analyzeLexicalAndExamProfile` w `src/services/analysis.ts`: 4-kryteriowy arkusz IELTS Band 4.0–9.0 + Radar Bogactwa Słownictwa CEFR `A1–B2+` + detektor nadużywanych słów A1), wywołuje `analyzeConversationWithBuddy` (`/api/buddy/analyze`), zapisuje raport w `sessions` i otwiera zakładkę **Raporty (`AnalyticsView` -> `ReportView`)**.

---

## 5. Jak Bezkolizyjnie Dodawać Nowe Funkcje (Playbook dla Claude AI)

### Scenariusz 1: Dodanie nowego endpointu AI na backendzie (z obsługą Hybrydy Groq + Gemini)
1. W `server.ts` zaimportuj narzędzia z `./server/buddy/model-quota` oraz `./server/buddy/groq.service`:
   - Użyj `resolveApiKey(req.body?.apiKey)` dla Gemini oraz `resolveGroqApiKey(req.body?.groqApiKey)` dla Groq.
   - Jeśli `aiProvider !== 'gemini' && groqApiKey`, wykonaj wywołanie przez `generateGroqChatCompletion()` z `server/buddy/groq.service.ts` w bloku `try/catch`, a w razie błędu (gdy `aiProvider !== 'groq'`) przejdź do `generateWithFallback(client, primaryModel, fallbackModel, params, effectiveApiKey)`.
   - Jeśli zaczynasz od Gemini (`aiProvider === 'gemini'` lub brak `groqApiKey`), użyj `generateWithFallback(...)`, a w bloku `catch` (gdy `groqApiKey` istnieje) wykonaj awaryjny fallback przez `generateGroqChatCompletion()`.
2. Dodaj funkcję kliencką w `src/services/buddyApi.ts` dołączając `...getClientProviderConfig()` (który automatycznie przesyła `aiProvider`, `groqApiKey` i `groqModel`).

### Scenariusz 2: Dodanie nowego ustawienia użytkownika
1. Jeśli ustawienie dotyczy zachowania AI w rozmowie (np. styl korekty, pamięć):
   - Dodaj pole do `BuddySettings` w `src/types/buddy.ts` oraz `server/buddy/buddy.types.ts`.
   - Ustaw wartość domyślną w `DEFAULT_BUDDY_SETTINGS` (`src/types/buddy.ts`) i walidację w `validateBuddySettings()` (`server/buddy/buddy.settings.ts`).
   - Uwzględnij pole w `buildBuddyPrompt()` (`server/buddy/buddy.prompt.ts`).
2. Jeśli ustawienie dotyczy interfejsu, silnika AI, głosu lub progów oceny:
   - Dodaj pole do `UserPreferences` w `src/types.ts` i `DEFAULT_PREFERENCES` w `src/utils/storage.ts`.
   - Dodaj pole do sanityzacji importu kopii zapasowej w `handleImportBackup` w `src/App.tsx` (pamiętając, by nigdy nie eksportować tajnych kluczy API w `handleExportBackup`).

### Scenariusz 3: Dodanie nowych zwrotów lub kategorii do Phrasebooka
1. Nowe zwroty dodawaj w `src/data/` i eksportuj przez `ALL_PHRASES` w `src/data/index.ts`.
2. Każdy zwrot musi mieć unikalne `id` (np. `p2-bus-a2-15` zawierające kod poziomu `a1`/`a2`/`b1`/`b2` lub jawne pole `level`), `phrase`, `translation`, `context`, `example`, `category`, `status: 'New'` i `correctUses: 0`.
3. `src/App.tsx` automatycznie scali nowe zwroty z `INITIAL_PHRASES` z zapisanym stanem `localStorage` użytkownika przy starcie aplikacji (oraz po kliknięciu *„Synchronizuj bazę zwrotów”* w Ustawieniach) bez kasowania postępów SRS.

### Scenariusz 4: Dodanie nowych tekstów do interfejsu (Dwujęzyczność PL / EN)
1. Dodaj klucz tłumaczenia jednocześnie do obiektu `pl` oraz `en` w `src/i18n/translations.ts`.
2. W komponencie React użyj `const { t } = useLanguage();` i wywołaj `t('twoj.klucz')`.

---

### Scenariusz 5: Protokół Wydania Nowej Wersji i Aktualizacji Mobilnej OTA (OBOWIĄZKOWE PRZY KAŻDYM WYDANIU WERSJI!)
Gdy użytkownik prosi o wydanie nowej wersji (np. `3.21.8`, `3.21.9` itd.) lub wysłanie zmian na GitHub, **ZAWSZE** przestrzegaj poniższej procedury:
0. **OBOWIĄZKOWA KOPIA ZAPASOWA POPRZEDNIEGO RELEASE PRZED WYSŁANIEM NA GITHUB:**
   - **Zawsze przed wysłaniem nowej wersji na GitHub (oraz przed nadpisaniem manifestu wydania) wykonaj kopię zapasową poprzedniego wydania!**
   - Odbywa się to automatycznie na trzech poziomach:
     1. **W skrypcie budującym (`bash android-apk/build-apk.sh`):** Krok `0/6` odczytuje wersję poprzedniego wydania z `public/ota-manifest.json`, kopiuje poprzedni manifest do `backups/releases/ota-manifest-v<POPRZEDNIA_WERSJA>-backup-<DATA>.json` oraz tworzy pełne archiwum `backups/releases/release_backup_v<POPRZEDNIA_WERSJA>_before_v<NOWA_WERSJA>_<DATA>.tar.gz`.
     2. **W backendzie (`createPreGitHubReleaseBackup` w `server/otaUpdate.service.ts`):** Wywoływana automatycznie na początku `performGitCommitAndPush()` (`POST /api/app-update/push-github` oraz `POST /api/app-update/backup-before-push`) przed jakimkolwiek `git commit` lub `git push`.
     3. **W kliencie (`pushBundledFilesDirectlyToGitHubApi` w `src/components/AppUpdateCard.tsx`):** Przed wysłaniem nowych plików przez GitHub REST API odczytuje aktualny `public/ota-manifest.json` z GitHuba, tworzy na GitHubie tag `refs/tags/backup-v<POPRZEDNIA_WERSJA>-<DATA>` wskazujący na poprzedni commit, zapisuje kopię manifestu w repozytorium pod `backups/releases/ota-manifest-v<POPRZEDNIA_WERSJA>.json` oraz wywołuje lokalny backup `.tar.gz` na serwerze.
1. **`server/otaUpdate.service.ts`:**
   - Zmień `APP_RELEASE_VERSION = 'X.Y.Z'`, `APP_RELEASE_BUILD_LABEL = 'DDMMYY-HHMM'` oraz zwiększ `APP_RELEASE_BUILD` (np. `3280`).
2. **`src/components/AppUpdateCard.tsx`:**
   - Zmień `BUNDLED_APP_VERSION = 'X.Y.Z'` oraz `BUNDLED_BUILD_LABEL = 'DDMMYY-HHMM'`.
   - **WAŻNA REGUŁA UX:** Kliknięcie lewej ikony odświeżania (`RefreshCw` -> `handleCheckVersionOnly`) **jedynie sprawdza dostępność nowej wersji** (łączy się z GitHub `mateosai777/Fluent-Buddy` oraz serwerem i wyświetla komunikat), ale **NIGDY nie uruchamia automatycznej instalacji**. Instalacja następuje wyłącznie po kliknięciu przycisku **„Aktualizuj i zrestartuj”** (`handlePullFromGitHubAndApply`).
3. **`src/views/SettingsView.tsx` oraz `src/components/AndroidS22InstallCard.tsx`:**
   - Zaktualizuj etykietę wersji w nagłówku Ustawień (`vX.Y.Z (build DDMMYY-HHMM)`) oraz na karcie instalacji Android (`FluentBuddy-Android.apk · vX.Y.Z`). Nazwa pliku APK to zawsze **`FluentBuddy-Android.apk`** (bez dopisku Samsung S22).
4. **Natywny Pakiet Android (`android-apk/` i `twa-manifest.json`):**
   - `android-apk/AndroidManifest.xml`: ustaw `android:versionCode` oraz `android:versionName="X.Y.Z"`.
   - `android-apk/src/app/fluentbuddy/s22/MainActivity.java`: w `getInstalledOrOtaVersion()` ustaw domyślny fallback `return "X.Y.Z";`.
   - `android-apk/build-apk.sh` oraz `twa-manifest.json`: ustaw `APP_VERSION="X.Y.Z"`.
5. **Obowiązkowe przebudowanie manifestów OTA (`public/ota-manifest.json` i `dist/ota-manifest.json`) oraz APK:**
   - Uruchom komendę: **`bash android-apk/build-apk.sh`** (NIE używaj interaktywnego `build-android-s22-apk.sh` z Bubblewrap!).
   - Skrypt `android-apk/build-apk.sh` najpierw tworzy kopię zapasową poprzedniego release w `backups/releases/`, następnie wykonuje `npm run build`, zapisuje świeży `public/ota-manifest.json` i `dist/ota-manifest.json` z nową wersją `X.Y.Z` i sumami SHA-256 wszystkich plików `dist/assets/*`, a także kompiluje i podpisuje `public/FluentBuddy-Android.apk` oraz `dist/FluentBuddy-Android.apk`.

---

## 6. Lista Kontrolna Przed Zakończeniem Każdego Zadania (Pre-Flight Checklist)

Przed zgłoszeniem gotowości zmian użytkownikowi zawsze upewnij się, że:
- [ ] **Przed wysłaniem nowej wersji na GitHub wykonano kopię zapasową poprzedniego wydania w `/backups/releases/`** (oraz snapshot/tag poprzedniego wydania na GitHubie).
- [ ] `npm run lint` (`tsc --noEmit`) przechodzi bez ani jednego błędu TypeScript.
- [ ] `npm run build` (`vite build`) buduje paczkę produkcyjną bez błędów.
- [ ] Po każdej zmianie wersji uruchomiono `bash android-apk/build-apk.sh`, a pliki `public/ota-manifest.json` i `dist/ota-manifest.json` zawierają aktualny numer wersji `"version": "X.Y.Z"`.
- [ ] Żaden plik nie importuje ani nie wywołuje wycofanych modeli `gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*` ani `gemini-3.5-transcribe`.
- [ ] W `PhrasebookView.tsx` lista `scopedPhrases` zachowuje stabilną kolejność i nie sortuje zaliczonych zwrotów na dół.
- [ ] Wszelkie istotne zmiany architektoniczne zostały dopisane z aktualną datą i godziną (`YYYY-MM-DD HH:mm`) do pliku `/TODO.md`.

