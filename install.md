# Instrukcja Instalacji i Wdrożenia — Fluent Buddy (AI English Speaking Coach)

Ten dokument opisuje krok po kroku pełną instalację, konfigurację oraz uruchomienie aplikacji **Fluent Buddy** w dwóch środowiskach:
1. **Wersja Web (Lokalnie na komputerze, na serwerze VPS / Cloud oraz jako aplikacja Desktop PWA)**
2. **Wersja na Smartfona (Android oraz iPhone / iPad — instalacja bezpośrednia PWA oraz opcjonalna budowa pakietu `.apk`)**

---

## Część 1: Instalacja i uruchomienie wersji Web (Komputer / Serwer)

Aplikacja składa się z frontendu **React 19 + Vite + Tailwind CSS** oraz serwera backendowego **Node.js + Express (`server.ts`)**, który pośredniczy w zapytaniach do **Google Gemini API** (obsługując model podstawowy, model zapasowy Fallback oraz dynamiczną listę modeli).

### 1.1. Wymagania wstępne
Przed rozpoczęciem upewnij się, że na komputerze lub serwerze zainstalowane są:
- **Node.js** w wersji **v20.x** lub nowszej (`node -v`)
- **npm** w wersji **v10.x** lub nowszej (`npm -v`)
- Przeglądarka obsługująca **Web Speech API** (zalecane: **Google Chrome**, **Microsoft Edge** lub **Safari**)
- Klucz API **Google Gemini** (można go wygenerować bezpłatnie w [Google AI Studio](https://aistudio.google.com/apikey))

### 1.2. Pobranie kodu i instalacja zależności
1. Sklonuj lub rozpakuj pliki projektu do wybranego folderu na dysku:
   ```bash
   git clone <adres-repozytorium> fluent-buddy
   cd fluent-buddy
   ```
2. Zainstaluj wszystkie wymagane pakiety npm:
   ```bash
   npm install
   ```

### 1.3. Konfiguracja zmiennych środowiskowych (`.env`)
Aplikacja pozwala na podanie klucza Gemini API na dwa sposoby:
- **Sposób A (na serwerze w pliku `.env`):** dzięki temu wszyscy użytkownicy otwierający aplikację mogą z niej korzystać od razu bez wpisywania własnego klucza.
- **Sposób B (bezpośrednio w interfejsie aplikacji w zakładce Ustawienia):** klucz zapisywany jest lokalnie w przeglądarce (`localStorage`) i weryfikowany na żywo (zielone podświetlenie = klucz poprawny, czerwone = błędny).

Aby skonfigurować klucz po stronie serwera, utwórz plik `.env` w głównym katalogu projektu:
```env
GEMINI_API_KEY=AIzaSyTwojKluczGeminiAPI...
PORT=3000
# Opcjonalnie: hasło administratora panelu aktualizacji OTA / GitHub / kopii zapasowych
OTA_ADMIN_PASSCODE=TwojeSilneHasloMin8Znakow
```

### 1.4. Uruchomienie w trybie deweloperskim
Aby uruchomić pełny serwer Express wraz z obsługą Vite na porcie `3000`:
```bash
npx tsx server.ts
```
Następnie otwórz w przeglądarce adres:
```
http://localhost:3000
```

### 1.5. Budowa wersji produkcyjnej (Production Build)
Aby zbudować zoptymalizowaną paczkę produkcyjną wraz z Service Workerem PWA (`dist/`):
```bash
npm run build
```
Po zakończeniu budowania uruchom serwer produkcyjny:
```bash
NODE_ENV=production npx tsx server.ts
```

### 1.6. Instalacja jako aplikacja na pulpicie komputera (Desktop PWA — Windows / macOS / Linux)
Dzięki zintegrowanemu manifestowi Web App Manifest i Service Workerowi aplikację można zainstalować bezpośrednio na pulpicie komputera:
1. Otwórz aplikację w przeglądarce **Google Chrome** lub **Microsoft Edge**.
2. Kliknij zielony przycisk **„Zainstaluj”** w górnym pasku aplikacji (lub ikonę monitora ze strzałką po prawej stronie paska adresu URL przeglądarki).
3. Potwierdź klikając **„Zainstaluj”**.
4. Aplikacja **Fluent Buddy** otworzy się we własnym oknie bez paska przeglądarki i utworzy skrót na Pulpicie / w Menu Start / w folderze Aplikacje.

---

## Część 2: Instalacja aplikacji na Smartfonie (Android oraz iOS)

Aplikacja **Fluent Buddy** jest w pełni zgodną aplikacją **PWA (Progressive Web App)**. Oznacza to, że po zainstalowaniu na telefonie:
- Posiada własną ikonę na ekranie głównym telefonu,
- Uruchamia się w trybie pełnoekranowym (`standalone`) bez paska adresu przeglądarki,
- Korzysta z mikrofonu telefonu oraz wbudowanych syntezatorów mowy (TTS).

> **Ważna uwaga dotycząca HTTPS:** Przeglądarki mobilne wymagają bezpiecznego połączenia **HTTPS** (np. udostępnionego adresu Cloud Run / Vercel / Render / tunelu ngrok), aby aktywować mikrofon (`Web Speech API`) oraz instalację PWA na telefonie.

---

### 2.1. Instalacja na telefonie z systemem Android (Google Chrome / Samsung Internet / Edge)

#### Metoda 1 — Przycisk bezpośrednio w aplikacji (Najszybsza)
1. Otwórz adres URL aplikacji w przeglądarce **Google Chrome** na telefonie z Androidem.
2. W górnym pasku nawigacyjnym aplikacji kliknij zielony przycisk **„Zainstaluj”** (lub przejdź do zakładki **Ustawienia ⚙** i kliknij wyróżnioną kartę **„Zainstaluj aplikację na telefonie”**).
3. Na ekranie pojawi się systemowe okno Androida z pytaniem **„Zainstalować aplikację Fluent Buddy?”**.
4. Stuknij **„Zainstaluj”**.
5. Po kilku sekundach ikona **Fluent Buddy** pojawi się na ekranie głównym oraz w szufladzie aplikacji Twojego telefonu (identycznie jak aplikacja ze Sklepu Play).

#### Metoda 2 — Przez menu przeglądarki Chrome
1. Otwórz aplikację w przeglądarce **Chrome** na Androidzie.
2. Stuknij ikonę menu **⋮ (trzy pionowe kropki)** w prawym górnym rogu przeglądarki.
3. Wybierz opcję **„Zainstaluj aplikację”** (lub **„Dodaj do ekranu głównego”**).
4. Potwierdź przyciskiem **„Zainstaluj”**.

---

### 2.2. Instalacja na telefonie iPhone lub tablecie iPad (iOS / iPadOS — Safari)

Na urządzeniach Apple instalacja PWA odbywa się przez systemową przeglądarkę **Safari**:
1. Otwórz adres URL aplikacji w przeglądarce **Safari** na iPhonie lub iPadzie.
2. Jeśli klikniesz przycisk **„Zainstaluj”** w aplikacji, wyświetli się czytelna instrukcja krok po kroku dla iOS.
3. Stuknij ikonę **Udostępnij** (kwadrat ze strzałką skierowaną w górę) znajdującą się na dolnym pasku narzędzi Safari.
4. Przewiń listę opcji w dół i wybierz **„Do ekranu początkowego”** (*Add to Home Screen*).
5. W prawym górnym rogu stuknij **„Dodaj”** (*Add*).
6. Ikona **Fluent Buddy** pojawi się na ekranie początkowym iPhone'a i po otwarciu będzie działać na pełnym ekranie jako osobna aplikacja.

---

### 2.3. Opcjonalnie: Wygenerowanie instalacyjnego pliku `.apk` na Androida (PWABuilder / Bubblewrap)

Jeśli chcesz uzyskać fizyczny plik instalacyjny **`.apk`** (np. do ręcznego przesłania na telefon lub publikacji w Google Play Store), możesz opakować działający adres HTTPS aplikacji w kontener **TWA (Trusted Web Activity)** w 2 minuty:

#### Sposób A — Graficzny generator PWABuilder (bez instalacji narzędzi)
1. Wejdź na stronę [https://www.pwabuilder.com](https://www.pwabuilder.com).
2. Wklej publiczny adres HTTPS swojej aplikacji **Fluent Buddy** i kliknij **Start**.
3. Kliknij **Package for stores** -> wybierz **Android** -> kliknij **Download Package**.
4. Otrzymasz gotowy, podpisany plik **`.apk`** (oraz `.aab`), który możesz skopiować na telefon z Androidem i zainstalować jednym kliknięciem.

#### Sposób B — Z wiersza poleceń przy użyciu `@bubblewrap/cli`
1. Zainstaluj oficjalne narzędzie Google Bubblewrap:
   ```bash
   npm i -g @bubblewrap/cli
   ```
2. Zainicjuj projekt Android TWA wskazując manifest swojej aplikacji:
   ```bash
   bubblewrap init --manifest https://<twoja-domena>/manifest.webmanifest
   ```
3. Zbuduj gotowy plik `.apk`:
   ```bash
   bubblewrap build
   ```
   W katalogu wygenerowany zostanie plik `app-release-signed.apk` gotowy do instalacji na każdym telefonie z Androidem.

---

## Część 3: Konfiguracja po pierwszym uruchomieniu (Web i Smartfon)

Po zainstalowaniu i otwarciu aplikacji przejdź do zakładki **Ustawienia (ikona koła zębatego ⚙ w prawym górnym rogu)**:

1. **Klucz Google Gemini API, Groq LPU i Modele:**
   - Wklej swój klucz API w polu **„Klucz API Gemini”** (lub opcjonalny darmowy klucz **Groq API `gsk_...`** w karcie *Silnik Rozmowy Voice*, aby włączyć tryb **Voice Turbo**). Pole automatycznie zweryfikuje klucz i **podświetli się na zielono**, gdy klucz jest prawidłowy (lub **na czerwono**, gdy klucz jest błędny).
   - Kliknij **„Odśwież listę dostępnych modeli”**, aby pobrać aktualne modele z API, a następnie wybierz **Podstawowy model Gemini** (np. `gemini-3.1-flash-lite`) oraz **Model zapasowy (Fallback)** (np. `gemini-3.8-flash`).
2. **Uprawnienia do mikrofonu i Głos AI:**
   - Przy pierwszym kliknięciu ikony mikrofonu w zakładce **AI Buddy** lub **Tryb samochodowy** zezwól aplikacji na dostęp do mikrofonu (*Allow while visiting the site*).
   - W sekcji **„Głos i Prędkość Lektora AI”** wybierz preferowany głos, ustaw suwak prędkości (`0.70x–1.30x`) i przetestuj go przyciskiem **„Testuj głos”**.
   - Ustaw płynny suwak **Czas ciszy przed odpowiedzią AI (Silence Timeout)** w zakresie **`1,0s – 6,0s`** (krok `0,2s`) dla trybu głośnomówiącego (*Hands-Free*).
3. **Własny Prompt dla AI Buddy i Tryb Samochodowy:**
   - W karcie **„Prompt dla AI Buddy”** możesz zaznaczyć okienko i wpisać własne instrukcje systemowe dla nauczyciela AI lub edytować wytyczne dla każdego z 4 trybów korekty na żywo.
   - W zakładce **Kierowca (Tryb samochodowy)** kliknij przycisk **`Info o trybach`** w nagłówku, aby zobaczyć pełny opis **Trenera Interaktywnego** (z akceptacją synonimów i korektą do 3 prób ze zwolnieniem `0.80x`) oraz **Radia w trasie** (z oddzielnym licznikiem osłuchania bez przesuwania kalendarza SRS).
   - Przy wysyłaniu własnych wydań na GitHub lub uruchamianiu aktualizacji OTA na serwerze odblokuj panel hasłem administratora (ustawionym przez `OTA_ADMIN_PASSCODE` lub jednorazowo w panelu — sesja trzymana jest wyłącznie w pamięci karty przeglądarki) oraz upewnij się, że token GitHub PAT (`ghp_...`) ma zaznaczone uprawnienie **`[✓] repo`**.
   - W sekcji **Ustawienia → Ocena mówienia** możesz wybrać surowość nowego wspólnego silnika oceny odpowiedzi (**Łagodny / Zrównoważony / Rygorystyczny**), niezależnie włączyć odrzucanie przy zgubionym przeczeniu oraz ustawić dzienny limit powtórek słówek **A0**.
