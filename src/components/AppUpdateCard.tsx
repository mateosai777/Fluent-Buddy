import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  GitBranch,
  UploadCloud,
  DownloadCloud,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  FileCode,
  Lock,
  Unlock
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { isStandaloneAndroidApk } from '../utils/androidBridge';
import { APP_VERSION, APP_BUILD_NUMBER, APP_BUILD_LABEL } from '../version';

const DEFAULT_OTA_SERVER_URL =
  'https://ais-dev-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app';
const SHARED_OTA_SERVER_URL =
  'https://ais-pre-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app';

export const BUNDLED_APP_VERSION = APP_VERSION;
export const BUNDLED_APP_BUILD_NUMBER = APP_BUILD_NUMBER;
export const BUNDLED_APP_BUILD_LABEL = APP_BUILD_LABEL;

const RELEASE_HISTORY = [
  {
    version: '3.31.2',
    date: '28.12.2026',
    build: '4302 (281226-0039)',
    title: 'Poprawka układu „Moje Zwroty” na pełnym ekranie (Desktop / Tablet)',
    changes: [
      'Naprawiono ściskanie nagłówka i opisu w src/views/PhrasebookView.tsx przez 6 przycisków akcji z shrink-0 — nagłówek z poziomem, progami rygoru i opisem zajmuje teraz pełną szerokość u góry, a pasek przycisków układa się równo pod spodem.',
      'Wyrównano pasek postępu („Poznane słowa”, „Poznane zwroty” i „Porcja na dziś”) oraz wiersz filtrów statusu/zakresu poziomu, aby nie łamały się na dwie linie na desktopie (lg:flex-row + whitespace-nowrap), a także usunięto zdublowane ikony emoji w przyciskach „Audio Coach” i „Misja 3 Zwrotów”.'
    ]
  },
  {
    version: '3.31.1',
    date: '28.12.2026',
    build: '4301 (281226-0034)',
    title: 'Usunięcie zakładki „Tematy AI” oraz priorytet lokalnego uwierzytelniania OTA',
    changes: [
      'Usunięto zbędną zakładkę „Tematy AI” (src/views/CustomTopicsView.tsx), jej pozycje z dolnego paska nawigacji, konfiguratorów menu, ekranu głównego (szybki dostęp wyrównany do 4 kolumn) oraz nieużywany endpoint POST /api/topics/generate.',
      'Zaktualizowano konfigurację zakładek dolnego paska (8 dostępnych zakładek), automatycznie czyszcząc zapisany wcześniej identyfikator zakładki w localStorage bez naruszania skórki „custom” motywów kolorystycznych.',
      'W server/otaAuth.ts nadano priorytet lokalnemu plikowi z zasolonym hashem scrypt (.ota-admin-auth.json, uprawnienia 0600, wykluczonemu z repozytorium w .gitignore) przed zmienną środowiskową OTA_ADMIN_PASSCODE.'
    ]
  },
  {
    version: '3.31.0',
    date: '27.12.2026',
    build: '4300 (271226-2320)',
    title: 'Audyt CEFR, +105 nowych zwrotów pewności siebie (A1–B1), losowe mieszanie „Start Trasy” i auto-oznaczanie „Już umiem” za 1. razem',
    changes: [
      'Przeprowadzono pełny audyt wszystkich 1 190 zwrotów pod kątem naturalności i zgodności z CEFR (A1/A2/B1/B2): poprawiono nienaturalne wyrażenie a2_p2_34 („Let\'s keep in mind the time.” → „Let\'s keep an eye on the time.”) oraz dodano 43 nowe korekty poziomów w CEFR_RECALIBRATED_LEVEL_OVERRIDES (łącznie 194 zweryfikowane korekty, 0 martwych ID).',
      'Dodano 3 nowe pakiety zwrotów poprawiających pewność siebie i najpopularniejszych pytań (po +35 na A1, A2 i B1 = +105 nowych unikalnych zwrotów): src/data/phrasesA1Confidence.ts, src/data/phrasesA2Confidence.ts i src/data/phrasesB1Confidence.ts. Łączna wbudowana baza wynosi teraz 1 295 zwrotów (A1: 357, A2: 339, B1: 341, B2: 220, C1: 33, C2: 5) — 0 duplikatów, 0 pojedynczych słów w A1–C2, 0 pustych pól.',
      'Naprawiono „Start Trasy” w Trybie samochodowym (src/views/CarDriverView.tsx + src/App.tsx): zapisano historię ostatniej trasy (lastSessionIds) w localStorage, aby kolejne kliknięcie „Start Trasy” nawet po odświeżeniu lub zmianie zakładki zawsze losowało inne, przetasowane zwroty; naprawiono brakującą zależność selectedLevelBand w buildDriveQueue.',
      'Wypowiedzenie zwrotu poprawnie za pierwszym razem w Trybie samochodowym teraz rzeczywiście i atomowo oznacza go jako „Już umiem” (status: Mastered) bez podwójnego przeskoku interwału SRS (handlePracticePhraseSuccess z opcją markMastered).'
    ]
  },
  {
    version: '3.30.3',
    date: '23.12.2026',
    build: '4203 (231226-1520)',
    title: 'Poprawka lektora dwujęzycznego (EN/PL) i czystości odpowiedzi AI Buddy',
    changes: [
      'Naprawiono wykrywanie języka TTS w src/services/aiService.ts (isPolishSegment): pojedyncze zabłąkane polskie słowo lub znak diakrytyczny wewnątrz angielskiego zdania nie przełącza już całego zdania na polski głos (eliminuje błąd odczytu angielskiego „me” jako „Mistrzostwom Europy”).',
      'Zatrzymano automatyczne kierowanie rozmów Auto Hybrid do małego modelu 8B (llama-3.1-8b-instant) w server/buddy/model-benchmark.ts — bazą jakości Groq dla czatu pozostaje llama-3.3-70b-versatile.',
      'Obniżono temperaturę generowania odpowiedzi (Groq 0.55, Gemini 0.60), wzmocniono regułę czystego języka i braku powtórzeń w buddy.prompt.ts i buddy.system.txt, dodano higienę powtórzonych słów (sanitizeBuddyReplyText, np. „movie-watching, watching”) oraz testy regresyjne w scripts/verify-ai-guards.ts.'
    ]
  },
  {
    version: '3.30.2',
    date: '23.12.2026',
    build: '4202 (231226-1505)',
    title: 'Pełny audyt anty-halucynacyjny wszystkich promptów AI i testy regresyjne',
    changes: [
      'Usunięto wszystkie pozostałe przykłady typu „sklep / zmęczony / paragon / lodówkę / odkurzacz” z buddy.word-recovery.ts, buddy.system.txt oraz domyślnego promptu Whisper (groq.service.ts).',
      'Dodano weryfikację zgodności z wypowiedzią użytkownika w detektorze słów PL→EN (buddy.word-recovery.ts) oraz w analityku po sesji (buddy.analyst.ts), aby halucynacje nigdy nie trafiały do raportów ani pamięci.',
      'Dodano automatyczny filtr języka polskiego w Poprawce na żywo (czyści angielskie wtręty w „Rozumiem to tak” i wskazówce oraz ponawia próbę na drugim dostawcy AI, jeśli wyjaśnienia wyszły po angielsku), podniesiono limit czasu analizatora do 9,5 s (brak cichych nulli przy zimnym starcie) i dodano skrypt testów regresyjnych scripts/verify-ai-guards.ts.',
      'Usunięto ostatnie wywołanie wycofanego modelu gemini-2.5-flash w trybie samodzielnego APK (src/services/standaloneAiFallback.ts) i zastąpiono je łańcuchem gemini-3.5-flash-lite → gemini-3.1-flash-lite oraz dodano fallback do Gemini, gdy Groq zwróci nieuzasadnione słowo PL→EN.'
    ]
  },
  {
    version: '3.30.1',
    date: '23.12.2026',
    build: '4201 (231226-1455)',
    title: 'Poprawka na żywo: blokada halucynacji przykładów (np. „sklep”) i polskie wyjaśnienia',
    changes: [
      'Usunięto z promptu Poprawki na żywo (server/buddy/buddy.realtime-correction.ts) dosłowne zdania przykładowe (m.in. „I went to sklep yesterday”), które model potrafił skopiować zamiast oceniać faktyczną wypowiedź użytkownika.',
      'Dodano twardą walidację zgodności z wypowiedzią (grounding): każda poprawka i pełna propozycja zdania muszą odnosić się do faktycznych słów użytkownika; w razie halucynacji następuje automatyczna ponowna próba na drugim dostawcy AI lub ukrycie błędnej karty.',
      'Wzmocniono wymóg wyjaśnień i pola „Rozumiem to tak” wyłącznie po polsku oraz usunięto podwójny znak „+ + Do powtórek” na przycisku w AI Buddy.'
    ]
  },
  {
    version: '3.30.0',
    date: '23.12.2026',
    build: '4200 (231226-1405)',
    title: 'Audyt P0 + P1: wspólny silnik oceny odpowiedzi, twardy fail na negacji, poprawki SRS, pamięci AI, Android Auto, mikrofon w tle i zabezpieczenie OTA',
    changes: [
      'Wspólny silnik oceny odpowiedzi (src/utils/answerScore.ts) używany w 7 miejscach (Fiszki, Trening dzienny, Fast-Talk, Słuchawki w kieszeni, Drawer Klocki Lego, Tryb samochodowy, czat AI Buddy → SRS): całe słowa, kolejność wyrazów, normalizacja skurczów i liczb, obsługa „…”, wybór surowości (Łagodny / Zrównoważony / Rygorystyczny) i niezależna opcja odrzucania przy zgubionym przeczeniu.',
      'Naprawiono SRS: postęp maksymalnie 1× dziennie tylko dla należnych zwrotów (canAdvanceSrsToday), usunięto podwójne zaliczenie na 1. próbie w aucie, dodano ścieżkę porażki (computeLapseSrsState + lapseCount) i powrót należnych zwrotów „Mastered” do puli powtórek.',
      'Kolejka A0 z datami powtórek (nextReviewAt + dzienny limit a0DailyLimit w Ustawieniach) oraz automatyczna synchronizacja wypowiedzi z czatu AI Buddy z bazą SRS.',
      'Pamięć AI Buddy zapisuje i przekazuje do promptu najnowsze słowa, wyrażenia i sesje oraz sekcję recurringMistakes. W raportach dodano bramkę hadSpeech (wpisy z klawiatury nie zawyżają WPM ani oceny wymowy/płynności).',
      'Tryb samochodowy i Android Auto (v3.30.0 APK): ocena i zatrzaskiwanie zaliczenia wyłącznie na końcowym wyniku STT (isFinal), niezawodny restart mikrofonu po pauzie, 3 przyciski akcji na ekranie auta (Powtórz, Następny, Trudne) oraz FOREGROUND_SERVICE_MICROPHONE (API 34+ z fallbackiem).',
      'Zabezpieczono panel aktualizacji OTA/GitHub: wymagane hasło administratora (token sesji wyłącznie w pamięci przeglądarki), ograniczony CORS, blokada ścieżek poza katalogiem dist/backups oraz akceptacja wyłącznie adresów HTTPS github.com.'
    ]
  },
  {
    version: '3.29.2',
    date: '21.12.2026',
    build: '4102 (211226-1222)',
    title: 'Fast-Talk: bezpieczne dokańczanie rozpoznawania mowy i brak przenoszenia słów do kolejnego zwrotu',
    changes: [
      'Dodano automatyczne okno dokańczania rozpoznawania mowy (do 2,2 s po osiągnięciu 0.0 s, z badge’em „Dokańczam…”): jeśli właśnie kończysz wypowiedź lub system nadal finalizuje wynik STT, licznik nie ucina zdania w połowie.',
      'Odizolowano bufor rozpoznawania mowy między kartami (śledzenie indeksów wyników i generacji sesji STT, bezpieczny abort/flush przy przejściu po wypowiedzi oraz usunięcie globalnego fallbacku transkrypcji) — końcówka poprzedniego zdania nie przenosi się już do następnego zwrotu.'
    ]
  },
  {
    version: '3.29.1',
    date: '21.12.2026',
    build: '4101 (211226-1152)',
    title: 'Naturalne przełączanie lektora PL → EN dla angielskich przykładów w cudzysłowie i po dwukropku',
    changes: [
      'Naprawiono odczytywanie mieszanych komunikatów polsko-angielskich (np. Przykład: „I feel good, but I am very tired.”): polski lektor czyta wprowadzenie po polsku, a angielskie przykłady w cudzysłowie ("...", „...”, “...”, «...», \'...\') oraz po dwukropku są automatycznie przełączane na angielskiego lektora.',
      'Rozszerzono obsługę dwujęzycznego podziału zarówno dla przycisków odsłuchu (speakText), jak i dla strumieniowanego głosu AI Buddy (createStreamingSpeaker), dodając buforowanie niedomkniętych cudzysłowów, aby angielski cytat był zawsze czytany w całości naturalnym głosem EN.',
      'Poszerzono listę jednoznacznych polskich słów w detektorze języka (m.in. brzmi, naturalnie, spróbuj, powtórz, pamiętaj, uwaga, dlatego, dokładnie, oczywiście) bez kolizji z językiem angielskim i bez rozbijania angielskich apostrofów (I\'m, don\'t).'
    ]
  },
  {
    version: '3.29.0',
    date: '21.12.2026',
    build: '4100 (211226-1135)',
    title: 'Konfigurowalne reguły korekty (Łagodne / Zrównoważone / Dokładne), automatyczny benchmark szybkości modeli (Auto Hybrid) oraz naprawy AI Buddy i FastTalk',
    changes: [
      'Dodano indywidualne ustawienia dla każdego trybu korekty (Łagodne, Zrównoważone, Dokładne) zarówno w Ustawieniach, jak i bezpośrednio w szufladzie „Konfiguruj” w oknie AI Buddy: próg wyświetlania karty (od 1 / 2 / 3 błędów), pokazywanie przy słabym/niejasnym zdaniu, uwzględnianie stylu i naturalności, pełna poprawna wersja zdania, krótka wskazówka PL oraz własne wytyczne dla AI.',
      'Dodano automatyczne sprawdzanie dostępnych modeli i pomiar czasu odpowiedzi (POST /api/buddy/benchmark-models) w trybie Auto Hybrid: aplikacja automatycznie testuje modele Groq LPU oraz Gemini i kieruje rozmowy głosowe do najszybszego działającego modelu (z odświeżaniem co 10 min i podglądem wyników w ms w Ustawieniach).',
      'Przeprowadzono pełną walidację trybów Łagodne, Zrównoważone i Dokładne na żywo oraz poprawiono priorytet modeli (gemini-3.5-flash-lite jako najszybszy domyślny model Gemini) i asynchroniczne dopinanie kart korekty (w tym kalek wieku „I have a 20 years old” → „I am 20 years old”).',
      'FastTalk przechodzi od razu na kolejny zwrot po poprawnej odpowiedzi, a okno AI Buddy przylega bezpośrednio nad dolnym paskiem menu niezależnie od rozmiaru menu.',
      'Zaktualizowano wszystkie pliki instrukcji o obowiązkową zasadę: każda zmiana w aplikacji zwiększa numer wersji i wysyła najnowszą wersję ze zmianami na GitHub (mateosai777/Fluent-Buddy).'
    ]
  },
  {
    version: '3.28.0',
    date: '20.12.2026',
    build: '4090 (201226-1230)',
    title: 'Rozbudowa bazy do 1 190 zwrotów (+300 na A1–B1), pełny audyt i rekalibracja poziomów CEFR, oddzielenie i wybór poziomu A0 (pojedyncze słowa) oraz powtórki trudnych zwrotów z raportów tras',
    changes: [
      'Dodano +300 nowych unikalnych zwrotów konwersacyjnych (po 100 na A1, A2 i B1 — życie codzienne, small talk, podróże, hotel, restauracja, krótkie reakcje). Łączna wbudowana baza wynosi teraz 1 190 zwrotów bez duplikatów i pustych pól.',
      'Pełny audyt i rekalibracja CEFR (151 zweryfikowanych korekt poziomów, 0 martwych ID): poprawiono błędnie zawyżone i zaniżone przypisania (aktualny rozkład: A1: 332, A2: 309, B1: 312, B2: 199, C1: 33, C2: 5) — postęp SRS użytkownika zostaje zachowany.',
      'Oddzielono pojedyncze wyrazy do poziomu A0 (np. słowa wyłapane z rozmów AI Buddy, dodane ręcznie lub z importu CSV/JSON): nie trafiają już do puli zwrotów A1–C2. Dodano zawsze widoczny wybór poziomu A0 w Moich Zwrotach (zakładka „A0 słowa (N)” + import CSV), w Trybie samochodowym oraz w Fast-Talk.',
      'Powtórki trudnych zwrotów wprost z raportów trasy: w podglądzie raportu dodano przyciski „Powtórz trudne zwroty w aucie” oraz „Tylko niezaliczone”, które ładują wybrane zdania do Trenera Interaktywnego z ręcznym startem (bez automatycznego uruchamiania mikrofonu).',
      'Usunięto głosową Kotwicę Pamięciową / Polską Pułapkę odczytywaną przed wolniejszym wzorcem 0.80x w Trybie samochodowym oraz zaktualizowano komplet plików instrukcji i specyfikacji projektu.'
    ]
  },
  {
    version: '3.27.1',
    date: '17.12.2026',
    build: '4080 (171226-1148)',
    title: 'Pełne raporty tras Trenera Interaktywnego w „Raporty i Postępy” (z dokładnym zapisem mowy STT), osobne losowanie bez powtórek w kolejnych seriach oraz rozdzielona pamięć trybów',
    changes: [
      'Raporty z tras „Trenera Interaktywnego” w zakładce Raporty („Raporty i Postępy”): każda zakończona lub przerwana trasa automatycznie zapisuje szczegółową sesję (w tym dokładne słowa wykryte przez mikrofon w 1. próbie i próbach korekcyjnych 0.95x / 0.80x, wynik %, WPM, błędy, zaliczone synonimy oraz użyte Kotwice Pamięciowe).',
      'Podgląd po zakończonej trasie w Trybie samochodowym: dodano kartę „Co wykrył mikrofon w tej trasie”, potwierdzenie zapisu oraz przycisk 1-Klik „OTWÓRZ W RAPORTACH”, a w samym widoku Raportu (ReportView) dodano filtry wyników (Wszystkie, 1. próba, Synonim, Po korekcie, Do powtórki) i przyciski odsłuchu/dodania do zwrotów.',
      'Rozdzielenie historii przerobionych zwrotów i losowanie bez powtórek: „Trener Interaktywny” i „Radio w trasie” prowadzą własne oddzielne listy zaliczonych zwrotów, zapis następuje dopiero po ukończeniu próby (pominięte zwroty wracają do nauki), a pełne tasowanie Fisher–Yates wszystkich warstw kolejki eliminuje powtarzanie tych samych zdań między kolejnymi seriami.',
      'Dodano wskaźnik trybu powtórki po opanowaniu 100% wybranej puli oraz poprawiono literówki w interfejsie Trybu samochodowego.'
    ]
  },
  {
    version: '3.27.0',
    date: '16.12.2026',
    build: '4070 (161226-1147)',
    title: 'Etap 1 Quick Wins w Trybie samochodowym (rozdzielenie SRS dla Radia w trasie, akceptacja synonimów z ciekawostką oraz głosowe Kotwice Pamięciowe po 2. błędzie) + pełna aktualizacja instrukcji',
    changes: [
      'Rozdzielenie SRS dla „Radia w trasie” vs „Trenera Interaktywnego”: bierne słuchanie w trybie Radio zapisuje wyłącznie licznik ekspozycji („Osłuchano w Radiu: X×” na fiszkach w Moich Zwrotach) i nie przesuwa kalendarza SRS ani nie oznacza zwrotu jako „Już umiem”. Po zakończonej jeździe w trybie Radio dostępny jest przycisk 1-Klik „ZALICZ TERAZ GŁOSEM W TRENERZE”, aby od razu przetestować odsłuchane zwroty na głos.',
      'Akceptacja synonimów w Trybie samochodowym (ten sam sens = zaliczone): gdy lokalne dopasowanie słów wypadnie poniżej progu, szybka ocena semantyczna (/api/buddy/car-synonym-check) sprawdza, czy zdanie oddaje dokładnie ten sam sens innymi poprawnymi słowami (np. „I’ll get back to you” zamiast „I’ll call you back later”). Jeśli tak — kierowca dostaje pochwałę i słyszy wariant z fiszki jako ciekawostkę, bez blokady ani 3 karnych powtórek.',
      'Głosowe „Kotwice Pamięciowe” i „Polska Pułapka” po 2. nieudanej próbie: tuż przed odtworzeniem wolniejszego wzorca 0.80x w Trenerze Interaktywnym lektor PL wypowiada jedno krótkie (4–6 s) zdanie przypominające skojarzenie lub przestrzegające przed typową polską kalką (np. „depend ON”, nie „from”).',
      'Zaktualizowano instrukcję w oknie „Info o trybach” w Trybie samochodowym oraz kompletną dokumentację aplikacji (TODO.md, CLAUDE.md, PROJECT_IDENTITY.md, README.md, install.md, INSTALACJA_ANDROID_S22.md).'
    ]
  },
  {
    version: '3.26.9',
    date: '16.12.2026',
    build: '4060 (161226-0440)',
    title: 'Uporządkowany ekran Trybu samochodowego (pozycja 3. Długość trasy, ikona Info z opisem trybów oraz uproszczony kafelek w menu głównym)',
    changes: [
      'W menu głównym usunięto etykietę „NOWOŚĆ · 100% HANDS-FREE ZA KIEROWNICĄ” i ustawiono prosty, czytelny tytuł „Tryb samochodowy”.',
      'Przeniesiono sekcję „Długość trasy (liczba zwrotów)” na pozycję nr 3. bezpośrednio pod wyborem czasu pauzy/odpowiedzi (a dodatkowe zwroty prowadzące oznaczono jako nr 4.).',
      'Zastąpiono długi opis tekstowy w nagłówku Trybu samochodowego przyciskiem z ikonką Info („Info o trybach”), który rozwija dokładną instrukcję wszystkich funkcji i ustawień dla „Trenera Interaktywnego”, „Radia w trasie” oraz integracji z autem.'
    ]
  },
  {
    version: '3.26.8',
    date: '16.12.2026',
    build: '4050 (161226-0425)',
    title: 'Usunięcie zdublowanych opcji czasu w module Kierowca („Czas pauzy na przetłumaczenie w myślach” oraz „Czas na odpowiedź”)',
    changes: [
      'Usunięto zduplikowany dolny blok wyboru „Czas pauzy na przetłumaczenie w myślach” (w trybie „Radio w trasie”) oraz „Czas na odpowiedź” (w trybie „Trener Interaktywny”), pozostawiając wyłącznie pojedynczą, czytelną kontrolkę w pozycji 2. sekcji konfiguracji.',
      'Rozszerzono sekcję „Długość trasy (liczba zwrotów)” na pełną szerokość ekranu, poprawiając estetykę i przejrzystość ekranu startowego trasy.'
    ]
  },
  {
    version: '3.26.7',
    date: '14.12.2026',
    build: '4040 (141226-1255)',
    title: 'Dwutorowa poprawa błędów na żywo w AI Buddy (Karta Poprawki pod wypowiedzią + pełna propozycja poprawnego zdania + uczciwa akceptacja synonimów)',
    changes: [
      'Wdrożono równoległy silnik analizy błędów na żywo (Dual-Track Real-Time Correction): podczas rozmowy z AI Buddy każda angielska wypowiedź jest oceniana równolegle bez opóźniania odpowiedzi głosowej.',
      'Dodano kartę poprawki na żywo bezpośrednio pod dymkiem użytkownika: przy zdaniu poprawnym (w tym przy użyciu innych poprawnych synonimów o tym samym sensie!) pojawia się zielony znacznik „✓ Poprawnie i naturalnie”; przy błędach lub słabej/niejasnej wypowiedzi karta podaje pełną poprawną wersję zdania, wyjaśnienie po polsku oraz przyciski „Odsłuchaj”, „Powtórz poprawnie” i „+ Do powtórek”.',
      'Naprawiono fałszywe trafienia w module Ratowanie słów (Word Recovery), zsynchronizowano poprawki na żywo z raportem końcowym oraz dodano opcjonalny przełącznik „Czytaj poprawki na głos”.'
    ]
  },
  {
    version: '3.26.6',
    date: '10.12.2026',
    build: '4030 (101226-0318)',
    title: 'Diagnostyka uprawnień Tokenu GitHub PAT (eliminacja błędu „Not Found” przy braku zaznaczonego zakresu [✓] repo) oraz generator tokenu 1-Klik',
    changes: [
      'Wykryto i wyeliminowano przyczynę komunikatu „Not Found” podczas wysyłki na GitHub: klasyczny token GitHub PAT (ghp_...) wygenerowany bez zaznaczenia pola [✓] repo posiada pusty nagłówek X-OAuth-Scopes (tylko odczyt), przez co GitHub REST API na zapytania zapisu PUT zwraca kod HTTP 404 „Not Found”.',
      'Dodano automatyczną weryfikację uprawnień zapisu tokenu (X-OAuth-Scopes: repo) przed wysyłką oraz przycisk 1-Klik otwierający generator tokenu na GitHubie z automatycznie zaznaczonym uprawnieniem [✓] repo.',
      'Zabezpieczono konfigurację serwera przed przypadkowym nadpisaniem zapisanego tokenu pustym ciągiem znaków.'
    ]
  },
  {
    version: '3.26.5',
    date: '10.12.2026',
    build: '4020 (101226-0159)',
    title: 'Naprawa opcji „Wyłącz podświetlanie ekranu: WŁ.” (automatyczny ekran OLED 0% jasności z blokadą uśpienia) oraz nieprzerwane działanie sesji po zablokowaniu ekranu (Web Worker Timer + Foreground Service)',
    changes: [
      'Naprawiono opcję „Wyłącz podświetlanie ekranu: WŁ.” w module Kierowca: zamiast zwalniać blokadę WakeLock (co powodowało uśpienie telefonu i zatrzymanie mikrofonu/zegarów po 30 s), opcja utrzymuje teraz aktywny WakeLock procesora i od razu po starcie trasy wygasza ekran do 100% czerni AMOLED (0 nitów + sprzętowe 0.1% jasności w APK) z blokadą przed przypadkowym dotknięciem.',
      'Zastąpiono standardowe timery głównego wątku (window.setTimeout, które Android/Chromium zamraża po kilkunastu sekundach od zablokowania telefonu fizycznym przyciskiem zasilania) dedykowanym silnikiem zegara w osobnym wątku Web Worker (backgroundTimer.ts) połączonym z ciągłym pulsem Web Audio API (AudioContext).',
      'W natywnym kontenerze Android APK rozszerzono CarMediaBrowserService o pełny tryb Foreground Service (startForegroundService + startForeground z FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) oraz podtrzymanie webView.resumeTimers() w MainActivity.onPause/onStop.'
    ]
  },
  {
    version: '3.26.4',
    date: '09.12.2026',
    build: '4010 (091226-1123)',
    title: 'Eliminacja konfliktu SHA na GitHubie („is at ... but expected ...”) podczas wysyłki 1-Klik',
    changes: [
      'Usunięto wyścig (race condition) pomiędzy automatyczną synchronizacją w tle a ręcznym kliknięciem przycisku „⚡ Backup + Wyślij na GitHub”, który powodował jednoczesną modyfikację gałęzi main i błąd konfliktu SHA („is at ... but expected ...”).',
      'Dodano blokadę współbieżności (mutex) na serwerze oraz automatyczny mechanizm ponawiania z odświeżeniem aktualnego skrótu SHA pliku przy kodzie HTTP 409 Conflict w GitHub REST API.'
    ]
  },
  {
    version: '3.26.3',
    date: '09.12.2026',
    build: '4000 (091226-1116)',
    title: 'Poprawa układu przycisków na karcie Aktualizacji Aplikacji (przycisk „Backup + Wyślij na GitHub” umieszczony w dolnym wierszu pod „Aplikacja aktualna” i „Lista Zmian”) oraz wysyłka 1-Klik',
    changes: [
      'Przeniesiono przycisk „⚡ Backup + Wyślij na GitHub” do osobnego wiersza poniżej przycisków „Aplikacja aktualna” oraz „📋 Lista Zmian”, dzięki czemu tytuł i opis karty mają pełną szerokość i czytelny układ.',
      'Kliknięcie przycisku „⚡ Backup + Wyślij na GitHub” (pod przyciskami lub w żółtym banerze) wykonuje jednym kliknięciem pełną kopię zapasową poprzedniego wydania oraz publikację aktualnej wersji na GitHub bez opóźnień cache CDN.'
    ]
  },
  {
    version: '3.26.2',
    date: '09.12.2026',
    build: '3990 (091226-1110)',
    title: 'Wysyłanie aktualnej wersji na GitHub wraz z automatyczną kopią zapasową (Backup) JEDNYM KLIKNIĘCIEM (1-Klik) oraz eliminacja opóźnienia pamięci podręcznej CDN GitHuba',
    changes: [
      'Naprawiono konieczność dwukrotnego klikania podczas publikacji wydania na GitHub: kliknięcie przycisku „Wyślij v3.26.2 na GitHub” (w żółtym banerze lub na górnym pasku) natychmiast wykonuje za jednym razem pełny backup poprzedniej wersji (/backups/releases/ + tag backup-vX.Y.Z + ota-manifest-vX.Y.Z.json na GitHubie) oraz wypycha wszystkie pliki aktualnego wydania na GitHub.',
      'Wyeliminowano problem nadpisywania statusu wersji przez opóźniony cache Fastly CDN (raw.githubusercontent.com), który po pierwszym kliknięciu nadal zwracał starszą wersję (np. v3.25.8) i wymuszał drugie kliknięcie — teraz aplikacja odpytuje bezpośrednio niebuforowane GitHub REST API i trwale zapamiętuje ostatnio wypchniętą wersję.',
      'Wykluczono ciężkie archiwa .tar.gz z indeksu Git (.gitignore), zachowując je na dysku serwera do pobrania w UI, dzięki czemu operacja git push na GitHub przebiega błyskawicznie już przy pierwszym kliknięciu.'
    ]
  },
  {
    version: '3.26.1',
    date: '09.12.2026',
    build: '3980 (091226-1026)',
    title: 'Polska lokalizacja Trybu korekty Buddy, edytowalne wytyczne korekty, suwak prędkości lektora 0,70–1,30 (co 0,05) oraz pełna synchronizacja priorytetów',
    changes: [
      'W widoku AI Buddy przyciski „Tryb korekty Buddy” są teraz wyświetlane po polsku w interfejsie PL (Wyłączone, Łagodne, Zrównoważone, Dokładne) i po angielsku w interfejsie EN (Off, Soft, Balanced, Strict).',
      'W Ustawieniach (Rozmowa i AI Buddy ➔ Tryb poprawiania błędów) dodano możliwość edycji wytycznych dla AI dla każdego z 4 trybów korekty osobno wraz z opcją przywrócenia domyślnych wytycznych.',
      'We wszystkich miejscach sterowania prędkością wypowiedzi lektora AI dodano precyzyjny suwak od 0,70x do 1,30x z krokiem co 0,05 oraz ujednolicono synchronizację 1:1 i reguły priorytetów względem ustawień domyślnych profilu.'
    ]
  },
  {
    version: '3.26.0',
    date: '09.12.2026',
    build: '3970 (091226-1003)',
    title: 'Uproszczenie konfiguracji dolnego paska nawigacji (usunięcie przycisków „Domyślny” i „Klasyczny”)',
    changes: [
      'Usunięto przyciski „Domyślny (z Kierowcą)” oraz „Klasyczny (bez Kierowcy)” w sekcji „Wybierz, co ma być widoczne na dolnym pasku nawigacji”.'
    ]
  },
  {
    version: '3.25.9',
    date: '09.12.2026',
    build: '3960 (091226-0956)',
    title: 'Usprawnienia modułu Kierowca: „2. Radio w trasie”, wybór prędkości Lektora EN przy 1x, zapamiętywanie wszystkich ustawień, oznaczanie „Już umiem” za 1. razem oraz praca z wygaszonym ekranem telefonu',
    changes: [
      'Zmieniono opis na „2. „Radio w trasie””, usunięto przyciski szybkich presetów (Minimal, Klasyczne Radio, Utrwalanie 2x) oraz dodano wybór prędkości Lektora EN przy odtwarzaniu 1x (0.80x Wolno, 0.85x Wyraźnie, 1.0x Normalnie, 1.15x Szybko).',
      'Wdrożono automatyczne zapamiętywanie wszystkich ostatnich ustawień modułu Kierowca (tryb pracy, poziom CEFR, kategoria, filtr puli, długość trasy, czas na odpowiedź, kompensacja Bluetooth, komendy głosowe i podświetlanie ekranu).',
      'Bezbłędna odpowiedź za pierwszym razem automatycznie oznacza zwrot jako „Już umiem” (Mastered) i usuwa jego kolejne wystąpienia z bieżącej sesji, aby aplikacja już do niego nie wracała.',
      'Dodano możliwość wyłączenia podświetlania ekranu telefonu podczas sesji (wraz z trybem wygaszenia OLED Black i zegarem czasu rzeczywistego odpornym na uśpienie ekranu) — telefon z wygaszonym ekranem nie rozłącza sesji.'
    ]
  },
  {
    version: '3.25.8',
    date: '09.12.2026',
    build: '3950 (091226-0545)',
    title: 'Domyślny Wariant B wyświetlania na zegarach Audi Virtual Cockpit (🇵🇱 Zwrot [9/18] u góry + całe zdanie w liniach 2–3) oraz wizualizacja 1:1 w module Kierowca',
    changes: [
      'Ustawiono Wariant B jako domyślny układ na zegarach Audi Virtual Cockpit: Linia 1 wyświetla flagę i licznik „🇵🇱 Zwrot [9/18]” (lub „🇺🇸 Zwrot [9/18]” przy powtórce) standardową czcionką, a cały zwrot prezentowany jest jako spójny blok w dwóch sąsiadujących dolnych liniach (max 23 znaki w linii, bez ucinania słów).',
      'Dodano w module Kierowca bezpośrednie porównanie wizualizacji Wariantu A i Wariantu B na realnych zegarach Audi A4 B9.5 z możliwością przełączania jednym kliknięciem.'
    ]
  },
  {
    version: '3.25.7',
    date: '08.12.2026',
    build: '3940 (081226-1030)',
    title: 'Pełne wieloliniowe wyświetlanie pojedynczego zwrotu (🇵🇱 przy pytaniu, 🇺🇸 przy powtórce/odpowiedzi) na Audi Virtual Cockpit bez ucinania „...” oraz czysty zwrot przy Wstępy PL: WYŁ.',
    changes: [
      'Zachowano emotikony flag 🇵🇱 i 🇺🇸 oraz zasadę jednego języka na raz na Audi Virtual Cockpit: podczas zadawania pytania wyświetlany jest wyłącznie zwrot po polsku (🇵🇱), a gdy użytkownik nie odpowiedział poprawnie i lektor podaje wzorzec do powtórzenia (lub w trybie Radio odtwarza odpowiedź EN) — pojawia się zwrot angielski (🇺🇸).',
      'Aby dłuższe zwroty (np. „🇺🇸 I sent you a message on Slack.” lub „🇵🇱 Wysłałem Ci wiadomość na Slacku.”) nie były ucinane na zegarach po 22 znakach jako „...”, cały aktywny zwrot jest automatycznie łamany na kolejne linie wyświetlacza Virtual Cockpit (Linia 1 ➔ Linia 2 ➔ Linia 3).',
      'Gdy opcja „Wstępy PL” jest ustawiona na „WYŁ. (Tylko sam zwrot PL)”, aplikacja odczytuje wyłącznie czysty polski zwrot bez wtrąceń („Twoja kolej za kierownicą...”, „Jedziemy dalej...”, „Odpowiedz po angielsku...”); przy ustawieniu „WŁ.” zachowuje pełne zwroty prowadzące.'
    ]
  },
  {
    version: '3.25.5',
    date: '08.12.2026',
    build: '3920 (081226-0930)',
    title: 'Tryb Egzaminatora w module Kierowca, podział Ustawień na Podstawowe i Zaawansowane, rozróżnienie „Czasu na odpowiedź” w Trenerze Interaktywnym oraz lokalizacja PL/EN trybów poprawek',
    changes: [
      'W module Kierowca rozdzielono opisy i selektory czasu w zależności od wybranego trybu: w trybie „Radio w trasie” wyświetlany jest „Czas pauzy na przetłumaczenie w myślach” (2 s, 3 s, 4 s, 5 s, 7 s, Auto), natomiast w „Trenerze Interaktywnym” wyłącznie „Czas na odpowiedź” (6 s, 8 s, 10 s).',
      'Zintegrowano Tryb Egzaminatora (Łagodny / Standardowy / Surowy z algorytmem szyku wyrazów LCS + F1 + recall) z oceną wymowy w module Kierowca, ukryto instrukcję Android Auto pod przyciskiem „Rozwiń instrukcję” oraz zastąpiono mylący przycisk „Uruchom nocny kokpit” czytelnym przyciskiem „Rozpocznij trasę teraz”.',
      'Podzielono Ustawienia na dwie zakładki („1. Ustawienia Podstawowe” i „2. Ustawienia Zaawansowane”) oraz wprowadzono pełną lokalizację PL/EN przycisków „Domyślny tryb poprawek dla profilu” (Wył. / Łagodny / Zbalansowany / Surowy po polsku oraz Off / Gentle / Balanced / Strict po angielsku).'
    ]
  },
  {
    version: '3.25.3',
    date: '07.12.2026',
    build: '3910 (071226-2248)',
    title: 'Widoczność Fluent Buddy w „Dostosuj menu aplikacji” Android Auto (hierarchia zakładek FLAG_BROWSABLE, Tryb aplikacji: Deweloper oraz diagnostyka kontenera APK)',
    changes: [
      'Zaktualizowano drzewo CarMediaBrowserService do dwupoziomowego standardu Android Auto (kategorie główne FLAG_BROWSABLE z podrzędnymi pozycjami FLAG_PLAYABLE oraz flagi CONTENT_STYLE_SUPPORTED w BrowserRoot) wraz z ikoną usługi i metadanymi SmallIcon wymaganymi przez listę „Dostosuj menu aplikacji”.',
      'Naprawiono pobieranie nowego instalatora FluentBuddy-Android.apk bezpośrednio z wnętrza zainstalowanej aplikacji na telefonie (przekierowanie linku .apk do przeglądarki zewnętrznej zamiast lokalnego WebView) oraz dodano automatyczną diagnostykę sprawdzającą, czy telefon ma zainstalowany nowy kontener systemowy APK (a nie tylko aktualizację OTA).',
      'Rozszerzono instrukcję Kroku 2 o wymagane na Androidzie 13/14 ustawienie w Ustawieniach programisty Android Auto: „Tryb aplikacji (Application mode) ➔ Deweloper” obok opcji „Nieznane źródła”.'
    ]
  },
  {
    version: '3.25.2',
    date: '07.12.2026',
    build: '3900 (071226-2220)',
    title: 'Automatyczne wyciszanie radia samochodowego FM/DAB w Audi MMI (CONTENT_TYPE_MUSIC + AUDIOFOCUS_GAIN) oraz konfigurator dodania aplikacji do Android Auto',
    changes: [
      'Naprawiono problem nakładania się radia FM/DAB w samochodzie na głos lektora w Audi A4 B9.5 (2023 MIB3): zmieniono kanał audio z CONTENT_TYPE_SPEECH (który miksuje głos jako komunikat nawigacji nad radiem) na główny kanał muzyczny CONTENT_TYPE_MUSIC ze stałym priorytetem AUDIOFOCUS_GAIN.',
      'Dodano ciągły, niesłyszalny strumień nośny PCM (±1 LSB dither na kanale USAGE_MEDIA) utrzymujący wyłączność na kanale Media w Audi MMI od momentu uruchomienia aplikacji oraz w trakcie 3-sekundowych przerw na przetłumaczenie zwrotu w myślach, dzięki czemu radio samochodowe pozostaje wyciszone przez całą sesję.',
      'Rozszerzono rejestrację usługi Android Auto (MEDIA_PLAY_FROM_SEARCH, FOREGROUND_SERVICE_MEDIA_PLAYBACK, Notification.MediaStyle) oraz dodano w module Kierowca instrukcję 3 kroków włączenia „Nieznanych źródeł” w Android Auto wraz z przyciskiem otwierającym bezpośrednio Ustawienia Android Auto w telefonie.'
    ]
  },
  {
    version: '3.25.1',
    date: '07.12.2026',
    build: '3890 (071226-1248)',
    title: 'Studio Personalizacji Trybu „Radio w trasie” (1x / 2x / 3x Lektor EN, czas pauzy 2s–7s / Auto, wył./wł. extra zwrotów Lektora PL)',
    changes: [
      'Dodano pełną personalizację odtwarzania odpowiedzi przez Lektora EN: wybór 1x, 2x lub 3x oraz opcja zwolnienia drugiego powtórzenia do 0.85x dla dokładnego wychwycenia wymowy.',
      'Dodano konfigurację czasu pauzy na przetłumaczenie w myślach (2 s, 3 s, 4 s, 5 s, 7 s lub Auto 3–6 s dopasowane do długości zdania) oraz odstępu między kolejnymi zwrotami (0.5 s / 1.0 s / 2.0 s).',
      'Dodano możliwość całkowitego wyłączenia dodatkowych zwrotów prowadzących Lektora PL (tryb minimalistyczny — tylko sam zwrot PL) lub indywidualnego wyboru, których zwrotów ma używać lektor („Przetłumacz w myślach...”, „Jak powiesz...”, „Kolejny zwrot...”) wraz z polem na własny zwrot i szybkim paskiem zmian na żywo w kokpicie HUD.'
    ]
  },
  {
    version: '3.25.0',
    date: '07.12.2026',
    build: '3880 (071226-1159)',
    title: 'Android Auto i kierownica w Audi A4 B9.5 (2023 MIB3) oraz pasywny tryb „Radio w trasie” (Lektor PL ➔ 3s ➔ 1x Lektor EN)',
    changes: [
      'Wdrożono pełną integrację z Android Auto (natywny CarMediaBrowserService + MediaSession) oraz Bluetooth AVRCP 1.6 dla Audi A4 B9.5 (2023 MIB3): obsługa przycisków na kierownicy (>>| Następny zwrot, |<< Powtórz zwrot, Play/Pauza pokrętłem głośności) oraz wyświetlanie aktualnego zwrotu PL/EN na ekranie 10.1" MMI i Virtual Cockpit.',
      'Dodano tryb „Radio w trasie” (bez użycia mikrofonu): Lektor PL czyta zwrot, aplikacja odlicza 3 sekundy na przetłumaczenie w myślach, po czym Lektor EN jeden raz (1x) odtwarza poprawną odpowiedź i przechodzi do kolejnego zwrotu.'
    ]
  },
  {
    version: '3.24.3',
    date: '07.12.2026',
    build: '3870 (071226-1122)',
    title: 'Atomowa synchronizacja zwrotów na ekranie z głosem lektora w modułach „Kierowca” i „Słuchawki w kieszeni”',
    changes: [
      'Naprawiono błąd rozjeżdżania się zwrotu wyświetlanego na karcie z kwestią wypowiadaną przez lektora — wprowadzono jednoznaczny token pętli (runId) oraz atomowy stan aktywnego zwrotu (activeHudEntry / activeCardEntry).',
      'Naprawiono anulowanie obietnic TTS (stopSpeaking) oraz natywny mostek Android TTS/STT (UtteranceProgressListener.onStop i separację mikrofonu WebAudio od AndroidSTT), eliminując nakładające się w tle pętle głosowe.'
    ]
  },
  {
    version: '3.24.2',
    date: '07.12.2026',
    build: '3860 (071226-1046)',
    title: 'Uproszczona konfiguracja Dolnego Paska Nawigacji w Ustawieniach (wybór zakładek bezpośrednio z listy kafelków)',
    changes: [
      'Usunięto nadmiarowy górny boks „Moduł Kierowca” w Ustawieniach — widocznością zakładki „Kierowca” oraz pozostałych elementów paska steruje się bezpośrednio z listy opcji dolnego paska poniżej.'
    ]
  },
  {
    version: '3.24.1',
    date: '07.12.2026',
    build: '3850 (071226-1035)',
    title: 'Naturalne pochwały lektora PL („Świetnie”, „Doskonale”, „Znakomicie”), szybkie ukrywanie modułu „Kierowca” oraz konfigurator dolnego paska nawigacji w Ustawieniach',
    changes: [
      'Zastąpiono sztuczną wypowiedź „Jest OK!” zestawem naturalnych polskich pochwał lektora („Świetnie!”, „Doskonale!”, „Znakomicie!”, „Brawo!”, „Rewelacja!”, „Perfekcyjnie!”) w Trybie Samochodowym oraz w module „Słuchawki w kieszeni”.',
      'W Ustawieniach dodano dedykowaną kartę „Dolny Pasek Nawigacji i Widoczność Modułu Kierowca”: jednym kliknięciem można ukryć lub włączyć moduł „Kierowca” (zarówno na dolnym pasku, jak i na ekranie Start).',
      'Dodano przejrzysty konfigurator dolnego paska („Co ma być widoczne na pasku”) z przełącznikami dla każdej z 9 zakładek, szybkimi presetami układu oraz wyborem wysokości paska i podpisów pod ikonami.'
    ]
  },
  {
    version: '3.24.0',
    date: '07.12.2026',
    build: '3840 (071226-1015)',
    title: 'Dedykowany Tryb Samochodowy „Kierowca” (100% Hands-Free HUD, korekta 3x ze zwolnieniem 0.8x, komendy głosowe i filtr Bluetooth)',
    changes: [
      'Dodano nową zakładkę „Kierowca” w dolnym pasku nawigacji oraz pełnoekranowy Nocny Kokpit Samochodowy HUD z blokadą wygaszania ekranu (Screen Wake Lock) i dużymi przyciskami w strefie kciuka (≥78px).',
      'Wdrożono pętlę treningową Hands-Free dla kierowcy: Lektor PL wypowiada zwrot po polsku, aplikacja czeka na odpowiedź po angielsku, a w razie błędu odtwarza wzorzec EN i prosi o powtórzenie (do 3 prób ze zwolnieniem tempa lektora do 0.80x przy 2. i 3. próbie, a następnie płynne przejście do kolejnego zwrotu).',
      'Dodano konfigurator trasy przed ruszeniem: wybór poziomu zaawansowania (A1, A2, B1, B2, C1–C2 lub Wszystkie) oraz kategorii tematycznej (Podróże i Trasa, Codzienne życie, Praca, Biznes, Towarzyskie, Osobiste).',
      'Wdrożono obsługę komend głosowych podczas jazdy („Dalej”, „Powtórz”, „Podpowiedź”, „Pauza”), kompensację opóźnienia Bluetooth HFP w aucie (+450 ms bufor i filtr hałasu kabiny 22%) oraz głosowe podsumowanie wyników czytane przez Lektora PL po zakończeniu trasy.'
    ]
  },
  {
    version: '3.23.3',
    date: '05.12.2026',
    build: '3830 (051226-0718)',
    title: 'Stabilny Interaktywny Trener Wymowy, rygor egzaminatora w Klockach Lego, opcja „Pokaż pierwsze słowo” i pula A1–C2 w Fast-Talk',
    changes: [
      'Naprawiono przedwczesne przeskakiwanie i rozbieżność głos-ekran w Interaktywnym Trenerze Wymowy („Słuchawki w kieszeni”): detekcja ciszy (VAD) nie przerywa już odliczania przed końcem wypowiedzi, lektor EN wymawia dokładnie zwrot widoczny na ekranie (np. „I feel much calmer now.”), a na karcie wyświetlane jest na żywo wypowiadane zdanie.',
      'Moduł „3 Warianty (Klocki Lego)” uwzględnia teraz ustawiony poziom rygoru egzaminatora (Łagodny / Standardowy / Rygorystyczny) — w trybie rygorystycznym wymagane jest wypowiedzenie całego zdania we właściwym szyku wyrazów (≥90%).',
      'W module Fast-Talk dodano opcję „Pokaż pierwsze słowo” (wyświetlającą pierwsze słowo szukanego zwrotu na ekranie) oraz wybór poziomów A1, A2, B1, B2 i C1–C2 w sekcji „4. Pula losowanych zwrotów”.',
      'Przeprowadzono szczegółową rekalibrację poziomów CEFR (A1, A2, B1, B2, C1, C2) dla całej bazy zwrotów zgodnie ze strukturą gramatyczną i stopniem idiomatyczności.'
    ]
  },
  {
    version: '3.23.2',
    date: '05.12.2026',
    build: '3820 (051226-0640)',
    title: 'Głośność Mediów (STREAM_MUSIC) na Androidzie, limit 3 powtórek w Fast-Talk, pełne wyciszanie Mute oraz zielony efekt i akord sukcesu',
    changes: [
      'Przyciski głośności na telefonie (Volume Up/Down) zawsze sterują głośnością Mediów (STREAM_MUSIC / MODE_NORMAL) zamiast głośnością rozmów telefonicznych — także podczas aktywnego mikrofonu w AI Buddy, Fast-Talk i Słuchawkach w kieszeni.',
      'W module Fast-Talk ograniczono liczbę powrotów do błędnego słowa lub zwrotu maksymalnie do 3 razy w trakcie sesji (z licznikiem Powtórka 1/3, 2/3, 3/3).',
      'Naprawiono przycisk wyciszenia („Mute”) — natychmiast wycisza wszystkie dźwięki aplikacji oraz głosy lektorów AI.',
      'Dodano wyraźnie odróżniający się trójdźwiękowy dzwonek sukcesu (akord C-dur) oraz zielone podświetlenie wypowiedzianego zwrotu w języku angielskim po poprawnej odpowiedzi.'
    ]
  },
  {
    version: '3.23.1',
    date: '05.12.2026',
    build: '3810 (051226-0555)',
    title: 'Poprawka układu przycisku „+ Dodaj” w sekcji Pamięć Buddy i Zainteresowania na ekranach mobilnych',
    changes: [
      'Przeniesiono przycisk „+ Dodaj” bezpośrednio pod pole tekstowe dodawania tematu na ekranach mobilnych (pełna szerokość karty), dzięki czemu nie wystaje poza obramowanie karty.'
    ]
  },
  {
    version: '3.23.0',
    date: '05.12.2026',
    build: '3800 (051226-0450)',
    title: 'Dwusilnikowe nagrywanie powtórzeń (VoiceCapture WAV + AI STT + SpeechRecognition) i oczekiwanie na ponowną próbę w „Słuchawkach w kieszeni”',
    changes: [
      'Zintegrowano silnik nagrywania audio 16kHz WAV (VoiceCaptureSession + AI STT Whisper/Gemini) z modułem „Słuchawki w kieszeni”, dzięki czemu po błędnej odpowiedzi lektor prosi o powtórzenie, odtwarza wzorcową wymowę i aktywnie nagrywa oraz ocenia ponowną próbę użytkownika przed przejściem do następnego zwrotu.',
      'Dodano wizualny wskaźnik poziomu mikrofonu na żywo oraz przyciski „Zakończ nagrywanie i oceń teraz” i „Odtwórz wzorzec jeszcze raz” podczas etapu powtarzania.'
    ]
  },
  {
    version: '3.22.9',
    date: '05.12.2026',
    build: '3790 (051226-0430)',
    title: 'Interaktywna korekta „Powtórz za mną” z oczekiwaniem i głosową oceną wymowy w „Słuchawkach w kieszeni”',
    changes: [
      'Gdy w module „Słuchawki w kieszeni” odpowiesz niepoprawnie lub nie zdążysz odpowiedzieć, lektor mówi po polsku „Powtórz za mną”, odtwarza wzorzec angielski, czeka aż powtórzysz zwrot (nie przerywając w trakcie mówienia) i na głos ocenia czy powtórzenie jest OK.',
      'Jeśli po pierwszym powtórzeniu wymowa nadal wymaga korekty, trener automatycznie daje drugą, nieco wolniejszą próbę („Posłuchaj jeszcze raz wolniej i powtórz za mną”) i ponownie weryfikuje Twoją odpowiedź.'
    ]
  },
  {
    version: '3.22.8',
    date: '05.12.2026',
    build: '3780 (051226-0400)',
    title: 'Naturalne „Słuchawki w kieszeni” bez powtórzeń, Przełącznik Lektor EN / Lektor PL, Optymalna Dzienna Porcja 5–10 Zwrotów oraz Licznik Poznanych Słów i Zwrotów',
    changes: [
      'Usprawniono moduł „Słuchawki w kieszeni” (Audio Coach): trwała historia wylosowanych zwrotów gwarantuje zero powtarzania tych samych zwrotów między sesjami, dodano 16 naturalnych konwersacyjnych podpowiedzi po polsku oraz płynne skracanie pauzy po poprawnej odpowiedzi głosem.',
      'W sekcji „Głos i prędkość lektora AI” dodano przełącznik [🇬🇧 Lektor EN] / [🇵🇱 Lektor PL] z 6 gotowymi profilami polskiego lektora (Zofia, Marek, Agnieszka, Tomasz, Klara, Piotr) oraz wyborem systemowych głosów pl-PL.',
      'Zoptymalizowano dzienną kolejkę „Zwroty na dziś” do realistycznej porcji 5–10 zwrotów na dzień (domyślnie 8, z szybkim przełącznikiem 5 / 8 / 10 dziennie) zamiast 170 zwrotów naraz.',
      'Dodano widoczny „Licznik Poznanych Słów oraz Zwrotów” na ekranie głównym (Dashboard) oraz w zakładce Zwroty.'
    ]
  },
  {
    version: '3.22.7',
    date: '05.12.2026',
    build: '3770 (051226-0300)',
    title: '100% Tłumaczeń Słów w AI Buddy, Odpowiedzi po Polsku na Polskie Pytania, Edycja Profili Osobowości i Płynność 60fps w Klockach Lego',
    changes: [
      'Rozbudowano słownik tłumaczeń słów w wypowiedziach AI Buddy (ponad 1300 rdzeni A1–C2, pełny lematyzator odmian gramatycznych oraz automatyczne dogrywanie tłumaczenia kontekstowego AI w tle — 100% klikniętych słów ma polskie tłumaczenie).',
      'Dodano regułę najwyższego priorytetu w AI Buddy: na każde pytanie zadane w języku polskim AI Buddy odpowiada bezpośrednio w języku polskim.',
      'Dodano możliwość edycji promptu systemowego, nazwy, opisu, prędkości lektora i trybu korekty dla każdego profilu osobowości z osobna (zarówno w AI Buddy -> Konfiguruj, jak i w Ustawieniach).',
      'Zoptymalizowano moduł "Warianty Klocki Lego" do 60fps i opóźnienia 0ms (React.memo, leniwe wyliczanie, natychmiastowa zmiana zestawów 0ms, rozpoznawanie mowy na żywo w trakcie mówienia oraz automatyczne przechodzenie 1→2→3).'
    ]
  },
  {
    version: '3.22.6',
    date: '04.12.2026',
    build: '3760 (041226-2000)',
    title: 'Graceful Asset Fallback & HTML 404 Guard in Android OTA Engine',
    changes: [
      'Zaktualizowano silnik aktualizacji OTA w aplikacji Android (MainActivity.java), aby w przypadku natrafienia na starsze hashe zasobów JS/CSS zwracające stronę 404 HTML aplikacja płynnie pomijała brakujący plik zamiast przerywać pobieranie.',
      'Zbudowano i opublikowano wydanie v3.22.6.'
    ]
  },
  {
    version: '3.22.5',
    date: '04.12.2026',
    build: '3750 (041226-1915)',
    title: 'Fast-Talk Robust Voice Capture & AI Speaker Speed in AI Buddy Settings',
    changes: [
      'Przeprowadzono pełną walidację i naprawę mechanizmu nagrywania w Fast-Talk — zintegrowano równoległy bufor VoiceCaptureSession z automatyczną transkrypcją AI (Whisper / Gemini), gwarantując, że każda wypowiedź użytkownika dotiera i zapisuje się bezbłędnie.',
      'W panelu Ustawienia rozmowy i AI Buddy dodano możliwość wygodnego wyboru prędkości wypowiedzi lektora AI (0.75x do 1.25x).'
    ]
  },
  {
    version: '3.22.4',
    date: '04.12.2026',
    build: '3740 (041226-1830)',
    title: 'Fast-Talk Pronunciation Save Fix, AI Speaker Voice Speed Control, & Simply Words Personality',
    changes: [
      'Naprawiono zapisywanie wymowy i przesyłanie zwrotów w trybie Fast-Talk (dodano wielowarstwowy bufor transkrypcji sesji gwarantujący poprawną ocenę i zapis każdej wypowiedzi).',
      'W zakładce Konfiguruj w AI Buddy dodano suwak / przyciski wyboru prędkości wypowiedzi lektora AI (0.75x – 1.25x).',
      'Zaktualizowano osobowość AI Buddy z Travel na Simply Words (AI używa wyłącznie prostych, podstawowych słów dostosowanych do poziomu zaawansowania użytkownika).'
    ]
  },
  {
    version: '3.22.3',
    date: '04.12.2026',
    build: '3730 (041226-1755)',
    title: 'Naprawa nagrywania i wysyłania głosówek na telefonach (AI Buddy + Ćwicz wymowę w Zwrotach) oraz wyrównanie przycisku Wyślij',
    changes: [
      'Naprawiono przesunięcie przycisku Wyślij (<Send />) o 4 mm w prawo na ekranach telefonów (dodano min-w-0 w-0 do pola tekstowego Flexbox oraz blokadę przepełnienia).',
      'Naprawiono wysyłanie wiadomości głosowych w AI Buddy na urządzeniach mobilnych — obniżono próg detekcji mowy VAD, dodano automatyczną normalizację głośności 16 kHz WAV, odblokowano wysyłanie nagrania przyciskiem Wyślij lub Mikrofon oraz dodano bezpośrednią obsługę transkrypcji audio w aplikacji Android .APK.',
      'Naprawiono funkcję "Ćwicz wymowę" w zakładce "Zwroty" — wyeliminowano konflikt sprzętowy mikrofonu na Androidzie, zastępując go jednolitym silnikiem nagrania 16 kHz WAV z oceną wymowy (Zielony / Żółty / Czerwony) i odsłuchem własnego głosu.'
    ]
  },
  {
    version: '3.22.2',
    date: '04.12.2026',
    build: '3720 (041226-1720)',
    title: 'Autorytatywna synchronizacja wersji z src/version.ts (eliminacja konfliktu pamięci podręcznej)',
    changes: [
      'Ustawiono plik src/version.ts jako w 100% autorytatywne źródło wersji aplikacji, zapobiegając blokowaniu aktualizacji przez starsze lub przypadkowe wpisy w pamięci podręcznej (localStorage).',
      'Zaktualizowano wersję do v3.22.2, aby odblokować płynne publikowanie nowych wydań na GitHub.'
    ]
  },
  {
    version: '3.21.15',
    date: '04.12.2026',
    build: '3700 (041226-1700)',
    title: 'Naprawa wysyłania mowy z mikrofonu, szerokości okna AI Buddy i słownika tłumaczeń',
    changes: [
      'Poprawiono natychmiastowe wysyłanie wypowiedzi po naciśnięciu mikrofonu (lub po upływie czasu ciszy VAD).',
      'Zoptymalizowano szerokość okna AI Buddy oraz wyrównanie paska wysyłania wiadomości na telefonach (wyeliminowano przewijanie poziome).',
      'Rozbudowano słownik natychmiastowych tłumaczeń po kliknięciu słowa w czacie (poprawiono m.in. "help", "to", "the", "a", "in" i inne podstawowe słowa).'
    ]
  },
  {
    version: '3.21.14',
    date: '04.12.2026',
    build: '3600 (041226-1416)',
    title: 'Automatyczne ładowanie pełnej bazy zwrotów (A1–B2) oraz Import Zwrotów z pliku (.CSV / .TXT / .JSON)',
    changes: [
      'Zautomatyzowano ładowanie pełnej bazy zwrotów (wszystkie 50 zwrotów dla każdego poziomu A1, A2, B1, B2) przy starcie aplikacji z zachowaniem postępów użytkownika.',
      'Usunięto z Ustawień zbędną zakładkę ręcznej synchronizacji "Baza Zwrotów (200 zwrotów / 50 na poziom)".',
      'Dodano w Zwrotach (Phrasebook) funkcję "Importuj z pliku" obsługującą pliki .CSV, .TXT oraz .JSON wraz z instrukcją formatowania i pobieraniem gotowego szablonu.'
    ]
  },
  {
    version: '3.21.13',
    date: '04.12.2026',
    build: '3500 (041226-1345)',
    title: 'Centralny rejestr wersji (src/version.ts) i automatyczny generator manifestu OTA',
    changes: [
      'Zintegrowano wszystkie numery wersji w jednym centralnym pliku (src/version.ts), eliminując rozbieżności między Ustawieniami, kartą APK, serwerem OTA i manifestem GitHub.',
      'Naprawiono wyświetlanie aktualnej wersji pod nagłówkiem Ustawienia aplikacji (wcześniej na stałe widniał napis v3.21.8).',
      'Zautomatyzowano generowanie i weryfikację sum kontrolnych SHA-256 w public/ota-manifest.json oraz dist/ota-manifest.json po każdej kompilacji.'
    ]
  },
  {
    version: '3.21.12',
    date: '04.12.2026',
    build: '3400 (041226-1250)',
    title: 'Automatyczna synchronizacja wersji OTA i pełny audyt słownika',
    changes: [
      'Naprawiono problem synchronizacji manifestu OTA na urządzeniach mobilnych.',
      'Przeprowadzono rygorystyczny audyt całego słownika oraz zoptymalizowano mechanizm wykrywania aktualizacji.'
    ]
  },
  {
    version: '3.21.11',
    date: '04.12.2026',
    build: '3300 (041226-1230)',
    title: 'Kompleksowy słownik A1–C2 dla wszystkich słów, form i zwrotów',
    changes: [
      'Wbudowano potężny, kompleksowy słownik języka angielskiego obejmujący setki słów, zaimków, czasowników posiłkowych, form gramatycznych i skrótów (today, learning, you\'re, when, have, do, etc.) z poziomu A1 do C2.',
      'Dodano automatyczną regułę lematyzacji i rozpoznawania końcówek (-ing, -ed, -s, skróty), dzięki czemu każde kliknięte słowo w czacie AI Buddy natychmiast wyświetla trafne polskie tłumaczenie.'
    ]
  },
  {
    version: '3.21.10',
    date: '04.12.2026',
    build: '3295 (041226-1145)',
    title: 'Strzałki przewijania kontenerów i szybkie tłumaczenia słów',
    changes: [
      'Dodano automatyczne strzałki przewijania (ScrollablePillsBar) dla wszystkich poziomych pasków kategorii i fiszek (pojawiają się, gdy elementy nie mieszczą się na wyświetlaczu).',
      'W rozmowie z AI Buddy naciśnięcie dowolnego słowa wyświetla teraz natychmiastowe polskie tłumaczenie (np. "you" → ty).',
      'Przeprowadzono pełny audyt i korektę słownictwa oraz tłumaczeń w bazie zwrotów.',
      'Wdrożono automatyczny backup poprzedniego wydania przed każdą wysyłką na GitHub (/backups/releases/ i tagi Git).'
    ]
  },
  {
    version: '3.21.9',
    date: '04.12.2026',
    build: '3290 (041226-1105)',
    title: 'Wersja testowa OTA',
    changes: [
      'Wydanie testowe w celu weryfikacji poprawności ścieżek manifestu OTA oraz automatycznego ściągania aktualizacji na urządzeniach mobilnych.'
    ]
  },
  {
    version: '3.21.8',
    date: '04.12.2026',
    build: '3280 (041226-0924)',
    title: 'Rozdzielenie sprawdzania od instalacji i dwujęzyczny lektor',
    changes: [
      'Zmieniono działanie ikony odświeżania: teraz wyłącznie sprawdza dostępność nowej wersji na GitHubie (bez automatycznej instalacji).',
      'Instalacja nowej wersji wymaga jawnego naciśnięcia zielonego przycisku "Aktualizuj i zrestartuj".',
      'Zmieniono nazwę instalatora APK na FluentBuddy-Android.apk i usunięto oznaczenie Samsung S22 z interfejsu.',
      'Wdrożono automatyczny dwujęzyczny lektor PL/EN (styl PraktikaAI) przełączający głosy między polskimi objaśnieniami a angielską konwersacją.',
      'Dodano szczegółowy opis mechaniki Pamięci Buddy, Zainteresowań i Wyłapanych Słówek (fluent-buddy-memory-v1).'
    ]
  },
  {
    version: '3.21.7 i starsze',
    date: 'Grudzień 2026',
    build: '3200+',
    title: 'Fundamenty AI Buddy, Groq LPU i 6 Filarów Nauki',
    changes: [
      'Zintegrowano silnik hybrydowy Groq LPU Voice Turbo (Whisper large-v3-turbo + Llama 3.3 70B) z Google Gemini.',
      'Wdrożono 6 Filarów Szybkiego Przyswajania Mowy przy Minimalnym Wysiłku (Audio Coach, Klocki Lego, Pętla 5-25-120, Pre-Chat Priming, Espresso 90s, Kotwice Pamięciowe).',
      'Dodano Symulator Egzaminu Ustnego na Czas (IELTS / FCE / Job Interview STAR) oraz Radar Słownictwa CEFR (A1–B2+) z arkuszem IELTS Band 4.0–9.0.',
      'Stworzono Studio Wyglądu i PWA z pełną obsługą trybów offline i instalacji APK.'
    ]
  }
];

const STORAGE_OTA_SNAPSHOT_KEY = 'fluent_buddy_ota_files_snapshot_v1';
const STORAGE_OTA_COMMIT_KEY = 'fluent_buddy_ota_commit_v1';
const STORAGE_GITHUB_CFG_KEY = 'fluent_buddy_github_update_cfg_v1';
const STORAGE_INSTALLED_VER_KEY = 'fluent_buddy_installed_version';
const STORAGE_LAST_PUSHED_GH_VER_KEY = 'fluent_buddy_last_pushed_gh_ver';

interface ReleaseBackupItem {
  fileName: string;
  previousVersion: string;
  targetVersion: string;
  createdAt: string;
  sizeBytes: number;
  manifestSnapshotPath?: string;
}

interface OtaStatusResponse {
  version: string;
  buildNumber: number;
  builtAt: string;
  trackedFilesCount: number;
  backups?: ReleaseBackupItem[];
  git: {
    initialized: boolean;
    commitHash: string;
    lastCommitMessage: string;
    lastCommitDate: string;
    branch: string;
    remoteUrl: string;
    changedFilesCount: number;
    hasServerToken?: boolean;
  };
  apk: {
    exists: boolean;
    sizeBytes: number;
    updatedAt: string;
  };
}

interface RemoteManifestResponse {
  version?: string;
  buildNumber?: number;
  buildLabel?: string;
  commitHash?: string;
  files?: Array<{ path: string; sha256: string; size?: number }>;
  _sourceLabel?: string;
}

function parseOwnerRepo(input: string): { owner: string; repo: string } | null {
  const clean = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return { owner: parts[0], repo: parts[1] };
  }
  return null;
}

function cleanVersionString(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^[vV]/, '')
    .split(/[\s(-]/)[0];
}

export function compareVersions(v1: string, v2: string): number {
  const c1 = cleanVersionString(v1);
  const c2 = cleanVersionString(v2);
  const parts1 = c1.split('.').map(n => parseInt(n, 10) || 0);
  const parts2 = c2.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
    const n1 = parts1[i] || 0;
    const n2 = parts2[i] || 0;
    if (n1 > n2) return 1;
    if (n1 < n2) return -1;
  }
  return 0;
}

export function getEffectiveInstalledVersion(): string {
  const best = BUNDLED_APP_VERSION;
  try {
    localStorage.setItem(STORAGE_INSTALLED_VER_KEY, best);
  } catch {
    // ignore
  }
  return best;
}

export const AppUpdateCard: React.FC = () => {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  const [installedVersion, setInstalledVersion] = useState<string>(() =>
    getEffectiveInstalledVersion()
  );
  const [statusData, setStatusData] = useState<OtaStatusResponse | null>(null);
  const [remoteManifest, setRemoteManifest] = useState<RemoteManifestResponse | null>(null);
  const [githubRemoteVersion, setGithubRemoteVersion] = useState<string>('');
  const [isUpdateAvailable, setIsUpdateAvailable] = useState<boolean>(false);
  const [pendingUpdateFilesCount, setPendingUpdateFilesCount] = useState<number>(0);
  const [isCheckingVersion, setIsCheckingVersion] = useState<boolean>(false);
  const [showReleaseNotes, setShowReleaseNotes] = useState<boolean>(false);

  const [githubRepo, setGithubRepo] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_GITHUB_CFG_KEY) || '{}');
      return String(saved.repoUrl || 'mateosai777/Fluent-Buddy');
    } catch {
      return 'mateosai777/Fluent-Buddy';
    }
  });
  const [githubBranch, setGithubBranch] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_GITHUB_CFG_KEY) || '{}');
      return String(saved.branch || 'main');
    } catch {
      return 'main';
    }
  });
  const [githubToken, setGithubToken] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_GITHUB_CFG_KEY) || '{}');
      return String(saved.token || '');
    } catch {
      return '';
    }
  });

  const [showGitHubConfig, setShowGitHubConfig] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isPushing, setIsPushing] = useState(false);
  const [updateStepText, setUpdateStepText] = useState('');
  const [updatedFilesList, setUpdatedFilesList] = useState<string[]>([]);
  const [resultMessage, setResultMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [restartCountdown, setRestartCountdown] = useState<number | null>(null);
  const [otaAdminToken, setOtaAdminToken] = useState<string>('');
  const [otaAuthConfigured, setOtaAuthConfigured] = useState<boolean | null>(null);
  const [otaAuthSource, setOtaAuthSource] = useState<'env' | 'file' | 'unset'>('unset');
  const [otaPasscodeInput, setOtaPasscodeInput] = useState<string>('');
  const [otaAuthBusy, setOtaAuthBusy] = useState<boolean>(false);
  const [otaAuthNotice, setOtaAuthNotice] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const pushInFlightRef = useRef(false);

  const refreshOtaAuthStatus = useCallback(async () => {
    if (isStandaloneAndroidApk()) return;
    try {
      const res = await fetch(`/api/app-update/auth/status?t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) return;
      const data = await res.json();
      setOtaAuthConfigured(Boolean(data?.configured));
      if (data?.source === 'env' || data?.source === 'file' || data?.source === 'unset') {
        setOtaAuthSource(data.source);
      }
    } catch {
      // ignore if offline
    }
  }, []);

  useEffect(() => {
    refreshOtaAuthStatus();
  }, [refreshOtaAuthStatus]);

  const getOtaAuthHeaders = (includeJson = true): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    if (otaAdminToken) headers.Authorization = `Bearer ${otaAdminToken}`;
    return headers;
  };

  const handleOtaAuthSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const passcode = otaPasscodeInput.trim();
    if (!passcode || otaAuthBusy) return;
    setOtaAuthBusy(true);
    setOtaAuthNotice(null);
    const endpoint =
      otaAuthConfigured === false ? '/api/app-update/auth/setup' : '/api/app-update/auth/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token) {
        setOtaAuthNotice({
          type: 'error',
          text:
            data?.error ||
            (isEn ? 'Authentication failed.' : 'Nie udało się odblokować panelu aktualizacji.')
        });
        return;
      }
      setOtaAdminToken(String(data.token));
      setOtaPasscodeInput('');
      setOtaAuthConfigured(true);
      if (endpoint.endsWith('/setup')) {
        setOtaAuthSource('file');
      }
      setOtaAuthNotice({
        type: 'success',
        text: isEn
          ? 'Admin session unlocked (kept in memory only).'
          : 'Panel aktualizacji odblokowany (sesja tylko w pamięci tej karty).'
      });
    } catch (err: any) {
      setOtaAuthNotice({
        type: 'error',
        text: err?.message || (isEn ? 'Connection error.' : 'Błąd połączenia z serwerem.')
      });
    } finally {
      setOtaAuthBusy(false);
    }
  };

  const handleOtaAuthLogout = async () => {
    const currentToken = otaAdminToken;
    setOtaAdminToken('');
    setOtaAuthNotice({
      type: 'info',
      text: isEn ? 'Admin session locked.' : 'Panel aktualizacji został zablokowany.'
    });
    if (!currentToken || isStandaloneAndroidApk()) return;
    try {
      await fetch('/api/app-update/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${currentToken}` }
      });
    } catch {
      // ignore
    }
  };

  const handleDownloadBackup = async (fileName: string) => {
    if (!otaAdminToken) {
      setShowGitHubConfig(true);
      setOtaAuthNotice({
        type: 'info',
        text: isEn
          ? 'Unlock the admin panel with your passcode to download backups.'
          : 'Odblokuj panel hasłem administratora, aby pobrać kopię zapasową.'
      });
      return;
    }
    try {
      const res = await fetch(
        `/api/app-update/backup-download?file=${encodeURIComponent(fileName)}`,
        {
          headers: { Authorization: `Bearer ${otaAdminToken}` }
        }
      );
      if (res.status === 401) {
        setOtaAdminToken('');
        setShowGitHubConfig(true);
        setOtaAuthNotice({
          type: 'error',
          text: isEn
            ? 'Session expired. Enter your admin passcode again.'
            : 'Sesja wygasła. Podaj ponownie hasło administratora.'
        });
        return;
      }
      if (!res.ok) {
        throw new Error(
          isEn ? 'Could not download backup archive.' : 'Nie udało się pobrać archiwum kopii.'
        );
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err: any) {
      setResultMessage({
        type: 'error',
        text:
          err?.message ||
          (isEn ? 'Backup download failed.' : 'Błąd podczas pobierania kopii zapasowej.')
      });
    }
  };
  const lastPushedVersionRef = useRef<string>(
    (() => {
      try {
        return localStorage.getItem(STORAGE_LAST_PUSHED_GH_VER_KEY) || '';
      } catch {
        return '';
      }
    })()
  );

  const recordSuccessfulGitHubPush = useCallback((pushedVer: string) => {
    const clean = cleanVersionString(pushedVer || BUNDLED_APP_VERSION);
    lastPushedVersionRef.current = clean;
    try {
      localStorage.setItem(STORAGE_LAST_PUSHED_GH_VER_KEY, clean);
    } catch {
      // ignore
    }
    setGithubRemoteVersion(clean);
  }, []);

  const persistGitHubConfig = (repoUrl: string, branch: string, token: string) => {
    try {
      localStorage.setItem(
        STORAGE_GITHUB_CFG_KEY,
        JSON.stringify({
          repoUrl: repoUrl.trim(),
          branch: branch.trim() || 'main',
          token: token.trim()
        })
      );
    } catch {
      // ignore
    }
  };

  const evaluateUpdateAvailability = useCallback(
    (
      manifest: RemoteManifestResponse | null,
      status: OtaStatusResponse | null,
      showFeedbackBanner = false,
      ghRawVersion = ''
    ) => {
      try {
        const localVer = getEffectiveInstalledVersion();
        setInstalledVersion(localVer);

        const remoteFiles = Array.isArray(manifest?.files) ? manifest!.files! : [];
        const remoteCommit = manifest?.commitHash || status?.git?.commitHash || '';
        const candidateRemoteVer = cleanVersionString(
          manifest?.version || status?.version || localVer
        );

        const versionComparison = candidateRemoteVer
          ? compareVersions(candidateRemoteVer, localVer)
          : 0;

        // STRICT DOWNGRADE & SAME-VERSION GUARD:
        // Only trigger an update when remote version is strictly newer (versionComparison > 0)
        if (versionComparison <= 0) {
          setIsUpdateAvailable(false);
          setPendingUpdateFilesCount(0);
          if (remoteFiles.length > 0 && versionComparison === 0) {
            const freshSnapshot: Record<string, string> = {};
            for (const f of remoteFiles) {
              freshSnapshot[f.path] = f.sha256;
            }
            localStorage.setItem(STORAGE_OTA_SNAPSHOT_KEY, JSON.stringify(freshSnapshot));
            if (remoteCommit) {
              localStorage.setItem(STORAGE_OTA_COMMIT_KEY, remoteCommit);
            }
          }
          if (showFeedbackBanner) {
            const ghOlderNote =
              ghRawVersion && compareVersions(localVer, ghRawVersion) > 0
                ? isEn
                  ? ` (Note: GitHub repository currently has v${ghRawVersion} — expand GitHub below and push v${localVer} so mobile devices see the new release!)`
                  : ` (Uwaga: na GitHubie widnieje jeszcze starsza wersja v${ghRawVersion} — rozwiń poniżej przycisk „GitHub”, wklej Token PAT i kliknij „Wyślij najnowsze pliki na GitHub”, aby telefon zobaczył v${localVer}!)`
                : '';
            setResultMessage({
              type: ghOlderNote ? 'info' : 'success',
              text: isEn
                ? `Checked version: installed v${localVer} is up to date.${ghOlderNote}`
                : `Sprawdzono dostępność aktualizacji: masz zainstalowaną wersję v${localVer}.${ghOlderNote}`
            });
          }
          return false;
        }

        // Remote version is strictly newer than installed version!
        const storedSnapshotRaw = localStorage.getItem(STORAGE_OTA_SNAPSHOT_KEY);
        const storedSnapshot: Record<string, string> = storedSnapshotRaw
          ? JSON.parse(storedSnapshotRaw)
          : {};

        let diffCount = 0;
        if (remoteFiles.length > 0) {
          for (const f of remoteFiles) {
            if (!storedSnapshot[f.path] || storedSnapshot[f.path] !== f.sha256) {
              diffCount++;
            }
          }
        }

        const count = diffCount > 0 ? diffCount : remoteFiles.length || 1;
        setIsUpdateAvailable(true);
        setPendingUpdateFilesCount(count);
        setRemoteManifest(manifest);

        if (showFeedbackBanner) {
          setResultMessage({
            type: 'info',
            text: isEn
              ? `New version v${candidateRemoteVer} is available (${count} files changed). Click "Update & Restart" to install.`
              : `Dostępna jest nowa wersja v${candidateRemoteVer} (zmienionych plików: ${count}). Kliknij zielony przycisk „Aktualizuj i zrestartuj”, aby pobrać i zainstalować aktualizację.`
          });
        }
        return true;
      } catch {
        setIsUpdateAvailable(false);
        return false;
      }
    },
    [isEn]
  );

  const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };

  /**
   * Direct GitHub REST API uploader (works from browser or Android phone APK)
   * ALWAYS creates a backup of the previous release (both locally via /api/app-update/backup-before-push
   * and on GitHub as a Git Tag `backup-v<PREV>` + `backups/releases/ota-manifest-v<PREV>.json`)
   * BEFORE pushing the new release files to GitHub!
   */
  const pushBundledFilesDirectlyToGitHubApi = useCallback(
    async (
      owner: string,
      repo: string,
      branch: string,
      token: string,
      silent = false
    ): Promise<{ commitHash: string; pushedCount: number; backedUpVersion: string }> => {
      const cleanToken = String(token || '').trim();
      if (!cleanToken) {
        setShowGitHubConfig(true);
        throw new Error(
          'Aby wysłać pliki na GitHub (mateosai777/Fluent-Buddy), wklej swój Token GitHub PAT (zaczynający się od ghp_...) z zaznaczonym uprawnieniem [✓] repo.'
        );
      }

      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cleanToken}`,
        'Content-Type': 'application/json'
      };

      // Pre-flight check: verify token validity & write scopes (X-OAuth-Scopes: repo) BEFORE sending PUT requests
      try {
        const userRes = await fetch('https://api.github.com/user', {
          headers,
          cache: 'no-store'
        });
        if (userRes.status === 401) {
          setShowGitHubConfig(true);
          throw new Error(
            'Podany Token GitHub PAT jest nieprawidłowy lub wygasł (HTTP 401 Bad credentials). Wygeneruj nowy token z zaznaczonym [✓] repo i wklej go poniżej.'
          );
        }
        const scopesHeader = (userRes.headers.get('x-oauth-scopes') || '').trim();
        const userData = await userRes.json().catch(() => ({}));
        const login = userData?.login || owner;

        if (cleanToken.startsWith('ghp_')) {
          const scopeList = scopesHeader
            .split(',')
            .map(s => s.trim().toLowerCase())
            .filter(Boolean);
          const hasRepoScope = scopeList.includes('repo') || scopeList.includes('public_repo');
          if (!hasRepoScope) {
            setShowGitHubConfig(true);
            throw new Error(
              `Twój token GitHub (${cleanToken.slice(0, 8)}... dla konta @${login}) został utworzony BEZ zaznaczonego uprawnienia [✓] repo (obecne uprawnienia: ${
                scopesHeader || 'BRAK — tylko odczyt'
              }). Przez brak uprawnienia „repo” GitHub odrzuca zapis plików komunikatem „Not Found” (404). Kliknij poniżej przycisk „🔑 Wygeneruj token z [✓] repo (1-Klik)”, przewiń na dół strony GitHuba, kliknij zielony przycisk „Generate token” i wklej nowy token!`
            );
          }
        }
      } catch (preErr: any) {
        if (preErr?.message && /Token GitHub|uprawnienia|repo/i.test(preErr.message)) {
          throw preErr;
        }
      }

      const putGitHubFile = async (repoPath: string, base64Content: string, message: string) => {
        const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${repoPath}`;
        let lastErrMessage = '';

        for (let attempt = 0; attempt < 4; attempt++) {
          let existingSha: string | undefined;
          try {
            const getRes = await fetch(
              `${apiUrl}?ref=${encodeURIComponent(branch)}&t=${Date.now()}_${attempt}`,
              {
                headers,
                cache: 'no-store'
              }
            );
            if (getRes.ok) {
              const existing = await getRes.json();
              if (existing && existing.sha) {
                existingSha = existing.sha;
              }
            }
          } catch {
            // file does not exist yet
          }

          const bodyObj: Record<string, any> = {
            message,
            content: base64Content,
            branch
          };
          if (existingSha) {
            bodyObj.sha = existingSha;
          }

          const putRes = await fetch(apiUrl, {
            method: 'PUT',
            headers,
            body: JSON.stringify(bodyObj)
          });
          if (putRes.ok) {
            return putRes.json();
          }

          const errData = await putRes.json().catch(() => ({}));
          const rawMsg =
            errData.message || `GitHub API HTTP ${putRes.status} podczas wysyłania ${repoPath}`;

          // Translate GitHub's 404 "Not Found" / 403 on write operations into a clear Polish diagnostic
          if (putRes.status === 404 || putRes.status === 403 || /^not found$/i.test(String(rawMsg).trim())) {
            setShowGitHubConfig(true);
            lastErrMessage = `GitHub odrzucił zapis pliku (${putRes.status} Not Found) — Twój Token GitHub PAT (${cleanToken.slice(
              0,
              8
            )}...) nie ma zaznaczonego uprawnienia zapisu [✓] repo (lub dla tokenu fine-grained: Contents → Read and write). Kliknij poniżej „🔑 Wygeneruj token z [✓] repo (1-Klik)” i wklej nowy token.`;
            throw new Error(lastErrMessage);
          }

          lastErrMessage = rawMsg;

          // If GitHub returned 409 Conflict or 422 ("is at ... but expected ..."), wait briefly and re-fetch latest SHA
          if (
            putRes.status === 409 ||
            putRes.status === 422 ||
            /but expected|does not match/i.test(lastErrMessage)
          ) {
            await new Promise(r => setTimeout(r, 350 * (attempt + 1)));
            continue;
          }

          throw new Error(lastErrMessage);
        }

        throw new Error(lastErrMessage || `Nie udało się zapisać pliku ${repoPath} na GitHubie.`);
      };

      // STEP 1 (MANDATORY): Inspect current release on GitHub & create a full backup of the previous release BEFORE pushing!
      if (!silent) {
        setUpdateStepText(
          'Krok 1/3: Tworzenie kopii zapasowej poprzedniego wydania (release backup) przed wysyłką na GitHub...'
        );
      }

      let prevGhVersion = '';
      let prevGhManifestBase64 = '';
      let prevGhManifestDecoded = '';

      try {
        const prevManifestUrl = `https://api.github.com/repos/${owner}/${repo}/contents/public/ota-manifest.json?ref=${encodeURIComponent(branch)}`;
        const prevRes = await fetch(prevManifestUrl, { headers, cache: 'no-store' });
        if (prevRes.ok) {
          const prevData = await prevRes.json();
          if (prevData && typeof prevData.content === 'string') {
            prevGhManifestBase64 = prevData.content.replace(/\s+/g, '');
            prevGhManifestDecoded = atob(prevGhManifestBase64);
            const parsedPrev = JSON.parse(prevGhManifestDecoded);
            if (parsedPrev?.version) {
              prevGhVersion = cleanVersionString(parsedPrev.version);
            }
          }
        }
      } catch {
        // ignore if repo didn't have public/ota-manifest.json yet
      }

      // 1a. Trigger local server archive (.tar.gz) in /backups/releases/ before pushing
      if (!isStandaloneAndroidApk()) {
        try {
          await fetch('/api/app-update/backup-before-push', {
            method: 'POST',
            headers: getOtaAuthHeaders(true),
            body: JSON.stringify({
              previousVersionHint: prevGhVersion || BUNDLED_APP_VERSION,
              remoteManifestJson: prevGhManifestDecoded || undefined
            })
          });
        } catch {
          // ignore if server endpoint unreachable
        }
      }

      // 1b. Create a Git Tag backup on GitHub pointing to the previous release commit SHA + save previous manifest in backups/releases/
      const stamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-')
        .replace('T', '_')
        .slice(0, 19);
      const effectivePrevVer = prevGhVersion || BUNDLED_APP_VERSION;

      try {
        const refRes = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`,
          { headers, cache: 'no-store' }
        );
        if (refRes.ok) {
          const refData = await refRes.json();
          const prevHeadSha = refData?.object?.sha;
          if (prevHeadSha) {
            await fetch(`https://api.github.com/repos/${owner}/${repo}/git/refs`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                ref: `refs/tags/backup-v${effectivePrevVer}-${stamp}`,
                sha: prevHeadSha
              })
            }).catch(() => {});
          }
        }
      } catch {
        // ignore tag creation warning
      }

      if (prevGhManifestBase64) {
        try {
          await putGitHubFile(
            `backups/releases/ota-manifest-v${effectivePrevVer}.json`,
            prevGhManifestBase64,
            `chore(backup): archive previous release v${effectivePrevVer} before pushing v${BUNDLED_APP_VERSION}`
          );
        } catch {
          // ignore if backup snapshot write fails
        }
      }

      // STEP 2: Load new release manifest, upload all dist/* files first, then commit ota-manifest.json last
      const localManifestRes = await fetch('/ota-manifest.json?t=' + Date.now(), {
        cache: 'no-store'
      });
      if (!localManifestRes.ok) {
        throw new Error('Nie znaleziono lokalnego pliku ota-manifest.json.');
      }
      const manifestBuffer = await localManifestRes.arrayBuffer();
      const manifestBase64 = arrayBufferToBase64(manifestBuffer);
      const manifestJson = JSON.parse(new TextDecoder().decode(manifestBuffer));

      const files: Array<{ path: string; sha256: string }> = Array.isArray(manifestJson.files)
        ? manifestJson.files
        : [];

      let pushedCount = 0;
      const isApkEnv = isStandaloneAndroidApk();
      for (const f of files) {
        const cleanRel = f.path.replace(/^\/+/, '');
        if (!cleanRel || cleanRel.startsWith('assets/aistudio/') || cleanRel.endsWith('.idsig')) {
          continue;
        }
        try {
          const isCodeAsset = cleanRel.endsWith('.js') || cleanRel.endsWith('.css');
          const isHtmlResponse = async (res: Response | null): Promise<ArrayBuffer | null> => {
            if (!res || !res.ok) return null;
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            if (isCodeAsset && ct.includes('text/html')) return null;
            const b = await res.arrayBuffer();
            if (isCodeAsset && b.byteLength > 10) {
              const head = new TextDecoder()
                .decode(b.slice(0, Math.min(64, b.byteLength)))
                .trim()
                .toLowerCase();
              if (head.startsWith('<!doctype') || head.startsWith('<html')) {
                return null;
              }
            }
            return b;
          };

          let buf: ArrayBuffer | null = null;
          if (!isApkEnv) {
            const r1 = await fetch(`/api/ota/file?path=${encodeURIComponent(cleanRel)}&t=${Date.now()}`, {
              cache: 'no-store'
            }).catch(() => null);
            buf = await isHtmlResponse(r1);
          }
          if (!buf) {
            const r2 = await fetch(`/${cleanRel}`, { cache: 'no-store' }).catch(() => null);
            buf = await isHtmlResponse(r2);
          }
          if (!buf && isApkEnv) {
            const r3 = await fetch(
              `${DEFAULT_OTA_SERVER_URL}/api/ota/file?path=${encodeURIComponent(cleanRel)}&t=${Date.now()}`,
              { cache: 'no-store' }
            ).catch(() => null);
            buf = await isHtmlResponse(r3);
          }
          if (!buf) continue;
          const b64 = arrayBufferToBase64(buf);
          if (!silent) {
            setUpdateStepText(
              `Krok 2/3: Wysyłanie plików wydania na GitHub po kopii zapasowej v${effectivePrevVer} (${pushedCount + 1}/${files.length + 2}): dist/${cleanRel}...`
            );
          }
          await putGitHubFile(
            `dist/${cleanRel}`,
            b64,
            `chore(ota): sync dist/${cleanRel} (v${manifestJson.version || BUNDLED_APP_VERSION})`
          );
          pushedCount++;
        } catch {
          // continue with remaining files
        }
      }

      const firstCommit = await putGitHubFile(
        'public/ota-manifest.json',
        manifestBase64,
        `chore(ota): update public/ota-manifest.json (v${manifestJson.version || BUNDLED_APP_VERSION}, backup v${effectivePrevVer} saved)`
      );
      pushedCount++;
      await putGitHubFile(
        'ota-manifest.json',
        manifestBase64,
        `chore(ota): update ota-manifest.json (v${manifestJson.version || BUNDLED_APP_VERSION})`
      );
      pushedCount++;

      const commitSha = firstCommit?.commit?.sha
        ? String(firstCommit.commit.sha).slice(0, 7)
        : manifestJson.commitHash || 'github';
      return { commitHash: commitSha, pushedCount, backedUpVersion: effectivePrevVer };
    },
    []
  );

  /**
   * Connects to GitHub and the release server, fetches both manifests,
   * picks the newest valid version, and updates UI state.
   */
  const fetchUpdateStatus = useCallback(
    async (showFeedbackBanner = false) => {
      const isApk = isStandaloneAndroidApk();
      const base = isApk ? DEFAULT_OTA_SERVER_URL : '';
      let latestStatus: OtaStatusResponse | null = null;

      try {
        const localRes = await fetch('/ota-manifest.json?t=' + Date.now(), { cache: 'no-store' });
        if (localRes.ok) {
          const m = await localRes.json();
          const mVer = cleanVersionString(m.version || BUNDLED_APP_VERSION);
          const curVer = getEffectiveInstalledVersion();
          if (isApk && mVer && compareVersions(mVer, curVer) > 0) {
            localStorage.setItem(STORAGE_INSTALLED_VER_KEY, mVer);
            setInstalledVersion(mVer);
          }
          latestStatus = {
            version: getEffectiveInstalledVersion(),
            buildNumber: m.buildNumber || 3280,
            builtAt: m.builtAt || '',
            trackedFilesCount: Array.isArray(m.files) ? m.files.length : 0,
            git: {
              initialized: true,
              commitHash: m.commitHash || 'release',
              lastCommitMessage: 'Zainstalowana wersja aplikacji',
              lastCommitDate: m.builtAt || '',
              branch: m.githubBranch || 'main',
              remoteUrl: m.githubRepo || 'mateosai777/Fluent-Buddy',
              changedFilesCount: 0
            },
            apk: { exists: true, sizeBytes: 2812000, updatedAt: m.builtAt || '' }
          };
        }
      } catch {
        // ignore
      }

      try {
        const res = await fetch(`${base}/api/app-update/status?t=${Date.now()}`, {
          cache: 'no-store'
        });
        if (res.ok) {
          const data: OtaStatusResponse = await res.json();
          if (!isApk) {
            latestStatus = data;
          } else if (latestStatus) {
            latestStatus = {
              ...latestStatus,
              git: data.git || latestStatus.git,
              apk: data.apk || latestStatus.apk
            };
          } else {
            latestStatus = data;
          }
          if (data.git?.remoteUrl && !githubRepo) {
            setGithubRepo(data.git.remoteUrl);
          }
          if (data.git?.branch && !githubBranch) {
            setGithubBranch(data.git.branch);
          }
        }
      } catch {
        // ignore if offline
      }

      if (latestStatus) {
        setStatusData(latestStatus);
      }

      // Check both GitHub raw manifest AND release server manifest
      let ghManifest: RemoteManifestResponse | null = null;
      let serverManifest: RemoteManifestResponse | null = null;

      const parsedGh = parseOwnerRepo(githubRepo) || {
        owner: 'mateosai777',
        repo: 'Fluent-Buddy'
      };
      const branch = githubBranch.trim() || 'main';

      // 1. Query uncached GitHub REST API first so Fastly CDN (raw.githubusercontent.com)
      // never returns a stale cached version (e.g. v3.25.8) right after a 1-click push!
      try {
        const apiHeaders: Record<string, string> = {
          Accept: 'application/vnd.github.raw+json'
        };
        if (githubToken.trim()) {
          apiHeaders.Authorization = `Bearer ${githubToken.trim()}`;
        }
        const apiRes = await fetch(
          `https://api.github.com/repos/${parsedGh.owner}/${parsedGh.repo}/contents/public/ota-manifest.json?ref=${encodeURIComponent(branch)}&t=${Date.now()}`,
          { headers: apiHeaders, cache: 'no-store' }
        ).catch(() => null);
        if (apiRes && apiRes.ok) {
          const apiText = await apiRes.text();
          if (apiText.trim().startsWith('{')) {
            ghManifest = JSON.parse(apiText);
            if (ghManifest) {
              ghManifest._sourceLabel = `${parsedGh.owner}/${parsedGh.repo}@${branch}`;
            }
          }
        }
      } catch {
        // fallback to raw.githubusercontent.com below
      }

      // 2. Fallback to raw.githubusercontent.com if REST API was rate-limited or unreachable
      if (!ghManifest) {
        try {
          const ghRes = await fetch(
            `https://raw.githubusercontent.com/${parsedGh.owner}/${parsedGh.repo}/${branch}/public/ota-manifest.json?t=${Date.now()}`,
            { cache: 'no-store' }
          ).catch(() => null);
          if (ghRes && ghRes.ok) {
            ghManifest = await ghRes.json();
            if (ghManifest) {
              ghManifest._sourceLabel = `${parsedGh.owner}/${parsedGh.repo}@${branch}`;
            }
          } else {
            const ghRootRes = await fetch(
              `https://raw.githubusercontent.com/${parsedGh.owner}/${parsedGh.repo}/${branch}/ota-manifest.json?t=${Date.now()}`,
              { cache: 'no-store' }
            ).catch(() => null);
            if (ghRootRes && ghRootRes.ok) {
              ghManifest = await ghRootRes.json();
              if (ghManifest) {
                ghManifest._sourceLabel = `${parsedGh.owner}/${parsedGh.repo}@${branch}`;
              }
            }
          }
        } catch {
          // ignore GitHub fetch errors
        }
      }

      let detectedGhVer = cleanVersionString(ghManifest?.version || '');
      // Guard against Fastly CDN returning an older cached version after we already pushed BUNDLED_APP_VERSION
      if (
        lastPushedVersionRef.current &&
        compareVersions(lastPushedVersionRef.current, BUNDLED_APP_VERSION) === 0 &&
        (!detectedGhVer || compareVersions(lastPushedVersionRef.current, detectedGhVer) > 0)
      ) {
        detectedGhVer = lastPushedVersionRef.current;
        if (ghManifest) {
          ghManifest.version = detectedGhVer;
        }
      }
      setGithubRemoteVersion(detectedGhVer);

      for (const candidateBase of isApk
        ? [DEFAULT_OTA_SERVER_URL, SHARED_OTA_SERVER_URL]
        : ['']) {
        try {
          const mRes = await fetch(`${candidateBase}/api/ota/manifest?t=${Date.now()}`, {
            cache: 'no-store'
          });
          if (mRes.ok) {
            const text = await mRes.text();
            if (text.trim().startsWith('{')) {
              const mData: RemoteManifestResponse = JSON.parse(text);
              if (
                !serverManifest ||
                compareVersions(mData.version || '0.0.0', serverManifest.version || '0.0.0') > 0
              ) {
                serverManifest = {
                  ...mData,
                  _sourceLabel: 'Release Server OTA'
                };
              }
            }
          }
        } catch {
          // ignore
        }
      }

      let bestManifest: RemoteManifestResponse | null = null;
      if (ghManifest && serverManifest) {
        const cmp = compareVersions(
          ghManifest.version || '0.0.0',
          serverManifest.version || '0.0.0'
        );
        bestManifest = cmp >= 0 ? ghManifest : serverManifest;
      } else {
        bestManifest = ghManifest || serverManifest;
      }

      evaluateUpdateAvailability(bestManifest, latestStatus, showFeedbackBanner, detectedGhVer);
    },
    [
      githubRepo,
      githubBranch,
      githubToken,
      evaluateUpdateAvailability
    ]
  );

  useEffect(() => {
    fetchUpdateStatus(false);
  }, [fetchUpdateStatus]);

  // Countdown timer to automatic application restart after update
  useEffect(() => {
    if (restartCountdown === null) return;
    if (restartCountdown <= 0) {
      triggerApplicationRestart();
      return;
    }
    const timer = setTimeout(() => {
      setRestartCountdown(prev => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [restartCountdown]);

  const triggerApplicationRestart = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const r of regs) {
          await r.update().catch(() => {});
          await r.unregister().catch(() => {});
        }
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        for (const k of keys) {
          await caches.delete(k).catch(() => {});
        }
      }
    } catch {
      // ignore
    }

    if (isStandaloneAndroidApk() && window.AndroidNativeApp?.restartApp) {
      window.AndroidNativeApp.restartApp();
      return;
    }

    const url = new URL(window.location.href);
    url.searchParams.set('updated', String(Date.now()));
    window.location.replace(url.toString());
  };

  /**
   * Clicking the Refresh Icon Button ONLY checks for availability of a new version
   * on GitHub & Release Server. It NEVER triggers an automatic update installation!
   */
  const handleCheckVersionOnly = async () => {
    if (isUpdating || isCheckingVersion) return;

    setIsCheckingVersion(true);
    setResultMessage(null);
    const effectiveRepo = githubRepo.trim() || 'mateosai777/Fluent-Buddy';
    const effectiveBranch = githubBranch.trim() || 'main';
    persistGitHubConfig(effectiveRepo, effectiveBranch, githubToken);

    setUpdateStepText(
      isEn
        ? `Connecting to GitHub (${effectiveRepo}@${effectiveBranch}) and checking version availability...`
        : `Łączenie z GitHub (${effectiveRepo}@${effectiveBranch}) i sprawdzanie dostępności nowej wersji...`
    );

    try {
      await fetchUpdateStatus(true);
    } finally {
      setIsCheckingVersion(false);
      setUpdateStepText('');
    }
  };

  /**
   * Main 1-Click Update Button Handler (only runs when user explicitly clicks "Aktualizuj i zrestartuj"):
   * 1. Pulls latest files from GitHub (or live release server),
   * 2. Verifies remote version is >= installedVersion (never downgrades to 3.21.0!),
   * 3. Downloads and replaces changed files in browser cache / Android APK ota_www storage,
   * 4. Automatically restarts the application.
   */
  const handleOneClickUpdateAndRestart = async () => {
    if (isUpdating || !isUpdateAvailable) return;
    setIsUpdating(true);
    setResultMessage(null);
    setUpdatedFilesList([]);
    const effectiveRepo = githubRepo.trim() || 'mateosai777/Fluent-Buddy';
    const effectiveBranch = githubBranch.trim() || 'main';
    if (!githubRepo.trim()) {
      setGithubRepo(effectiveRepo);
    }
    persistGitHubConfig(effectiveRepo, effectiveBranch, githubToken);

    const currentLocalVer = getEffectiveInstalledVersion();

    try {
      // Case A: Running inside compiled Android APK with Native OTA file engine
      if (isStandaloneAndroidApk() && window.AndroidNativeApp?.performOtaUpdate) {
        setUpdateStepText(
          isEn
            ? '1/3 Connecting to GitHub & checking version and SHA-256 hashes...'
            : '1/3 Łączenie z GitHub, weryfikacja wersji i sprawdzanie sum kontrolnych SHA-256...'
        );

        const parsedGh = parseOwnerRepo(effectiveRepo) || {
          owner: 'mateosai777',
          repo: 'Fluent-Buddy'
        };
        const ghBaseUrl = `https://raw.githubusercontent.com/${parsedGh.owner}/${parsedGh.repo}/${effectiveBranch}`;

        let ghManifest: RemoteManifestResponse | null = null;
        let srvManifest: RemoteManifestResponse | null = null;

        try {
          const r1 = await fetch(`${ghBaseUrl}/public/ota-manifest.json?t=${Date.now()}`, {
            cache: 'no-store'
          }).catch(() => null);
          if (r1 && r1.ok) {
            ghManifest = await r1.json();
          } else {
            const r2 = await fetch(`${ghBaseUrl}/ota-manifest.json?t=${Date.now()}`, {
              cache: 'no-store'
            }).catch(() => null);
            if (r2 && r2.ok) {
              ghManifest = await r2.json();
            }
          }
        } catch {
          // ignore
        }

        try {
          const s1 = await fetch(`${DEFAULT_OTA_SERVER_URL}/api/ota/manifest?t=${Date.now()}`, {
            cache: 'no-store'
          }).catch(() => null);
          if (s1 && s1.ok) {
            const txt = await s1.text();
            if (txt.trim().startsWith('{')) {
              srvManifest = JSON.parse(txt);
            }
          }
        } catch {
          // ignore
        }

        const ghVer = cleanVersionString(ghManifest?.version || '0.0.0');
        const srvVer = cleanVersionString(srvManifest?.version || '0.0.0');
        const useGitHub =
          Boolean(ghManifest) &&
          compareVersions(ghVer, srvVer) >= 0 &&
          compareVersions(ghVer, currentLocalVer) >= 0;

        const chosenManifest = useGitHub ? ghManifest : srvManifest || ghManifest;
        const targetVer = cleanVersionString(chosenManifest?.version || currentLocalVer);

        // STRICT DOWNGRADE GUARD BEFORE CALLING NATIVE JAVA OTA
        if (compareVersions(targetVer, currentLocalVer) <= 0) {
          setIsUpdateAvailable(false);
          setPendingUpdateFilesCount(0);
          setResultMessage({
            type: 'success',
            text: isEn
              ? `Your application is already on the latest version (v${currentLocalVer}).`
              : `Aplikacja jest już w najnowszej wersji (v${currentLocalVer}). Zabezpieczono przed nadpisaniem starszą wersją.`
          });
          return;
        }

        const otaSourceUrl = useGitHub ? ghBaseUrl : DEFAULT_OTA_SERVER_URL;

        const otaRes = await new Promise<{
          success: boolean;
          version?: string;
          commitHash?: string;
          updatedCount?: number;
          updatedFiles?: string[];
          error?: string;
        }>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(
              new Error(
                isEn ? 'OTA update timed out.' : 'Przekroczono czas pobierania aktualizacji OTA.'
              )
            );
          }, 30000);

          window.__onAndroidOtaComplete = async res => {
            clearTimeout(timeout);
            if (res && res.success) {
              if (res.commitHash) {
                try {
                  localStorage.setItem(STORAGE_OTA_COMMIT_KEY, res.commitHash);
                } catch {
                  // ignore
                }
              }
              if (chosenManifest && Array.isArray(chosenManifest.files)) {
                try {
                  const snap: Record<string, string> = {};
                  for (const f of chosenManifest.files) {
                    snap[f.path] = f.sha256;
                  }
                  localStorage.setItem(STORAGE_OTA_SNAPSHOT_KEY, JSON.stringify(snap));
                } catch {
                  // ignore
                }
              }
            }
            resolve(res);
          };

          window.AndroidNativeApp?.performOtaUpdate?.(otaSourceUrl, useGitHub);
        });

        if (!otaRes.success) {
          throw new Error(otaRes.error || 'Błąd aktualizacji OTA w APK');
        }

        const finalVersion = cleanVersionString(otaRes.version || targetVer || currentLocalVer);
        const safeVersion =
          compareVersions(finalVersion, currentLocalVer) >= 0 ? finalVersion : currentLocalVer;

        const changed = Array.isArray(otaRes.updatedFiles) ? otaRes.updatedFiles : [];
        localStorage.setItem(STORAGE_INSTALLED_VER_KEY, safeVersion);
        setInstalledVersion(safeVersion);
        setIsUpdateAvailable(false);
        setPendingUpdateFilesCount(0);
        setUpdatedFilesList(changed);
        setResultMessage({
          type: 'success',
          text: isEn
            ? `Updated to v${safeVersion} (${otaRes.commitHash || 'latest'}). Replaced ${changed.length} files. Restarting app...`
            : `Zaktualizowano aplikację do v${safeVersion} (commit ${otaRes.commitHash || 'latest'}). Pobrano i podmieniono plików: ${changed.length}. Restartowanie aplikacji...`
        });

        setUpdateStepText(
          isEn ? '3/3 Restarting application...' : '3/3 Wykonywanie restartu aplikacji...'
        );
        setRestartCountdown(2);
        return;
      }

      // Case B: Running in Browser / WebAPK
      setUpdateStepText(
        isEn
          ? '1/3 Fetching latest changes from GitHub & comparing file hashes...'
          : '1/3 Pobieranie najnowszych plików z GitHub i porównywanie zmienionych plików...'
      );

      let previousSnapshot: Record<string, string> = {};
      try {
        previousSnapshot = JSON.parse(localStorage.getItem(STORAGE_OTA_SNAPSHOT_KEY) || '{}');
      } catch {
        previousSnapshot = {};
      }

      const res = await fetch('/api/app-update/run', {
        method: 'POST',
        headers: getOtaAuthHeaders(true),
        body: JSON.stringify({
          repoUrl: effectiveRepo,
          branch: effectiveBranch,
          token: githubToken.trim(),
          clientFiles: previousSnapshot
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setOtaAdminToken('');
        setShowGitHubConfig(true);
        throw new Error(
          data.error ||
            (isEn
              ? 'Admin passcode required. Unlock the update panel below.'
              : 'Wymagane hasło administratora aktualizacji. Odblokuj panel poniżej.')
        );
      }
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Nie udało się pobrać aktualizacji.');
      }

      setUpdateStepText(
        isEn
          ? '2/3 Downloading and replacing modified files...'
          : '2/3 Pobieranie i podmienianie zmienionych plików w pamięci aplikacji...'
      );

      const manifestFiles: Array<{ path: string; sha256: string }> = Array.isArray(
        data.manifest?.files
      )
        ? data.manifest.files
        : [];

      const changedFiles: string[] = Array.isArray(data.updatedFiles) ? data.updatedFiles : [];

      for (const relPath of changedFiles.slice(0, 25)) {
        await fetch(`/${relPath.replace(/^\/+/, '')}?v=${Date.now()}`, {
          cache: 'reload'
        }).catch(() => {});
      }

      const nextSnapshot: Record<string, string> = {};
      for (const f of manifestFiles) {
        nextSnapshot[f.path] = f.sha256;
      }
      localStorage.setItem(STORAGE_OTA_SNAPSHOT_KEY, JSON.stringify(nextSnapshot));
      if (data.commitHash) {
        localStorage.setItem(STORAGE_OTA_COMMIT_KEY, String(data.commitHash));
      }

      let safeVer = currentLocalVer;
      for (const candidateVer of [
        cleanVersionString(data.version || ''),
        cleanVersionString(remoteManifest?.version || ''),
        cleanVersionString(githubRemoteVersion || ''),
        BUNDLED_APP_VERSION
      ]) {
        if (candidateVer && compareVersions(candidateVer, safeVer) > 0) {
          safeVer = candidateVer;
        }
      }
      localStorage.setItem(STORAGE_INSTALLED_VER_KEY, safeVer);
      setInstalledVersion(safeVer);

      setIsUpdateAvailable(false);
      setPendingUpdateFilesCount(0);
      setUpdatedFilesList(changedFiles);
      setResultMessage({
        type: 'success',
        text: isEn
          ? `Update complete (v${safeVer}, commit ${data.commitHash}). Downloaded & replaced ${changedFiles.length} files (${data.totalTrackedFiles} verified). Restarting application...`
          : `Zaktualizowano aplikację do wersji v${safeVer} (commit ${data.commitHash || 'latest'}). Pobrano i podmieniono zmienionych plików: ${changedFiles.length} (zweryfikowano ${data.totalTrackedFiles} plików). Za chwilę nastąpi automatyczny restart aplikacji...`
      });

      setUpdateStepText(
        isEn ? '3/3 Restarting application...' : '3/3 Wykonywanie restartu aplikacji...'
      );
      setRestartCountdown(2);
    } catch (err: any) {
      setResultMessage({
        type: 'error',
        text:
          err?.message ||
          (isEn
            ? 'Could not complete update.'
            : 'Wystąpił błąd podczas pobierania aktualizacji.')
      });
    } finally {
      setIsUpdating(false);
      setUpdateStepText('');
    }
  };

  const handlePushToGitHub = async () => {
    if (isPushing || pushInFlightRef.current) return;
    pushInFlightRef.current = true;
    setIsPushing(true);
    setResultMessage(null);
    const effectiveRepo = githubRepo.trim() || 'mateosai777/Fluent-Buddy';
    const effectiveBranch = githubBranch.trim() || 'main';
    persistGitHubConfig(effectiveRepo, effectiveBranch, githubToken);

    setUpdateStepText(
      isEn
        ? `1-Click: Creating backup of previous release & pushing v${BUNDLED_APP_VERSION} to GitHub (${effectiveRepo}@${effectiveBranch})...`
        : `1-Klik: Automatyczna kopia zapasowa poprzedniego wydania + wysyłanie v${BUNDLED_APP_VERSION} na GitHub (${effectiveRepo}@${effectiveBranch})...`
    );

    try {
      const parsedGh = parseOwnerRepo(effectiveRepo) || {
        owner: 'mateosai777',
        repo: 'Fluent-Buddy'
      };

      if (isStandaloneAndroidApk()) {
        const pushed = await pushBundledFilesDirectlyToGitHubApi(
          parsedGh.owner,
          parsedGh.repo,
          effectiveBranch,
          githubToken.trim()
        );
        recordSuccessfulGitHubPush(BUNDLED_APP_VERSION);
        setResultMessage({
          type: 'success',
          text: `✅ 1-Klik wykonany: Utworzono kopię zapasową poprzedniego wydania (v${pushed.backedUpVersion}) i wysłano ${pushed.pushedCount} plików (v${BUNDLED_APP_VERSION}) bezpośrednio na GitHub (${parsedGh.owner}/${parsedGh.repo}@${effectiveBranch}, commit ${pushed.commitHash}). Telefon widzi już tę wersję!`
        });
        await fetchUpdateStatus(false);
        return;
      }

      const res = await fetch('/api/app-update/push-github', {
        method: 'POST',
        headers: getOtaAuthHeaders(true),
        body: JSON.stringify({
          repoUrl: effectiveRepo,
          branch: effectiveBranch,
          token: githubToken.trim(),
          previousVersionHint: githubRemoteVersion || undefined
        })
      });
      if (res.status === 401) {
        const authErr = await res.json().catch(() => ({}));
        setOtaAdminToken('');
        setShowGitHubConfig(true);
        setResultMessage({
          type: 'error',
          text:
            authErr?.error ||
            (isEn
              ? 'Admin passcode required. Unlock the update panel below before pushing.'
              : 'Wymagane hasło administratora aktualizacji. Odblokuj panel poniżej przed wysyłką na GitHub.')
        });
        return;
      }
      const text = await res.text();
      if (text.trim().startsWith('<')) {
        const pushed = await pushBundledFilesDirectlyToGitHubApi(
          parsedGh.owner,
          parsedGh.repo,
          effectiveBranch,
          githubToken.trim()
        );
        recordSuccessfulGitHubPush(BUNDLED_APP_VERSION);
        setResultMessage({
          type: 'success',
          text: `✅ 1-Klik wykonany: Utworzono kopię zapasową poprzedniego wydania (v${pushed.backedUpVersion}) i wysłano ${pushed.pushedCount} plików bezpośrednio na GitHub (${parsedGh.owner}/${parsedGh.repo}@${effectiveBranch}, commit ${pushed.commitHash}). Telefon widzi już najnowszą wersję v${BUNDLED_APP_VERSION}!`
        });
        await fetchUpdateStatus(false);
        return;
      }
      const data = JSON.parse(text);
      if (data.pushedToGitHub) {
        recordSuccessfulGitHubPush(BUNDLED_APP_VERSION);
        setResultMessage({
          type: 'success',
          text:
            data.message ||
            `✅ 1-Klik wykonany: Utworzono kopię zapasową poprzedniego wydania i wysłano v${BUNDLED_APP_VERSION} na GitHub (${effectiveRepo}@${effectiveBranch}).`
        });
        await fetchUpdateStatus(false);
        return;
      }

      // If server detected that the token lacks [✓] repo write permission (or is invalid), open GitHub panel immediately and show the exact fix
      if (data.tokenPermissionError) {
        setShowGitHubConfig(true);
        setResultMessage({
          type: 'error',
          text:
            data.message ||
            'Twój Token GitHub PAT nie posiada zaznaczonego uprawnienia [✓] repo (dlatego GitHub zwraca „Not Found”). Wygeneruj nowy token z zaznaczonym [✓] repo i wklej go poniżej.'
        });
        await fetchUpdateStatus(false);
        return;
      }

      // If git cli push did not push (e.g. token only in browser or git cli blocked), push directly via GitHub REST API in the same single click
      if (githubToken.trim()) {
        const pushed = await pushBundledFilesDirectlyToGitHubApi(
          parsedGh.owner,
          parsedGh.repo,
          effectiveBranch,
          githubToken.trim()
        );
        recordSuccessfulGitHubPush(BUNDLED_APP_VERSION);
        setResultMessage({
          type: 'success',
          text: `✅ 1-Klik wykonany: Utworzono kopię zapasową poprzedniego wydania (v${pushed.backedUpVersion}) i wysłano ${pushed.pushedCount} plików przez GitHub API (${parsedGh.owner}/${parsedGh.repo}@${effectiveBranch}, commit ${pushed.commitHash}). Telefon widzi już wersję v${BUNDLED_APP_VERSION}!`
        });
        await fetchUpdateStatus(false);
        return;
      }

      // Only if neither server nor browser has a GitHub PAT token configured, open the GitHub panel so user can paste it once
      setShowGitHubConfig(true);
      setResultMessage({
        type: 'info',
        text:
          data.message ||
          'Utworzono lokalną kopię zapasową wydania. Wklej poniżej jednorazowo Token GitHub PAT (ghp_...), aby aktywować automatyczną wysyłkę 1-Klik na GitHub.'
      });
      await fetchUpdateStatus(false);
    } catch (err: any) {
      setShowGitHubConfig(true);
      setResultMessage({
        type: 'error',
        text: err?.message || 'Nie udało się wysłać zmian na GitHub.'
      });
    } finally {
      pushInFlightRef.current = false;
      setIsPushing(false);
      setUpdateStepText('');
    }
  };

  const isGitHubOutdated =
    Boolean(githubRemoteVersion) &&
    compareVersions(BUNDLED_APP_VERSION, githubRemoteVersion) > 0;

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-7 border shadow-sm space-y-4 transition-all ${
        isUpdateAvailable
          ? 'border-emerald-400 dark:border-emerald-600 ring-2 ring-emerald-400/30'
          : 'border-indigo-200/80 dark:border-indigo-900/60'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 flex-1 min-w-0">
          {/* Interactive Refresh Icon Button — ONLY checks version availability on GitHub (never auto-updates!) */}
          <button
            type="button"
            onClick={handleCheckVersionOnly}
            disabled={isUpdating || isCheckingVersion}
            title={
              isEn
                ? 'Click icon to connect to GitHub and check if a newer version is available (does not auto-install)'
                : 'Naciśnij ikonkę, aby połączyć się z GitHub i sprawdzić dostępność nowej wersji (bez automatycznej instalacji)'
            }
            className={`relative w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm transition-all cursor-pointer group ${
              isUpdateAvailable
                ? 'bg-gradient-to-br from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white ring-4 ring-emerald-400/40'
                : 'bg-indigo-50 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400 border border-indigo-200/80 dark:border-slate-700'
            }`}
          >
            <RefreshCw
              className={`w-6 h-6 transition-transform ${
                isCheckingVersion
                  ? 'animate-spin'
                  : 'group-hover:rotate-180 duration-500'
              }`}
            />
            {isUpdateAvailable && (
              <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-amber-500 border-2 border-white dark:border-slate-900" />
              </span>
            )}
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                {isEn
                  ? '🔄 App Update & GitHub OTA Sync'
                  : '🔄 Aktualizacja Aplikacji (GitHub OTA & Auto-Restart)'}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-mono">
                v{installedVersion} · #{statusData?.git?.commitHash || 'head'}
              </span>
              {githubRemoteVersion && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono border ${
                    isGitHubOutdated
                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  }`}
                >
                  GitHub: v{githubRemoteVersion}
                </span>
              )}
              {isUpdateAvailable ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 animate-pulse">
                  {isEn
                    ? `✨ New version v${remoteManifest?.version || ''} available (${pendingUpdateFilesCount} files)`
                    : `✨ Dostępna nowa wersja v${remoteManifest?.version || ''} (${pendingUpdateFilesCount} plików)`}
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {isEn ? '✓ Up to date' : '✓ Aplikacja aktualna'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {isEn
                ? 'Click the refresh icon on the left to check GitHub for a new version (check-only). To install an available update, click the "Update & Restart" button.'
                : 'Naciśnij ikonkę odświeżania po lewej stronie, aby wyłącznie sprawdzić dostępność nowej wersji na GitHub. Aby pobrać i zainstalować wykrytą aktualizację, kliknij przycisk „Aktualizuj i zrestartuj”.'}
            </p>
          </div>
        </div>

        {/* Action Buttons: Row 1 (Update Status, Release Notes, GitHub Config) + Row 2 underneath (1-Click Backup + Push to GitHub) */}
        <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOneClickUpdateAndRestart}
              disabled={isUpdating || !isUpdateAvailable}
              className={`relative px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition-all ${
                isUpdateAvailable && !isUpdating
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/30 ring-4 ring-emerald-400/50 animate-pulse cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed shadow-none opacity-70'
              }`}
            >
              {isUpdateAvailable && !isUpdating && (
                <span className="flex h-2.5 w-2.5 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
                </span>
              )}
              <DownloadCloud className={`w-4 h-4 ${isUpdating ? 'animate-bounce' : ''}`} />
              <span>
                {isUpdating
                  ? isEn
                    ? 'Updating & Replacing...'
                    : 'Aktualizowanie...'
                  : isUpdateAvailable
                  ? isEn
                    ? `Update to v${remoteManifest?.version || ''}`
                    : `Aktualizuj i zrestartuj`
                  : isEn
                  ? 'Up to date'
                  : 'Aplikacja aktualna'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowReleaseNotes(prev => !prev)}
              className="px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FileCode className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>{isEn ? 'Release Notes' : '📋 Lista Zmian'}</span>
              {showReleaseNotes ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setShowGitHubConfig(prev => !prev)}
              className={`px-3 py-2.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                isGitHubOutdated
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>GitHub</span>
              {showGitHubConfig ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {!isStandaloneAndroidApk() && (
            <button
              type="button"
              onClick={handlePushToGitHub}
              disabled={isPushing}
              title={
                isEn
                  ? `1-Click: Create automatic backup of previous release and push v${BUNDLED_APP_VERSION} to GitHub`
                  : `1-Klik: Automatyczna kopia zapasowa (Backup) poprzedniej wersji + natychmiastowe wysłanie v${BUNDLED_APP_VERSION} na GitHub`
              }
              className={`w-full sm:w-auto px-4 py-2.5 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm ${
                isGitHubOutdated
                  ? 'bg-amber-600 hover:bg-amber-500 text-white ring-2 ring-amber-400/50 animate-pulse'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
              }`}
            >
              <UploadCloud className={`w-3.5 h-3.5 ${isPushing ? 'animate-bounce' : ''}`} />
              <span>
                {isPushing
                  ? isEn
                    ? 'Backing up & Pushing...'
                    : 'Backup + Wysyłanie...'
                  : isEn
                  ? `1-Click Backup + Push v${BUNDLED_APP_VERSION} to GitHub`
                  : `⚡ Backup + Wyślij v${BUNDLED_APP_VERSION} na GitHub`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Release Notes / Changelog Panel */}
      {showReleaseNotes && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <FileCode className="w-4 h-4 text-indigo-600" />
              <span>{isEn ? 'Application Release Notes & Version History' : '📋 Obszerny Release Notes — Historia Wersji i Lista Zmian'}</span>
            </h4>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
              Aktualna wersja: v{BUNDLED_APP_VERSION}
            </span>
          </div>

          <div className="space-y-3.5 max-h-[420px] overflow-y-auto pr-1">
            {RELEASE_HISTORY.map(rel => (
              <div
                key={rel.version}
                className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-indigo-600 text-white font-mono">
                      v{rel.version}
                    </span>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {rel.title}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {rel.date} · Build {rel.build}
                  </span>
                </div>

                <ul className="space-y-1 pl-4 list-disc text-xs text-slate-600 dark:text-slate-300">
                  {rel.changes.map((change, cIdx) => (
                    <li key={cIdx} className="leading-relaxed">
                      {change}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Warning banner when GitHub repo has an older version than the current release (1-Click Backup + Push!) */}
      {!isStandaloneAndroidApk() && isGitHubOutdated && (
        <div className="p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold">
                {isEn
                  ? `GitHub repository (${githubRepo}) still has v${githubRemoteVersion}, while current build is v${BUNDLED_APP_VERSION}! `
                  : `Na Twoim GitHubie (${githubRepo}) jest jeszcze wersja v${githubRemoteVersion}, a najnowsze wydanie to v${BUNDLED_APP_VERSION}! `}
              </span>
              <span>
                {isEn
                  ? 'Click the button once to automatically back up the previous release and push v' +
                    BUNDLED_APP_VERSION +
                    ' to GitHub.'
                  : 'Kliknij przycisk obok JEDEN RAZ — aplikacja automatycznie wykona kopię zapasową (Backup) wersji v' +
                    githubRemoteVersion +
                    ' i od razu wyśle v' +
                    BUNDLED_APP_VERSION +
                    ' na GitHub!'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handlePushToGitHub}
            disabled={isPushing}
            className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer shadow-sm"
          >
            <UploadCloud className={`w-3.5 h-3.5 ${isPushing ? 'animate-bounce' : ''}`} />
            <span>
              {isPushing
                ? 'Backup i wysyłanie...'
                : `⚡ Backup + Wyślij v${BUNDLED_APP_VERSION} na GitHub (1-Klik)`}
            </span>
          </button>
        </div>
      )}

      {/* Live Progress / Status Banner */}
      {updateStepText && (
        <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex items-center gap-3 text-xs font-bold text-indigo-900 dark:text-indigo-200">
          <RefreshCw className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
          <span>{updateStepText}</span>
        </div>
      )}

      {resultMessage && (
        <div
          className={`p-4 rounded-2xl border text-xs space-y-2.5 ${
            resultMessage.type === 'success'
              ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
              : resultMessage.type === 'error'
              ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-200'
              : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-2 font-bold leading-relaxed">
              {resultMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <span>{resultMessage.text}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {resultMessage.type !== 'success' &&
                /repo|token|not found|uprawnie/i.test(resultMessage.text) && (
                  <a
                    href="https://github.com/settings/tokens/new?scopes=repo&description=Fluent-Buddy-OTA"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[11px] flex items-center gap-1.5 shadow-sm transition-colors"
                  >
                    <span>🔑 Wygeneruj token z [✓] repo (1-Klik)</span>
                  </a>
                )}

              {restartCountdown !== null && (
                <button
                  type="button"
                  onClick={triggerApplicationRestart}
                  className="px-3 py-1 rounded-xl bg-emerald-600 text-white font-extrabold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restart ({restartCountdown}s)</span>
                </button>
              )}
            </div>
          </div>

          {updatedFilesList.length > 0 && (
            <div className="pt-1.5 border-t border-emerald-200/60 dark:border-emerald-800/60">
              <div className="text-[11px] font-extrabold mb-1 flex items-center gap-1">
                <FileCode className="w-3.5 h-3.5" />
                <span>
                  {isEn
                    ? `Replaced files (${updatedFilesList.length}):`
                    : `Pobrane i podmienione pliki (${updatedFilesList.length}):`}
                </span>
              </div>
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {updatedFilesList.map(file => (
                  <span
                    key={file}
                    className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-emerald-200 dark:border-emerald-800 font-mono text-[10px]"
                  >
                    {file}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expandable GitHub Repository Configuration & Manual Push/Pull Panel */}
      {showGitHubConfig && (
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  {isEn
                    ? 'GitHub Repository Configuration (Push & Pull OTA Updates)'
                    : 'Konfiguracja Repozytorium GitHub (Wysyłanie zmian i pobieranie aktualizacji OTA)'}
                </span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Provide your GitHub repository (e.g. username/fluent-buddy) and Personal Access Token with [✓] repo scope checked to push every build directly to GitHub.'
                  : 'Podaj adres repozytorium GitHub (mateosai777/Fluent-Buddy) oraz Token GitHub PAT (ghp_...) z zaznaczonym uprawnieniem [✓] repo (bez zaznaczonego [✓] repo GitHub zwraca „Not Found”).'}
              </p>
            </div>

            {statusData?.git?.lastCommitMessage && (
              <span className="text-[10px] font-mono px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                Git: {statusData.git.commitHash} · {statusData.trackedFilesCount} plików OTA
              </span>
            )}
          </div>

          {!isStandaloneAndroidApk() && (
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-bold text-slate-800 dark:text-slate-200">
                  {otaAdminToken ? (
                    <Unlock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  )}
                  <span>
                    {otaAdminToken
                      ? isEn
                        ? 'Update Panel Unlocked (in-memory session)'
                        : 'Panel aktualizacji odblokowany (sesja tylko w pamięci karty)'
                      : otaAuthConfigured === false
                      ? isEn
                        ? 'Set initial Admin Passcode (min. 8 characters)'
                        : 'Ustaw hasło administratora aktualizacji (min. 8 znaków)'
                      : isEn
                      ? 'Admin Passcode Required for OTA / GitHub / Backups'
                      : 'Odblokuj panel hasłem administratora (OTA / GitHub / Kopie)'}
                  </span>
                </div>
                {otaAdminToken && (
                  <button
                    type="button"
                    onClick={handleOtaAuthLogout}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                  >
                    {isEn ? 'Lock panel' : 'Zablokuj'}
                  </button>
                )}
              </div>

              {!otaAdminToken && (
                <form onSubmit={handleOtaAuthSubmit} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={otaPasscodeInput}
                    onChange={e => setOtaPasscodeInput(e.target.value)}
                    placeholder={
                      otaAuthConfigured === false
                        ? isEn
                          ? 'New admin passcode (min. 8 chars)'
                          : 'Nowe hasło administratora (min. 8 znaków)'
                        : isEn
                        ? 'Enter admin passcode'
                        : 'Wpisz hasło administratora'
                    }
                    autoComplete="current-password"
                    className="flex-1 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-600"
                  />
                  <button
                    type="submit"
                    disabled={otaAuthBusy || !otaPasscodeInput.trim()}
                    className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {otaAuthBusy
                      ? isEn
                        ? 'Checking...'
                        : 'Sprawdzam...'
                      : otaAuthConfigured === false
                      ? isEn
                        ? 'Set & Unlock'
                        : 'Ustaw i odblokuj'
                      : isEn
                      ? 'Unlock'
                      : 'Odblokuj'}
                  </button>
                </form>
              )}

              {otaAuthNotice && (
                <p
                  className={`text-[10px] font-medium ${
                    otaAuthNotice.type === 'error'
                      ? 'text-rose-600 dark:text-rose-400'
                      : otaAuthNotice.type === 'success'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {otaAuthNotice.text}
                </p>
              )}
              {otaAuthSource === 'env' && !otaAdminToken && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Passcode is configured via server environment (OTA_ADMIN_PASSCODE).'
                    : 'Hasło jest ustawione w konfiguracji serwera (OTA_ADMIN_PASSCODE).'}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isEn ? 'GitHub Repository (owner/repo)' : 'Repozytorium GitHub (login/nazwa)'}
              </label>
              <input
                type="text"
                value={githubRepo}
                onChange={e => setGithubRepo(e.target.value)}
                placeholder="np. mateosai777/Fluent-Buddy"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isEn ? 'Branch' : 'Gałąź (Branch)'}
              </label>
              <input
                type="text"
                value={githubBranch}
                onChange={e => setGithubBranch(e.target.value)}
                placeholder="main"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  {isEn ? 'GitHub Token (PAT with [✓] repo)' : 'Token GitHub PAT (z zaznaczonym [✓] repo)'}
                </label>
                <a
                  href="https://github.com/settings/tokens/new?scopes=repo&description=Fluent-Buddy-OTA"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  🔑 Generator tokenu [✓] repo ↗
                </a>
              </div>
              <input
                type="password"
                value={githubToken}
                onChange={e => {
                  setGithubToken(e.target.value);
                  persistGitHubConfig(githubRepo, githubBranch, e.target.value);
                }}
                placeholder="ghp_... (z uprawnieniem [✓] repo)"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white font-mono outline-none focus:border-indigo-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {statusData?.apk?.exists
                ? `📦 Release APK: FluentBuddy-Android.apk (${(
                    statusData.apk.sizeBytes /
                    (1024 * 1024)
                  ).toFixed(2)} MB) · v${installedVersion}`
                : '📦 Release APK: FluentBuddy-Android.apk gotowy'}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href="https://github.com/settings/tokens/new?scopes=repo&description=Fluent-Buddy-OTA"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 transition-colors"
              >
                <span>🔑 1. Otwórz GitHub z zaznaczonym [✓] repo</span>
              </a>

              <button
                type="button"
                onClick={handlePushToGitHub}
                disabled={isPushing}
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <UploadCloud className={`w-3.5 h-3.5 ${isPushing ? 'animate-bounce' : ''}`} />
                <span>
                  {isPushing
                    ? isEn
                      ? 'Backing up & Pushing to GitHub...'
                      : 'Backup poprzedniej wersji i wysyłanie na GitHub...'
                    : isEn
                    ? 'Backup Previous Release & Push to GitHub'
                    : '2. Kopia poprzedniego wydania + Wyślij na GitHub'}
                </span>
              </button>
            </div>
          </div>

          {/* Automatic Pre-GitHub Release Backups List */}
          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-extrabold text-slate-700 dark:text-slate-300">
                {isEn
                  ? '🛡️ Automatic Pre-GitHub Release Backups (/backups/releases & GitHub Tags):'
                  : '🛡️ Automatyczne kopie zapasowe poprzednich wydań (tworzone zawsze przed wysyłką na GitHub):'}
              </span>
              <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                {isEn ? 'Active rule: Backup before Push' : 'Reguła aktywna: Backup przed każdym Push'}
              </span>
            </div>
            {Array.isArray(statusData?.backups) && statusData!.backups!.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {statusData!.backups!.slice(0, 5).map(b => (
                  <button
                    key={b.fileName}
                    type="button"
                    onClick={() => handleDownloadBackup(b.fileName)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-[10px] font-mono text-slate-700 dark:text-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                    title={`Pobierz kopię zapasową wydania v${b.previousVersion} (${b.fileName})`}
                  >
                    <DownloadCloud className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>
                      v{b.previousVersion} → v{b.targetVersion} (
                      {(b.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Before sending a new release to GitHub, the previous release is automatically archived in /backups/releases/ and tagged on GitHub.'
                  : 'Przed każdą wysyłką nowej wersji na GitHub poprzedni release jest automatycznie archiwizowany w /backups/releases/ oraz oznaczany tagiem backup-vX.Y.Z na GitHubie.'}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
