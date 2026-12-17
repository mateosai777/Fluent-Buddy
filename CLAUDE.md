# CLAUDE.md — Instrukcje Systemowe, Architektoniczne i Protokół Odtworzenia Aplikacji 1:1

> **Projekt:** Fluent Buddy – AI English Speaking Coach  
> **Wersja architektury:** `v3.27.1` (Build `4080` / `171226-1148`, Stan na: `2026-12-17`)  
> **Jedno źródło prawdy o wersji:** `/src/version.ts` (`APP_VERSION = '3.27.1'`, `APP_BUILD_NUMBER = 4080`)  
> **Repozytorium GitHub OTA:** `mateosai777/Fluent-Buddy` (gałąź `main`)  
> **Punkty przywracania (Automatyczne Backupy Wydań):** `/backups/releases/release_backup_v*_before_v*.tar.gz` oraz `/backups/fluent_buddy_backup_2026-12-02_01-38.tar.gz`  
> **Przeznaczenie pliku:** Ten plik jest główną instrukcją systemową dla **Claude AI**, **Google AI Studio Build** oraz każdego inżyniera/agenta AI do pełnego odtworzenia aplikacji 1:1 oraz kontynuacji prac po wyczyszczeniu kontekstu rozmowy. Przeczytaj go w całości przed edycją jakiegokolwiek pliku.

---

## 1. Protokół Szybkiego Wznowienia Pracy i Odtworzenia Aplikacji 1:1 (AI Recovery & Reconstruction Protocol)

Gdy zaczynasz nową sesję, odtwarzasz aplikację od zera lub przejmujesz projekt po zaniku historii rozmowy, wykonaj w kolejności:

1. **Przeczytaj ten plik (`/CLAUDE.md`)** — zawiera nienaruszalne reguły biznesowe i architektoniczne (sekcja 2), drzewo plików (sekcja 3), architekturę stanu i audio samochodowego Audi MIB3 / Android Auto (sekcja 4) oraz instrukcje wdrażania nowych funkcji i wydań OTA/APK (sekcja 5).
2. **Przeczytaj `/PROJECT_IDENTITY.md`** — zawiera pełną specyfikację techniczną wszystkich endpointów API, dokładny opis każdego pliku i funkcji, schematy `localStorage` / `sessionStorage`, opis 6 Filarów Szybkiego Przyswajania Mowy, specyfikację modułu **Kierowca (`CarDriverView.tsx` + `CarMediaBrowserService.java`)** oraz wzory algorytmów.
3. **Przeczytaj `/TODO.md`** — zawiera kompletną chronologiczną historię wszystkich **27 etapów** budowy aplikacji (`v1.0` → `v3.27.1`).
4. **Komendy Odtworzenia, Budowania i Weryfikacji Aplikacji:**
   - Instalacja zależności: `npm install`
   - Weryfikacja typów TypeScript: `npm run lint` (`tsc --noEmit`)
   - Budowanie produkcyjne Web + automatyczna synchronizacja wersji z `src/version.ts`: `npm run build`
   - Kompilacja natywnego pakietu Android APK (`public/FluentBuddy-Android.apk`) z usługą Android Auto i backupem wydania: `bash android-apk/build-apk.sh`
   - Uruchomienie serwera Full-Stack (Express + Vite middleware na porcie `3000`): `npm run dev` (`tsx server.ts`)
   - Przywrócenie poprzedniego wydania z kopii zapasowej (1 komendą): `tar -xzf backups/releases/release_backup_v3.25.2_before_v3.25.3_*.tar.gz`

---

## 2. Nienaruszalne Reguły Projektowe (CRITICAL INVARIANTS — NIE ŁAMAĆ!)

Podczas jakiejkolwiek modyfikacji kodu **NIGDY nie cofaj i nie zmieniaj** poniższych decyzji wypracowanych z użytkownikiem:

### A. Okno Rozmowy z AI Buddy (`src/views/AiBuddyView.tsx`)
1. **Brak sztucznego powitania na starcie zwykłej rozmowy:** Czat uruchamia się czysty (`messages = []`). O aktywnym stylu informuje wyłącznie nagłówek przy awatarze: np. **`AI Buddy (Friendly)`** (oraz odznaka **`⚡ Groq LPU Turbo`**, gdy aktywny jest klucz Groq). Wyjątkiem jest tylko start scenariusza/tematu/treningu błędów/egzaminu ustnego/Misji 3 Zwrotów z `autoStartGreeting: true`.
2. **Tylko przycisk „Nowa” (ikona kosza `Trash2`) do czyszczenia czatu:** W górnym pasku `AiBuddyView.tsx` obok przycisku **„Raport”** i **„Konfiguruj”** znajduje się wyłącznie przycisk **„Nowa”** (`onResetChat`). **Nie dodawaj** osobnego przycisku „Koniec rozmowy”.
3. **Zachowanie rozmowy przy zmianie zakładek:** Stan `chatMessages` mieszka w `src/App.tsx` i zapisuje się w `sessionStorage` pod kluczem `fluent_buddy_active_chat`.
4. **Czyste nagrywanie audio 16 kHz WAV + AI Transkrypcja (EN + PL):**
   - W czacie AI Buddy (`AiBuddyView.tsx`) zarówno przycisk mikrofonu, jak i tryb **Hands-Free** korzystają **wyłącznie** z `VoiceCaptureSession` (`src/services/voiceCapture.ts` — Web Audio API, 16 kHz mono WAV, kalibracja szumu tła, bufor pre-speech 380 ms, odcinanie ogona ciszy `>500 ms` przed kodowaniem WAV, adaptacyjny VAD z suwakiem `1,0s–6,0s` co `0,2s`) oraz serwerowego endpointu `POST /api/buddy/transcribe-bilingual`.
   - **NIE używaj** przeglądarkowego `SpeechRecognition` (`en-US`) w głównym czacie AI Buddy.
5. **Brak sztucznych metryk mowy dla wiadomości z klawiatury:** Wiadomości wpisane tekstowo na klawiaturze mają `wpm: undefined` i `speechConfidence: undefined`.
6. **Klikalne słowa, przycisk „Tłumacz”, Karta Poprawki na Żywo (Dual-Track) oraz Mikro-Drill „🎙️ Powtórz” (Say It Right):**
   - Każde słowo w wiadomościach `user` i `model` jest klikalne — zaznaczenie otwiera pasek z odsłuchem TTS i przyciskiem **„Dodaj do powtórek”**.
   - Na zielonej karcie **„Chodziło Ci o...”** przy każdym odzyskanym słowie PL→EN działa przycisk **„🎙️ Powtórz”**.
   - Równoległy endpoint `POST /api/buddy/realtime-correction` ocenia każdą wypowiedź użytkownika na żywo bez blokowania strumienia głosowego: zdania o tym samym sensie z innymi poprawnymi słowami/synonimami oznaczane są na zielono (*✓ Poprawnie i naturalnie*), a przy błędach karta podaje pełną poprawną wersję zdania i wyjaśnienie PL.

### B. Silnik Hybrydowy Groq LPU („Voice Turbo”) ↔ Google Gemini (`server/buddy/groq.service.ts` & `server/buddy/model-quota.ts`)
1. **Architektura Dual-Engine (`aiProvider: 'auto' | 'groq' | 'gemini'`):**
   - `server/buddy/groq.service.ts` obsługuje `whisper-large-v3-turbo` (STT w ~150 ms) oraz `llama-3.3-70b-versatile` / `llama-3.1-8b-instant` (czat SSE i detekcja słów PL→EN) z automatycznym dwukierunkowym failoverem do Google Gemini (`gemini-3.1-flash-lite` / `gemini-3.8-flash`).
2. **Zakaz używania wycofanych modeli Gemini:** Modele `gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*` oraz `gemini-3.5-transcribe` są wycofane i automatycznie mapowane przez `normalizeGeminiModel()` w `server/buddy/model-quota.ts`.

### C. Moje Zwroty (`src/views/PhrasebookView.tsx`), Tryb „Shadowing” i Baza 890 Zwrotów (`src/data/*`)
1. **Stała kolejność kart na liście (ZERO re-sortowania po zaliczeniu!):** Kliknięcie **„Już umiem” (`Mastered`)** lub zaliczenie ćwiczenia wymowy / shadowingu na zielono pozostawia fiszkę w tym samym miejscu na liście i podświetla ją na zielono (bez przekreślenia).
2. **Rekalibracja CEFR (`A1`–`C2`):** Baza 890 zwrotów używa precyzyjnej klasyfikacji `matchesCefrBand(phrase, band)` (`A1`, `A2`, `B1`, `B2`, `C1_C2`) z `src/data/index.ts`.

### D. Środowisko Wykonawcze (Runtime & Security Constraints)
1. **Port 3000 i iFrame:** Serwer Express (`server.ts`) działa na porcie `3000`. Nigdy nie używaj `window.alert()`, `window.confirm()`, `window.prompt()` ani `window.open()`.
2. **Bezpieczeństwo kluczy API (Gemini & Groq):** Nigdy nie zapisuj `apiKey` ani `groqApiKey` w eksportowanym pliku kopii zapasowej JSON (`handleExportBackup`).
3. **Głośność Mediów (`STREAM_MUSIC`):** Przyciski głośności telefonu w natywnym APK zawsze sterują `AudioManager.STREAM_MUSIC` (`MODE_NORMAL`), a nie głośnością rozmowy telefonicznej.

### E. 6 Filarów Szybkiego Przyswajania Mowy (Z niezależnymi przełącznikami ON/OFF w Ustawieniach)
1. **Filar 1 (`enablePillar1AudioCoach`):** Tryb **„🎧 Słuchawki w Kieszeni”** (`src/components/HandsFreeAudioCoachModal.tsx`) — z atomową synchronizacją zwrotu na karcie z głosem lektora (`runIdRef` + `activeCardEntry`) i naturalnymi polskimi pochwałami (`„Świetnie!”`, `„Doskonale!”`, `„Znakomicie!”`).
2. **Filar 2 (`enablePillar2PatternDrill`):** Metoda **„🧩 Klocków Lego — 3 Warianty”** (`src/components/PhraseLowFrictionDrawer.tsx`) — uwzględniająca ustawiony poziom rygoru egzaminatora (`low` / `medium` / `high`).
3. **Filar 3 (`enablePillar3IntraSessionRecall`):** Algorytm **„🔄 Pętla 5-25-120”** (z limitem maksymalnie 3 powtórek tego samego zwrotu w sesji Fast-Talk).
4. **Filar 4 (`enablePillar4PreChatPriming`):** **„🔥 Misja 3 Zwrotów w Czacie z AI Buddy”** (`mode: 'srs_priming'`).
5. **Filar 5 (`enablePillar5Espresso90s`):** **„⚡ Espresso 90 sekund”** na Dashboardzie.
6. **Filar 6 (`enablePillar6MemoryHooks`):** **„🧠 Kotwica Pamięciowa AI, Rytm Oddechowy & Pułapka Polaka”** (`POST /api/buddy/phrase-memory-hook`).

### F. Tryb Samochodowy „Kierowca”, Integracja z Android Auto i Audi A4 B9.5 (2023 MIB3), Tryb „Radio w trasie” & Wyciszanie Radia FM/DAB (`src/views/CarDriverView.tsx` & `CarMediaBrowserService.java`)
1. **Dwa Tryby Pracy w Trasie (przełączane przed jazdą, na ekranie HUD lub z ekranu 10.1" Audi MMI, opisane pod przyciskiem `Info o trybach`):**
   - **Trener Interaktywny (Mikrofon):** Lektor PL czyta zwrot → kierowca odpowiada na głos po angielsku:
     - **Akceptacja synonimów (`POST /api/buddy/car-synonym-check`):** gdy lokalne dopasowanie słów wypadnie poniżej progu, szybka ocena semantyczna sprawdza, czy zdanie oddaje dokładnie ten sam sens innymi poprawnymi słowami (np. *„I'll get back to you”* dla *„I'll call you back later”*). Jeśli tak — kierowca dostaje zaliczenie bez 3 karnych powtórek i słyszy wariant z fiszki raz jako ciekawostkę.
     - **Korekta do 3 prób ze zwolnieniem `0.80x` + Głosowa Kotwica Pamięciowa / Polska Pułapka:** przy 2. nieudanej próbie (`attempt === 2`), tuż przed wolniejszym wzorcem `0.80x`, lektor PL wypowiada jedno krótkie (`4–6 s`) zdanie przypominające skojarzenie lub polską pułapkę L1 (`buildSpokenCarMemoryCuePl`), wykorzystując rozbudowane reguły w `lowFrictionEngine.ts` + cache AI (`fluent_buddy_car_memory_hooks_v1`).
     - **Automatyczne Raporty Tras w „Raporty i Postępy” (`carDriveBreakdown`):** każda zakończona lub przerwana trasa Trenera Interaktywnego zapisuje sesję (`handleSaveDriveSessionReport`) z dokładną transkrypcją STT wykrytą w 1. i kolejnych próbach, wynikami `%`, WPM, błędami, synonimami oraz użytymi Kotwicami Pamięciowymi, z podglądem na ekranie końcowym, przyciskiem **`„OTWÓRZ W RAPORTACH”`** i filtrami wyników w `ReportView.tsx`.
     - **Rozdzielenie Pamięci Trybów i Losowanie Bez Powtórek (`buildDriveQueue`):** Trener Interaktywny (`fluent_buddy_car_interactive_seen_ids_v1`) i Radio w trasie (`fluent_buddy_car_radio_seen_ids_v1`) zapisują osobne listy zaliczonych zwrotów dopiero po ukończeniu próby, a pełne tasowanie **Fisher–Yates** wszystkich warstw kolejki eliminuje powtarzanie zdań między kolejnymi seriami dopóki w puli są nieprzerobione zwroty.
     - Obsługa komend głosowych (`„Dalej”`, `„Powtórz”`, `„Podpowiedź”`, `„Pauza”`), kompensacja opóźnienia Bluetooth HFP (`+450 ms`) i filtr hałasu kabiny (`22%`).
   - **Tryb „Radio w trasie” (Pasywny — bez mikrofonu) ze Studiem Personalizacji (`fluent_buddy_car_radio_personalization_v1`):**
     - **Rozdzielenie SRS (CRITICAL INVARIANT):** Bierne słuchanie w trybie *Radio w trasie* zapisuje **wyłącznie** licznik ekspozycji (`passiveExposureCount` i `lastPassiveExposureAt` poprzez `handlePassivePhraseExposure`, widoczne na fiszkach w *Moich Zwrotach* jako `Osłuchano w Radiu: X×`). **NIGDY** nie przesuwa kalendarza SRS (`srsIntervalDays`, `nextReviewAt`, `lastReviewedAt`) ani nie oznacza zwrotu jako `Mastered` (*„Już umiem”*). Prawdziwy awans SRS wymaga powiedzenia zwrotu na głos w *Trenerze Interaktywnym* (lub przez przycisk 1-Klik **`„ZALICZ TERAZ GŁOSEM W TRENERZE”`** na ekranie podsumowania po jeździe).
     - Lektor PL czyta zwrot (z opcją całkowitego wyłączenia zwrotów prowadzących „Tylko sam zwrot PL” lub wyboru spośród 7 szablonów + własnego zwrotu, co zwrot lub co 3. zwrot).
     - Odliczana jest pauza na przetłumaczenie w myślach (`2 s`, `3 s`, `4 s`, `5 s`, `7 s` lub `Auto 3–6 s` wg długości zwrotu) — wyłącznie pojedyncza kontrolka w pozycji **2.** (bez duplikowania na dole ekranu), a pod nią **3. Długość trasy** i **4. Dodatkowe zwroty prowadzące**.
     - Lektor EN odtwarza poprawną odpowiedź **`1x`, `2x` lub `3x`** (z wyborem prędkości przy `1x` i opcją zwolnienia 2. powtórzenia do `0.85x`) i po zadanym odstępie (`0.5 s / 1.0 s / 2.0 s`) przechodzi do kolejnego zwrotu.
2. **Atomowa Synchronizacja Głos-Ekran i Praca z Wygaszonym/Zablokowanym Ekranem (`backgroundTimer.ts`):**
   - Pętla `runCarDriveLoop` używa monotonicznego identyfikatora `myRunId = ++runIdRef.current`, atomowego stanu `activeHudEntry` oraz timerów **`backgroundSafeTimeout` / `backgroundSafeSleep`** z wątku **Web Worker** + oscylatora Web Audio (`startBackgroundAudioHeartbeat`) i wygaszenia **AMOLED Black (0 nitów)** utrzymującego `WakeLock`, aby aplikacja nie przestawała działać po zablokowaniu ekranu telefonu. W `MainActivity.java` przed każdym `AndroidTTS.speak` zatrzymywany jest `SpeechRecognizer`, a `UtteranceProgressListener.onStop` natychmiast zwalnia obietnicę JS.
3. **Automatyczne Wyciszanie Radia Samochodowego FM/DAB w Audi A4 B9.5 (2023 MIB3):**
   - **KRYTYCZNE:** W `MainActivity.java` oraz `CarMediaBrowserService.java` atrybuty audio dla TTS i `MediaSession` muszą mieć **`AudioAttributes.USAGE_MEDIA` + `AudioAttributes.CONTENT_TYPE_MUSIC`** (NIGDY `CONTENT_TYPE_SPEECH`, ponieważ Android Auto i Audi MIB3 traktują `CONTENT_TYPE_SPEECH` jako komunikat nawigacji i miksują go *nad* grającym radiem FM/DAB!).
   - Metoda `CarMediaBrowserService.engageExclusiveCarRadioMute(context, true)` (uruchamiana jako pełny `Foreground Service` z `FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK`) żąda stałego `AudioManager.AUDIOFOCUS_GAIN` i utrzymuje w tle ciągły strumień stereo 44.1 kHz PCM `AudioTrack` z niesłyszalnym ditherem `±1 LSB` (`-90 dBFS`) na kanale `USAGE_MEDIA` + `CONTENT_TYPE_MUSIC` (oraz `±2 LSB` w Web WAV `createSilentKeepAliveWavDataUri`), dzięki czemu Audi MIB3 natychmiast wycisza radio FM/DAB i nie przywraca go podczas przerw na myślenie ani po zablokowaniu ekranu.
4. **Widoczność w Android Auto („Dostosuj menu aplikacji”) i Obsługa Kierownicy Audi A4 B9.5:**
   - Usługa `CarMediaBrowserService` w `AndroidManifest.xml` posiada `android:exported="true"`, `android:foregroundServiceType="mediaPlayback"`, `android:icon="@mipmap/ic_launcher"`, filtr `android.media.browse.MediaBrowserService` oraz `android.media.action.MEDIA_PLAY_FROM_SEARCH`, a w `<application>` zadeklarowane są `com.google.android.gms.car.application` (`@xml/automotive_app_desc`) oraz `com.google.android.gms.car.notification.SmallIcon`.
   - `onLoadChildren(ROOT_ID)` musi zwracać kategorie główne z flagą **`MediaBrowser.MediaItem.FLAG_BROWSABLE`** (`"tab_training"` i `"tab_controls"`), a ich dzieci zwracają pozycje **`FLAG_PLAYABLE`** (wymóg szablonu Media w Android Auto).
   - Aby aplikacja zainstalowana z pliku `.APK` spoza Google Play była widoczna w **„Dostosuj menu aplikacji”** Android Auto na Androidzie 13/14, użytkownik musi: 1) zainstalować nowy pakiet `FluentBuddy-Android.apk`, 2) w **Ustawieniach programisty Android Auto** ustawić **„Tryb aplikacji” ➔ „Deweloper”** oraz zaznaczyć **„Nieznane źródła” ✓**.
5. **Konfigurator Dolnego Paska Nawigacji i Menu Główne (`DashboardView.tsx`):**
   - Kafelek w menu głównym ma czysty tytuł **„Tryb samochodowy”** (bez zbędnej etykiety „Nowość 100% hands-free”). Widocznością zakładki **„Kierowca”** (`driver`) oraz pozostałych zakładek dolnego paska steruje się bezpośrednio z listy kafelków w sekcji **„Dolny Pasek Nawigacji”** w Ustawieniach.

---

## 3. Pełne Drzewo Plików Projektu (`v3.27.1`, Build `4080`)

```text
/
├── CLAUDE.md                                  # [AI CONTEXT] Główna instrukcja systemowa i protokół odtworzenia aplikacji 1:1
├── PROJECT_IDENTITY.md                        # [SPECIFICATION] Pełna dokumentacja techniczna, API, Android Auto, algorytmy i mapa funkcji
├── README.md                                  # [DOCS] Przewodnik użytkownika, konfiguracja ustawień i promptów
├── TODO.md                                    # [CHANGELOG] Chronologiczna historia 27 etapów budowy (v1.0 -> v3.27.1)
├── INSTALACJA_ANDROID_S22.md                  # [DOCS] Skrócona instrukcja instalacji APK i aktywacji w Android Auto
├── install.md                                 # [DOCS] Instrukcja instalacji PWA i Android APK
├── scripts/
│   └── sync-version-and-manifest.mjs          # Automatyczna synchronizacja wersji z src/version.ts do wszystkich manifestów i plików Java/XML
├── android-apk/                               # Natywny pakiet Android APK (Audi A4 B9.5 Android Auto + Samsung S22)
│   ├── AndroidManifest.xml                    # Manifest Android z CarMediaBrowserService, SmallIcon i uprawnieniami audio/mediaPlayback
│   ├── build-apk.sh                           # Skrypt budujący backup wydania, paczkę Vite, manifesty SHA-256 i podpisany APK (v2+v3)
│   ├── res/xml/automotive_app_desc.xml        # Deklaracja <automotiveApp><uses name="media"/></automotiveApp>
│   └── src/app/fluentbuddy/s22/
│       ├── MainActivity.java                  # Główna aktywność WebView, mostki JS (AndroidTTS, AndroidSTT, AndroidNativeApp, AndroidCarMedia), silnik OTA, resumeTimers
│       └── CarMediaBrowserService.java        # Usługa Android Auto MediaBrowserService + Foreground Service + wyciszanie radia FM/DAB w Audi MMI
├── server.ts                                  # Główny serwer Express (port 3000, endpointy AI Buddy, car-synonym-check, realtime-correction, OTA Update, GitHub Push, APK)
├── server/
│   ├── otaUpdate.service.ts                   # Zarządzanie manifestem OTA, automatycznymi backupami wydań w /backups/releases i wysyłką na GitHub (mutex + PAT check)
│   ├── prompts/
│   │   ├── buddy.system.txt                   # Bazowy prompt konwersacyjny Buddy'ego
│   │   └── buddy.analyst.txt                  # Bazowy prompt analityka po sesji
│   └── buddy/
│       ├── model-quota.ts                     # Rejestr modeli Gemini, migracja wycofanych modeli, cooldowny 429/404
│       ├── groq.service.ts                    # Integracja Groq LPU (whisper-large-v3-turbo STT, Llama 3.3 70B / 3.1 8B)
│       ├── buddy.types.ts                     # Typy backendowe
│       ├── buddy.settings.ts                  # Walidacja ustawień BuddySettings
│       ├── buddy.prompt.ts                    # Dwuwarstwowy generator promptu systemowego + formatCompactMemory()
│       ├── buddy.word-recovery.ts             # Słownik 230+ polskich słów + indeks 890 zwrotów + detektor AI
│       ├── buddy.service.ts                   # Hybrydowy silnik rozmowy na żywo (Groq LPU <-> Gemini SSE streaming) + analyzeRealtimeCorrection
│       └── buddy.analyst.ts                   # Asynchroniczny analityk transkrypcji po zakończeniu rozmowy
└── src/
    ├── version.ts                             # JEDNO ŹRÓDŁO PRAWDY O WERSJI (APP_VERSION, APP_BUILD_NUMBER, APP_BUILD_LABEL)
    ├── main.tsx                               # Inicjalizacja drzewa React DOM i mostka initAndroidNativeBridge()
    ├── index.css                              # Globalne style Tailwind CSS 4 + zmienne wyglądu CSS
    ├── types.ts                               # Główne interfejsy TS (UserPreferences, AppearanceConfig, CarDrivePhraseReportItem, PhraseItem z passiveExposureCount)
    ├── App.tsx                                # Główny kontener stanu, synchronizacja ustawień/pamięci/SRS/pasywnej ekspozycji/raportów tras, nawigacja, Backup JSON v3
    ├── utils/
    │   ├── androidBridge.ts                   # Mostek WebView <-> AndroidTTS, AndroidSTT, AndroidNativeApp, AndroidCarMedia
    │   ├── backgroundTimer.ts                 # Silnik timerów Web Worker + Web Audio Heartbeat odporny na zablokowanie ekranu
    │   ├── storage.ts                         # Domyślne dane, 40 scenariuszy, algorytm SRS
    │   ├── appearance.ts                      # Silnik wyglądu CSS, konfiguracja dolnego paska nawigacji i 6 Filarów
    │   └── lowFrictionEngine.ts               # Silnik 6 Filarów + Polska Pułapka L1 i buildSpokenCarMemoryCuePl()
    ├── data/                                  # Wbudowana baza 890 zwrotów angielskich z rekalibracją CEFR (A1–C2)
    ├── services/
    │   ├── voiceCapture.ts                    # Web Audio API VoiceCaptureSession (16 kHz mono WAV, kalibracja szumu, VAD)
    │   ├── buddyApi.ts                        # Klient HTTP/SSE dla /api/buddy/* (w tym checkCarPhraseSynonymWithAI & realtime-correction)
    │   ├── buddyStorage.ts                    # Odczyt/zapis fluent-buddy-settings-v1 oraz fluent-buddy-memory-v1
    │   ├── aiService.ts                       # Syntezator TTS (EN + PL), anulowanie stopSpeaking, dźwięki feedbacku Web Audio
    │   ├── voiceCatalog.ts                    # Katalog profili głosowych EN i PL
    │   ├── teachers.ts                        # Definicje 6 osobowości i modyfikatorów egzaminatora
    │   └── analysis.ts                        # Punktacja egzaminacyjna, WPM, IELTS Band 4.0-9.0 i Radar Słownictwa CEFR
    ├── components/
    │   ├── AppUpdateCard.tsx                  # Karta Aktualizacji OTA 1-Klik (GitHub mateosai777/Fluent-Buddy), Lista Zmian (Release Notes) i kopie zapasowe
    │   ├── AndroidS22InstallCard.tsx          # Karta pobierania pakietu FluentBuddy-Android.apk
    │   ├── AppearanceSettingsCard.tsx         # Studio Wyglądu, konfigurator Dolnego Paska Nawigacji i 6 Filarów
    │   ├── HandsFreeAudioCoachModal.tsx       # Filar 1: Tryb „🎧 Słuchawki w Kieszeni”
    │   ├── PhraseLowFrictionDrawer.tsx        # Filar 2 & 6: „🧩 3 Warianty (Klocki Lego)” i „🧠 Kotwica & Pułapka Polaka”
    │   ├── FastTalkChallenge.tsx              # Trening refleksu Fast-Talk (limit 3 powtórek, „Pokaż pierwsze słowo”, pula A1–C2)
    │   └── ...                                # Header, BottomNav, BuddySettings, StrictnessThresholdsEditor, ReportView (z rozbiciem tras STT), TranscriptView
    └── views/
        ├── CarDriverView.tsx                  # Tryb Samochodowy (HUD, OLED 0 nitów, Trener 3x/0.80x + synonimy AI + Kotwice PL + raporty STT do Raportów i Postępów, Radio w trasie z pasywnym osłuchaniem, osobne tasowanie Fisher–Yates, Android Auto Audi A4 B9.5 MIB3)
        ├── DashboardView.tsx                  # Ekran główny (kafelek „Tryb samochodowy”, Espresso 90s, Słuchawki w kieszeni, Misja 3 Zwrotów)
        ├── AiBuddyView.tsx                    # Rozmowa z AI Buddy (Groq/Gemini SSE, Dual-Track poprawki na żywo, Hands-Free WAV+VAD)
        ├── DailyPracticeView.tsx              # 5-krokowy trening dzienny
        ├── PhrasebookView.tsx                 # Moje Zwroty (890 zwrotów, SRS, Shadowing WPM, licznik „Osłuchano w Radiu: X×”)
        ├── ScenariosView.tsx                  # Symulator Egzaminu Ustnego na Czas + 40 scenariuszy
        ├── CustomTopicsView.tsx               # Generator własnych tematów AI
        ├── AnalyticsView.tsx                  # Historia raportów sesji i wykresy trendów SVG
        └── SettingsView.tsx                   # Pełny ekran ustawień (1. Podstawowe / 2. Zaawansowane)
```

---

## 4. Protokół Wydania Nowej Wersji, Budowania APK i Aktualizacji Mobilnej OTA

Przy każdym wydaniu nowej wersji aplikacji obowiązuje uproszczona procedura oparta na pojedynczym źródle prawdy:

1. **Edytuj `/src/version.ts`:**
   - Zaktualizuj `APP_VERSION = 'X.Y.Z'`, zwiększ `APP_BUILD_NUMBER` (np. o `+10`) i ustaw `APP_BUILD_LABEL = 'DDMMYY-HHMM'`.
2. **Dopisz wpis do `RELEASE_HISTORY` w `/src/components/AppUpdateCard.tsx` oraz do `/TODO.md`.**
3. **Uruchom kompilację APK i synchronizację manifestów:**
   ```bash
   bash android-apk/build-apk.sh
   ```
   Skrypt automatycznie:
   - Tworzy kopię zapasową poprzedniego wydania w `/backups/releases/release_backup_v<POPRZEDNIA>_before_v<NOWA>_<DATA>.tar.gz`,
   - Wywołuje `scripts/sync-version-and-manifest.mjs`, który propaguje wersję z `src/version.ts` do `AndroidManifest.xml`, `MainActivity.java`, `twa-manifest.json`, `public/ota-manifest.json` i `dist/ota-manifest.json`,
   - Buduje produkcyjny bundle Vite i kompiluje oraz podpisuje (`v2+v3`) plik `public/FluentBuddy-Android.apk` (oraz `dist/FluentBuddy-Android.apk`).
4. **Zweryfikuj kompilację i linter:**
   - Uruchom `compile_applet` oraz `lint_applet` (`tsc --noEmit`).


