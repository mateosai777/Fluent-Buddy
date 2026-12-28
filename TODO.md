# TODO.md – Pełny Kontekst, Historia Zmian, Architektura i Instrukcja Odtworzenia Fluent Buddy

> **Ostatnia aktualizacja:** `2026-12-28` (**`v3.31.2`**, Build **`4302`**, `APP_BUILD_LABEL = '281226-0039'`)  
> **Punkty przywracania (Archiwa wydań `.tar.gz`):** `/backups/releases/fluent_buddy_v<VERSION>_build<NUMBER>_<TIMESTAMP>.tar.gz` (tworzone automatycznie przy każdym `bash android-apk/build-apk.sh`) oraz archiwum bazowe `/backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz` ([`/BACKUP_2026-12-02_01-38.md`](./BACKUP_2026-12-02_01-38.md)).

Dokument zawiera kompletny zapis krok po kroku wszystkich zrealizowanych etapów budowy aplikacji **Fluent Buddy – AI English Speaking Coach** (Etapy 1–29), listę wdrożonych zmian architektonicznych, kompletną mapę plików oraz instrukcję 1:1 odtworzenia całego systemu od zera.
> **Dokumenty identyfikacyjne dla AI i programistów:** Zobacz również **[`/CLAUDE.md`](./CLAUDE.md)** (instrukcje systemowe dla AI i protokół odtworzenia aplikacji 1:1), **[`/PROJECT_IDENTITY.md`](./PROJECT_IDENTITY.md)** (pełna specyfikacja techniczna wszystkich plików, funkcji, endpointów API i algorytmów) oraz **[`/INSTALACJA_ANDROID_S22.md`](./INSTALACJA_ANDROID_S22.md)** (instrukcja instalacji APK na Samsung Galaxy S22 i aktywacji w Android Auto Audi A4 B9.5 2023 MIB3).

---

## 1. Streszczenie Technologiczne (Tech Stack)

- **Frontend**: React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + Lucide React (ikony) + `vite-plugin-pwa` (Progressive Web App).
- **Backend**: Node.js + Express (`server.ts`) działający jako jednolite proxy API dla Google Gemini (`@google/genai`) z automatycznym zarządzaniem limitami modeli (`server/buddy/model-quota.ts`).
- **Obsługa Głosu (Voice & Speech)**:
  - *Czat AI Buddy (EN + PL)*: Czyste nagrywanie audio przez `Web Audio API` (`VoiceCaptureSession` — 16 kHz mono WAV + adaptacyjny detektor ciszy VAD + żywy pasek poziomu głosu) z płynnym suwakiem czasu ciszy (`1,0s – 6,0s` co `0,2s`) oraz dwujęzyczną transkrypcją AI (`/api/buddy/transcribe-bilingual`) w trybie **Hands-Free** i pod przyciskiem mikrofonu.
  - *Trening wymowy (Moje Zwroty i Trening Dzienny)*: Przeglądarkowe `Web Speech API` (`SpeechRecognition` / `webkitSpeechRecognition`) z pomiarem tempa mówienia (**WPM**) i pewności rozpoznania słów (**Word-Confidence**).
  - *Text-to-Speech (TTS)*: `window.speechSynthesis` z wyborem głosu lektora (katalog 10 profili + wszystkie głosy urządzenia), akcentu (`American` / `British`), prędkości (`0.75x` – `1.15x`) oraz barwy głosu (`speechPitch`).
- **Baza Danych i Pamięć (Persistence)**:
  - `localStorage` w przeglądarce z separacją kluczy dla ustawień Buddy'ego, pamięci długoterminowej, słownika zwrotów oraz historii raportów sesji (`sessionStorage` dla aktywnej rozmowy w trakcie zmiany zakładek).

---

## 2. Krok po kroku: Jak powstawała aplikacja (Zrealizowane Etapy)

### Etap 1: Fundament UI, Nawigacja Mobilna i Dashboard
- [x] Stworzenie responsywnego układu aplikacji z górnym paskiem `Header.tsx` (wszystkie ikony i selektor poziomu CEFR w jednej linii) oraz dolną nawigacją `BottomNav.tsx`.
- [x] Obsługa trybu jasnego i ciemnego (`darkMode`) synchronizowana z klasą `dark` na elemencie `<html>`.
- [x] Widok **Dashboard (`DashboardView.tsx`)**: dzienny cel w minutach, streak dni nauki, zwrot dnia oraz szybkie przejście do rozmowy z AI Buddy.

### Etap 2: Ekran Rozmowy z AI Buddy (`AiBuddyView.tsx`) i Ergonomia Głosowa
- [x] Zmniejszenie awatara (`AiAvatar.tsx`) do kompaktowego paska poziomego oraz powiększenie okna kontekstowego czatu (`flex-1 min-h-0`).
- [x] Usunięcie sztucznego komunikatu powitalnego na starcie rozmowy — czat uruchamia się czysty, a przy awatarze widnieje wyłącznie czytelne oznaczenie aktywnego stylu, np. **`AI Buddy (Friendly)`**.
- [x] Wdrożenie trybu **Hands-Free (Live)** z regulowanym czasem ciszy przed odpowiedzią AI (**Silence Timeout**: `3s`, `5s`, `8s`, `10s`), aby AI nie przerywało użytkownikowi w połowie zdania.
- [x] Szuflada szybkiej konfiguracji na ekranie rozmowy (*Konfiguruj*) pozwalająca przełączać poziom CEFR, tryb korekty (`Off`, `Soft`, `Balanced`, `Strict`), przełączniki `Gentle Word Recovery`, `Conversation Memory`, `Language Analysis`, osobowość oraz `Examiner Level`.

### Etap 3: Baza 200 Zwrotów, Daily Practice, My Phrasebook i 40 Scenariuszy
- [x] **Baza 200 zwrotów (`src/data/phrasesA1.ts` – `phrasesB2.ts`)**: po 50 praktycznych zwrotów na każdy poziom `A1`, `A2`, `B1`, `B2` wraz z przyciskiem synchronizacji w Ustawieniach.
- [x] **Daily Practice (`DailyPracticeView.tsx`)**: 5-etapowy trening dzienny ze zmniejszoną czcionką zwrotu (`text-[19px] sm:text-[24px]`) oraz zmniejszoną czcionką tłumaczenia (`text-[13px]`) o ok. 5px dla lepszej czytelności na smartfonach.
- [x] **My Phrasebook (`PhrasebookView.tsx`)**:
  - Automatyczne filtrowanie zwrotów według aktualnie wybranego poziomu CEFR (`A1`, `A2`, `B1`, `B2`) z opcją przełączenia na `Wszystkie`.
  - Przycisk **„Już umiem” (`Mastered`)** oraz zaliczenie ćwiczenia wymowy pozostawia zwrot **w tym samym miejscu na liście** i wyraźnie podświetla go na zielono (bez przekreślenia), z przyciskiem **„Powtórz wymowę”** do wielokrotnych powtórek.
  - Nagrywanie własnego głosu (`MediaRecorder`) podczas ćwiczenia wymowy z przyciskiem **„Odsłuchaj siebie”** oraz pomiarem **Pewności siebie (0–100%)** i rygorem zaliczenia zsynchronizowanym z **Trybem Egzaminatora** w Ustawieniach (`low`: 60%/50%, `medium`: 75%/65%, `high`: 90%/78%).
- [x] **Scenarios (`ScenariosView.tsx`, `src/utils/storage.ts`)**: 40 scenariuszy konwersacyjnych — dokładnie po 10 scenariuszy dla każdego poziomu `A1`, `A2`, `B1` oraz `B2` (maksymalny poziom B2) z dymkami tłumaczeń kluczowych zwrotów po najechaniu/kliknięciu.

### Etap 4: Raport Sesji (`/sessions/[id]`), Transkrypt, Wymowa i Tryb Egzaminatora (Sprint A, B, C)
- [x] **Sprint A – Transkrypt rozmowy (`src/components/TranscriptView.tsx`)**:
  - Pełny zapis wiadomości `user` i `model` w `ReportView.tsx`.
  - Dokładne podświetlanie błędnych fragmentów (`mistake.original`) bezpośrednio wewnątrz dymków wypowiedzi użytkownika wraz z dymkiem wyjaśnienia po polsku i poprawną wersją (`mistake.correction`).
  - Filtry kategorii błędów nad transkryptem: `Wszystkie`, `Grammar`, `Collocation`, `Vocabulary`, `Style`.
- [x] **Sprint B – Sekcja Wymowy i Płynności (`src/services/analysis.ts`, `ReportView.tsx`)**:
  - Obliczanie **Speaking Rate (WPM – słowa na minutę)** dla każdej wypowiedzi głosowej.
  - Odczyt **Word-Confidence (`0–100%`)** z silnika Web Speech API.
  - Automatyczna detekcja **Fluency Markers** (np. *to be honest*, *actually*, *on the other hand*) w wypowiedziach użytkownika.
  - Jawna nota techniczna w raporcie wyjaśniająca różnicę pomiędzy pomiarem WPM/Confidence w Web Speech API a zewnętrzną analizą fonemową.
- [x] **Sprint C – Tryb Egzaminatora (`examiner_level`: `low` / `medium` / `high`)**:
  - Definicja modyfikatorów w `src/services/teachers.ts` oraz progów punktowych i wag błędów w `src/services/analysis.ts` (`EXAMINER_SCORING_CONFIG`).
  - Możliwość dynamicznego przełączania podglądu skali egzaminatora (`Low` / `Medium` / `High`) bezpośrednio wewnątrz Raportu Sesji.

### Etap 5: Zarządzanie Kluczem API, Modelami Gemini (Primary + Fallback) i Własnym Promptem
- [x] **Weryfikacja klucza Gemini API na żywo (`SettingsView.tsx`, `/api/verify-key`)**:
  - Podczas wpisywania klucza pole podświetla się **na zielono** (gdy klucz pasuje i działa) lub **na czerwono** z komunikatem błędu (gdy klucz jest błędny).
- [x] **Wybór modelu podstawowego i zapasowego (`Primary Model` + `Fallback Model`)**:
  - Automatyczny mechanizm failover na backendzie (`generateWithModelFallback`): gdy główny model (np. `gemini-2.5-flash`) zwróci błąd lub przekroczy limit, serwer automatycznie ponawia zapytanie na modelu zapasowym (np. `gemini-2.5-pro`).
  - Przycisk **„Odśwież listę dostępnych modeli”** (`/api/models`) pobierający listę dostępnych modeli Gemini z API Google.
- [x] **Karta „Osobowość & Prompt dla AI Buddy” (`SettingsView.tsx`)**:
  - Szybki wybór osobowości (`Friendly`, `Native`, `Patient`, `Business`, `Travel`, `Funny`).
  - Checkbox *„Korzystaj z ustawionego własnego promptu dla AI Buddy”* oraz pole tekstowe z przyciskiem wklejania wzorca wybranej osobowości.
  - Automatyczny powrót do standardowego promptu systemowego, gdy pole jest puste lub checkbox odznaczony.

### Etap 6: Architektura Rozdzielonego Silnika Buddy, Gentle Word Recovery i Pamięci
- [x] **Rozdzielenie silnika rozmowy od analityka językowego**:
  - `/api/buddy/chat` (`server/buddy/buddy.service.ts`, `server/buddy/buddy.prompt.ts`, `server/prompts/buddy.system.txt`) obsługuje wyłącznie szybką, naturalną rozmowę (*Friend First, Language Companion Second*).
  - `/api/buddy/analyze` (`server/buddy/buddy.analyst.ts`, `server/prompts/buddy.analyst.txt`) uruchamia się **asynchronicznie dopiero po zakończeniu rozmowy** (gdy `analysisEnabled === true`).
- [x] **Panel Buddy Settings (`src/components/BuddySettings.tsx`, `src/hooks/useBuddySettings.ts`)**:
  - Domyślna konfiguracja zapisywana natychmiast w `localStorage` (`fluent-buddy-settings-v1`):
    - `cefrLevel`: `"A2"`
    - `correctionMode`: `"soft"`
    - `wordRecoveryEnabled`: `true`
    - `memoryEnabled`: `true`
    - `analysisEnabled`: `true`
- [x] **Gentle Word Recovery + Słownik 230+ Polskich Słów + Baza 200 Zwrotów (`server/buddy/buddy.word-recovery.ts`)**:
  - Rozpoznawanie polskich słów wtrąconych w zdania angielskie (zarówno z polskimi znakami, jak i bez nich dzięki `stripPolishDiacritics`).
  - Połączenie słownika 230+ słów z bazą 200 zwrotów aplikacji (`ALL_PHRASES` z `src/data`).
  - Automatyczne dodawanie wyłapanych par PL→EN jednocześnie do **My Phrasebook** (jako nowe fiszki do powtórek) oraz do pamięci **`fluent-buddy-memory-v1`** (`wordReplacements` ze śledzeniem częstotliwości `frequency` i stopnia opanowania `mastery`: `new` → `developing` → `familiar`).
- [x] **Integracja Language Analyst z Raportem Sesji (`ReportView.tsx`)**:
  - Wyświetlanie w Raporcie Sesji kart: *Co poszło świetnie (`positive_observations`)*, *Gentle Word Recovery PL→EN (`polish_word_replacements`)*, *Warto użyć następnym razem (`useful_expressions`)* oraz *Sugestia poziomu CEFR (`suggested_cefr_adjustments`)*.

### Etap 7: PWA oraz Dokumentacja (`/install.md`, `/README.md`, `/TODO.md`)
- [x] Konfiguracja Progressive Web App (`vite.config.ts`, `public/icon.svg`, `src/components/PWAInstallButton.tsx` w nagłówku i Ustawieniach).
- [x] Stworzenie szczegółowej instrukcji instalacji na Web, komputerach, Androidzie i iOS (w tym generowanie pliku `.apk`) w pliku **`/install.md`**.
- [x] Stworzenie pełnej dokumentacji konfiguracji, zależności między ustawieniami oraz mapy edycji plików kodu w **`/README.md`**.

### Etap 8: Pakiet 5 Usprawnień Konwersacyjnych, Głosowych i Pamięci (Zrealizowane)
- [x] **1. Aktywne Wyzwanie Scenariusza i Własnego Tematu (`ActiveScenarioContext`)**:
  - Połączenie przycisków **„Rozpocznij Symulację”** (`ScenariosView.tsx`) oraz **„Practice This Topic with Buddy”** (`CustomTopicsView.tsx`) z widokiem `AiBuddyView.tsx` oraz silnikiem `/api/buddy/chat` (`server/buddy/buddy.prompt.ts` ze zmienną `{{SCENARIO_CONTEXT}}`).
  - Wyświetlanie nad oknem rozmowy paska **Active Scenario Challenge** z docelowymi zwrotami (`keyPhrases`), które automatycznie odhaczają się na zielono (`✓`), gdy użytkownik użyje ich w rozmowie.
- [x] **2. Interaktywne Fiszki Głosowe w `My Phrasebook` (`Ćwicz wymowę`)**:
  - Dodanie na każdej karcie zwrotu w `PhrasebookView.tsx` przycisku **„Ćwicz wymowę”** uruchamiającego `SpeechRecognition` (Web Speech API).
  - Weryfikacja wymowy na żywo z prezentacją rozpoznanej transkrypcji i wyniku **STT Confidence (%)**, automatyczną inkrementacją `correctUses` (awans statusu fiszki `Practicing` → `Familiar` → `Mastered`) oraz awansem stopnia opanowania słowa (`new` → `developing` → `familiar`) w `fluent-buddy-memory-v1`.
- [x] **3. Przycisk „💡 Podpowiedź” na żywo podczas rozmowy (`POST /api/buddy/hints`)**:
  - Dodanie w `AiBuddyView.tsx` przycisku **„💡 Podpowiedź”** generującego 2 naturalne propozycje odpowiedzi po angielsku dopasowane do poziomu CEFR użytkownika wraz z polskim tłumaczeniem, przyciskiem **Odsłuchaj (TTS)** oraz **Użyj (Wyślij)**.
- [x] **4. Zarządzanie Pamięcią Buddy'ego w Ustawieniach (Edytor Zainteresowań + Eksport/Import JSON)**:
  - Możliwość ręcznego dodawania (`+ Dodaj`) i usuwania (`×`) tagów zainteresowań (`interests`) bezpośrednio w `BuddySettings.tsx`.
  - Przyciski **Eksportuj JSON** oraz **Importuj JSON** pozwalające jednym kliknięciem pobrać lub przywrócić pełną kopię zapasową (`BuddySettings`, `BuddyMemory`, `My Phrasebook`, `Custom Topics`, `UserPreferences`).
- [x] **5. Zapisywanie Zwrotów z Wypowiedzi AI Buddy Jednym Kliknięciem (`+ Phrasebook` / `POST /api/buddy/translate-phrase`)**:
  - Przycisk **`+ Phrasebook`** pod każdą odpowiedzią AI Buddy w `AiBuddyView.tsx` (obsługujący zaznaczony kursorem fragment tekstu lub całą wypowiedź), który automatycznie tłumaczy zwrot przez Gemini API i zapisuje go jako nową fiszkę w **My Phrasebook**.

### Etap 9: Rozbudowany Katalog Głosów Systemowych i Usprawnienia Wymowy w My Phrasebook (Zrealizowane)
- [x] **Katalog 10 Profili Lektorów + Przeglądarka Wszystkich Głosów Urządzenia (`src/services/voiceCatalog.ts`, `SettingsView.tsx`)**:
  - 10 gotowych profili (US, UK, AU, IE, wolny lektor A1–A2) oraz pełna lista głosów systemowych z filtrami regionu, płci i jakości HD/Natural, wyszukiwarką, odsłuchem próbki oraz suwakami prędkości (`speechRate`) i barwy głosu (`speechPitch`) — całkowicie bez limitów API.
- [x] **My Phrasebook: Stała Pozycja + Zielone Podświetlenie + Nagrywanie Własnego Głosu (`PhrasebookView.tsx`, `App.tsx`)**:
  - Zaliczone zwroty zostają na swoim miejscu (brak sortowania na koniec listy), podświetlają się na zielono i mają przycisk **„Powtórz wymowę”**.
  - Podczas ćwiczenia wymowy aplikacja nagrywa głos użytkownika (`MediaRecorder`) z możliwością natychmiastowego odsłuchu (**„Odsłuchaj siebie”**), liczy **Pewność siebie (0–100%)** i stosuje progi zaliczenia zsynchronizowane z ustawieniem `examinerLevel`.

### Etap 10: Optymalizacja Rozmowy Głosowej — Zero Zacinania po 2–3 Turach i Streaming SSE (Zrealizowane)
- [x] **1. Niskie Opóźnienie Modelu (`thinkingBudget: 0` / `ThinkingLevel.LOW|MINIMAL` + Zwięzły Styl Voice)**:
  - W `server/buddy/buddy.service.ts` oraz `server.ts` skonfigurowano `buildVoiceModelConfig()`: wyłączenie narzutu thinking na `gemini-2.5-flash` / `gemini-2.5-flash-lite` (`thinkingBudget: 0`, `maxOutputTokens: 280`), `ThinkingLevel.MINIMAL` dla serii `3.1-flash-lite` oraz `ThinkingLevel.LOW` dla `gemini-4-*`. Eliminuje to 10–25 s zawieszenia modelu od 2.–3. tury.
- [x] **2. Odporny Łańcuch Fallback + Twardy Timeout + Automatyczny Retry**:
  - Łańcuch modeli: `primaryModel` → `gemini-2.5-flash-lite` → `gemini-3.1-flash-lite` → `fallbackModel`.
  - Per-attempt timeout (`14s` dla zwykłego żądania, `12s` na pierwszy token i `10s` watchdog pomiędzy chunkami w streamingu) oraz 1× szybki retry (`900ms` backoff) dla błędów `429 / 503`.
  - Przycisk **„Anuluj”** podczas generowania oraz **„Spróbuj ponownie”** przy błędzie.
- [x] **3. Naprawa Historii, Blokada Podwójnych Zapytań i Synchronizacja Hands-Free (`AiBuddyView.tsx`)**:
  - Zastosowanie `messagesRef`, `isLoadingRef`, `isSpeakingRef`, `isHandsFreeRef` i `handleSendRef` (eliminacja *stale closures* po 2–3 turach w trybie głosowym).
  - Blokada równoczesnych zapytań (`if (isLoadingRef.current) return`), automatyczne odfiltrowywanie komunikatów błędów z historii oraz scalanie powtórzonych ról (`user`/`model`) na backendzie (`buildNormalizedContents`).
  - Synchronizacja pauzowania i wznawiania mikrofonu Hands-Free z rzeczywistym zdarzeniem `onEnd` syntezatora mowy (z watchdogiem bezpieczeństwa dla przeglądarek mobilnych i 260 ms buforem anty-echo).
- [x] **4. Okno Kroczące Historii (Rolling Context) i Kompaktowa Pamięć (`server/buddy/buddy.prompt.ts`)**:
  - Przycinanie historii do ostatnich **10 wiadomości** (5 par rozmowy) po stronie klienta i serwera (oraz podniesienie walidacji limitu historii na serwerze do 100, aby długie rozmowy nigdy nie zwracały `HTTP 400`).
  - Funkcja `formatCompactMemory()` zastępująca pełny `JSON.stringify(memory)` zwięzłym streszczeniem zainteresowań, bieżących tematów i ostatnich 6 słówek PL→EN.
- [x] **5. Streaming Odpowiedzi na Żywo (SSE `/api/buddy/chat/stream`) + Kolejka Lektora Zdanie po Zdaniu**:
  - Nowy endpoint `POST /api/buddy/chat/stream` (`streamBuddyReply`) strumieniujący tekst słowo po słowie do `AiBuddyView.tsx` (`streamMessageToBuddy` w `src/services/buddyApi.ts`).
  - Funkcja `createStreamingSpeaker()` w `src/services/aiService.ts` rozpoczyna czytanie głosem (TTS) natychmiast po zakończeniu pierwszego zdania w strumieniu, radykalnie skracając czas reakcji głosowej Buddy'ego.

### Etap 11: Audyt Aplikacji — Poprawki Stabilności, Bezpieczeństwa, UX i Wydajności (Zrealizowane)
- [x] **1. Zachowanie aktywnego czatu AI Buddy przy zmianie zakładek (`App.tsx`, `AiBuddyView.tsx`)**:
  - Stan bieżącej rozmowy podniesiono do `App.tsx` i powiązano z `sessionStorage` (`fluent_buddy_active_chat`), dzięki czemu przejście do *My Phrasebook* lub *Ustawień* nie kasuje rozmowy. Dodano przycisk **„Nowa”** do ręcznego resetu czatu.
- [x] **2. Naprawa `DailyPracticeView.tsx` (brak przetasowywania w trakcie sesji + realne sprawdzanie zdania + dyktowanie głosowe)**:
  - Usunięto błąd restartu 5-krokowej sesji przy aktualizacji `phrases`, wprowadzono tasowanie Fisher-Yates, weryfikację użycia zwrotu w zdaniu użytkownika (`Sprawdź zdanie`), dyktowanie mikrofonem oraz przekazywanie pełnych ustawień głosu (`speechPitch`).
- [x] **3. Deterministyczny „Zwrot dnia” na Dashboardzie i deduplikacja Phrasebooka (`App.tsx`, `DashboardView.tsx`)**:
  - Zwrot dnia jest stały w ramach bieżącej daty i wybranego poziomu CEFR, funkcja `handleAddPhrase` blokuje duplikaty, a przycisk na Dashboardzie rozpoznaje, czy zwrot jest już zapisany w słowniku.
- [x] **4. Prawdziwe tłumaczenie AI w modalu „Dodaj nowy zwrot” i lepsze komunikaty mikrofonu (`PhrasebookView.tsx`)**:
  - Usunięto zaślepkę `'Tłumaczenie automatyczne wygenerowane przez AI'` — modal ma pole tłumaczenia, opcjonalne zdanie przykładowe oraz przycisk **„Przetłumacz AI”** (z automatycznym tłumaczeniem przy zapisie). Dodano czytelne polskie komunikaty przy błędach mikrofonu na smartfonach.
- [x] **5. Realne, dynamiczne statystyki Dashboardu (`App.tsx`, `src/types.ts`, `src/utils/storage.ts`)**:
  - Wyzerowano startowe wartości demonstracyjne, `phrasesMastered` liczone jest na żywo ze stanu `phrases`, minuty dzienne resetują się po północy (`lastActiveDate`), a seria dni (`streakDays`) aktualizuje się automatycznie przy kolejnych dniach aktywności.
- [x] **6. Utwardzenie Language Analyst (`server/buddy/buddy.analyst.ts`) i serwerowego JSON (`server.ts`)**:
  - Bezpieczne parsowanie JSON (odporne na bloki markdown), 20-sekundowy timeout, szybki łańcuch modeli fallback (`thinkingBudget: 0`), limit wielkości ładunku `express.json({ limit: '512kb' })` oraz per-IP rate limiting (60 żądań/min) na `/api/*`.
- [x] **7. Higiena bezpieczeństwa kopii zapasowej JSON i brak zbędnej weryfikacji klucza (`App.tsx`, `SettingsView.tsx`)**:
  - Eksport JSON (`handleExportBackup`) celowo pomija `apiKey`, a import (`handleImportBackup`) waliduje i przyjmuje tylko dozwolone pola. Zakładka *Ustawienia* nie wywołuje już zbędnego `/api/verify-key` przy każdym otwarciu karty.
- [x] **8. Lazy-loading drugorzędnych widoków (`App.tsx`)**:
  - `ScenariosView`, `CustomTopicsView`, `AnalyticsView` oraz `SettingsView` ładowane są leniwie (`React.lazy` + `Suspense`), co przyspiesza start aplikacji na smartfonach.

### Etap 12: Dwujęzyczność (PL / EN), Bezpośredni Dostęp do Raportów, Wykresy, Generator AI Tematów, SRS i Auto-Start Scenariuszy (Zrealizowane)
- [x] **1. Pełna Dwujęzyczność Interfejsu (`PL` / `EN`) (`src/i18n/translations.ts`, `src/i18n/LanguageContext.tsx`, `Header.tsx`, `SettingsView.tsx`)**:
  - Typowany słownik tłumaczeń PL/EN z natychmiastowym przełącznikiem **`PL | EN`** w górnym pasku `Header.tsx` oraz w karcie ustawień `SettingsView.tsx` (zapis w `preferences.uiLanguage` oraz eksport/import JSON).
  - Wszystkie główne ekrany (nawigacja, Dashboard, AI Buddy, Trening dzienny, Scenariusze, Moje Zwroty, Własne Tematy, Raporty i Transkrypt) reagują natychmiast na zmianę języka, podczas gdy treść nauki pozostaje po angielsku.
- [x] **2. Bezpośredni Dostęp do Raportów + Wykres Postępów + Pętla Ćwiczenia Błędów (`BottomNav.tsx`, `DashboardView.tsx`, `AnalyticsView.tsx`, `ReportView.tsx`)**:
  - Nowa zakładka **Raporty / Reports** w dolnej nawigacji (`BottomNav.tsx`) oraz karta szybkiego dostępu **Raporty Sesji** na Dashboardzie.
  - Realny łączny czas rozmów (`sessions.reduce`), interaktywny wykres SVG trendów (**Wynik % / Tempo WPM / Błędy**), usuwanie sesji z 2-stopniowym potwierdzeniem oraz czysty stan pusty.
  - Przycisk **„+ Dodaj do Zwrotów”** i odsłuch audio przy `useful_expressions` w Raporcie oraz przycisk **„Przećwicz te błędy z AI Buddy”** uruchamiający dedykowany tryb `mistake_drill` w `AiBuddyView.tsx`.
- [x] **3. Prawdziwy Generator AI dla Własnych Tematów (`POST /api/topics/generate`, `CustomTopicsView.tsx`)**:
  - Usunięto statyczny szablon i wdrożono serwerowy generator Gemini ze schematem JSON (`responseSchema`), generujący dopasowane do poziomu CEFR zwroty, polskie tłumaczenia, przyciski audio oraz pytania konwersacyjne + 2-stopniowe usuwanie tematów.
- [x] **4. Scenariusze: Status Ukończenia, Mobilne Tłumaczenia z Audio i Auto-Start Rozmowy (`ScenariosView.tsx`, `AiBuddyView.tsx`)**:
  - Śledzenie ukończonych scenariuszy (`completedScenarioIds`), mobilna szuflada kliknięcia zwrotu (tłumaczenie + TTS), czysty reset czatu przy starcie scenariusza/tematu/treningu błędów oraz automatyczne powitanie AI Buddy w roli.
- [x] **5. My Phrasebook: Inteligentne Powtórki SRS, Edycja/Usuwanie i Eksport CSV (`PhrasebookView.tsx`, `src/utils/storage.ts`)**:
  - System interwałów SRS (`1d → 3d → 7d → 14d → 30d`), kolejka **„Do powtórki dziś”** (z licznikiem na Dashboardzie i w dolnym menu), przełącznik **Poziom / Wszystkie poziomy**, edycja i usuwanie własnych zwrotów oraz eksport CSV (UTF-8 BOM dla Anki) przy zachowaniu stałej kolejności kart i zielonego podświetlenia zaliczonych zwrotów.

### Etap 13: Naprawa Hands-Free, Paczka 450 Nowych Zwrotów (650 łącznie) i Konfigurowalne Progi Rygoru 3 Kolorów (Zrealizowane)
- [x] **1. Usunięcie nieaktywnego przycisku „Zainstaluj” (`Header.tsx`, `SettingsView.tsx`)**:
  - Usunięto komponent `PWAInstallButton.tsx` z nagłówka i Ustawień.
- [x] **2. Naprawa przerywania wypowiedzi AI w trybie Hands-Free (`src/services/aiService.ts`, `src/views/AiBuddyView.tsx`, `server/buddy/buddy.service.ts`)**:
  - Usunięto wyścig pomiędzy kolejką TTS a wznawianiem mikrofonu (`SpeechRecognition`) oraz podniesiono `maxOutputTokens` do `360`, dzięki czemu AI Buddy zawsze kończy pełną wypowiedź przed ponownym nasłuchem.
- [x] **3. Paczka 2 – 450 Nowych Naturalnych Zwrotów (`src/data/pack2*.ts`, `src/data/index.ts`, `src/App.tsx`, `PhrasebookView.tsx`)**:
  - Dodano po **75 codziennych, naturalnych zwrotów** wraz z przykładowym zdaniem, polskim tłumaczeniem i kontekstem do każdej z 6 kategorii (`Everyday`, `Business`, `Travel`, `Social`, `Work`, `Personal`), równomiernie na poziomach `A1–B2` (łącznie **650 unikalnych zwrotów** w bazie i w `Gentle Word Recovery`).
  - Dodano automatyczne, bezinwazyjne scalanie nowych wbudowanych zwrotów z istniejącym `localStorage` użytkownika bez utraty postępów.
  - W `PhrasebookView.tsx` dodano pasek filtrowania po kategoriach z licznikami na żywo, wyszukiwanie również w zdaniach przykładowych oraz płynne doczytywanie listy (`+40` / `Pokaż wszystkie`).
- [x] **4. Zaostrzona Ocena Wymowy + Konfigurowalne Widełki Kolorów (Czerwony / Żółty / Zielony) i Objaśnienie STT (`PhrasebookView.tsx`, `StrictnessThresholdsEditor.tsx`, `SettingsView.tsx`, `src/utils/storage.ts`, `src/types.ts`)**:
  - Wprowadzono dokładny algorytm dopasowania słów z rozwijaniem skrótów (`I'm` ↔ `I am`), analizą kolejności słów (LCS) i miarą F1 — w trybie **Rygorystyczny (`high`)** wymagane są dokładne słowa i szyk, a zbędne powtórzenia obniżają wynik; wysokie STT nie zawyża już oceny przy błędnych słowach.
  - Dodano 3-kolorowe podświetlanie kart i banerów wyników: **Zielony** (Zaliczone), **Żółty** (Blisko), **Czerwony** (Do poprawy — domyślnie `<50%` w `low`/`medium`, `<60%` w `high`).
  - Dodano współdzielony edytor **`StrictnessThresholdsEditor.tsx`** (dostępny po kliknięciu paska rygoru w nagłówku **Moje Zwroty** oraz w **Ustawienia → Tryb Egzaminatora**) pozwalający osobno dla każdego trybu (`low`, `medium`, `high`) ustawiać widełki % dla koloru czerwonego, żółtego i zielonego oraz minimalnej wyraźności mowy **STT (Speech-to-Text)** z możliwością resetu do domyślnych i zapisem w `localStorage` oraz kopii zapasowej JSON.
- [x] **5. Tryb Aktywnego Przypominania — suwak „Ukryj angielski zwrot” (`PhrasebookView.tsx`)**:
  - Dodano przełącznik **„Ukryj angielski zwrot”** (zapisywany w `localStorage`), który ukrywa angielski zwrot oraz zdanie przykładowe i eksponuje polskie tłumaczenie, zmuszając do powiedzenia zwrotu po angielsku z pamięci.
  - Poprawne zaliczenie wymowy na zielono automatycznie odsłania angielską odpowiedź; na każdej karcie dostępny jest także szybki przycisk **„Podgląd” / „Ukryj”**.
- [x] **6. Klikalne Słowa do Powtórek + Przycisk „Tłumacz” w Rozmowie z AI Buddy (`AiBuddyView.tsx`, `server.ts`, `buddyApi.ts`, `App.tsx`)**:
  - Każde słowo w dymkach czatu (zarówno AI Buddy, jak i użytkownika) jest klikalne — zaznaczenie jednego lub kilku słów otwiera pasek z odsłuchem i przyciskiem **„Dodaj do powtórek”**, który tłumaczy zaznaczony fragment przez AI i natychmiast dopisuje go do dzisiejszej kolejki SRS (*Moje Zwroty → Do powtórki dziś*).
  - Na końcu każdej wypowiedzi dodano przycisk **„Tłumacz”** (`POST /api/buddy/translate-message`), który tłumaczy całą wypowiedź na język polski z buforowaniem wyniku i możliwością ukrycia tłumaczenia.
- [x] **7. `[2026-11-29 04:15]` Czyste Nagrywanie Audio (16 kHz WAV + VAD) + Dwujęzyczna Transkrypcja AI (EN+PL) i Detektor Polskich Słów (`src/services/voiceCapture.ts`, `server.ts`, `src/services/buddyApi.ts`, `server/buddy/buddy.service.ts`, `server/buddy/buddy.word-recovery.ts`, `src/views/AiBuddyView.tsx`)**:
  - Całkowicie zastąpiono przeglądarkowe `SpeechRecognition` (`en-US`) w czacie AI Buddy czystym nagrywaniem audio przez Web Audio API (`VoiceCaptureSession` — kalibracja szumu tła 320 ms, 380 ms bufor przed startem mowy, żywy 5-słupkowy wskaźnik głośności, detektor ciszy VAD zsynchronizowany z suwakiem `1,0s–6,0s`, limit 30 s i enkoder 16 kHz mono WAV) w trybie **Hands-Free** (z 550 ms ochroną przed echem TTS) oraz pod **przyciskiem mikrofonu** z automatycznym wysyłaniem po transkrypcji.
  - Usunięto zatruwanie promptu tekstem z przeglądarki w `/api/buddy/transcribe-bilingual` i połączono z równoległym detektorem AI (`detectPolishWordsWithAI`), z wyświetlaniem zielonej karty **„Chodziło Ci o... / Masz na myśli...”** (z TTS) oraz automatycznym zapisem odzyskanych par PL→EN do **Do powtórki dziś**.
- [x] **8. `[2026-11-29 04:15]` Suwak Konfiguracji Czasu Ciszy (`1,0s – 6,0s` co `0,2s`) (`src/views/AiBuddyView.tsx`, `src/views/SettingsView.tsx`)**:
  - Zastąpiono sztywne przyciski precyzyjnym suwakiem `1,0s – 6,0s` (skok `0,2s`) widocznym od razu po włączeniu trybu **Hands-Free**, w szufladzie **Konfiguruj** w oknie rozmowy z AI Buddy oraz w zakładce **Ustawienia**.

### Etap 14: Utwardzenie Transkrypcji Audio, Migracja Wycofanych Modeli Gemini i Ochrona Przed Limitem 429 (`2026-11-29`)
- [x] **1. `[2026-11-29 04:22]` Ochrona przed halucynacjami na ciszy w transkrypcji audio (`server.ts`, `src/services/buddyApi.ts`)**:
  - Dodano szybką bramkę energetyczną PCM po stronie serwera (`isLikelySilentWav`) odrzucającą czystą ciszę w `<1 ms` bez wywoływania AI.
  - Usunięto przykładowe zdania z promptu transkrypcji (które mogły wywoływać halucynacje tekstu na cichych nagraniach), ustawiono `temperature: 0.0` oraz wydłużono timeout klienta w `transcribeBilingualAudio` do `22 s`.
- [x] **2. `[2026-11-29 05:05]` Migracja wycofanych modeli Gemini 2.5 / `gemini-3.5-transcribe` i naprawa timeoutu `WordRecoveryAI` (`server.ts`, `server/buddy/buddy.service.ts`, `server/buddy/buddy.word-recovery.ts`, `server/buddy/buddy.analyst.ts`, `src/services/aiService.ts`, `src/App.tsx`, `src/views/AiBuddyView.tsx`)**:
  - Usunięto wycofane modele `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro` oraz niedostępny w API v1 `gemini-3.5-transcribe` z łańcuchów zapytań i domyślnych list modeli.
  - Dodano automatyczną migrację zapisanych w `localStorage` preferencji użytkownika (przekierowanie starych modeli `gemini-2.5*`, `gemini-2.0*`, `gemini-1.5*`) oraz odfiltrowano wycofane i nieczatowe modele (`image`, `tts`, `live`, `transcribe`, `omni`) z `/api/models`.
  - W `WordRecoveryAI` (`detectPolishWordsWithAI`) przełączono `gemini-3.1-flash-lite` z `ThinkingLevel.LOW` na najszybszy tryb **`ThinkingLevel.MINIMAL`** i wydłużono timeout z `5,5 s` do `9 s`, eliminując błędy przekroczenia czasu.
- [x] **3. `[2026-11-29 05:38]` Wspólny rejestr limitów i natychmiastowy failover przy 429 (`server/buddy/model-quota.ts`, `server.ts`, `server/buddy/buddy.service.ts`, `server/buddy/buddy.word-recovery.ts`, `server/buddy/buddy.analyst.ts`, `src/utils/storage.ts`, `src/services/aiService.ts`)**:
  - Utworzono współdzielony moduł `server/buddy/model-quota.ts` śledzący wyczerpane dzienne limity (`429 RESOURCE_EXHAUSTED` / `PerDay` — 30 min cooldown, krótkie `429` — 60 s, `404` — 30 min) dla każdego klucza API.
  - Wyłączono bezcelowe ponawianie (`attempt 2/2`) tego samego modelu po błędzie 429 — serwer natychmiast przełącza zapytanie na kolejny zdrowy model w rozszerzonym łańcuchu: **`gemini-3.1-flash-lite` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` → `gemini-4-hydrogen`**.
  - Zmieniono domyślny model podstawowy na `gemini-3.1-flash-lite` i zapasowy na `gemini-3.8-flash`, aby uniknąć wyczerpania darmowego limitu 20 zapytań/dzień na `gemini-4-hydrogen`.
- [x] **4. `[2026-11-29 06:29]` Uporządkowanie paska górnego AI Buddy (`src/views/AiBuddyView.tsx`, `src/i18n/translations.ts`)**:
  - Zachowano minimalistyczny układ paska czatu AI Buddy z przyciskiem z ikonką kosza **„Nowa”** do szybkiego czyszczenia okna i rozpoczęcia nowej rozmowy (cofnięto testowo dodaną osobną ikonę „Koniec rozmowy” na życzenie użytkownika).
- [x] **5. `[2026-11-30 01:40]` Pełny Audyt i Naprawa Wszystkich Funkcji, Duplikacji oraz Luk Stanu (`server/buddy/model-quota.ts`, `server.ts`, `server/buddy/buddy.service.ts`, `server/buddy/buddy.analyst.ts`, `src/App.tsx`, `src/types.ts`, `src/data/index.ts`, `src/services/*`, `src/views/*`, `src/components/ReportView.tsx`)**:
  - **Konsolidacja backendu Gemini (`server/buddy/model-quota.ts`)**: Zcentralizowano `normalizeGeminiModel`, `RETIRED_MODEL_MAP`, `DEFAULT_GEMINI_MODELS`, `isSupportedChatModel`, `createGeminiClient`, `sanitizeModelConfig`, `safeParseJson` oraz `withTimeout` w jednym module. Usunięto 4-krotne powtórzenia w `server.ts`, `buddy.service.ts` i `buddy.analyst.ts`.
  - **Rejestr limitów 429 w `generateWithFallback` i ujednolicone filtrowanie modeli**: Naprawiono przekazywanie `effectiveApiKey` do wszystkich wywołań `generateWithFallback` (`/api/buddy/hints`, `/api/buddy/translate-phrase`, `/api/buddy/translate-message`) oraz zunifikowano filtr modeli w `/api/verify-key` i `/api/models` (`isSupportedChatModel`, odfiltrowanie `nano-banana` i wycofanych serii `2.5 / 2.0 / 1.5`).
  - **Usunięcie martwego kodu (Dead Code Removal)**: Usunięto nieużywane endpointy `POST /api/chat` i `POST /api/analyze-session` z `server.ts` oraz martwe funkcje `sendBuddyMessage`, `analyzeSessionWithAI`, `buildTeacherSystemPrompt` i `sendMessageToBuddy`.
  - **Wsparcie poziomów `C1` i `C2` w Phrasebooku, SRS i Treningu Dziennym (`src/data/index.ts`, `App.tsx`, `PhrasebookView.tsx`, `DailyPracticeView.tsx`)**: Dodano `matchesActivePhraseLevel(phrase, activeLevel)` — użytkownicy na poziomie `C1` lub `C2` widzą zarówno własne zwroty `C1/C2`, jak i bazę `B2`, zamiast tracić swoje fiszki po zmianie poziomu.
  - **Naprawa synchronizacji stanu w `App.tsx`, `SettingsView.tsx` i `DailyPracticeView.tsx`**:
    - Przycisk *„Synchronizuj bazę zwrotów”* w Ustawieniach połączono ze stanem Reacta (`onSyncPhrases={handleSyncBuiltInPhrases}`), dzięki czemu dogrywa brakujące zwroty bez nadpisywania postępów SRS.
    - W `DailyPracticeView.tsx` zaliczenie zdania z docelowym zwrotem wywołuje teraz `onPracticePhraseSuccess` (awans SRS `correctUses` / `nextReviewAt` i `BuddyMemory`), a po zakończeniu treningu przekazywany jest rzeczywisty czas sesji w minutach.
    - Dodano pełną obsługę `correctionIntensity: 'off'` (1:1 z `buddySettings.correctionMode === 'off'`) oraz synchronizację `fluent_buddy_api_key`.
    - Ujednolicono zapisywanie duplikatów zwrotów (`handleAddPhrase`, `handleSavePhraseFromChat`, `handleSavePhraseFromReport`) — ponowne dodanie istniejącego zwrotu ustawia `nextReviewAt` na dzisiaj (*Do powtórki dziś*).
    - Rozszerzono Eksport i Import kopii zapasowej JSON (`version: 3`) o pełną historię raportów sesji (`sessions`) oraz statystyki (`stats`).
  - **Optymalizacja `VoiceCaptureSession` i rzetelne metryki mowy (`src/services/voiceCapture.ts`, `AiBuddyView.tsx`, `src/services/analysis.ts`, `ReportView.tsx`)**:
    - Przed zakodowaniem pliku WAV odcinany jest nadmiarowy ogon ciszy (`>500 ms` po końcu mowy), co zmniejsza rozmiar payloadu audio i zapobiega zaniżaniu WPM przy dużym suwaku ciszy (np. 4–6 s).
    - Usunięto sztuczne przypisywanie `speechConfidence: 0.91` i `wpm` do wiadomości pisanych na klawiaturze; dla nagrań głosowych pewność wyliczana jest z rzeczywistego stosunku sygnału do szumu (SNR `0.72–0.98`), a `AiBuddyView` korzysta z pełnego 22-sekundowego timeoutu transkrypcji i zawsze odblokowuje Hands-Free po wczesnym wyjściu.
- [x] **6. `[2026-12-01 01:45]` Pakiet Plików Identyfikacji Aplikacji i Instrukcji dla Claude AI (`CLAUDE.md`, `PROJECT_IDENTITY.md`, `README.md`, `TODO.md`)**:
  - Utworzono plik **`/CLAUDE.md`** z protokołem szybkiego wznowienia pracy po zaniku historii rozmowy, listą nienaruszalnych reguł architektonicznych (CRITICAL INVARIANTS), pełnym drzewem plików, opisem przepływu danych oraz instrukcjami krok po kroku (Playbooks) wdrażania nowych funkcji dla Claude AI i innych asystentów kodujących.
  - Utworzono plik **`/PROJECT_IDENTITY.md`** zawierający pełną metryczkę techniczną aplikacji, kompletne drzewo wszystkich 53 plików, katalog wszystkich 10 endpointów REST/SSE, specyfikację każdego pliku i funkcji na backendzie i frontendzie, schemat kluczy `localStorage` / `sessionStorage`, wzory algorytmów (VAD 16 kHz WAV, SRS, 3-kolorowa ocena wymowy F1+LCS, skala egzaminatora) oraz plan rozwoju kolejnych etapów.

### Etap 15: Wdrożenie 5 Filarów Rozbudowy — Groq LPU „Voice Turbo” + Hybryda Gemini, Mikro-Drille „Say It Right”, Tryb Shadowing WPM, Symulator Egzaminu Ustnego na Czas i Radar Bogactwa Słownictwa CEFR (`2026-12-01 03:10`)
- [x] **1. `[2026-12-01 03:10]` Filar 1 — Ultraszybki Silnik Głosowy Groq LPU („Voice Turbo”) & Hybryda Gemini↔Groq (`server/buddy/groq.service.ts`, `server.ts`, `server/buddy/buddy.service.ts`, `server/buddy/buddy.word-recovery.ts`, `server/buddy/buddy.analyst.ts`, `src/services/buddyApi.ts`, `src/services/aiService.ts`, `src/views/SettingsView.tsx`, `src/views/AiBuddyView.tsx`, `src/App.tsx`)**:
  - Utworzono moduł `server/buddy/groq.service.ts` integrujący darmowy klucz **Groq API Key (`gsk_...`)** z trzema warstwami konwersacji głosowej:
    - **Dwujęzyczny Speech-to-Text (`whisper-large-v3-turbo`)**: transkrypcja nagrań 16 kHz WAV (EN + PL) w ~150 ms z kontrolą `no_speech_prob > 0.78` oraz filtrem halucynacji napisów (`SUBTITLE_HALLUCINATION_PATTERNS`).
    - **Strumieniowanie odpowiedzi SSE (`llama-3.3-70b-versatile` / `llama-3.1-8b-instant`)**: generowanie odpowiedzi w `/api/buddy/chat/stream` z czasem pierwszego tokenu ~200–250 ms oraz ultraszybka detekcja polskich słów PL→EN (`detectPolishWordsWithAI` na `llama-3.1-8b-instant` w ~120 ms).
    - **Dwukierunkowy Failover Hybrydowy (`aiProvider: 'auto' | 'groq' | 'gemini'`)**: gdy aktywny jest tryb `Auto (Hybryda Groq + Gemini)`, rozmowa głosowa priorytetowo używa Groq LPU, a w razie błędu lub braku klucza płynnie przełącza się na Google Gemini (`gemini-3.1-flash-lite` / `gemini-3.8-flash`). Odwrotnie, gdy Google Gemini napotka błąd `429 RESOURCE_EXHAUSTED`, serwer automatycznie ratuje zapytanie przez Groq LPU we wszystkich endpointach (`/api/buddy/chat/stream`, `/api/buddy/chat`, `/api/buddy/transcribe-bilingual`, `/api/buddy/hints`, `/api/buddy/translate-phrase`, `/api/buddy/translate-message`, `/api/buddy/analyze`, `/api/topics/generate`).
  - Dodano 2 nowe endpointy backendowe: `POST /api/verify-groq-key` oraz `GET|POST /api/groq/models`.
  - W `SettingsView.tsx` dodano kartę **„Silnik Rozmowy Voice: Groq LPU Turbo & Hybryda Gemini”** z przełącznikiem trybu (`Auto Hybrid` / `Tylko Groq LPU` / `Tylko Google Gemini`), polem klucza `gsk_...` weryfikowanym na żywo (zielona/czerwona ramka), wyborem modelu Groq oraz wskaźnikiem statusu `whisper-large-v3-turbo`.
  - W `AiBuddyView.tsx` dodano odznakę **`⚡ Groq LPU Turbo`** przy awatarze oraz szybki przełącznik silnika AI w szufladzie *Konfiguruj*. Klucz `groqApiKey` jest wykluczony z eksportu kopii zapasowej JSON (`handleExportBackup`) na równi z `apiKey`.
- [x] **2. `[2026-12-01 03:10]` Filar 2 — Natychmiastowe Mikro-Drille Głosowe „Say It Right” (`🎙️ Powtórz`) oraz Personal Memory Power Drill (`src/views/AiBuddyView.tsx`, `src/views/DailyPracticeView.tsx`, `src/App.tsx`)**:
  - Na zielonej karcie **„Chodziło Ci o...”** w oknie czatu `AiBuddyView.tsx` przy każdym odzyskanym polskim słowie (`polishWord → englishWord`) dodano interaktywny przycisk **„🎙️ Powtórz”** (*Say It Right Micro-Drill*). Kliknięcie otwiera mikrofon na 4,5 s, sprawdza wymowę angielskiego odpowiednika (`evaluateMicroDrillMatch`), wyświetla procent dokładności (`✓ Powtórzone! 95%`) i automatycznie zalicza słowo w systemie SRS (`onPracticePhraseSuccess`).
  - W `DailyPracticeView.tsx` w krokach budowania własnych zdań dodano niebieską kartę **„Power Drill z Twoich rozmów z AI Buddy”**, prezentującą osobiste słowa PL→EN użytkownika (`buddyMemory.wordReplacements`) oraz jego powtarzające się błędy gramatyczne (`buddyMemory.recurringMistakes`) do aktywnego wykorzystania w zdaniu.
- [x] **3. `[2026-12-01 03:10]` Filar 3 — Tryb „🎧 Shadowing” (Trening Rytmu, Akcentu Zdaniowego i Tempa WPM) w `Moje Zwroty` (`src/views/PhrasebookView.tsx`)**:
  - Na każdej karcie zwrotu w `PhrasebookView.tsx` obok przycisku *„Ćwicz wymowę”* dodano fioletowy przycisk **„🎧 Shadowing”**.
  - Kliknięcie najpierw odtwarza wzorzec lektora TTS, a po jego zakończeniu automatycznie otwiera mikrofon, mierzy czas trwania wypowiedzi użytkownika i rysuje wizualny pasek **„Shadowing — Rytm i Tempo WPM”** porównujący tempo użytkownika (`Twój rytm: X WPM`) z wzorcowym tempem native speakera (`Cel Native: ~125 WPM`) oraz procentem zgodności rytmu (`0–100%`).
- [x] **4. `[2026-12-01 03:10]` Filar 4 — Symulator Egzaminu Ustnego i Rekrutacji na Czas (IELTS / FCE / Job Interview STAR) + 4-Kryteriowy Arkusz IELTS Band 4.0–9.0 (`src/views/ScenariosView.tsx`, `src/views/AiBuddyView.tsx`, `src/services/analysis.ts`, `src/components/ReportView.tsx`, `src/types/buddy.ts`, `server/buddy/buddy.types.ts`)**:
  - W `ScenariosView.tsx` dodano sekcję **„Symulator Egzaminu Ustnego i Rekrutacji na Czas”** z 3 egzaminami:
    1. **IELTS Speaking Part 2 & 3 (Cue Card — 3:00 min)**
    2. **Cambridge B2 First (FCE) — Speaking (2:30 min)**
    3. **International Job Interview — STAR Method (4:00 min)**
  - W `AiBuddyView.tsx` po uruchomieniu symulacji egzaminu (`activeScenario.mode === 'exam_simulation'`) wyświetla się żywy licznik odliczający czas (`⏱ MM:SS` z przyciskiem Pauza/Wznów i czerwonym alarmem `<30s`) oraz oficjalna karta egzaminacyjna (**Cue Card**) z punktami do omówienia.
  - W `ReportView.tsx` oraz `src/services/analysis.ts` (`analyzeLexicalAndExamProfile`) dodano **Arkusz Oceny Egzaminacyjnej (IELTS Band 4.0–9.0 & CEFR — 4 kryteria)**: *Fluency & Coherence*, *Lexical Resource*, *Grammatical Range & Accuracy* oraz *Pronunciation & Intelligibility*.
- [x] **5. `[2026-12-01 03:10]` Filar 5 — Radar Bogactwa Słownictwa CEFR (`A1`→`B2+`) i Detektor Nadużywanych Prostych Słów A1 (`src/services/analysis.ts`, `src/components/ReportView.tsx`)**:
  - W `src/services/analysis.ts` dodano analizator leksykalny klasyfikujący każde słowo wypowiedziane przez użytkownika w sesji do poziomów **`A1`**, **`A2`**, **`B1`**, **`B2+`** oraz obliczający współczynnik różnorodności słownictwa (**Lexical Diversity %**).
  - W `ReportView.tsx` dodano wizualny pasek i 4 karty **Radaru Bogactwa Słownictwa (CEFR Vocabulary Radar A1 → B2+)** oraz sekcję **„Nadużywane proste słowa A1 → Zamienniki B1/B2”** (wykrywającą nadużywanie słów takich jak *good, bad, very, big, important, happy, think, like, thing, problem, many, hard*) z odsłuchem TTS i przyciskiem **`+ Zwroty`** do natychmiastowego dodania zaawansowanego synonimu do *Moich Zwrotów*.

### Etap 16: Kafelek „Wygląd, Motywy („Skórki”) i Pełna Personalizacja” w Ustawieniach (`2026-12-01 04:28`)
- [x] **1. `[2026-12-01 04:28]` Silnik Wyglądu i Zmiennych CSS (`src/types.ts`, `src/utils/appearance.ts`, `src/index.css`, `src/App.tsx`)**:
  - Dodano pełny obiekt konfiguracyjny `AppearanceConfig` w `UserPreferences` zapisywany w `localStorage` oraz objęty eksportem/importem kopii zapasowej JSON.
  - Utworzono `src/utils/appearance.ts` z funkcją `applyAppearanceToDocument()`, która w czasie rzeczywistym nadpisuje paletę kolorów Tailwind CSS v4 (`--color-indigo-50` do `--color-indigo-950`), zmienne rozmiarów czcionek (`--fb-english-size`, `--fb-translation-size`, `--fb-example-size`, `--fb-chat-size`), kolory tła (`--fb-app-bg`, `--fb-card-bg`), indywidualne kolory tekstów oraz atrybuty `data-menu-size`, `data-button-size`, `data-border-radius`, `data-card-density`, `data-font-family`, `data-reduced-motion`.
- [x] **2. `[2026-12-01 04:28]` Kafelek Studio Wyglądu z Podglądem na Żywo (`src/components/AppearanceSettingsCard.tsx`, `src/views/SettingsView.tsx`)**:
  - Interaktywny **Podgląd na żywo (Live Preview)** fiszki i dymków czatu reagujący natychmiast na zmianę każdego suwaka i koloru + przycisk **„Domyślny wygląd”**.
  - **1. Skórki (Themes)**: 7 gotowych motywów (*Klasyczny Indygo*, *Szmaragdowy Las*, *Głębia Oceanu*, *Bursztynowy Zachód*, *Koralowa Róża*, *Królewski Fiolet*, *Cyberpunk Cyjan*) + *Własna Skórka (Custom)* + szybki przełącznik *Tryb Jasny / Ciemny*.
  - **2. Własne Kolory (Individual Color Pickers + przycisk Auto)**: osobny wybór koloru RGB/HEX dla głównego akcentu i przycisków, angielskich słów i zwrotów, polskich tłumaczeń, zdań przykładowych, dymków wiadomości użytkownika w czacie, tła całej aplikacji oraz tła kart/kafelków.
  - **3. Rozmiar Czcionek i Typografia**: niezależne suwaki `px` dla angielskich słów i zwrotów (`14–32px`), polskich tłumaczeń (`11–24px`), przykładów i kontekstu (`11–22px`), czatu AI Buddy (`12–24px`), ogólnej skali interfejsu (`85–115%`) oraz wybór kroju czcionki (*Inter UI*, *Systemowa*, *Klasyczna Serif*, *JetBrains Mono*, *Czytelna / Dyslexic*).
  - **4. Rozmiar Menu i Przycisków**: wybór rozmiaru paska menu górnego i dolnego (*Kompaktowe* / *Standardowe* / *Duże*), włącznik podpisów tekstowych pod ikonami w dolnym menu, konfigurator widocznych zakładek dolnego paska (możliwość ukrycia zakładek lub przypięcia *Treningu Dziennego* i *Własnych Tematów AI* bezpośrednio do dolnego menu!), rozmiar przycisków (*Kompaktowe* / *Standardowe* / *Duże*), kształt rogów (*Ostre* / *Zaokrąglone* / *Kapsułki Pill*) oraz gęstość upakowania kart (*Kompaktowe* / *Standardowe* / *Przestronne*).
  - **5. Wyświetlanie / Ukrywanie Modułów Aplikacji**: 15 przełączników widoczności pozwalających ukryć lub przywrócić m.in. *Symulator Egzaminu Ustnego (IELTS / FCE / Rekrutacja)* (dodatkowo przycisk *Ukryj / Pokaż* bezpośrednio na karcie symulatora w zakładce *Scenariusze*), *Kartę Zwrotu Dnia*, *Kafelki Statystyk*, *Szybkie Akcje*, *Pasek SRS*, *Awatar AI Buddy*, *Pasek Wyzwań Scenariusza*, *Kartę „Chodziło Ci o...”*, *Przycisk Shadowing*, *Przycisk Ćwicz wymowę*, *Zdania przykładowe na fiszkach*, *Power Drill w Treningu*, *Arkusz IELTS Band*, *Radar Słownictwa CEFR* oraz włączyć *Redukcję animacji*.

### Etap 17: Tryb „⚡ Fast-Talk” — Trening Refleksu Głosowego na Czas + Raport AI (`2026-12-01 04:55`)
- [x] **1. `[2026-12-01 04:55]` Komponent `FastTalkChallenge.tsx` + Szybki Start z Dashboardu, Moich Zwrotów i Treningu (`src/components/FastTalkChallenge.tsx`, `src/views/DailyPracticeView.tsx`, `src/views/DashboardView.tsx`, `src/views/PhrasebookView.tsx`, `src/App.tsx`)**:
  - Wybór liczby losowanych zwrotów w serii: **`5`, `10`, `15` lub `20` zwrotów**.
  - Wybór limitu czasu na każdy zwrot: **`3s (Turbo)`, `5s (Standard)` lub `10s (Spokojny)`** z płynnym paskiem odliczającym co `50 ms`, odliczaniem startowym `3-2-1 GO!`, sygnałami dźwiękowymi Web Audio oraz opcją **Auto-przejścia** od razu po poprawnej wypowiedzi przed upływem czasu.
  - **3 Tryby Wyzwania (Usprawnienie idei)**:
    1. **`🇵🇱 → 🇬🇧 Polskie znaczenie → Powiedz po angielsku (Refleks Tłumacza)`** — widzisz polskie tłumaczenie i kontekst, musisz powiedzieć zwrot po angielsku (AI zalicza także naturalne synonimy!).
    2. **`🇬🇧 → 🇬🇧 Angielski zwrot → Szybka wymowa na czas`** — trening płynności i dykcji bez zawahania.
    3. **`🧩 Podpowiedź pierwszych liter (Memory Reflex)`** — polskie znaczenie + pierwsze litery angielskich słów (`L___ t____ b___`).
  - **Wybór puli zwrotów**: *Poziom aktywny CEFR*, *Tylko nieopanowane (SRS)* lub *Wszystkie poziomy A1–B2*.
  - **Ciągły nasłuch mikrofonu (`continuous = true`)**: mikrofon nie wyłącza się między kartami 3-sekundowymi, dzięki czemu nie ma opóźnienia przy zmianie zwrotu.
- [x] **2. `[2026-12-01 04:55]` Endpoint Oceny AI `/api/buddy/fast-talk-evaluate` i Szczegółowy Raport Końcowy (`server.ts`, `src/services/buddyApi.ts`)**:
  - Hybrydowy silnik oceny AI (**Groq LPU / Google Gemini**) analizujący wszystkie zwroty z serii: przyznaje **Wynik ogólny (`0–100%`)**, **Klasę Refleksu (`A+` / `A` / `B` / `C`)**, **Średni czas reakcji (`X.Xs`)**, **Najlepszą serię z rzędu (`Streak 🔥`)**, spersonalizowane podsumowanie trenera, mocne strony, obszary do poprawy oraz ocenę każdego zwrotu (w tym zaliczenie naturalnych synonimów!).
  - Przycisk **„🔄 Powtórz tylko pominięte / błędne”** pozwala jednym kliknięciem uruchomić dogrywkę wyłącznie z tymi zwrotami, na które zabrakło czasu.

### Etap 18: Mikrofon Włączony na Stałe (Always-On Mic) & Research i Rozbudowa Bazy do 890 Zwrotów (`2026-12-02 01:08`)
- [x] **1. `[2026-12-02 00:45]` Mikrofon włączony na stałe (Always-On Mic — bez konieczności klikania w mikrofon) (`src/components/FastTalkChallenge.tsx`, `src/views/DailyPracticeView.tsx`, `src/views/AiBuddyView.tsx`)**:
  - W **`FastTalkChallenge.tsx`** dodano przełącznik **„Mikrofon włączony na stałe (bez klikania)”** (domyślnie aktywny `ON`, zapisywany w `localStorage` pod kluczem `'fluent_buddy_always_on_mic_v1'`).
  - Mikrofon oraz strumień Web Audio z żywym 5-słupkowym wskaźnikiem głośności uruchamiają się synchronicznie już w momencie kliknięcia **„Rozpocznij Fast-Talk!”**, a watchdog (co `650 ms`) i bufor przenoszenia transkrypcji (`carriedCardSpokenRef`) gwarantują ciągły nasłuch przez wszystkie karty 3s / 5s / 10s bez ani jednego kliknięcia w ikonę mikrofonu.
  - W **`DailyPracticeView.tsx`** (Krok 2 — *Praktyka w zdaniu*) dodano przycisk **„Mikrofon na stałe: WŁ. / WYŁ.”**, który automatycznie utrzymuje ciągły nasłuch przy przechodzeniu między kolejnymi zwrotami.
  - W **`AiBuddyView.tsx`** tuż obok głównej ikony mikrofonu w dolnym pasku dodano bezpośredni przycisk **„Mikrofon na stałe” (`isHandsFree`)**, umożliwiający błyskawiczne włączenie ciągłej rozmowy bez szukania przełącznika w górnym pasku.
- [x] **2. `[2026-12-02 01:08]` Research i rozbudowa bazy o 240 nowych, wysoko-frekwencyjnych zwrotów (łącznie 890 zwrotów w 6 kategoriach) (`src/data/pack2Everyday.ts`, `src/data/pack2Business.ts`, `src/data/pack2Travel.ts`, `src/data/pack2Social.ts`, `src/data/pack2Work.ts`, `src/data/pack2Personal.ts`)**:
  - Przeprowadzono research najczęściej używanych współczesnych zwrotów konwersacyjnych (Oxford 5000, Cambridge Spoken Corpus, Business & Remote Work English, Travel & Hospitality, Social Small Talk, Emotional & Personal Expression) i dodano **po 40 nowych zwrotów do każdej z 6 kategorii** (dokładnie po 10 na poziom `A1`, `A2`, `B1`, `B2` w każdej kategorii — łącznie **+240 nowych zwrotów** z naturalnym polskim tłumaczeniem, zdaniem przykładowym i kontekstem użycia):
    - **`Everyday` (`pack2Everyday.ts`, `p2_ev_76`–`p2_ev_115`)**: 187 zwrotów łącznie (zakupy, reklamacje, lekarz/apteka, usterki domowe, pogoda, idiomy codzienne i organizacja dnia).
    - **`Business` (`pack2Business.ts`, `p2_biz_76`–`p2_biz_115`)**: 158 zwrotów łącznie (negocjacje, budżet i ROI, prezentacje danych, zarządzanie ryzykiem, feedback dla klienta i strategia).
    - **`Travel` (`pack2Travel.ts`, `p2_tr_76`–`p2_tr_115`)**: 128 zwrotów łącznie (opóźnienia i przesiadki na lotnisku, zagubiony bagaż, wynajem auta i ubezpieczenie, alergie pokarmowe w restauracji, sytuacje awaryjne i zwiedzanie poza szlakiem).
    - **`Social` (`pack2Social.ts`, `p2_soc_76`–`p2_soc_115`)**: 145 zwrotów łącznie (podtrzymywanie rozmowy, empatia i wsparcie, kulturalne odmawianie, humor, łagodzenie nieporozumień i rekomendacje kulturalne).
    - **`Work` (`pack2Work.ts`, `p2_wk_76`–`p2_wk_115`)**: 142 zwroty łącznie (spotkania zdalne i problemy z audio/ekranem, stand-upy Agile, priorytetyzacja zadań, przekazywanie obowiązków przed urlopem, code/project review i zapobieganie wypaleniu).
    - **`Personal` (`pack2Personal.ts`, `p2_per_76`–`p2_per_115`)**: 130 zwrotów łącznie (emocje i uważność, nawyki i dyscyplina, zdrowie i sen, finanse osobiste, rozwój osobisty, stawianie granic i refleksje życiowe).
  - Mechanizm auto-scalania w `src/App.tsx` automatycznie dogrywa wszystkie 240 nowych zwrotów do istniejącego `localStorage` użytkownika bez naruszania wypracowanych postępów SRS i statusów `Mastered`.

### Etap 19: Punkt Przywracania (Backup Archiwum z Datą i Godziną) & Wdrożenie 6 Filarów Szybkiego Przyswajania Mowy przy Minimalnym Wysiłku z Przełącznikami ON/OFF w Ustawieniach (`2026-12-02 02:02`)
- [x] **0. `[2026-12-02 01:38]` Pełny Backup Aplikacji z Datą i Godziną (`/backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz`, `/BACKUP_2026-12-02_01-38.md`)**:
  - Przed wprowadzeniem zmian utworzono kompletne archiwum kodu źródłowego `/backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz` (`1.9 MB`, z wyłączeniem `node_modules` i `dist`) oraz plik instrukcji `/BACKUP_2026-12-02_01-38.md` pozwalający jednym poleceniem (`tar -xzf backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz`) przywrócić poprzednią wersję aplikacji.
- [x] **1. `[2026-12-02 02:02]` Filar 1 (`enablePillar1AudioCoach`) — Tryb „🎧 Słuchawki w Kieszeni” (Hands-Free Audio Coach — Styl Pimsleur) (`src/components/HandsFreeAudioCoachModal.tsx`, `src/views/DashboardView.tsx`, `src/views/DailyPracticeView.tsx`, `src/views/PhrasebookView.tsx`, `src/App.tsx`)**:
  - Pełny trening głosowy bez konieczności patrzenia w ekran (na spacerze, w aucie, w kuchni):
    1. **Krok 1 (Pytanie PL):** Lektor TTS (`pl-PL`) czyta polskie znaczenie: *„Jak powiesz po angielsku: [polskie tłumaczenie]?”*.
    2. **Krok 2 (Pauza na odpowiedź użytkownika z ciągłym mikrofonem):** Sygnał dźwiękowy Web Audio + odliczanie (`3s` / `4s` / `6s`) + ciągły nasłuch mikrofonu (`SpeechRecognition`) weryfikujący odpowiedź użytkownika w tle.
    3. **Krok 3 (Wzorzec Native Speakera EN):** Lektor angielski (`en-US` / `en-GB`) czyta poprawny zwrot angielski (oraz opcjonalnie zdanie przykładowe).
    4. **Krok 4 (3-sekundowe Echo Powtórzeniowe):** Okno 3 sekund na głośne powtórzenie zwrotu za lektorem i automatyczne przejście do kolejnej karty (pula `5`, `10`, `15` lub `20` zwrotów).
  - Dostępny jednym kliknięciem z **Dashboardu**, **Moich Zwrotów** oraz zakładki **Trening Dzienny**.
- [x] **2. `[2026-12-02 02:02]` Filar 2 (`enablePillar2PatternDrill`) — Metoda „🧩 Klocków Lego — 3 Warianty” (Pattern Chunking — Styl Glossika / Speak.com) (`src/utils/lowFrictionEngine.ts`, `src/components/PhraseLowFrictionDrawer.tsx`, `src/views/PhrasebookView.tsx`, `src/views/DailyPracticeView.tsx`, `src/views/DashboardView.tsx`)**:
  - Na każdej karcie zwrotu (w *Moich Zwrotach*, *Treningu Dziennym* oraz na karcie *Zwrotu Dnia* na Dashboardzie) dodano rozwijaną szufladę **„🧩 3 Warianty (Klocki Lego)”**.
  - Silnik `getPatternVariantsForPhrase()` automatycznie wyodrębnia rdzeń zwrotu (**Core Pattern**) i generuje 3 krótkie warianty podstawieniowe (Wariant 1 — Twierdzenie / Teraźniejszość, Wariant 2 — Inny podmiot / Przeszłość lub Przyszłość, Wariant 3 — Pytanie konwersacyjne) z odsłuchem TTS, przyciskiem mikrofonu **„Powiedz”** (`SpeechRecognition` z oceną dokładności `%`) oraz przyciskiem **„✨ Wzbogać przez AI”**.
- [x] **3. `[2026-12-02 02:02]` Filar 3 (`enablePillar3IntraSessionRecall`) — Algorytm „🔄 Pętla 5-25-120” (Ultra-Short Intra-Session Spaced Recall) (`src/components/FastTalkChallenge.tsx`, `src/components/HandsFreeAudioCoachModal.tsx`)**:
  - Gdy użytkownik w **Fast-Talk** lub **Hands-Free Audio Coachu** pominie zwrot albo uzyska wynik `<65%`, aplikacja nie odkłada go na jutro, lecz automatycznie klonuje i wstawia ten zwrot ponownie **za 2 karty (`currentIndex + 3`)** oraz **na końcu bieżącej rundy** z pomarańczową odznaką **`🔄 Pętla 5-25-120 (Powtórka w sesji)`**.
  - Gwarantuje to zamknięcie świeżego śladu pamięciowego w tej samej sesji treningowej.
- [x] **4. `[2026-12-02 02:02]` Filar 4 (`enablePillar4PreChatPriming`) — „🔥 Misja 3 Zwrotów w Czacie z AI Buddy” (Pre-Chat Priming & Active Production Transfer) (`src/utils/lowFrictionEngine.ts`, `server/buddy/buddy.prompt.ts`, `src/views/AiBuddyView.tsx`, `src/views/DashboardView.tsx`, `src/views/PhrasebookView.tsx`, `src/App.tsx`)**:
  - Funkcja `selectPreChatPrimingPhrases()` wybiera 3 zwroty o najwyższym priorytecie na dziś (kolejno: słowa wyłapane przez Gentle Word Recovery `recovery-*` → zwroty zapisane z czatu `chat-*` → dzisiejsze powtórki SRS → zwroty w trakcie nauki).
  - Kliknięcie **„🔥 Misja 3 Zwrotów”** (na Dashboardzie, w górnym pasku AI Buddy lub w Moich Zwrotach) uruchamia rozmowę z `activeScenario.mode = 'srs_priming'`.
  - W `server/buddy/buddy.prompt.ts` dodano specjalny blok instrukcji dla `mode === 'srs_priming'`: AI Buddy zna 3 docelowe zwroty użytkownika, **nie wypowiada ich pierwszy**, lecz tak steruje pytaniami i kontekstem rozmowy, aby sprowokować użytkownika do ich naturalnego użycia.
  - Nad oknem czatu w `AiBuddyView.tsx` widnieje pasek 3 celów z polskimi tłumaczeniami i odsłuchem TTS; po wypowiedzeniu zwrotu odhacza się on na zielono (`✓`) i zalicza w SRS, a po użyciu wszystkich 3 wyświetla się baner **`🎉 Misja 3 Zwrotów Wykonana!`**.
- [x] **5. `[2026-12-02 02:02]` Filar 5 (`enablePillar5Espresso90s`) — „⚡ Espresso 90 sekund” (1-Kliknięciowy Sprint Głosowy na Dashboardzie) (`src/utils/lowFrictionEngine.ts`, `src/views/DashboardView.tsx`, `src/views/DailyPracticeView.tsx`, `src/components/FastTalkChallenge.tsx`, `src/App.tsx`)**:
  - Przycisk **„⚡ Espresso 90 sekund (5 zwrotów)”** na głównej karcie Dashboardu eliminuje paraliż decyzyjny: jednym kliknięciem dobiera 5 priorytetowych zwrotów (`selectEspresso90sPhrases`) i natychmiast otwiera 90-sekundowy sprint głosowy (`5 zwrotów × 5s`, mikrofon na stałe włączony) z natychmiastowym startem po odliczaniu `3-2-1 GO!`.
- [x] **6. `[2026-12-02 02:02]` Filar 6 (`enablePillar6MemoryHooks`) — „🧠 Kotwica Pamięciowa AI, Rytm Oddechowy & Pułapka Polaka” (`src/utils/lowFrictionEngine.ts`, `src/components/PhraseLowFrictionDrawer.tsx`, `server.ts`, `src/services/buddyApi.ts`)**:
  - Na każdej fiszce (w *Moich Zwrotach*, *Treningu Dziennym* oraz na karcie *Zwrotu Dnia*) dodano przycisk **„🧠 Kotwica & Pułapka Polaka”** prezentujący:
    1. **🎵 Rytm Oddechowy (Prosodic Breath Chunking):** podział zwrotu na naturalne grupy oddechowe `[Grupa 1] • [Grupa 2]` ułatwiający płynne wymówienie bez zacięć.
    2. **🧠 Kotwica Pamięciowa (Vivid Memory Hook):** krótkie, obrazowe skojarzenie sytuacyjne ułatwiające zapamiętanie zwrotu metodą *Dual-Coding*.
    3. **⚠️ Pułapka Polaka (L1 Interference Contrast):** bezpośrednie zestawienie **`❌ Typowa kalka z polskiego (Unikaj)`** vs **`✅ Naturalny zwrot Native Speakera`**.
  - Dodano również endpoint backendowy **`POST /api/buddy/phrase-memory-hook`** (obsługujący Hybrydę Groq LPU ↔ Google Gemini) pod przyciskiem **„✨ Wzbogać przez AI”** z zapisem w pamięci podręcznej `localStorage` (`fluent_buddy_low_friction_ai_cache_v1`).
- [x] **7. `[2026-12-02 02:02]` Możliwość Włączenia / Wyłączenia Każdego z 6 Filarów Osobno w Ustawieniach (`src/components/AppearanceSettingsCard.tsx`, `src/utils/appearance.ts`, `src/types.ts`)**:
  - W **Ustawienia → Studio Wyglądu → zakładka `⚡ 6 Filarów Szybkiej Nauki`** dodano 6 niezależnych przełączników (`WŁĄCZONY` / `WYŁĄCZONY` + przycisk *Włącz wszystkie 6*):
    - `enablePillar1AudioCoach` (Filar 1: 🎧 Tryb „Słuchawki w Kieszeni”)
    - `enablePillar2PatternDrill` (Filar 2: 🧩 Metoda „Klocków Lego — 3 Warianty”)
    - `enablePillar3IntraSessionRecall` (Filar 3: 🔄 Algorytm „Pętla 5-25-120”)
    - `enablePillar4PreChatPriming` (Filar 4: 🔥 „Misja 3 Zwrotów” w Czacie z AI Buddy)
    - `enablePillar5Espresso90s` (Filar 5: ⚡ „Espresso 90 sekund”)
    - `enablePillar6MemoryHooks` (Filar 6: 🧠 Kotwica Pamięciowa AI, Rytm Oddechowy & Pułapka Polaka)
  - Wszystkie 6 przełączników zapisuje się automatycznie w `localStorage` (`fluent_buddy_preferences.appearance`) oraz eksportuje/importuje w kopii zapasowej JSON.

### Etap 20: Natywny Kontener Android APK (`FluentBuddy-Android.apk`), System Aktualizacji GitHub OTA & Automatyczne Kopie Zapasowe Wydań (`2026-12-04`)
- [x] **1. `[2026-12-04]` Natywny Pakiet Android (`android-apk/`, `public/FluentBuddy-Android.apk`, `src/utils/androidBridge.ts`)**:
  - Kompletny potok kompilacji natywnego pakietu `.APK` (`bash android-apk/build-apk.sh`: OpenJDK 17 + Android SDK 34 + `aapt2` + `javac` + `d8` + `zipalign` + `apksigner` v2+v3) bez zewnętrznych zależności Gradle/Bubblewrap.
  - Natywny mostek `MainActivity.java` ↔ `src/utils/androidBridge.ts` łączący `window.speechSynthesis` z `android.speech.tts.TextToSpeech` (`AndroidTTS`) oraz `window.SpeechRecognition` z `android.speech.SpeechRecognizer` (`AndroidSTT`).
- [x] **2. `[2026-12-04]` System Aktualizacji Over-The-Air (GitHub OTA) i Jedno Źródło Prawdy o Wersji (`src/version.ts`, `scripts/sync-version-and-manifest.mjs`, `server/otaUpdate.service.ts`, `src/components/AppUpdateCard.tsx`)**:
  - Centralny plik `src/version.ts` (`APP_VERSION`, `APP_BUILD_NUMBER`, `APP_BUILD_LABEL`) automatycznie synchronizowany przez `scripts/sync-version-and-manifest.mjs` z `AndroidManifest.xml`, `MainActivity.java`, `twa-manifest.json`, `public/ota-manifest.json` i `dist/ota-manifest.json`.
  - Dwuetapowa aktualizacja z repozytorium GitHub (`mateosai777/Fluent-Buddy` na gałęzi `main`): lewa ikona odświeżania wyłącznie sprawdza dostępność nowej wersji na GitHubie (bez auto-instalacji), a przycisk **„Aktualizuj i zrestartuj”** pobiera zmienione pliki na podstawie sum SHA-256 z blokadą przed downgrade'em do starszej wersji.
  - Automatyczny backup poprzedniego wydania (`backups/releases/release_backup_v<OLD>_before_v<NEW>.tar.gz` oraz tag Git `backup-v<OLD>`) wykonywany obowiązkowo przed każdym wysłaniem plików na GitHub.

### Etap 21: Głośność Mediów (`STREAM_MUSIC`), Rekalibracja CEFR A1–C2, Rygor w Klockach Lego i Stabilizacja Audio Coacha (`v3.23.1` – `v3.23.3`, `2026-12-05`)
- [x] **1. `[2026-12-05 06:40]` Wymuszenie Głośności Mediów (`STREAM_MUSIC` / `MODE_NORMAL`), Limit 3 Powtórek w Fast-Talk i Pełne Mute (`v3.23.2`)**:
  - Przyciski głośności w telefonie (`KEYCODE_VOLUME_UP` / `KEYCODE_VOLUME_DOWN` w `MainActivity.java`) zawsze sterują strumieniem Mediów (`AudioManager.STREAM_MUSIC`), także przy aktywnym mikrofonie.
  - Ograniczenie powrotów błędnego zwrotu w Fast-Talk maksymalnie do 3 razy w sesji (`Powtórka 1/3, 2/3, 3/3`), natychmiastowe wyciszanie dźwięków przyciskiem `Mute` oraz trójdźwiękowy akord sukcesu (C-dur) z zielonym podświetleniem.
- [x] **2. `[2026-12-05 07:18]` Stabilny Interaktywny Trener Wymowy („Słuchawki w kieszeni”), Rygor Egzaminatora w Klockach Lego i Rekalibracja CEFR A1–C2 (`v3.23.3`)**:
  - Wyeliminowano przedwczesne przeskakiwanie kart w `HandsFreeAudioCoachModal.tsx` i zsynchronizowano tekst na karcie z kwestią wypowiadaną przez lektora EN.
  - Szuflada „3 Warianty (Klocki Lego)” uwzględnia ustawiony poziom rygoru egzaminatora (`low` / `medium` / `high`).
  - W Fast-Talk dodano opcję **„Pokaż pierwsze słowo”** oraz wybór poziomów `A1`, `A2`, `B1`, `B2`, `C1–C2` po pełnej rekalibracji poziomów CEFR całej bazy 890 zwrotów (`matchesCefrBand` w `src/data/index.ts`).

### Etap 22: Dedykowany Tryb Samochodowy „Kierowca” (100% Hands-Free HUD, Pętla Korekty 3x ze Zwolnieniem 0.80x, Komendy Głosowe, Pochwały PL i Konfigurator Paska) (`v3.24.0` – `v3.24.3`, `2026-12-07`)
- [x] **1. `[2026-12-07 10:15]` Pełnoekranowy Nocny Kokpit Samochodowy „Kierowca” (`src/views/CarDriverView.tsx`, `v3.24.0`)**:
  - Nowa zakładka **„Kierowca”** w dolnym pasku nawigacji oraz pełnoekranowy Nocny Kokpit HUD z blokadą wygaszania ekranu (`Screen Wake Lock API` + natywny `FLAG_KEEP_SCREEN_ON`) i dużymi przyciskami w strefie kciuka (`≥78px`).
  - Pętla treningowa Hands-Free dla kierowcy: Lektor PL podaje zwrot → aplikacja czeka na odpowiedź po angielsku → w razie błędu odtwarza wzorzec EN i prosi o powtórzenie (**do 3 prób ze zwolnieniem tempa lektora do `0.80x` przy 2. i 3. próbie**, a następnie płynne przejście do kolejnego zwrotu).
  - Konfigurator trasy przed ruszeniem: wybór poziomu CEFR (`A1`, `A2`, `B1`, `B2`, `C1–C2`, `Wszystkie`) oraz kategorii tematycznej (`Podróże i Trasa`, `Codzienne życie`, `Praca`, `Biznes`, `Towarzyskie`, `Osobiste`).
  - Obsługa komend głosowych za kierownicą (**„Dalej”**, **„Powtórz”**, **„Podpowiedź”**, **„Pauza”**), kompensacja opóźnienia Bluetooth HFP w aucie (`+450 ms` bufor i filtr hałasu kabiny `22%`) oraz głosowe podsumowanie wyników czytane przez Lektora PL po zakończeniu jazdy.
- [x] **2. `[2026-12-07 10:35 – 10:46]` Naturalne Polskie Pochwały Lektora oraz Konfigurator Dolnego Paska Nawigacji w Ustawieniach (`v3.24.1` – `v3.24.2`)**:
  - Zastąpiono sztuczny komunikat „Jest OK!” zestawem naturalnych polskich pochwał lektora (**„Świetnie!”**, **„Doskonale!”**, **„Znakomicie!”**, **„Brawo!”**, **„Rewelacja!”**, **„Perfekcyjnie!”**).
  - W Ustawieniach dodano konfigurator dolnego paska nawigacji pozwalający ukrywać/włączać zakładkę „Kierowca” oraz pozostałe z 9 zakładek bezpośrednio z listy kafelków paska.
- [x] **3. `[2026-12-07 11:22]` Atomowa Synchronizacja Zwrotu na Ekranie HUD z Głosem Lektora (`v3.24.3`)**:
  - Naprawiono rozjeżdżanie się zwrotu wyświetlanego na karcie z kwestią wypowiadaną przez lektora — wprowadzono monotoniczny token przebiegu pętli (`runIdRef`) oraz atomowy stan aktywnego zwrotu (`activeHudEntry` / `activeCardEntry`), a w `MainActivity.java` dodano natychmiastowe wywołanie `onStop` w `UtteranceProgressListener` i separację mikrofonu przed startem TTS.

### Etap 23: Integracja z Android Auto i Kierownicą w Audi A4 B9.5 (2023 MIB3), Tryb „Radio w trasie” ze Studiem Personalizacji oraz Automatyczne Wyciszanie Radia Samochodowego FM/DAB (`v3.25.0` – `v3.25.3`, Build `3910`, `2026-12-08`)
- [x] **1. `[2026-12-07 11:59]` Android Auto (`CarMediaBrowserService.java`), Kierownica Audi A4 B9.5 (2023 MIB3) oraz Tryb „Radio w trasie” (`v3.25.0`, Build `3880`)**:
  - Wdrożono natywną usługę Android Auto `CarMediaBrowserService.java` (`android.media.browse.MediaBrowserService`, `res/xml/automotive_app_desc.xml`, `MediaSession`) oraz integrację Bluetooth AVRCP 1.6 dla **Audi A4 B9.5 (2023 MIB3)**: obsługa przycisków na kierownicy wielofunkcyjnej (**`>>|`** = Następny zwrot, **`|<<`** = Powtórz bieżący zwrot, **wciśnięcie pokrętła głośności** = Play/Pauza) oraz wyświetlanie aktualnego zwrotu PL/EN i numeru pozycji na ekranie 10.1" MMI i zegarach Virtual Cockpit.
  - Dodano pasywny tryb **„Radio w trasie”** (bez użycia mikrofonu): Lektor PL czyta zwrot → aplikacja odlicza czas na przetłumaczenie w myślach → Lektor EN odtwarza poprawną odpowiedź i przechodzi do kolejnego zwrotu.
- [x] **2. `[2026-12-07 12:48]` Studio Personalizacji Trybu „Radio w trasie” i Wstępów Lektora PL (`v3.25.1`, Build `3890`)**:
  - Konfiguracja liczby odtworzeń odpowiedzi przez Lektora EN: wybór **`1x`**, **`2x`** lub **`3x`** oraz opcja zwolnienia drugiego odtworzenia do **`0.85x`** (`1. raz 1.0x + 2. raz 0.85x wolniej`).
  - Konfiguracja czasu pauzy na przetłumaczenie w myślach (**`2 s`**, **`3 s`**, **`4 s`**, **`5 s`**, **`7 s`** lub **`Auto 3–6 s`** dopasowane do liczby słów w zwrocie) oraz odstępu przed kolejnym zwrotem (`0.5 s` / `1.0 s` / `2.0 s`).
  - Przełącznik **WYŁ. / WŁ. dodatkowych zwrotów prowadzących Lektora PL** (tryb minimalistyczny „Tylko sam zwrot PL” vs ze zwrotami prowadzącymi), indywidualny wybór zwrotów (`„Przetłumacz w myślach: ...”`, `„Jak powiesz: ...”`, `„Kolejny zwrot: ...”`, `„Jak powiesz po angielsku: ...”`, `„Przełóż na angielski: ...”`, `„Jak brzmi po angielsku: ...”`, `„Powiedz po angielsku: ...”`), wybór częstotliwości (*Przy każdym zwrocie* / *Co 3. zwrot*), pole na własny zwrot prowadzący oraz szybki pasek zmian na żywo w aktywnym kokpicie HUD (`fluent_buddy_car_radio_personalization_v1`).
- [x] **3. `[2026-12-07 22:20]` Automatyczne Wyciszanie Radia Samochodowego FM/DAB w Audi MMI (`v3.25.2`, Build `3900`)**:
  - Naprawiono problem jednoczesnego grania radia FM/DAB w samochodzie i głosu aplikacji po sparowaniu z Audi MMI: zmieniono atrybuty audio w `MainActivity.java` i `CarMediaBrowserService.java` z `CONTENT_TYPE_SPEECH` (który Audi MIB3 miksuje jako komunikat nawigacji *nad* grającym radiem) na główny kanał muzyczny **`AudioAttributes.USAGE_MEDIA` + `AudioAttributes.CONTENT_TYPE_MUSIC`** ze stałym priorytetem **`AudioManager.AUDIOFOCUS_GAIN`**.
  - Dodano ciągły, niesłyszalny strumień nośny PCM (`engageExclusiveCarRadioMute` — stereo 44.1 kHz 16-bit `AudioTrack` z ditherem `±1 LSB` / `-90 dBFS` w natywnym APK oraz `±2 LSB` w Web WAV `createSilentKeepAliveWavDataUri`), który zapobiega usypianiu kanału Media przez bramkę zerowych próbek Android Auto i utrzymuje radio FM/DAB w Audi MMI całkowicie wyciszone od momentu uruchomienia aplikacji oraz podczas 3-sekundowych przerw na myślenie.
- [x] **4. `[2026-12-07 22:48]` Widoczność Fluent Buddy w „Dostosuj menu aplikacji” Android Auto, Dwupoziomowe Drzewo `FLAG_BROWSABLE` i Diagnostyka Kontenera APK (`v3.25.3`, Build `3910`)**:
  - Przebudowano drzewo `CarMediaBrowserService.onLoadChildren()` do dwupoziomowego standardu Android Auto: korzeń `ROOT_ID` zwraca zakładki główne `FLAG_BROWSABLE` (`„🚗 Trening w trasie (Radio 3s / Mikrofon)”` oraz `„🔇 Wyciszenie radia MMI i Sterowanie”`), a ich elementy podrzędne zwracają akcje `FLAG_PLAYABLE` wraz z flagami `CONTENT_STYLE_SUPPORTED` w `BrowserRoot`, ikoną `android:icon="@mipmap/ic_launcher"` na usłudze oraz metadanymi `com.google.android.gms.car.notification.SmallIcon`.
  - Naprawiono pobieranie instalatora `FluentBuddy-Android.apk` bezpośrednio z wnętrza zainstalowanej aplikacji na telefonie (przekierowanie ścieżek `.apk` i `/api/download/android-apk` w `MainActivity.shouldOverrideUrlLoading` oraz `downloadLatestApkInBrowser()` do zewnętrznej przeglądarki Chrome zamiast lokalnego hosta `fluentbuddy.local`).
  - Dodano automatyczną diagnostykę kontenera systemowego APK na żywo w zakładce **Kierowca** (`isCarMediaServiceRegistered()` / `getNativeApkVersion()`), która ostrzega użytkownika, jeśli zaktualizował tylko interfejs przez OTA bez zainstalowania nowego pliku `.APK`, oraz opisano wymagane w Androidzie 13/14 dwie opcje w **Ustawieniach programisty Android Auto**: **1) „Tryb aplikacji” (Application mode) ➔ „Deweloper”** oraz **2) „Nieznane źródła” (Unknown sources) ✓**.

### Etap 24: Wariant B Audi Virtual Cockpit, Wygaszanie Ekranu OLED + Praca po Zablokowaniu Telefonu, Suwak Prędkości `0.70–1.30x` i Wysyłka na GitHub 1-Klik (`v3.25.5` – `v3.26.6`, `2026-12-08` – `2026-12-10`)
- [x] **1. `[2026-12-08 09:30 – 2026-12-09 09:56]` Tryb Egzaminatora w Trybie samochodowym, Wariant B na zegarach Audi Virtual Cockpit oraz Zapamiętywanie Ustawień (`v3.25.5` – `v3.26.0`, Build `3920`–`3970`)**:
  - Zintegrowano **Tryb Egzaminatora** (*Łagodny / Standardowy / Surowy* z algorytmem `LCS + F1 + recall`) z oceną odpowiedzi kierowcy oraz rozdzielono Ustawienia na dwie zakładki (**1. Podstawowe** i **2. Zaawansowane**).
  - Ustawiono **Wariant B** jako domyślny układ na zegarach Audi Virtual Cockpit (`🇵🇱 Zwrot [9/18]` / `🇺🇸 Zwrot [9/18]` w linii 1 + cały zwrot łamany na linie 2–3 bez ucinania `...`), z zachowaniem zasady jednego języka na raz oraz czystego polskiego tekstu przy `Wstępy PL: WYŁ.`.
  - Wdrożono zapamiętywanie wszystkich ustawień Trybu samochodowego, wybór prędkości Lektora EN przy `1x` (`0.80x`, `0.85x`, `1.0x`, `1.15x`) oraz oznaczanie zwrotu jako `Mastered` przy bezbłędnej odpowiedzi w Trenerze Interaktywnym.
- [x] **2. `[2026-12-09 10:26]` Polska Lokalizacja Trybów Korekty, Edytowalne Wytyczne Korekty oraz Suwak Prędkości `0.70–1.30x` (`v3.26.1`, Build `3980`)**:
  - Przetłumaczono etykiety Trybu korekty Buddy (*Wyłączone / Łagodne / Zrównoważone / Dokładne*), dodano możliwość edycji wytycznych AI dla każdego z 4 trybów osobno oraz precyzyjny suwak prędkości lektora **`0.70x – 1.30x`** (krok `0.05`).
- [x] **3. `[2026-12-09 11:10 – 2026-12-10 03:18]` Wysyłka na GitHub 1-Klik, Eliminacja Konfliktu SHA (409) i Diagnostyka Tokenu GitHub PAT `[✓] repo` (`v3.26.2` – `v3.26.6`, Build `3990`–`4030`)**:
  - Przebudowano kartę `AppUpdateCard.tsx` i `server/otaUpdate.service.ts` na wysyłkę **1-Klik** (*Backup + Wyślij na GitHub* w osobnym dolnym wierszu), z wykluczeniem archiwów `.tar.gz` z Gita i omijaniem cache Fastly CDN GitHuba.
  - Dodano serwerowy mutex eliminujący błąd konfliktu SHA (`409`) oraz automatyczną weryfikację nagłówka `X-OAuth-Scopes` tokenu GitHub PAT (`ghp_...`) + generator tokenu 1-Klik z zaznaczonym zakresem **`[✓] repo`**, co wyeliminowało błąd **`Not Found`** przy wysyłce z brakującymi uprawnieniami zapisu.
- [x] **4. `[2026-12-10 01:59]` Nieprzerwane Działanie Aplikacji po Wygaśnięciu / Zablokowaniu Ekranu + Naprawa Opcji „Wyłącz podświetlenie ekranu: WŁ.” (`v3.26.5`, Build `4020`, `src/utils/backgroundTimer.ts`)**:
  - Utworzono moduł **`src/utils/backgroundTimer.ts`** (`backgroundSafeTimeout`, `backgroundSafeSleep`, `startBackgroundAudioHeartbeat`) oparty na wątku **Web Worker** i ciągłym oscylatorze Web Audio `-90 dBFS`, dzięki czemu timery w Trybie samochodowym nie zamarzają po zablokowaniu telefonu fizycznym przyciskiem zasilania.
  - Naprawiono opcję **„Wyłącz podświetlenie ekranu: WŁ.”**: utrzymuje aktywny `WakeLock` procesora zamiast go zwalniać, włącza ekran **AMOLED 100% Black (0 nitów)** z ochroną przed przypadkowym dotknięciem (w APK również sprzętowe `0.1%` jasności), a usługa `CarMediaBrowserService.java` działa jako pełny **Foreground Service** (`FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK`) wraz z `webView.resumeTimers()` w `MainActivity.onPause/onStop`.

### Etap 25: Dwutorowa Poprawa Błędów na Żywo w AI Buddy oraz Uporządkowanie Ekranu Trybu Samochodowego (`v3.26.7` – `v3.26.9`, `2026-12-14` – `2026-12-16`)
- [x] **1. `[2026-12-14 12:55]` Dwutorowa Poprawa Błędów na Żywo w AI Buddy (`POST /api/buddy/realtime-correction`, `v3.26.7`, Build `4040`)**:
  - Wdrożono równoległy analizator błędów na żywo (**Dual-Track Real-Time Correction**) działający bez opóźniania odpowiedzi głosowej AI Buddy.
  - Pod dymkiem użytkownika w `AiBuddyView.tsx` wyświetla się karta oceny na żywo: dla zdań poprawnych — **w tym przy użyciu innych poprawnych słów/synonimów o tym samym sensie** — pokazuje zielone potwierdzenie *„✓ Poprawnie i naturalnie”*; dla zdań z błędami lub niejasnych generuje pełną poprawną propozycję zdania, wyjaśnienie po polsku, przyciski **Odsłuchaj**, **Powtórz poprawnie**, **+ Do powtórek** oraz opcjonalne czytanie poprawek na głos.
- [x] **2. `[2026-12-16 04:25 – 04:40]` Uporządkowanie Trybu Samochodowego i Przycisk „Info o trybach” (`v3.26.8` – `v3.26.9`, Build `4050`–`4060`)**:
  - Usunięto zduplikowane dolne selektory czasu (*Czas pauzy na przetłumaczenie w myślach* oraz *Czas na odpowiedź*), pozostawiając pojedynczą kontrolkę w pozycji **2.**.
  - Przeniesiono **3. Długość trasy (liczba zwrotów)** pod wybór czasu, a dodatkowe zwroty prowadzące oznaczono jako **4.**.
  - W menu głównym (`DashboardView.tsx`) usunięto etykietę „NOWOŚĆ · 100% HANDS-FREE...” i ustawiono czysty tytuł **„Tryb samochodowy”**.
  - Zastąpiono długi opis tekstowy w nagłówku Trybu samochodowego przyciskiem z ikonką **`Info o trybach`** (`showModeInfoModal`), rozwijającym dokładną instrukcję wszystkich funkcji i ustawień każdego trybu.

### Etap 26: ETAP 1 Quick Wins — Rozdzielenie SRS dla Radia w Trasie, Akceptacja Synonimów w Aucie i Głosowe Kotwice Pamięciowe (`v3.27.0`, Build `4070`, `2026-12-16`)
- [x] **1. `[2026-12-16 11:15]` Quick Win #1 — Rozdzielenie SRS dla „Radia w trasie” vs „Trenera Interaktywnego” (`src/types.ts`, `src/App.tsx`, `src/views/CarDriverView.tsx`, `src/views/PhrasebookView.tsx`)**:
  - Rozszerzono typ `PhraseItem` o pola `passiveExposureCount?: number` i `lastPassiveExposureAt?: string` oraz dodano handler `handlePassivePhraseExposure` w `App.tsx`.
  - Bierne słuchanie w trybie **„Radio w trasie”** inkrementuje wyłącznie statystykę ekspozycji (**`Osłuchano w Radiu: X×`** w `PhrasebookView.tsx`) i **nie przesuwa** `srsIntervalDays`, `nextReviewAt`, `lastReviewedAt` ani nie oznacza zwrotu jako `Mastered` (*„Już umiem”*).
  - W podsumowaniu po zakończonej jeździe (`CarDriverView.tsx`) oddzielono liczbę zwrotów osłuchanych w Radiu od zaliczonych w Trenerze oraz dodano informację głosową i przycisk 1-Klik **`„ZALICZ TERAZ GŁOSEM W TRENERZE (N)”`**, pozwalający od razu przetestować odsłuchane zwroty głosowo.
- [x] **2. `[2026-12-16 11:15]` Quick Win #2 — Akceptacja Synonimów w Trybie Samochodowym (Ten Sam Sens = Zaliczone + Ciekawostka) (`server.ts`, `src/services/buddyApi.ts`, `src/views/CarDriverView.tsx`)**:
  - Dodano szybki endpoint backendowy **`POST /api/buddy/car-synonym-check`** (z obsługą Groq/Gemini failover i uwzględnieniem trybu egzaminatora `low`/`medium`/`high`) oraz klienta `checkCarPhraseSynonymWithAI()` (limit czasu `4500 ms` + fallback dla samodzielnego APK).
  - Gdy lokalne dopasowanie słów w Trenerze Interaktywnym wypadnie poniżej progu, a mikrofon zarejestrował wypowiedź, system weryfikuje semantykę: jeśli zdanie kierowcy oddaje dokładnie ten sam sens innymi poprawnymi słowami (np. *„I'll get back to you”* zamiast *„I'll call you back later”*), kierowca dostaje pochwałę i zaliczenie bez 3 karnych rund powtórek, zielony baner HUD (`SYNONIM ZALICZONY (%) · WARIANT Z FISZKI`), a lektor EN odtwarza raz docelowy zwrot z fiszki jako ciekawostkę.
- [x] **3. `[2026-12-16 11:15]` Quick Win #3 — Głosowe „Kotwice Pamięciowe” i „Polska Pułapka” po 2. Nieudanej Próbie (`src/utils/lowFrictionEngine.ts`, `src/views/CarDriverView.tsx`)**:
  - Rozszerzono `getMemoryHookForPhrase()` o ~15 reguł najczęstszych polskich pułapek gramatyczno-leksykalnych L1 (*interested in, good/bad at, afraid of, wait for, listen to, discuss bez about, married to, get back to you, used to, would/do you mind, make sure, take care of, on time/in time, for/since, actually*) oraz dodano `hasSpecificPolishTrapRule()` i `buildSpokenCarMemoryCuePl()` (czyste 1-zdaniowe podsumowanie `<=145` znaków do czytania w `4–6 s`).
  - Dodano nieblokujący prefetch wskazówek AI (`fluent_buddy_car_memory_hooks_v1` w `localStorage`) po 1. błędzie; przy **2. nieudanej próbie (`attempt === 2`)** — tuż przed wolniejszym wzorcem `0.80x` — lektor PL wypowiada krótką Kotwicę Pamięciową lub ostrzeżenie przed Polską Pułapką i wyświetla ją na HUD.
- [x] **4. `[2026-12-16 11:47]` Pełna Aktualizacja Instrukcji Aplikacji i Dokumentacji (`CarDriverView.tsx`, `AppUpdateCard.tsx`, `TODO.md`, `CLAUDE.md`, `PROJECT_IDENTITY.md`, `README.md`, `install.md`, `INSTALACJA_ANDROID_S22.md`)**.

### Etap 27: Raporty Tras Trenera Interaktywnego w „Raporty i Postępy” + Rozdzielenie Historii Trybów i Losowanie Bez Powtórek (`v3.27.1`, Build `4080`, `2026-12-17`)
- [x] **1. `[2026-12-17 11:30]` Rozdzielenie Historii Trybów, Opóźniony Zapis Ukończenia i Pełne Tasowanie Fisher–Yates Bez Powtórek (`src/views/CarDriverView.tsx`)**:
  - Rozdzielono pamięć przerobionych zwrotów pomiędzy trybami: **Trener Interaktywny** (`fluent_buddy_car_interactive_seen_ids_v1`) i **Radio w trasie** (`fluent_buddy_car_radio_seen_ids_v1`) przy zachowaniu wspólnego licznika resetu (`fluent_buddy_car_mode_seen_ids_v1`).
  - Przeniesiono zapis `markCarPhraseSeen()` z momentu zadania pytania na moment faktycznego ukończenia zwrotu (albo zakończenia rundy korekcyjnej), dzięki czemu pominięte zwroty wracają do puli zamiast znikać.
  - Przebudowano `buildDriveQueue()` na pełne tasowanie algorytmem **Fisher–Yates** w każdej warstwie priorytetu (`nieprzerobione` → `już przerobione, ale nie z ostatniej trasy` → `z ostatniej trasy`) oraz na końcu kolejki, usuwając deterministyczne dobieranie z początku puli. Dodano wskaźnik trybu powtórki po opanowaniu 100% wybranej puli (`isAllInPoolMasteredFallback`) oraz poprawiono literówkę *„Zsynchronizowany”*.
- [x] **2. `[2026-12-17 11:45]` Automatyczne Zapisywanie Raportów z Tras Trenera Interaktywnego do „Raporty i Postępy” (`src/types.ts`, `src/App.tsx`, `src/views/CarDriverView.tsx`, `src/components/ReportView.tsx`)**:
  - Dodano typy `CarDriveAttemptReport`, `CarDrivePhraseReportItem` i pole `ConversationSession.carDriveBreakdown?` przechowujące pełny przebieg trasy.
  - Po zakończeniu trasy naturalnym końcem, przyciskiem *„Zakończ jazdę”* lub opuszczeniu widoku (`saveInteractiveDriveReportRef`) aplikacja automatycznie zapisuje kompletną sesję (`handleSaveDriveSessionReport`) do zakładki **Raporty** (*Raporty i Postępy*), rejestrując dokładną transkrypcję wykrytą przez mikrofon (STT) dla 1. próby oraz prób korekcyjnych (`0.95x` / `0.80x`), wynik `%`, tempo **WPM**, błędy, zaliczone synonimy i użyte *Kotwice Pamięciowe*.
  - Na ekranie podsumowania w `CarDriverView.tsx` dodano kartę podglądu *„Co wykrył mikrofon w tej trasie”*, potwierdzenie zapisu oraz przycisk 1-Klik **`„OTWÓRZ W RAPORTACH”`** (`onOpenDriveReport`), a w `ReportView.tsx` dodano dedykowaną sekcję rozbicia trasy z filtrami wyników (*Wszystkie*, *1. próba*, *Synonim*, *Po korekcie*, *Do powtórki*), odsłuchem TTS i przyciskami `+ Zwroty`.

### Etap 28: Rozbudowa Bazy do 1 190 Zwrotów (+300 A1–B1), Pełny Audyt CEFR (151 Korekt), Separacja i Wybór Poziomu `A0` (Pojedyncze Słowa) & Powtórki z Raportów Tras (`v3.28.0`, Build `4090`, `2026-12-20`)
- [x] **1. Usunięcie głosowej Kotwicy Pamięciowej / Polskiej Pułapki przed `0.80x` w Trybie samochodowym (`src/views/CarDriverView.tsx`)**:
  - Przy 2. błędzie w aucie lektor EN przechodzi bezpośrednio do wolniejszego wzorca `0.80x`, bez zbędnego 4–6-sekundowego komentarza przypominającego po polsku.
- [x] **2. +300 nowych unikalnych zwrotów A1–B1 (`src/data/phrasesA1Pack2.ts`, `src/data/phrasesA2Pack2.ts`, `src/data/phrasesB1Pack2.ts`, `src/data/index.ts`)**:
  - Dodano po 100 naturalnych zwrotów konwersacyjnych na poziomy `A1`, `A2` i `B1` (życie codzienne, small talk, podróże, hotel, restauracja, droga, krótkie reakcje). Baza wzrosła z 890 do **1 190 unikalnych zwrotów** (`0` duplikatów ID/tekstu, `0` pustych pól, `0` pojedynczych słów w `A1–C2`).
- [x] **3. Powtórki trudnych zwrotów wprost z raportów trasy (`src/components/ReportView.tsx`, `src/views/AnalyticsView.tsx`, `src/App.tsx`, `src/views/CarDriverView.tsx`)**:
  - W raporcie trasy dodano przyciski **`„Powtórz trudne zwroty w aucie (N)”`** oraz **`„Tylko niezaliczone (M)”`**, które ładują wybrane zdania do Trenera Interaktywnego z banerem, przyciskiem resetu i wymaganym ręcznym kliknięciem **START** (nigdy nie uruchamiają mikrofonu automatycznie).
- [x] **4. Separacja pojedynczych słów do poziomu `A0` oraz zawsze widoczny wybór poziomu `A0` (`src/types.ts`, `src/data/index.ts`, `src/utils/storage.ts`, `src/App.tsx`, `src/views/PhrasebookView.tsx`, `src/views/CarDriverView.tsx`, `src/components/FastTalkChallenge.tsx`)**:
  - Naprawiono błąd, przez który pojedyncze wyrazy (np. *`car`*, *`hi`*) wyłapane z rozmów AI Buddy lub dodane ręcznie/z importu trafiały na poziom `A2`. Automatyczna migracja w `storage.ts` przenosi istniejące jednowyrazowe wpisy do `A0` bez utraty SRS, a dwa jednowyrazowe wpisy wbudowane rozwinięto w pełne zwroty (`a1_50` → *„Welcome in, have a seat!”*, `p2_soc_16` → *„Cheers, thanks a lot!”*).
  - Dodano jawny, zawsze widoczny wybór poziomu **`A0`** w: *Moich Zwrotach* (zakładka **`A0 słowa (N)`** + opcja `A0 (Pojedyncze słowa)` w imporcie CSV/JSON + czytelny komunikat przy 0 słowach), *Trybie samochodowym* (kafelek **`A0 · Słowa`** z bezpiecznym zablokowaniem START przy 0 słowach) oraz *Fast-Talk* (kafelek **`A0`** + wykluczenie `A0` z puli `Wszystkie A1–C2`).
- [x] **5. Pełny audyt i rekalibracja CEFR całej bazy 1 190 zwrotów (`src/data/index.ts`)**:
  - Przeanalizowano wszystkie 1 190 zwrotów i rozszerzono `CEFR_RECALIBRATED_LEVEL_OVERRIDES` do **151 zweryfikowanych korekt poziomów** (`0` martwych ID; usunięto błędnie zawyżone wpisy z C1→B2). Końcowy rozkład: **`A1: 332`**, **`A2: 309`**, **`B1: 312`**, **`B2: 199`**, **`C1: 33`**, **`C2: 5`** (wszystkie zmiany synchronizują się z `localStorage` bez utraty postępów SRS).
- [x] **6. `[2026-12-20 12:30]` Wydanie `v3.28.0` (Build `4090`) i pełna aktualizacja dokumentacji (`src/version.ts`, `AppUpdateCard.tsx`, `CLAUDE.md`, `TODO.md`, `PROJECT_IDENTITY.md`, `README.md`, `INSTALACJA_ANDROID_S22.md`)**.

### Etap 29: Konfigurowalne Reguły Korekty per Tryb, Auto Hybrid Benchmark Najszybszego Modelu & Obowiązkowa Reguła Wersjonowania/GitHub (`v3.29.0`, Build `4100`, `2026-12-21`)
- [x] **1. Poprawki FastTalk, AI Buddy `"Failed to fetch"`, układu okna rozmowy i rygorystycznej korekty `"I have a 20 years old"`**:
  - **FastTalk**: po poprawnej odpowiedzi nie czeka do końca timera — zaznacza sukces i od razu przechodzi do kolejnego zwrotu.
  - **AI Buddy `"Failed to fetch"`**: zmieniono domyślny model na szybki `gemini-3.5-flash-lite` oraz utwardzono timeouty i ponowienia.
  - **Układ okna AI Buddy**: pasek *„Napisz lub powiedz coś po angielsku”* przylega bezpośrednio nad dolnym menu dzięki dynamicznym zmiennym `--fb-header-h` / `--fb-bottom-nav-h` (`ResizeObserver`).
  - **Korekta `"I have a 20 years old"`**: naprawiono wyłapywanie błędu wieku i wyświetlanie poprawki `"I am 20 years old"` w trybie dokładnym (`strict`) i zrównoważonym (`balanced`).
- [x] **2. Personalizacja ustawień dla każdego trybu korekty (`src/types/buddy.ts`, `server/buddy/buddy.types.ts`, `src/services/buddyStorage.ts`, `server/buddy/buddy.settings.ts`, `server/buddy/buddy.realtime-correction.ts`, `src/components/BuddySettings.tsx`, `src/views/AiBuddyView.tsx`)**:
  - Dodano `CorrectionModeConfig` i `correctionModeConfigs` na `BuddySettings` dla trybów `soft` (łagodne), `balanced` (zrównoważone) i `strict` (dokładne):
    - próg wyświetlania karty korekty (`minMistakesToShow`: `1` / `2` / `3` błędy),
    - `showOnWeakOrUnclear` (zawsze przy słabym lub niejasnym zdaniu),
    - `includeStyleSuggestions` (uwzględniaj styl i naturalność — domyślnie `true` tylko w `strict`),
    - `showNaturalRewrite` (pokaż pełną poprawną wersję zdania),
    - `showTipsPl` (pokaż krótką wskazówkę po polsku),
    - oraz edytowalne wytyczne dla AI per tryb.
  - Wcześniejsze identyczne zachowanie `balanced` i `strict` zostało rozdzielone i oparte o `getEffectiveModeConfig(settings)`.
  - Dodano edytor reguł w **Ustawienia → Rozmowa** oraz zwijany panel *„Dostosuj ustawienia trybu”* bezpośrednio w szufladzie **AI Buddy → Konfiguruj**.
- [x] **3. Silnik Rozmowy Voice — automatyczny benchmark i wybór najszybszego modelu w `Auto Hybrid` (`server/buddy/model-benchmark.ts`, `server/buddy/buddy.service.ts`, `server.ts`, `src/services/buddyApi.ts`, `src/views/SettingsView.tsx`)**:
  - Dodano równoległy benchmark modeli Gemini (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.8-flash`, `gemini-4-hydrogen` + własne) i Groq (`llama-3.1-8b-instant`, `llama-3.3-70b-versatile` + własny) z limitem `4500ms` i cache 10-minutowym per odcisk kluczy API.
  - Dodano endpoint **`POST /api/buddy/benchmark-models`** oraz automatyczne uruchamianie benchmarku w tle przy `aiProvider === 'auto'`, z wyborem najszybszego sprawnego dostawcy i modelu (oraz fallback cross-provider).
  - W **Ustawienia → Zaawansowane → Silnik Rozmowy Voice** dodano przycisk *„Sprawdź szybkość modeli”* i ranking opóźnień (ms) z wyróżnieniem najszybszego modelu (`★`).
- [x] **4. Obowiązkowa reguła wersjonowania i publikacji na GitHub**:
  - Do instrukcji projektu (`CLAUDE.md`, `PROJECT_IDENTITY.md`, `README.md`, `TODO.md`) dopisano wymóg: **każda zmiana w aplikacji musi podnosić wersję (`src/version.ts` + `RELEASE_HISTORY` + manifesty) oraz wysyłać najnowszą wersję ze zmianami na GitHub (`mateosai777/Fluent-Buddy`, gałąź `main`)**.
- [x] **5. `[2026-12-21 11:35]` Wydanie `v3.29.0` (Build `4100`) i aktualizacja dokumentacji (`src/version.ts`, `AppUpdateCard.tsx`, `CLAUDE.md`, `TODO.md`, `PROJECT_IDENTITY.md`, `README.md`, `INSTALACJA_ANDROID_S22.md`)**.
- [x] **6. `[2026-12-21 11:52]` Wydanie `v3.29.1` (Build `4101`) — naturalny lektor PL → EN dla przykładów w cudzysłowie i po dwukropku (`src/services/aiService.ts`)**:
  - Dodano `splitBilingualChunks()` dzielące mieszane wypowiedzi z angielskimi przykładami w cudzysłowie (`"..."`, `„...”`, `“...”`, `«...»`, `'...'`) oraz po dwukropku (np. `Przykład: "I feel good, but I am very tired."` → `Przykład:` przez `pl-PL`, `I feel good, but I am very tired.` przez `en-US`/`en-GB`).
  - Zintegrowano podział zarówno w `speakText()`, jak i w `createStreamingSpeaker()` (z buforowaniem niedomkniętych cudzysłowów), zachowując angielskie apostrofy (`I'm`, `don't`) i rozszerzając `COMMON_POLISH_TOKENS` o bezpieczne polskie słowa zwrotne (`brzmi`, `naturalnie`, `spróbuj`, `powtórz`, `pamiętaj`, `uwaga`, `dlatego`, `dokładnie`, `oczywiście`, `proszę`).
- [x] **7. `[2026-12-21 12:22]` Wydanie `v3.29.2` (Build `4102`) — Fast-Talk: bezpieczne dokańczanie wypowiedzi i brak przenoszenia słów do następnej karty (`src/components/FastTalkChallenge.tsx`)**:
  - Dodano okno dokańczania rozpoznawania mowy (`grace period`, maks. `2.2 s`, `650 ms` ciszy po ostatnim wyniku, badge **„Dokańczam…”**), gdy licznik dobiega do `0.0 s` w trakcie mówienia lub aktywnych wyników tymczasowych STT.
  - Wprowadzono izolację bufora `SpeechRecognition` per karta (`cardResultStartIndexRef`, `recognitionGenRef`, twardy `abort()` i restart po wypowiedzi oraz usunięcie globalnego fallbacku `fullTranscriptRef`), eliminując przenoszenie końcówki poprzedniego zdania do kolejnego zwrotu.

---

### Etap 30: Pełne Naprawy z Audytu P0 + P1 (Wspólny Silnik Oceny, SRS, Kolejka A0, Czat→SRS, Pamięć AI, `hadSpeech`, Android Auto i Auth OTA) (`v3.30.0`, Build `4200`, `2026-12-23`)

- [x] **1. `[2026-12-23]` Wspólny silnik oceny odpowiedzi (`src/utils/answerScore.ts`)**:
  - Zastąpiono 7 różnych matcherów jednym silnikiem używanym w Fiszkach (`PhrasebookView`), Treningu dziennym (`DailyPracticeView`), `FastTalkChallenge`, `HandsFreeAudioCoachModal`, `PhraseLowFrictionDrawer`, `CarDriverView` i synchronizacji czatu AI Buddy → SRS (`App.tsx`).
  - Pełne słowa, kontrola kolejności, normalizacja skurczów (`I'm`/`I am`, `don't`/`do not`) i liczb (`20`/`twenty`), wildcard `…`, wybór surowości (`soft` / `balanced` / `strict`, domyślnie `balanced`) oraz niezależny twardy fail przy zgubionym/odwróconym przeczeniu (`strictNegationFail`, domyślnie `true`).
  - Przetestowano zestawem przypadków jednostkowych przez `npx tsx` (`ALL_ANSWER_SCORE_TESTS_PASSED`).
- [x] **2. `[2026-12-23]` Naprawa SRS i Kolejka A0 z datami (`src/utils/storage.ts`, `src/App.tsx`, `src/views/SettingsView.tsx`, `src/views/PhrasebookView.tsx`)**:
  - Postęp SRS tylko dla należnych zwrotów i max 1×/dzień (`canAdvanceSrsToday`).
  - Ścieżka porażki (`computeLapseSrsState`, `lapseCount`), powrót należnych zwrotów `Mastered` do puli powtórek oraz usunięcie podwójnego zaliczenia na 1. próbie w Trybie samochodowym.
  - Kolejka słówek `A0` z polem `nextReviewAt`, automatyczną migracją istniejących danych i konfigurowalnym limitem `a0DailyLimit` (domyślnie `5` / dzień) w Ustawieniach oraz licznikiem należnych słówek `A0 słowa (N · M dziś)`.
  - Integracja czatu AI Buddy z SRS (`onUserUtteranceSrsSync` w `AiBuddyView` → `handleBuddyTurnSrsSync` w `App.tsx`).
- [x] **3. `[2026-12-23]` Pamięć AI Buddy i bramka `hadSpeech` (`src/services/buddyStorage.ts`, `server/buddy/buddy.prompt.ts`, `src/services/analysis.ts`, `src/components/ReportView.tsx`)**:
  - Najnowsze wpisy pamięci trafiają na początek list (`index 0`), a `formatCompactMemory()` pobiera najnowsze słowa, wyrażenia, ostatnią sesję oraz do 6 wpisów `recurringMistakes`.
  - Dodano `isTypedInput` dla wiadomości z klawiatury i bramkę `hadSpeech` w analizie raportów: sesje bez mowy oznaczają płynność/wymowę jako `N/A` i nie zawyżają WPM ani oceny ogólnej.
- [x] **4. `[2026-12-23]` Tryb samochodowy & Android Auto (`src/views/CarDriverView.tsx`, `src/utils/androidBridge.ts`, `android-apk/AndroidManifest.xml`, `android-apk/src/app/fluentbuddy/s22/CarMediaBrowserService.java`)**:
  - Ocena i zatrzaskiwanie zaliczenia wyłącznie na wyniku finalnym STT (`isFinal`).
  - Niezawodny restart mikrofonu po pauzie/wznowieniu (`wasPausedInTurn`).
  - 3 przyciski `addCustomAction` na ekranie centralnym Android Auto (`Powtórz`, `Następny`, `Trudne`) i obsługa `repeat` / `mark_hard` w `CarDriverView`.
  - Uprawnienie `FOREGROUND_SERVICE_MICROPHONE` oraz typ `mediaPlayback|microphone` z bezpiecznym fallbackiem dla API < 34 i `SecurityException`. (Wymaga ponownego zbudowania i instalacji APK na Samsung Galaxy S22.)
- [x] **5. `[2026-12-23]` Zabezpieczenie endpointów aktualizacji OTA/GitHub (`server/otaAuth.ts`, `server/otaUpdate.service.ts`, `server.ts`, `src/components/AppUpdateCard.tsx`, `.env.example`)**:
  - Dodano uwierzytelnianie hasłem administratora (`scrypt` + `.ota-admin-auth.json` lub `OTA_ADMIN_PASSCODE`, token sesji Bearer wyłącznie w pamięci React — nigdy w `localStorage`).
  - Chronione endpointy: `/api/app-update/run`, `/push-github`, `/backup-before-push`, `/backup-download`; dodano `/api/app-update/auth/{status,setup,login,logout}`.
  - Zamknięto otwarty CORS (`isAllowedOtaOrigin`), ograniczono `repoUrl` wyłącznie do HTTPS `github.com/<owner>/<repo>` (`assertSafeGitHubRepoUrl`) i zabezpieczono ścieżki plików (`resolveConfinedPath`).
  - Link pobierania kopii w `AppUpdateCard.tsx` zamieniono na uwierzytelnione pobieranie (`fetch` + Blob).
- [x] **6. `[2026-12-23 14:55]` Wydanie `v3.30.1` (Build `4201`) — Poprawka na żywo: blokada halucynacji przykładów i podwójnego znaku `+ +` (`server/buddy/buddy.realtime-correction.ts`, `server/buddy/buddy.prompt.ts`, `src/views/AiBuddyView.tsx`)**:
  - Usunięto dosłowne zdania przykładowe (m.in. „I went to sklep yesterday”) z promptów `buddy.realtime-correction.ts` i `buddy.prompt.ts`, owinięto wypowiedź w znaczniki `<<<UTTERANCE>>>...<<<END>>>` oraz wzmocniono wymóg odpowiedzi po polsku dla `explanation`, `intendedMeaningPl` i `tipPl`.
  - Dodano deterministyczną walidację zgodności z wypowiedzią użytkownika (`isOriginalGroundedInMessage`, `isRewriteGroundedInMessage`, `isRawOutputGrounded`): przy halucynacji automatyczne ponowienie na drugim dostawcy AI lub ukrycie błędnej karty.
  - Usunięto zdublowany znak `+ +` na przyciskach „Do powtórek” / „Reviews” / „Phrasebook” w `AiBuddyView.tsx`.
- [x] **7. `[2026-12-23 15:05]` Wydanie `v3.30.2` (Build `4202`) — Pełny audyt anty-halucynacyjny wszystkich promptów AI i testy regresyjne (`server/buddy/*`, `server/prompts/buddy.system.txt`, `scripts/verify-ai-guards.ts`)**:
  - Usunięto wszystkie pozostałe przykłady typu „sklep / zmęczony / paragon / lodówkę / odkurzacz” z `buddy.word-recovery.ts`, `buddy.system.txt` oraz domyślnego promptu Whisper (`groq.service.ts`).
  - Dodano filtr zgodności z wypowiedzią użytkownika w detektorze słów PL→EN (`buddy.word-recovery.ts`) oraz w analityku po sesji (`buddy.analyst.ts`).
  - Dodano sprawdzanie języka polskiego (`isLikelyPolishText`, `isLanguageCompliant`) w `buddy.realtime-correction.ts`, podniesiono `ANALYZER_TIMEOUT_MS` do `9500 ms`, dodano fallback do Gemini gdy Groq zwróci nieuzasadnione słowo PL→EN, zastąpiono wycofany `gemini-2.5-flash` w `src/services/standaloneAiFallback.ts` modelami `gemini-3.5-flash-lite → gemini-3.1-flash-lite` oraz dodano zestaw testów `scripts/verify-ai-guards.ts` (ze statyczną kontrolą promptów i modeli).
- [x] **8. `[2026-12-23 15:20]` Wydanie `v3.30.3` (Build `4203`) — Poprawka lektora dwujęzycznego (EN/PL) i czystości odpowiedzi AI Buddy (`src/services/aiService.ts`, `server/buddy/buddy.service.ts`, `server/buddy/model-benchmark.ts`)**:
  - Naprawiono `isPolishSegment()` w `src/services/aiService.ts` (zastąpiono wczesny zwrot `true` po jednym polskim znaku diakrytycznym zbilansowanym punktowaniem słów PL vs EN), dzięki czemu pojedyncze zabłąkane polskie słowo w angielskim zdaniu (np. „Can you please, jak piła, tell me...”) nie przełącza już lektora na `pl-PL` (co powodowało odczytanie angielskiego „me” jako „Mistrzostwom Europy”).
  - Usunięto automatyczne benchmarkowanie małego modelu 8B (`llama-3.1-8b-instant`) w `server/buddy/model-benchmark.ts`, aby tryb Auto Hybrid nie obniżał jakości czatu kosztem kilkudziesięciu ms.
  - Obniżono temperaturę generowania odpowiedzi (Groq `0.55`, Gemini `0.60`), dodano regułę czystego języka i braku powtórzeń w `buddy.prompt.ts` i `buddy.system.txt`, konserwatywny filtr `sanitizeBuddyReplyText()` (np. `movie-watching, watching` → `movie-watching`) oraz testy regresyjne w `scripts/verify-ai-guards.ts`.

### Etap 31: Audyt CEFR, +105 Nowych Zwrotów Pewności Siebie (A1–B1), Losowe Mieszanie „Start Trasy” i Auto-„Już umiem” za 1. Razem (`v3.31.0`, Build `4300`, `2026-12-27`)
- [x] **1. Audyt poprawności i rekalibracja CEFR całej bazy (`src/data/index.ts`, `src/data/phrasesA2Pack2.ts`)**:
  - Zweryfikowano wszystkie 1 190 zwrotów pod kątem naturalności, powszechności i poziomu CEFR (`A1`/`A2`/`B1`/`B2`). Poprawiono nienaturalne wyrażenie `a2_p2_34` (`"Let's keep in mind the time."` → `"Let's keep an eye on the time."`) oraz dodano **43 nowe korekty** w `CEFR_RECALIBRATED_LEVEL_OVERRIDES` (łącznie **194 zweryfikowane korekty**, `0` martwych ID).
- [x] **2. +105 nowych zwrotów pewności siebie i popularnych pytań A1–B1 (`src/data/phrasesA1Confidence.ts`, `phrasesA2Confidence.ts`, `phrasesB1Confidence.ts`)**:
  - Dodano po +35 unikalnych, codziennych zwrotów (kupowanie czasu na odpowiedź, pewne reakcje, pytania podtrzymujące rozmowę) na `A1`, `A2` i `B1`. Łączna wbudowana baza wynosi teraz **1 295 zwrotów** (`A1: 357`, `A2: 339`, `B1: 341`, `B2: 220`, `C1: 33`, `C2: 5`; `0` duplikatów ID/treści, `0` pustych pól, `0` pojedynczych słów w `A1–C2`).
- [x] **3. Naprawa „Start Trasy” i auto-oznaczania „Już umiem” za 1. razem (`src/views/CarDriverView.tsx`, `src/App.tsx`)**:
  - Utrwalono `lastSessionIds` w `localStorage` (`fluent_buddy_car_last_session_*`), aby kolejne uruchomienie „Start Trasy” (nawet po odświeżeniu/zmianie zakładki) nigdy nie powtarzało poprzedniej serii i zawsze losowo mieszało zwroty; naprawiono brakującą zależność `selectedLevelBand` w `buildDriveQueue`.
  - Rozszerzono `handlePracticePhraseSuccess` o opcjonalny parametr `markMastered`: poprawne wypowiedzenie zwrotu **za 1. razem** w Trybie samochodowym atomowo oznacza go jako **„Już umiem” (`Mastered`)** bez podwójnego przeskoku interwału SRS.
- [x] **4. Zaktualizowane testy regresyjne i dokumentacja (`scripts/verify-ai-guards.ts`, `CLAUDE.md`, `PROJECT_IDENTITY.md`, `README.md`, `TODO.md`, `INSTALACJA_ANDROID_S22.md`)**:
  - Dodano automatyczny test bazy `1 295` zwrotów, duplikatów, braku pojedynczych słów w `A1–C2` i poprawności wszystkich `194` korekt CEFR. Zaktualizowano wszystkie instrukcje i strukturę plików.

### Etap 32: Usunięcie zakładki „Tematy AI” oraz priorytet lokalnego uwierzytelniania OTA (`v3.31.1`, Build `4301`, `2026-12-28`)
- [x] **1. Usunięcie modułu „Tematy AI” (`CustomTopicsView.tsx`, `server.ts`, `src/services/buddyApi.ts`, `src/App.tsx`, `src/views/DashboardView.tsx`, `src/components/BottomNav.tsx`, `src/components/Header.tsx`, `src/components/AppearanceSettingsCard.tsx`, `src/views/SettingsView.tsx`, `src/utils/appearance.ts`, `src/utils/storage.ts`, `src/types.ts`, `src/i18n/translations.ts`, `src/views/PhrasebookView.tsx`)**:
  - Usunięto plik `src/views/CustomTopicsView.tsx`, nieużywany endpoint `POST /api/topics/generate` oraz powiązane stany/klucze tłumaczeń.
  - Siatkę szybkiego dostępu na Dashboardzie wyrównano do 4 kolumn, a konfigurator dolnego paska zaktualizowano do **8 zakładek** z automatycznym filtrowaniem starego ID `'custom'` (bez naruszania skórki `'custom'` motywów kolorystycznych).
- [x] **2. Priorytet lokalnego pliku auth OTA (`server/otaAuth.ts`, `.gitignore`)**:
  - Dodano `.ota-admin-auth.json` do `.gitignore` i nadano mu pierwszeństwo (zasolony hash `scrypt`, `0600`) przed zmienną środowiskową `OTA_ADMIN_PASSCODE`.

- [x] **3. Poprawka układu „Moje Zwroty” na pełnym ekranie (`v3.31.2`, Build `4302`, `src/views/PhrasebookView.tsx`)**:
  - Nagłówek z poziomem, progami rygoru i opisem rozdzielono nad pasek 6 przycisków akcji (brak ściskania w wąską kolumnę na desktopie), wyrównano pasek postępu/porcji dziennej (`lg:flex-row` + `whitespace-nowrap`) i usunięto zdublowane emoji w przyciskach „Audio Coach” oraz „Misja 3 Zwrotów”.

---

## 3. Mapa Plików Projektu i Instrukcja Odtworzenia Aplikacji (`v3.31.2`, Build `4302`)

```text
/
├── CLAUDE.md                              # Główna instrukcja architektoniczna i protokół odtworzenia aplikacji 1:1 (v3.31.2)
├── PROJECT_IDENTITY.md                    # Pełna specyfikacja techniczna aplikacji, endpointów API, Android Auto i algorytmów (v3.31.2)
├── README.md                              # Przewodnik użytkownika, konfiguracja Groq LPU / Gemini, 6 Filarów i Trybu Kierowcy
├── TODO.md                                # Ten plik – pełna chronologiczna historia zmian (Etapy 1–32, stan na: 2026-12-28)
├── INSTALACJA_ANDROID_S22.md              # Skrócona instrukcja pobrania FluentBuddy-Android.apk i aktywacji w Android Auto
├── install.md                             # Instrukcja instalacji PWA i natywnego pakietu Android APK
├── BACKUP_2026-12-02_01-38.md             # Instrukcja przywrócenia archiwum tar.gz
├── backups/releases/                      # Automatyczne kopie zapasowe poprzednich wydań (.tar.gz + manifesty OTA)
├── scripts/
│   ├── sync-version-and-manifest.mjs      # Skrypt synchronizujący wersję z src/version.ts do manifestów OTA i Androida
│   └── verify-ai-guards.ts                # Testy regresyjne anty-halucynacyjne, dwujęzycznego TTS (EN/PL), higieny odpowiedzi i bazy 1 295 zwrotów / CEFR
├── android-apk/                           # Natywny projekt Android APK (kompilowany skryptem bash android-apk/build-apk.sh)
│   ├── AndroidManifest.xml                # Manifest z CarMediaBrowserService, MEDIA_PLAY_FROM_SEARCH i FOREGROUND_SERVICE_MICROPHONE
│   ├── build-apk.sh                       # Niezależny kompilator APK (aapt2 + javac + d8 + zipalign + apksigner v2+v3)
│   ├── res/xml/automotive_app_desc.xml    # Deklaracja <automotiveApp><uses name="media"/></automotiveApp> dla Android Auto
│   └── src/app/fluentbuddy/s22/           # MainActivity.java & CarMediaBrowserService.java
├── server.ts                              # Główny serwer Express (endpointy AI Buddy, transkrypcji, auth OTA, GitHub Push i pobierania APK)
├── server/
│   ├── otaAuth.ts                         # Autoryzacja administratora OTA (scrypt, sesje Bearer), allowlista CORS, bezpieczny GitHub URL i ścieżki
│   ├── otaUpdate.service.ts               # Serwis OTA, automatycznych kopii zapasowych wydań i synchronizacji z GitHub
│   ├── prompts/
│   │   ├── buddy.system.txt               # Główny prompt bazowy Buddy'ego (Friend First + czystość językowa EN/PL)
│   │   └── buddy.analyst.txt              # Prompt analityka JSON po zakończeniu sesji
│   └── buddy/
│       ├── model-quota.ts                 # Rejestr limitów modeli Gemini (429/404) i dobór zdrowego łańcucha fallback
│       ├── model-benchmark.ts             # Równoległy benchmark szybkości Gemini/Groq (cache 10 min, bez małego modelu 8B)
│       ├── groq.service.ts                # Klient Groq LPU (whisper-large-v3-turbo STT, Llama 3.3 70B SSE & JSON)
│       ├── buddy.types.ts                 # Typy backendowe BuddySettings, AIProvider, ExamSimulationConfig, ActiveScenarioContext
│       ├── buddy.settings.ts              # Walidacja ustawień validateBuddySettings() + correctionModeConfigs
│       ├── buddy.prompt.ts                # Dwuwarstwowy builder promptu + formatCompactMemory() + czystość języka
│       ├── buddy.word-recovery.ts         # Słownik 230+ polskich słów + indeks 1 295 zwrotów + detektor AI z walidacją zgodności
│       ├── buddy.realtime-correction.ts   # Korekta na żywo z twardą ochroną anty-halucynacyjną i filtrem języka polskiego
│       ├── buddy.service.ts               # Hybrydowy silnik rozmowy (Groq temp 0.55 <-> Gemini temp 0.60, sanitizeBuddyReplyText)
│       └── buddy.analyst.ts               # Asynchroniczny analityk rozmowy po sesji z weryfikacją zgodności z transkryptem
└── src/
    ├── version.ts                         # JEDNO ŹRÓDŁO PRAWDY O WERSJI (APP_VERSION = '3.31.2', APP_BUILD_NUMBER = 4302)
    ├── App.tsx                            # Główny stan aplikacji, synchronizacja SRS/czatu→SRS/markMastered za 1. razem w aucie, Backup JSON v3
    ├── types.ts                           # Typy ogólne aplikacji (PhraseLevel 'A0' | EnglishLevel, UserPreferences, AppearanceConfig, CarDrivePhraseReportItem)
    ├── data/                              # 16 plików bazy 1 295 zwrotów + 194 korekty CEFR + separacja A0
    │   ├── index.ts                       # ALL_PHRASES (1 295), CEFR_RECALIBRATED_LEVEL_OVERRIDES (194), isSingleWordEntry(), getPhraseLevel()
    │   ├── phrasesA1.ts / phrasesA1Pack2.ts / phrasesA1Confidence.ts
    │   ├── phrasesA2.ts / phrasesA2Pack2.ts / phrasesA2Confidence.ts
    │   ├── phrasesB1.ts / phrasesB1Pack2.ts / phrasesB1Confidence.ts
    │   ├── phrasesB2.ts
    │   └── pack2Everyday.ts / pack2Business.ts / pack2Travel.ts / pack2Social.ts / pack2Work.ts / pack2Personal.ts
    ├── utils/
    │   ├── answerScore.ts                 # Wspólny silnik oceny odpowiedzi dla wszystkich 7 modułów
    │   ├── androidBridge.ts               # Mostek WebView <-> AndroidTTS, AndroidSTT, AndroidNativeApp, AndroidCarMedia
    │   ├── backgroundTimer.ts             # Silnik timerów Web Worker + oscylator Web Audio (-90 dBFS) odporny na wygaszenie ekranu
    │   ├── storage.ts                     # Wartości domyślne, migracja A0, SRS (1×/dzień + lapse), 40 scenariuszy i localStorage
    │   ├── appearance.ts                  # Silnik wyglądu CSS, konfiguracja dolnego paska nawigacji i 6 Filarów
    │   └── lowFrictionEngine.ts           # Silnik 6 Filarów (Klocki Lego, Kotwice Pamięciowe)
    ├── services/
    │   ├── aiService.ts                   # TTS (zbilansowany isPolishSegment PL/EN), stopSpeaking, feedback audio
    │   ├── standaloneAiFallback.ts        # Samodzielny fallback APK (gemini-3.5-flash-lite → gemini-3.1-flash-lite, 1 295 zwrotów)
    │   └── ...                            # voiceCapture.ts, buddyApi.ts, buddyStorage.ts, voiceCatalog.ts, teachers.ts, analysis.ts
    ├── components/
    │   ├── AppUpdateCard.tsx              # Karta Aktualizacji OTA 1-Klik, Release Notes i backupy wydań
    │   ├── AndroidS22InstallCard.tsx      # Karta pobierania pakietu FluentBuddy-Android.apk
    │   ├── AppearanceSettingsCard.tsx     # Studio Wyglądu, konfigurator Dolnego Paska Nawigacji i 6 Filarów
    │   ├── HandsFreeAudioCoachModal.tsx   # Tryb „🎧 Słuchawki w Kieszeni”
    │   ├── PhraseLowFrictionDrawer.tsx    # Szuflada „🧩 3 Warianty (Klocki Lego)” i „🧠 Kotwica & Pułapka Polaka”
    │   ├── FastTalkChallenge.tsx          # Trening refleksu Fast-Talk (wybór A0 i A1–C2)
    │   └── ...                            # Header, BottomNav, BuddySettings, StrictnessThresholdsEditor, ReportView, TranscriptView, ScrollablePillsBar
    └── views/
        ├── CarDriverView.tsx              # Tryb Samochodowy (trwałe mieszanie „Start Trasy”, auto „Już umiem” za 1. razem, Android Auto Audi A4 B9.5 MIB3)
        ├── DashboardView.tsx              # Ekran główny
        ├── AiBuddyView.tsx                # Rozmowa z AI Buddy (Groq/Gemini SSE, Hands-Free WAV+VAD)
        ├── DailyPracticeView.tsx          # 5-krokowy trening dzienny + Power Drill + Fast-Talk
        ├── PhrasebookView.tsx             # Moje Zwroty (1 295 zwrotów A1–C2 + zawsze widoczna zakładka A0 słowa (N · M dziś) i import CSV, SRS, Shadowing WPM)
        ├── ScenariosView.tsx              # Symulator Egzaminu Ustnego na Czas + 40 Scenariuszy
        ├── AnalyticsView.tsx              # Raporty sesji i wykresy trendów SVG
        └── SettingsView.tsx               # Zakładka Ustawienia (OTA Update, Pakiet APK, Dolny Pasek, Studio Wyglądu, Groq/Gemini, Głosy)
```

---

## 4. Instrukcja Odtworzenia Aplikacji Krok po Kroku (System Reconstruction Guide)

1. **Instalacja zależności i uruchomienie środowiska deweloperskiego (Port 3000):**
   ```bash
   npm install
   npm run dev
   ```
2. **Budowanie produkcyjnej paczki Web + synchronizacja wersji i manifestów OTA (`src/version.ts`):**
   ```bash
   npm run build
   ```
3. **Kompilacja natywnego instalatora Android APK (`public/FluentBuddy-Android.apk`) wraz z automatycznym backupem poprzedniego wydania:**
   ```bash
   bash android-apk/build-apk.sh
   ```
4. **Weryfikacja typów TypeScript (Pre-Flight Check):**
   ```bash
   npm run lint
   ```
5. **Przywrócenie pełnej kopii zapasowej z archiwum wydania (w razie potrzeby cofnięcia zmian):**
   ```bash
   tar -xzf backups/releases/release_backup_v3.25.2_before_v3.25.3_*.tar.gz
   ```
6. **Obowiązkowa procedura wydawania każdej zmiany (Wersjonowanie + GitHub):**
   - Każda zmiana funkcjonalna lub poprawka błędu **musi** podnieść `APP_VERSION`, `APP_BUILD_NUMBER` i `APP_BUILD_LABEL` w `src/version.ts`, dopisać wpis na górze `RELEASE_HISTORY` w `src/components/AppUpdateCard.tsx`, uruchomić `node scripts/sync-version-and-manifest.mjs`, zaktualizować dokumentację (`CLAUDE.md`, `PROJECT_IDENTITY.md`, `README.md`, `TODO.md`) oraz wysłać najnowszą wersję ze zmianami na GitHub (`mateosai777/Fluent-Buddy`, gałąź `main`).

