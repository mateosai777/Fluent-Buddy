# Fluent Buddy – AI English Speaking Coach

**Fluent Buddy** to aplikacja webowa i mobilna (PWA) do nauki płynnego mówienia po angielsku bez tłumaczenia w głowie. Architektura aplikacji rozdziela **szybki silnik konwersacji głosowej na żywo (`/api/buddy/chat/stream`)** od **asynchronicznego analityka językowego (`/api/buddy/analyze`)** oraz **trwałej pamięci użytkownika (`fluent-buddy-memory-v1`)**, dzięki czemu analiza gramatyczna nigdy nie spowalnia odpowiedzi głosowych.

Na ekranie rozmowy czat startuje **bez sztucznego powitania** — o aktywnym stylu informuje bezpośrednio nagłówek przy awatarze, np. **`AI Buddy (Friendly)`**, który możesz w każdej chwili przełączyć na inną osobowość lub nadpisać własnym promptem.

---

## Dokumenty Identyfikacyjne Projektu (Dla Programistów, Claude AI i Asystentów AI)

| Plik | Przeznaczenie |
| :--- | :--- |
| **[`/CLAUDE.md`](./CLAUDE.md)** | **Główna instrukcja dla Claude AI / Asystentów AI (`v3.31.0`)** — protokół wznowienia po zaniku historii rozmowy, nienaruszalne reguły projektowe, jednolity silnik oceny `answerScore.ts`, baza **1 295 zwrotów**, filtry anty-halucynacyjne AI, zabezpieczenia OTA, obowiązkowe wersjonowanie i wysyłka na GitHub przy każdej zmianie. |
| **[`/PROJECT_IDENTITY.md`](./PROJECT_IDENTITY.md)** | **Pełna Specyfikacja Techniczna Aplikacji (`v3.31.0`)** — drzewo wszystkich plików, katalog endpointów API (w tym auth OTA), opis wszystkich funkcji (6 Filarów, Tryb Samochodowy z losowym `Start Trasy` i auto-„Już umiem”, Android Auto i benchmark Auto Hybrid), schemat `localStorage` i algorytmy. |
| **[`/TODO.md`](./TODO.md)** | **Chronologiczny Dziennik Zmian (Etapy 1–31)** — pełny zapis historii budowy aplikacji krok po kroku z datami i godzinami. |
| **[`/INSTALACJA_ANDROID_S22.md`](./INSTALACJA_ANDROID_S22.md)** | **Instrukcja Android APK & Android Auto** — instalacja `FluentBuddy-Android.apk` oraz konfiguracja w Audi A4 B9.5 (2023 MIB3). |
| **[`/BACKUP_2026-12-02_01-38.md`](./BACKUP_2026-12-02_01-38.md)** | **Instrukcja Przywracania Kopii Zapasowej (`.tar.gz`)** — powrót 1 komendą do wersji sprzed wdrożenia Etapu 19 (`/backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz`). |
| **[`/install.md`](./install.md)** | **Instrukcja Instalacji PWA** — instalacja na komputerze, smartfonach Android (w tym generowanie `.apk`) oraz iOS. |

---

## Spis treści

1. [Architektura systemu Buddy (Hybryda Groq LPU ↔ Google Gemini)](#1-architektura-systemu-buddy)
2. [Krok po kroku: Jak skonfigurować i spersonalizować Buddy pod siebie](#2-krok-po-kroku-jak-skonfigurować-i-spersonalizować-buddy-pod-siebie)
3. [Prompt Settings – Jak działa i jak spersonalizować Prompt dla AI Buddy](#3-prompt-settings--jak-działa-i-jak-spersonalizować-prompt-dla-ai-buddy)
4. [Szczegółowy opis wszystkich ustawień w dziale Settings](#4-szczegółowy-opis-wszystkich-ustawień-w-dziale-settings)
5. [Matryca zależności i priorytetów (Audyt braku konfliktów)](#5-matryca-zależności-i-priorytetów-audyt-braku-konfliktów)
6. [Mapa Plików i Edycji Kodu – Co, gdzie i jak edytować w kodzie pod siebie](#6-mapa-plików-i-edycji-kodu--co-gdzie-i-jak-edytować-w-kodzie-pod-siebie)

---

## 1. Architektura systemu Buddy

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    FLUENT BUDDY (React 19 + Express)                    │
├───────────────────────────────────┬─────────────────────────────────────┤
│   1. HYBRYDOWY SILNIK ROZMOWY     │   2. ASYNCHRONICZNY ANALYST &       │
│      Groq LPU <-> Google Gemini   │      RADAR SŁOWNICTWA CEFR / IELTS  │
│   • POST /api/buddy/chat/stream   │   • POST /api/buddy/analyze         │
│   • STT: whisper-large-v3-turbo   │   • Arkusz 4 kryteriów IELTS 4.0-9.0│
│     (~150 ms) lub Gemini Audio    │   • Radar CEFR (A1 / A2 / B1 / B2+) │
│   • Chat: Llama 3.3 70B (~250 ms) │     + zamienniki prostych słów A1   │
│     lub Gemini 3.1 Flash-Lite     │   • Gentle Word Recovery + Mikro-   │
│   • Dwukierunkowy failover 429    │     Drill „🎙️ Powtórz” (Say It Right)│
└─────────────────┬─────────────────┴──────────────────┬──────────────────┘
                  │                                    │
                  ▼                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│             WSPÓLNA PAMIĘĆ I BAZA ZWROTÓW (localStorage)                │
│  • fluent-buddy-settings-v1  (BuddySettings: CEFR, Correction, Toggles) │
│  • fluent-buddy-memory-v1    (BuddyMemory: zainteresowania, słowa PL→EN)│
│  • fluent_buddy_phrases      (My Phrasebook: 1 295 zwrotów A1–C2 + A0)  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Krok po kroku: Jak skonfigurować i spersonalizować Buddy pod siebie

Aby dostosować aplikację dokładnie do swojego stylu nauki, przejdź do zakładki **Ustawienia** (ikona koła zębatego w górnym pasku) i wykonaj poniższe 5 kroków:

### Krok 1: Skonfiguruj Silnik Rozmowy Voice (Darmowy Klucz Groq LPU `gsk_...` & Google Gemini)
1. **Silnik Rozmowy Voice: Groq LPU Turbo & Hybryda Gemini**:
   - Wybierz tryb silnika (`aiProvider`):
     - **`Auto (Hybryda Groq + Gemini)`** *(domyślny)* – używa darmowego silnika Groq LPU do błyskawicznej rozmowy głosowej i transkrypcji `whisper-large-v3-turbo`, a w razie przekroczenia limitu automatycznie przełącza na Google Gemini (i odwrotnie).
     - **`Tylko Groq LPU (Voice Turbo)`** – wymusza używanie modeli Groq (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`).
     - **`Tylko Google Gemini`** – korzysta wyłącznie z modeli Google Gemini.
   - Wklej swój darmowy klucz **Groq API Key (`gsk_...`)** z `console.groq.com/keys` — pole automatycznie zweryfikuje klucz na żywo (**zielona ramka** = klucz aktywny + odblokowany `whisper-large-v3-turbo`).
2. **Klucz Google Gemini API & Wybór Modeli**:
   - Wklej swój klucz `AIzaSy...` (lub korzystaj z klucza środowiskowego `GEMINI_API_KEY`).
   - Wybierz **Podstawowy model Gemini** (`gemini-3.1-flash-lite`) oraz **Model zapasowy Gemini** (`gemini-3.8-flash`).

### Krok 2: Ustaw parametry w panelu „Buddy Settings”
1. **English level (CEFR)**: Wybierz swój poziom od **A1** do **C2** (domyślnie **A2**).
   - Zmiana poziomu w tym miejscu automatycznie dopasowuje słownictwo Buddy'ego oraz filtruje zwroty w zakładkach **Practice**, **Scenarios** i **My Phrasebook**.
2. **Correction mode**: Wybierz styl poprawiania błędów w trakcie rozmowy:
   - `Off` – brak poprawek w trakcie rozmowy, 100% swobodnej konwersacji.
   - `Soft` *(domyślny)* – Buddy poprawia błędy dyskretnie poprzez naturalne przeformułowanie zdania (recasting), nie przerywając Twojej myśli.
   - `Balanced` – częstsze wskazówki dotyczące naturalnych zwrotów przy zachowaniu płynności rozmowy.
   - `Strict` – wyraźne wskazywanie błędów gramatycznych i słownikowych przed kontynuacją wątku.
3. **Włącz/wyłącz funkcje konwersacji (Conversation features)**:
   - **Gentle Word Recovery** *(domyślnie ON)* – pozwala wtrącać polskie słowa, gdy zapomnisz angielskiego odpowiednika (np. *„Yesterday I went to sklep and I was really zmęczony”*). Buddy naturalnie podpowie angielskie słowo, a aplikacja wyświetli zieloną kartę z przyciskiem **„🎙️ Powtórz”** oraz zapisze parę PL→EN w **My Phrasebook** i pamięci.
   - **Conversation memory** *(domyślnie ON)* – Buddy pamięta Twoje zainteresowania, wcześniejsze tematy oraz słowa, z którymi miałeś trudność.
   - **Language analysis** *(domyślnie ON)* – po zakończeniu rozmowy (przycisk **Raport**) uruchamia szczegółową analizę transkrypcji wraz z Arkuszem IELTS Band (4.0–9.0) i Radarem Słownictwa CEFR.

### Krok 3: Dobierz głos lektora AI, prędkość mowy i czas ciszy (Silence Timeout)
1. W karcie **Głos i Prędkość Lektora AI** wybierz preferowany głos z listy (10 profili lektorów + pełna przeglądarka głosów urządzenia) i kliknij **Testuj głos**.
2. Wybierz **Prędkość wypowiedzi AI**: `0.75x` – `1.15x`.
3. Ustaw suwak **Czas ciszy przed odpowiedzią AI (Silence Timeout)**: płynny zakres od `1,0s` do `6,0s` co `0,2s`.

### Krok 4: Wybierz osobowość (`AI Buddy (Friendly)`) lub edytuj jej Prompt
- W karcie **Osobowość & Prompt dla AI Buddy** możesz przełączać styl Buddy'ego pomiędzy `Friendly`, `Native`, `Patient`, `Business`, `Travel`, `Funny`, a po kliknięciu **„Wklej prompt wybranej osobowości jako wzór”** zmodyfikować go pod siebie (szczegóły w sekcji 3).

### Krok 5: Wybierz Tryb Egzaminatora dla Raportów Sesji
- W dolnej karcie wybierz **Tryb Egzaminatora (`examiner_level`)**: `Low` (Łagodny), `Medium` (Standardowy FCE / B1–B2) lub `High` (Rygorystyczny IELTS / CAE) oraz dostosuj widełki 3 kolorów oceny wymowy.

---

## 3. Prompt Settings – Jak działa i jak spersonalizować Prompt dla AI Buddy

System promptów w Fluent Buddy działa **dwuwarstwowo** (`server/buddy/buddy.prompt.ts`), aby własny prompt użytkownika nigdy nie wyłączał przełączników z panelu **Buddy Settings**.

### Jak działają dwie warstwy promptu?

1. **Warstwa 1 – Osobowość bazowa (Base Personality Prompt)**:
   - **Tryb domyślny** (gdy checkbox *„Korzystaj z ustawionego własnego promptu”* jest **odznaczony** LUB pole tekstowe jest **puste**):
     Serwer wczytuje główny prompt `server/prompts/buddy.system.txt` (*„FRIEND FIRST. LANGUAGE COMPANION SECOND”*) oraz opis aktywnej osobowości (np. `Friendly` z `src/services/teachers.ts`).
   - **Tryb własnego promptu** (gdy checkbox jest **zaznaczony** ORAZ pole tekstowe zawiera tekst):
     Serwer zastępuje bazowy prompt Twoim własnym tekstem z Ustawień.
2. **Warstwa 2 – Dynamiczny blok konfiguracji (`# ACTIVE USER CONFIGURATION`)**:
   - Niezależnie od tego, czy korzystasz ze standardowego promptu, czy z własnego promptu, serwer automatycznie dołącza aktualny stan przełączników:
     - `PERSONALITY STYLE` (np. `FRIENDLY` + opis zachowania)
     - `CEFR LEVEL` (`A1`–`C2`)
     - `ENGLISH VARIETY` (`American` / `British`)
     - `CORRECTION MODE` (`OFF` / `SOFT` / `BALANCED` / `STRICT`)
     - `WORD RECOVERY` (`ENABLED` / `DISABLED`)
     - `MEMORY` (`ENABLED` / `DISABLED` + zwięzłe podsumowanie pamięci `fluent-buddy-memory-v1`)

### Wbudowane zmienne dynamiczne we własnym prompcie
W polu własnego promptu w Ustawieniach (oraz w pliku `server/prompts/buddy.system.txt`) możesz używać następujących zmiennych:
- `{{CEFR_LEVEL}}` – aktualny poziom użytkownika (np. `A2`, `B1`).
- `{{CORRECTION_MODE}}` – aktualny tryb korekty (`OFF`, `SOFT`, `BALANCED`, `STRICT`).
- `{{PERSONALITY}}` – nazwa wybranej osobowości wielkimi literami (np. `FRIENDLY`, `BUSINESS`).
- `{{PERSONALITY_PROMPT}}` – pełny opis zachowania wybranej osobowości z pliku `src/services/teachers.ts`.
- `{{ENGLISH_VARIANT}}` – wybrany wariant języka (`American` lub `British`).
- `{{SCENARIO_CONTEXT}}` – aktywny scenariusz, egzamin ustny lub własny temat (`ActiveScenarioContext`: tytuł, cel i lista docelowych zwrotów `keyPhrases`).

---

## 3B. Nowe Funkcje Interaktywne (5 Filarów Rozbudowy: Groq LPU, Say It Right, Shadowing, Symulator Egzaminu, Radar CEFR)

1. **Filar 1 – Silnik Groq LPU „Voice Turbo” & Hybryda Gemini (`/api/buddy/chat/stream`, `/api/buddy/transcribe-bilingual`)**:
   - Możliwość wpisania darmowego klucza **Groq API Key (`gsk_...`)** w Ustawieniach z weryfikacją na żywo.
   - Dwujęzyczna transkrypcja audio (EN + PL) działa na modelu **`whisper-large-v3-turbo`** (~150 ms), a rozmowa głosowa SSE na **`llama-3.3-70b-versatile`** lub **`llama-3.1-8b-instant`** z automatycznym dwukierunkowym failoverem do Google Gemini.
2. **Filar 2 – Mikro-Drille Głosowe „Say It Right” (`🎙️ Powtórz`) i Personal Memory Power Drill**:
   - Na zielonej karcie **„Chodziło Ci o...”** w czacie AI Buddy przy każdym odzyskanym polskim słowie znajduje się przycisk **„🎙️ Powtórz”**, który pozwala od razu wypowiedzieć na głos angielski odpowiednik, ocenia dokładność (`%`) i zalicza słowo w SRS.
   - W **Treningu Dziennym (`DailyPracticeView.tsx`)** w kroku budowania własnych zdań wyświetla się karta **„Power Drill z Twoich rozmów z AI Buddy”** z osobistymi słowami PL→EN i najczęstszymi błędami gramatycznymi użytkownika.
3. **Filar 3 – Tryb „🎧 Shadowing” z Paskiem Rytmu i Tempa WPM w `Moje Zwroty`**:
   - Na każdej karcie w **Moje Zwroty (`PhrasebookView.tsx`)** obok przycisku *„Ćwicz wymowę”* znajduje się przycisk **„🎧 Shadowing”**.
   - Aplikacja najpierw odtwarza wzorzec lektora TTS, po czym automatycznie włącza mikrofon i rysuje pasek **Shadowing — Rytm i Tempo WPM**, porównując Twoje tempo mówienia (`WPM`) z tempem native speakera (`~125 WPM`).
4. **Filar 4 – Symulator Egzaminu Ustnego i Rekrutacji na Czas (`ScenariosView.tsx`, `AiBuddyView.tsx`, `ReportView.tsx`)**:
   - W zakładce **Scenariusze** znajduje się sekcja **Symulator Egzaminu Ustnego i Rekrutacji na Czas** z 3 egzaminami: **IELTS Speaking Part 2 & 3 (3:00 min)**, **Cambridge B2 First FCE (2:30 min)** oraz **International Job Interview — STAR Method (4:00 min)**.
   - W oknie rozmowy wyświetla się żywy licznik czasu (`⏱ MM:SS` z pauzą) oraz karta egzaminacyjna (**Cue Card**), a w Raporcie Sesji generowany jest oficjalny **Arkusz Oceny Egzaminacyjnej (IELTS Band 4.0–9.0 & CEFR)** w 4 kryteriach: *Fluency & Coherence*, *Lexical Resource*, *Grammatical Range & Accuracy* oraz *Pronunciation & Intelligibility*.
5. **Filar 5 – Radar Bogactwa Słownictwa CEFR (`A1`→`B2+`) i Detektor Nadużywanych Słów A1 (`ReportView.tsx`)**:
   - Każdy Raport Sesji analizuje przekrój użytego słownictwa (`% A1 / % A2 / % B1 / % B2+` oraz *Lexical Diversity %*), wykrywa nadużywane proste słowa poziomu A1 (np. *good, very, big, think, problem*) i podpowiada dla nich zaawansowane zamienniki poziomu B1/B2 z przyciskiem **`+ Zwroty`**.

---

## 3C. 6 Filarów Szybkiego Przyswajania Mowy przy Minimalnym Wysiłku (z możliwością wyłączenia każdego filaru w Ustawieniach)

W zakładce **Ustawienia → Studio Wyglądu → `⚡ 6 Filarów Szybkiej Nauki`** możesz w dowolnej chwili włączyć lub wyłączyć każdy z poniższych 6 filarów:

1. **Filar 1 (`enablePillar1AudioCoach`) – 🎧 Tryb „Słuchawki w Kieszeni” (Hands-Free Audio Coach — Styl Pimsleur)**:
   - Pozwala uczyć się mówienia bez patrzenia w ekran (na spacerze, w samochodzie, w kuchni).
   - Cykl 4-krokowy: **1. Lektor PL pyta:** *„Jak powiesz po angielsku: [tłumaczenie]?”* → **2. Pauza na Twoją odpowiedź** z ciągłym mikrofonem w tle (`3s / 4s / 6s`) → **3. Wzorzec Native Speakera EN** → **4. Okno 3s na głośne echo**.
2. **Filar 2 (`enablePillar2PatternDrill`) – 🧩 Metoda „Klocków Lego — 3 Warianty” (Pattern Chunking — Styl Glossika / Speak.com)**:
   - Na każdej fiszce (w *Moich Zwrotach*, *Treningu Dziennym* i *Zwrocie Dnia*) otwiera szufladę **„🧩 3 Warianty (Klocki Lego)”**.
   - Pokazuje wyodrębniony rdzeń zwrotu oraz 3 błyskawiczne zdania podstawieniowe (twierdzenie, inny podmiot/czas, pytanie) z odsłuchem TTS i weryfikacją głosem **„Powiedz”**.
3. **Filar 3 (`enablePillar3IntraSessionRecall`) – 🔄 Algorytm „Pętla 5-25-120” (Powrót zwrotu w tej samej sesji)**:
   - Gdy w **Fast-Talk** lub **Audio Coachu** pominiesz zwrot (lub zabraknie Ci czasu), aplikacja automatycznie wstawia go ponownie **za 2 karty** oraz **na końcu rundy** z odznaką **`🔄 Pętla 5-25-120`**, domykając świeży ślad pamięciowy od razu w tej samej sesji.
4. **Filar 4 (`enablePillar4PreChatPriming`) – 🔥 „Misja 3 Zwrotów” w Czacie z AI Buddy (Pre-Chat Priming)**:
   - Jednym kliknięciem wybiera 3 Twoje dzisiejsze zwroty z powtórek SRS / Gentle Word Recovery, przypina je nad oknem czatu z tłumaczeniem PL i odsłuchem TTS, a **AI Buddy celowo tak prowadzi rozmowę, aby sprowokować Cię do ich naturalnego wypowiedzenia**.
5. **Filar 5 (`enablePillar5Espresso90s`) – ⚡ „Espresso 90 sekund” (1-Kliknięciowa Mikrosesja na Dashboardzie)**:
   - Przycisk **„⚡ Espresso 90 sekund (5 zwrotów)”** na ekranie Start automatycznie dobiera 5 najważniejszych zwrotów na dziś i od razu uruchamia 90-sekundowy sprint głosowy ze stałym mikrofonem bez konieczności wybierania jakichkolwiek opcji.
6. **Filar 6 (`enablePillar6MemoryHooks`) – 🧠 Kotwica Pamięciowa AI, Rytm Oddechowy & Pułapka Polaka**:
   - Na każdej fiszce otwiera szufladę **„🧠 Kotwica & Pułapka Polaka”** z podziałem na grupy oddechowe `[Grupa 1] • [Grupa 2]`, obrazowym skojarzeniem sytuacyjnym (Memory Hook), kontrastem **`❌ Typowa kalka z polskiego`** vs **`✅ Naturalny zwrot Native Speakera`** oraz przyciskiem **„✨ Wzbogać przez AI”** (`POST /api/buddy/phrase-memory-hook`).

---

## 3D. Tryb Samochodowy „Kierowca” (Audi A4 B9.5 MIB3 / Android Auto) i Dwutorowa Poprawa Błędów

1. **Dwa Tryby w Trasie (szczegółowa instrukcja w aplikacji pod przyciskiem `Info o trybach`):**
   - **1. Trener Interaktywny (z mikrofonem):** Lektor PL czyta zwrot → odpowiadasz po angielsku:
     - **Akceptacja synonimów (`POST /api/buddy/car-synonym-check`):** Jeśli użyjesz innych poprawnych słów o dokładnie tym samym znaczeniu (np. *„I'll get back to you”* zamiast *„I'll call you back later”*), odpowiedź zostaje od razu zaliczona bez 3 karnych powtórek, a lektor odtwarza wersję z fiszki jako ciekawostkę.
     - **Korekta do 3 prób (`0.80x`):** przy błędzie lektor EN odtwarza poprawny wzorzec, a od 2. nieudanej próby zwalnia do `0.80x`, aby łatwiej było powtórzyć zwrot.
     - **Komendy głosowe i Bluetooth HFP:** obsługa komend *„Dalej”*, *„Powtórz”*, *„Podpowiedź”*, *„Pauza”*, bufor Bluetooth `+450 ms`, filtr hałasu kabiny `22%` i Tryb Egzaminatora.
   - **2. „Radio w trasie” (pasywny, bez mikrofonu):**
     - **Rozdzielenie SRS:** Bierne słuchanie zapisuje wyłącznie licznik **`Osłuchano w Radiu: X×`** na fiszkach w *Moich Zwrotach* i **nie przesuwa** kalendarza SRS ani nie oznacza zwrotu jako *„Już umiem”*. Po zakończonej jeździe przycisk **`„ZALICZ TERAZ GŁOSEM W TRENERZE”`** pozwala natychmiast przetestować odsłuchane zwroty mówieniem.
     - **Ustawienia 1–4 bez duplikatów:** 1. Odtwarzanie przez Lektora EN (`1x` z wyborem tempa, `2x`, `3x`, opcja `0.85x`), 2. Czas pauzy na przetłumaczenie w myślach (`2s–7s` lub `Auto`), 3. Długość trasy (`10/15/25/50`), 4. Dodatkowe zwroty prowadzące Lektora PL (opcjonalne).
   - **Praca po zablokowaniu/wygaszeniu ekranu:** silnik timerów Web Worker (`backgroundTimer.ts`), oscylator Web Audio `-90 dBFS`, tryb **AMOLED Black (0 nitów)** z utrzymanym `WakeLock`, Android `Foreground Service` oraz automatyczne wyciszanie radia FM/DAB w Audi MIB3 (`CONTENT_TYPE_MUSIC` + `AUDIOFOCUS_GAIN`).
2. **Dwutorowa Poprawa Błędów na Żywo w Czacie z AI Buddy (`POST /api/buddy/realtime-correction`):**
   - Każda wypowiedź użytkownika w czacie AI Buddy jest równolegle oceniana bez opóźniania rozmowy głosowej: poprawne zdania (w tym poprawne synonimy o tym samym sensie!) otrzymują zielony znacznik *✓ Poprawnie i naturalnie*, a zdania z błędami pokazują kartę z pełną poprawną wersją, polskim wyjaśnieniem, odsłuchem i zapisem do powtórek.
3. **Obowiązkowe Wersjonowanie i Wysyłka na GitHub (`AppUpdateCard.tsx`):**
   - **Zasada projektu:** Każda zmiana w aplikacji zwiększa numer wersji (`/src/version.ts`, `RELEASE_HISTORY`, manifesty) oraz wysyła najnowszą wersję ze zmianami na GitHub (`mateosai777/Fluent-Buddy`, gałąź `main`).
   - Karta aktualizacji obsługuje wysyłkę 1-Klik (*Backup + Wyślij na GitHub*) z weryfikacją uprawnienia **`[✓] repo`** w tokenie GitHub PAT (`ghp_...`) eliminującą błąd *„Not Found”*.
4. **Automatyczny Wybór Najszybszego Modelu (Auto Hybrid) i Reguły Trybów Korekty:**
   - W trybie **`Auto Hybrid`** aplikacja automatycznie sprawdza dostępne modele Groq i Gemini, mierzy ich czas odpowiedzi (`POST /api/buddy/benchmark-models`) i kieruje rozmowę głosową do najszybszego zdrowego modelu.
   - Dla każdego trybu korekty (**Łagodne / Zrównoważone / Dokładne**) można osobno edytować próg wyświetlania karty (`od 1 / 2 / 3 błędów`), uwzględnianie stylu, pokazywanie pełnej poprawnej wersji, wskazówki PL oraz własne wytyczne dla AI (w *Ustawieniach* i w szufladzie *Konfiguruj* w oknie AI Buddy).

---

## 4. Szczegółowy opis wszystkich ustawień w dziale Settings

| Karta w Ustawieniach | Ustawienie | Klucz w `localStorage` | Domyślna wartość | Za co odpowiada? |
| :--- | :--- | :--- | :--- | :--- |
| **Silnik Rozmowy Voice (Groq LPU & Hybryda)** | `Tryb Silnika AI (aiProvider)` | `fluent_buddy_preferences` (`aiProvider`) | `auto` (`Auto Hybrid`) | Wybór pomiędzy `Auto (Hybryda Groq + Gemini)`, `Tylko Groq LPU` a `Tylko Google Gemini` (dostępny też w szufladzie *Konfiguruj* w czacie). |
| **Silnik Rozmowy Voice (Groq LPU & Hybryda)** | `Klucz Groq API (gsk_...)` & `Model Groq` | `fluent_buddy_groq_api_key` / `groqModel` | `""` / `llama-3.3-70b-versatile` | Darmowy klucz Groq LPU weryfikowany na żywo (`/api/verify-groq-key`), odblokowujący `whisper-large-v3-turbo` STT oraz modele Llama 3.3 70B / 3.1 8B. |
| **Buddy Settings** | `English level (CEFR)` | `fluent-buddy-settings-v1` (`cefrLevel`) | `A2` | Poziom trudności słownictwa i gramatyki Buddy'ego oraz domyślny filtr poziomu w *Phrasebook*, *Scenarios* i *Practice*. |
| **Buddy Settings** | `Correction mode` | `fluent-buddy-settings-v1` (`correctionMode`) | `soft` | Intensywność poprawiania błędów **na żywo w trakcie rozmowy** (`off`, `soft`, `balanced`, `strict`). |
| **Buddy Settings** | `Gentle Word Recovery` | `fluent-buddy-settings-v1` (`wordRecoveryEnabled`) | `true` (ON) | Rozpoznawanie polskich słów w zdaniach angielskich (słownik 230+ słów + baza **1 295 zwrotów** + AI) z mikro-drillem „🎙️ Powtórz” i zapisem do *My Phrasebook*. |
| **Buddy Settings** | `Conversation memory` | `fluent-buddy-settings-v1` (`memoryEnabled`) | `true` (ON) | Przekazywanie i zapisywanie pamięci użytkownika (`fluent-buddy-memory-v1`: zainteresowania, podsumowania sesji, trudne słowa). |
| **Buddy Settings** | `Language analysis` | `fluent-buddy-settings-v1` (`analysisEnabled`) | `true` (ON) | Uruchamianie asynchronicznego modułu *Language Analyst* (`/api/buddy/analyze`) po kliknięciu przycisku **Raport** na koniec rozmowy. |
| **Buddy Settings** | `Twoje zainteresowania` & `Eksport/Import JSON` | `fluent-buddy-memory-v1` (`interests`) | `[]` | Ręczne dodawanie/usuwanie tagów zainteresowań oraz eksport/import pełnej kopii zapasowej danych aplikacji do pliku `.json`. |
| **Klucz Gemini API & Modele** | `Klucz API Gemini` | `fluent_buddy_api_key` | `""` (lub env) | Twój własny klucz Google Gemini API weryfikowany na żywo podczas wpisywania (`/api/verify-key`). |
| **Klucz Gemini API & Modele** | `Primary Model` / `Fallback Model` | `fluent_buddy_preferences` | `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` | Główny model konwersacji Gemini oraz model zapasowy uruchamiany automatycznie przez rejestr `model-quota.ts` w razie błędu lub limitu 429. |
| **Głos i Prędkość Lektora** | `Wybór Głosu AI` & `Speech Speed` | `fluent_buddy_preferences` | `Auto` / `0.95x` | Głos syntezatora `SpeechSynthesis` (10 profili + wszystkie głosy urządzenia) ze zbilansowanym wykrywaniem PL/EN (`isPolishSegment`) oraz tempo (`0.75x` – `1.15x`). |
| **Głos i Prędkość Lektora** | `Silence Timeout` | `fluent_buddy_preferences` | `3.0s` (`1.0s – 6.0s`) | Płynny suwak czasu ciszy użytkownika (`1,0s – 6,0s` co `0,2s`), po którym w trybie *Hands-Free* i pod przyciskiem mikrofonu wypowiedź jest automatycznie wysyłana do AI. |
| **Osobowość & Prompt** | `personality`, `useCustomPrompt`, `customPrompt` | `fluent_buddy_preferences` | `friendly`, `false`, `""` | Wybór osobowości wyświetlanej przy awatarze (`AI Buddy (Friendly)`) oraz możliwość nadpisania jej własnym promptem. |
| **Baza Zwrotów** | `Synchronizuj bazę zwrotów` | `fluent_buddy_phrases` | **1 295 zwrotów** (A1–C2) | Dogrywa brakujące zwroty z pełnej bazy **1 295 zwrotów** (w tym nowe pakiety pewności siebie A1–B1 `+105`) bez utraty postępów SRS użytkownika. |
| **Akcent i Poziom** | `Preferowany Akcent` | `fluent_buddy_preferences` / `englishVariant` | `american` (`American`) | Wybiera wariant języka angielskiego w prompcie (`American` vs `British`) oraz domyślny głos TTS (`en-US` vs `en-GB`). |
| **Tryb Egzaminatora** | `examiner_level` + `examinerThresholds` | `fluent_buddy_preferences` | `medium` | Rygor oceniania w **Raporcie Sesji** oraz konfigurowalne widełki 3 kolorów (Czerwony / Żółty / Zielony + min. STT) w **Moich Zwrotach**. |

---

## 5. Matryca zależności i priorytetów (Audyt braku konfliktów)

Wszystkie ustawienia współpracują ze sobą według jednoznacznych reguł priorytetów:

1. **Dwukierunkowa synchronizacja poziomu CEFR oraz Akcentu (`App.tsx`)**:
   - Zmiana poziomu CEFR w górnym pasku (`Header`), w panelu `Buddy Settings`, w szufladzie `Konfiguruj` na ekranie AI Buddy lub w dolnej karcie Ustawień natychmiast aktualizuje zarówno `fluent-buddy-settings-v1` (`cefrLevel`), jak i `fluent_buddy_preferences` (`level`).
2. **Rozdział `Correction Mode` (rozmowa na żywo) od `Examiner Level` (raport po sesji)**:
   - `Correction Mode` (`off` / `soft` / `balanced` / `strict`) steruje poprawkami **w trakcie rozmowy** (`/api/buddy/chat`).
   - `Examiner Level` (`low` / `medium` / `high`) steruje skalą ocen i wagami błędów **po zakończeniu rozmowy w Raporcie Sesji** (`ReportView.tsx` oraz `/api/buddy/analyze`).
3. **Niezależne strażniki przełączników (`Word Recovery`, `Memory`, `Language Analysis`)**:
   - Wyłączenie `Gentle Word Recovery` blokuje ekstrakcję polskich słów zarówno w czacie na żywo, jak i w raporcie po sesji (`server/buddy/buddy.analyst.ts`).
   - Wyłączenie `Conversation Memory` blokuje wysyłanie i zapisywanie pamięci `fluent-buddy-memory-v1`, ale przy włączonym `Gentle Word Recovery` nadal pozwala dodawać wyłapane słowa PL→EN do zakładki **My Phrasebook**.
   - Wyłączenie `Language Analysis` sprawia, że kliknięcie **Raport** zapisuje sesję natychmiast na podstawie lokalnych wskaźników (WPM, STT Confidence) bez dodatkowego wywołania Gemini API.

---

## 6. Mapa Plików i Edycji Kodu – Co, gdzie i jak edytować w kodzie pod siebie

Poniżej znajduje się kompletna ściągawka dla programisty pokazująca, **który plik odpowiada za jaką funkcję** oraz **co dokładnie w nim zmodyfikować**, aby dostosować działanie aplikacji pod własne potrzeby.

---

### A. Pełna tabela plików projektu (Co za co odpowiada)

#### Pliki Backendowe (Serwer Express + Silnik Buddy + Prompty)

| Ścieżka pliku | Za co odpowiada i co się w nim znajduje? |
| :--- | :--- |
| `/server/prompts/buddy.system.txt` | **Główny prompt bazowy Buddy'ego** (*Friend First, Language Companion Second*). Określa ton rozmowy, zasady Gentle Word Recovery i zakaz mentorskich pouczeń. |
| `/server/prompts/buddy.analyst.txt` | **Prompt analityka po sesji (Language Analyst)**. Określa strukturę JSON raportu końcowego (`summary`, `positive_observations`, `recurring_mistakes`, `polish_word_replacements`, `useful_expressions`). |
| `/server/buddy/buddy.prompt.ts` | **Generator dynamicznego promptu (`buildBuddyPrompt`)**. Łączy `buddy.system.txt` (lub własny prompt użytkownika) z wybraną osobowością z `teachers.ts`, zamienia zmienne `{{...}}` (w tym `{{SCENARIO_CONTEXT}}`) i dokleja blok `# ACTIVE USER CONFIGURATION`, `# ACTIVE SCENARIO / ROLEPLAY CONTEXT` oraz `# USER MEMORY`. |
| `/server/buddy/buddy.service.ts` | **Silnik rozmowy Groq LPU ↔ Gemini (`generateBuddyReply` / `streamBuddyReply`)**. Temperatura `0.55` (Groq) / `0.60` (Gemini), filtr higieny `sanitizeBuddyReplyText()`, limit historii i automatyczny failover. |
| `/server/buddy/buddy.word-recovery.ts` | **Słownik i silnik Gentle Word Recovery**. Zawiera słownik 230+ polskich słów (`COMMON_POLISH_TO_ENGLISH_DICTIONARY`), funkcję usuwania polskich znaków (`stripPolishDiacritics`), walidację zgodności z wypowiedzią oraz integrację z bazą **1 295 zwrotów** (`ALL_PHRASES`). |
| `/server/buddy/buddy.analyst.ts` | **Silnik raportu po sesji (`analyzeBuddyConversation`)**. Wysyła transkrypcję rozmowy do Gemini po kliknięciu „Raport” i łączy wynik AI z wykrytymi słowami PL→EN. |
| `/server/buddy/buddy.settings.ts` | **Walidacja ustawień na backendzie (`validateBuddySettings`)**. Sprawdza poprawność poziomów CEFR i trybów korekty przesyłanych z przeglądarki. |
| `/server/buddy/buddy.types.ts` | **Typy TypeScript backendu**. Definicje `BuddySettings`, `BuddyMemory`, `ActiveScenarioContext`, `BuddyChatRequest`, `BuddyChatResponse`, `BuddyAnalystReport`. |
| `/server.ts` | **Główny serwer Express**. Wystawia endpointy `/api/buddy/chat`, `/api/buddy/analyze`, `/api/buddy/hints` (podpowiedzi na żywo), `/api/buddy/translate-phrase` (zapis zwrotu z czatu do Phrasebooka), `/api/verify-key` oraz `/api/models`. |

#### Pliki Frontendowe (Konfiguracja osobowości, widoki, pamięć, punktacja)

| Ścieżka pliku | Za co odpowiada i co się w nim znajduje? |
| :--- | :--- |
| `/src/services/teachers.ts` | **Baza osobowości AI Buddy (`PERSONALITY_PROMPTS`)** – tutaj zdefiniowane są instrukcje dla stylów: `friendly`, `native`, `patient`, `business`, `travel`, `funny` oraz opisy trybów egzaminatora `EXAMINER_MODIFIERS`. |
| `/src/types/buddy.ts` | **Domyślne ustawienia i pamięć Buddy'ego** (`DEFAULT_BUDDY_SETTINGS`, `DEFAULT_BUDDY_MEMORY`, `ActiveScenarioContext`, `BuddyHintItem`, klucze `localStorage`). |
| `/src/services/buddyStorage.ts` | **Zapis i odczyt ustawień oraz pamięci w `localStorage`**. Zawiera logikę awansu słów (`new` → `developing` → `familiar`) w `recordWordRecoveriesInMemory` i `incrementWordMasteryInMemory` oraz zarządzanie zainteresowaniami (`addInterestToMemory`, `removeInterestFromMemory`). |
| `/src/services/buddyApi.ts` | **Klient HTTP dla Buddy'ego** (`sendMessageToBuddy` → `/api/buddy/chat`, `analyzeBuddySessionWithAI` → `/api/buddy/analyze`, `fetchBuddyHints` → `/api/buddy/hints`, `translateAndExtractPhrase` → `/api/buddy/translate-phrase`). |
| `/src/services/analysis.ts` | **Algorytm punktacji egzaminacyjnej i płynności**. Zawiera listę `FLUENCY_MARKERS_LIST` (np. *to be honest*, *actually*), wagi punktowe błędów (`EXAMINER_SCORING_CONFIG`) i ocenę tempa mówienia WPM (`evaluateWpmPace`). |
| `/src/components/AiAvatar.tsx` | **Komponent wizualny awatara**. Wyświetla animowaną głowę oraz napis `AI Buddy (Friendly)` (lub inną wybraną osobowość). |
| `/src/components/BuddySettings.tsx` | **Panel ustawień Buddy Settings** (wybór CEFR, Correction mode, przełączniki Gentle Word Recovery, Memory, Language analysis, edytor zainteresowań oraz Eksport/Import JSON). |
| `/src/views/AiBuddyView.tsx` | **Główny ekran rozmowy z AI Buddy**. Obsługuje nagrywanie 16 kHz WAV + VAD, tryb Hands-Free z Silence Timeout, kartę poprawki na żywo (Dual-Track), pasek *Active Scenario Challenge*, przycisk *💡 Podpowiedź*, klikalne słowa do powtórek oraz szufladę szybkiej konfiguracji. |
| `/src/views/CarDriverView.tsx` | **Tryb Samochodowy „Kierowca”**. Obsługuje *Trenera Interaktywnego* (akceptacja synonimów AI, poprawne powiedzenie **za 1. razem automatycznie oznacza zwrot jako „Już umiem” (`Mastered`)**, korekta do 3 prób ze zwolnieniem `0.80x`, raporty STT), **trwałe losowe mieszanie „Start Trasy” (`lastSessionIds` w `localStorage`)** bez powtórek z poprzedniej serii, pasywne *„Radio w trasie”*, wybór `A0` i `A1–C2`, OLED 0 nitów oraz Android Auto / Audi MIB3. |
| `/src/views/PhrasebookView.tsx` | **Widok My Phrasebook**. Zawiera fiszki **1 295 zwrotów** (`A1–C2` po rekalibracji CEFR — 194 korekty) oraz zawsze widoczną zakładkę **`A0 słowa (N · M dziś)`** (pojedyncze wyrazy + kolejka dat + import CSV), licznik `Osłuchano w Radiu: X×`, tryb *Shadowing WPM*, ćwiczenie wymowy oraz przycisk **„Już umiem”**. |
| `/src/views/SettingsView.tsx` | **Widok zakładki Ustawienia** (podzielony na **1. Podstawowe** i **2. Zaawansowane**). Łączy `BuddySettingsPanel`, weryfikację kluczy Groq/Gemini, aktualizacje OTA / GitHub 1-Klik (chronione hasłem admina), wybór głosu TTS z suwakiem `0.70–1.30x` oraz kartę *Osobowość & Prompt dla AI Buddy*. |
| `/src/utils/answerScore.ts` | **Wspólny silnik oceny odpowiedzi** dla wszystkich 7 modułów (całe słowa, kolejność, skurcze, liczby, „…”, 3 poziomy surowości i twardy fail na negacji). |
| `/src/utils/backgroundTimer.ts` | **Silnik timerów w tle**. Web Worker + Web Audio Heartbeat zapewniający ciągłe odliczanie po wygaszeniu i zablokowaniu ekranu telefonu. |
| `/src/data/phrasesA1.ts` – `pack2Personal.ts` (+ `phrases*Confidence.ts`) | **Baza 1 295 zwrotów aplikacji** (16 plików, w tym `+105` nowych zwrotów pewności siebie i pytań na A1/A2/B1 oraz **194 korekty CEFR**, 0 duplikatów, 0 pojedynczych słów w A1–C2). |

---

### B. Praktyczne instrukcje krok po kroku: Jak zmodyfikować kod pod siebie

#### 1. Chcę edytować styl `Friendly Buddy` (lub zmienić jego sposób komunikacji na stałe w kodzie)

Masz do wyboru dwa miejsca w zależności od tego, czy chcesz zmienić tylko osobowość `Friendly`, czy ogólne zachowanie wszystkich osobowości Buddy'ego:

- **Opcja 1: Zmiana samego stylu `Friendly` (oraz `Native`, `Patient`, `Business`, `Travel`, `Funny`)**
  Otwórz plik **`/src/services/teachers.ts`** i edytuj obiekt `PERSONALITY_PROMPTS` (linie 3–10):
  ```typescript
  // Plik: /src/services/teachers.ts
  export const PERSONALITY_PROMPTS: Record<AIPersonality, string> = {
    friendly:
      'You are Alex, my close English-speaking friend. Use casual everyday expressions, ask me curious follow-up questions about my day, use light humor, and keep replies to 2 short sentences.',
    native: '...',
    // ...
  };
  ```
  *Jak to działa?* Plik `/server/buddy/buddy.prompt.ts` automatycznie importuje `PERSONALITY_PROMPTS` z `/src/services/teachers.ts` i wstrzykuje opis wybranej osobowości do sekcji `PERSONALITY STYLE (FRIENDLY)` przy każdym zapytaniu do Gemini.

- **Opcja 2: Zmiana głównego charakteru Buddy'ego i przykładów Gentle Word Recovery**
  Otwórz plik tekstowy **`/server/prompts/buddy.system.txt`**. Możesz w nim dopisać własne zasady w sekcjach `## PERSONALITY`, `## CONVERSATION STYLE` lub dodać własne przykłady reakcji w `## GENTLE WORD RECOVERY`.

---

#### 2. Chcę dodać nowe zmienne dynamiczne (np. `{{USER_NAME}}` lub `{{DAILY_GOAL}}`) do promptu

Obecnie w pliku **`/server/buddy/buddy.prompt.ts`** (linie 41–46) obsługiwane są zmienne:
- `{{CEFR_LEVEL}}`
- `{{CORRECTION_MODE}}`
- `{{PERSONALITY}}`
- `{{PERSONALITY_PROMPT}}`
- `{{ENGLISH_VARIANT}}`

Aby dodać własną zmienną, np. **`{{USER_NAME}}`** lub **`{{TOPIC}}`**:

1. **Krok 1 (`/server/buddy/buddy.prompt.ts`)** – dodaj pole w argumencie `options` i wywołaj `.replaceAll()`:
   ```typescript
   // Plik: /server/buddy/buddy.prompt.ts
   export function buildBuddyPrompt(
     basePrompt: string,
     settings: BuddySettings,
     memory?: Partial<BuddyMemory> | unknown,
     options?: {
       personality?: string;
       userName?: string; // <-- NOWE POLE
       customPrompt?: string;
       useCustomPrompt?: boolean;
     }
   ): string {
     // ...
     const effectiveBasePrompt = rawBase
       .replaceAll("{{CEFR_LEVEL}}", settings.cefrLevel)
       .replaceAll("{{CORRECTION_MODE}}", settings.correctionMode.toUpperCase())
       .replaceAll("{{PERSONALITY}}", personalityKey.toUpperCase())
       .replaceAll("{{PERSONALITY_PROMPT}}", personalityDescription)
       .replaceAll("{{ENGLISH_VARIANT}}", settings.englishVariant || "American")
       .replaceAll("{{USER_NAME}}", options?.userName || "Friend"); // <-- NOWA ZMIENNA
   ```
2. **Krok 2 (`/server/buddy/buddy.types.ts` oraz `/server/buddy/buddy.service.ts`)** – przekaż `userName: request.userName` z `BuddyChatRequest` do `buildBuddyPrompt(...)`.
3. Od tej chwili zarówno w `/server/prompts/buddy.system.txt`, jak i w polu **Własny Prompt** w Ustawieniach możesz pisać np.:
   `Always address the user naturally by their name: {{USER_NAME}}.`

---

#### 3. Chcę dodać zupełnie nową osobowość (np. `AI Buddy (Interviewer)`)

1. **W `/src/types.ts` (linia 1)** – dopisz nową wartość do typu `AIPersonality`:
   ```typescript
   export type AIPersonality = 'friendly' | 'native' | 'patient' | 'business' | 'travel' | 'funny' | 'interviewer';
   ```
2. **W `/src/services/teachers.ts` (linia 3)** – dodaj prompt dla nowej osobowości w `PERSONALITY_PROMPTS`:
   ```typescript
   interviewer: 'You are a tech recruiter conducting a realistic job interview in English. Ask one behavioral or technical question at a time.'
   ```
3. **W `/src/views/AiBuddyView.tsx` oraz `/src/views/SettingsView.tsx`** – dopisz `{ id: 'interviewer', label: 'Interviewer', desc: 'Rozmowa kwalifikacyjna' }` do tablicy `personalities`.

---

#### 4. Chcę zmienić długość odpowiedzi Buddy'ego lub kreatywność modelu Gemini (`temperature`)

Otwórz plik **`/server/buddy/buddy.service.ts`** (linie 96–104):
```typescript
// Plik: /server/buddy/buddy.service.ts
config: {
  systemInstruction,
  temperature: 0.85,     // Zmniejsz np. do 0.6 dla bardziej przewidywalnych odpowiedzi lub zwiększ do 1.0 dla większej kreatywności
  maxOutputTokens: 500   // Zmniejsz np. do 200, jeśli chcesz bardzo krótkie, 1-2 zdaniowe wypowiedzi głosowe
}
```
W tym samym pliku w linii `78` (`const history = (request.history || []).slice(-20);`) możesz też zmienić liczbę ostatnich wiadomości pamiętanych w kontekście bieżącej rozmowy (np. z `20` na `40`).

---

#### 5. Chcę dopisać własne polskie słowa do Gentle Word Recovery

Otwórz plik **`/server/buddy/buddy.word-recovery.ts`** i dopisz nowe pozycje do obiektu `COMMON_POLISH_TO_ENGLISH_DICTIONARY`:
```typescript
// Plik: /server/buddy/buddy.word-recovery.ts
const COMMON_POLISH_TO_ENGLISH_DICTIONARY: Record<string, { en: string; example: string }> = {
  // Dodaj słowo z polskimi znakami — wersja bez polskich znaków utworzy się automatycznie!
  delegacja: {
    en: "business trip",
    example: "I am going on a three-day business trip to Berlin next week."
  },
  // ...
};
```

---

#### 6. Chcę zmienić punktację egzaminacyjną, progi zaliczenia lub listę Fluency Markers w Raporcie

Otwórz plik **`/src/services/analysis.ts`**:
- **`FLUENCY_MARKERS_LIST` (linie 4–27)** – lista angielskich zwrotów płynności (np. `"to be honest"`, `"as a matter of fact"`), których użycie w rozmowie zwiększa wynik w raporcie.
- **`EXAMINER_SCORING_CONFIG` (linie 59–103)** – dokładne progi zaliczenia (`passThreshold`: `60` dla Low, `70` dla Medium, `80` dla High), docelowe tempo WPM (`targetWpmRange`) oraz liczba punktów odejmowanych za każdy błąd gramatyczny, słownikowy, kolokacyjny lub stylistyczny (`penaltyPerMistake`).
