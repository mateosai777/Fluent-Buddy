# Tryb Samochodowy — Pełnoekranowy Kokpit „Kierowca” (100% Hands-Free)

Rozbudowa aplikacji Fluent Buddy o dedykowany moduł **Kierowca (Tryb Samochodowy)** stworzony do bezpiecznej, bezwzrokowej nauki mówienia po angielsku podczas prowadzenia samochodu. Moduł prowadzi głosowy trening *Polski zwrot → Twoja odpowiedź po angielsku → w razie błędu do 3 prób korekty („Powtórz za mną” ze zwolnieniem tempa do 0.8x) → przejście do kolejnego zwrotu* oraz obsługuje sterowanie komendami głosowymi i głosowe podsumowanie na koniec jazdy.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Poniższe decyzje projektowe zostały uzgodnione w fazie pytań i definiują dokładny zakres wdrożenia nowego modułu dla kierowcy:

- **Potwierdzona lokalizacja w aplikacji**: Dedykowana zakładka **„Kierowca”** w dolnym menu nawigacyjnym (oraz szybki skrót na ekranie startowym) otwierająca pełnoekranowy kokpit samochodowy.
- **Potwierdzony wybór puli przed ruszeniem**: Przed rozpoczęciem trasy kierowca wybiera poziom zaawansowania (**A1, A2, B1, B2, C1–C2** lub *Wszystkie*) oraz **kategorię tematyczną** (np. *Wszystkie kategorie*, *Życie codzienne*, *Biznes i praca*, *Podróż i hotel*, *Rozmowy towarzyskie*, *Rozwój osobisty*).
- **Potwierdzona pętla korekty wymowy (do 3 prób)**:
  1. Lektor PL wymawia zwrot po polsku i otwiera mikrofon (z kompensacją opóźnienia Bluetooth).
  2. Jeśli odpowiedź po angielsku jest poprawna — rozbrzmiewa akord sukcesu, zwrot zapala się na zielono, lektor EN potwierdza wzorzec i aplikacja przechodzi dalej.
  3. Jeśli odpowiedź jest błędna lub niepełna — **Próba 1/3**: lektor prosi o powtórzenie (*„Posłuchaj wzorca i powtórz za mną”*), odtwarza wzorzec EN w naturalnym tempie (0.95x), czeka na odpowiedź kierowcy i ocenia poprawność.
  4. Jeśli nadal występują błędy — **Próba 2/3 oraz 3/3**: lektor mówi *„Spróbujmy wolniej — powtórz wyraźnie za mną”*, odtwarza wzorzec EN w zwolnionym tempie (**0.80x**) i ponownie weryfikuje wymowę. Po 3 nieudanych próbach zwrot zostaje oznaczony do powtórki, a trener płynnie przechodzi do kolejnego zwrotu.
- **Potwierdzone funkcje specjalne dla kierowcy**:
  - **Komendy głosowe Hands-Free**: sterowanie głosem w trakcie nasłuchu (*„Dalej” / „Skip”*, *„Powtórz” / „Repeat”*, *„Podpowiedź” / „Hint”*, *„Pauza” / „Stop”*).
  - **Nocny kokpit OLED + blokada wygaszania ekranu (Screen Wake Lock API)**: ciemny, nieoślepiający interfejs z bardzo dużą czcionką i ogromnymi przyciskami dotykowymi ($\ge 72\text{px}$ wysokości) w dolnej strefie kciuka.
  - **Tryb Audio Samochodowego (Bluetooth HFP/A2DP + filtr hałasu kabiny)**: konfigurowalne opóźnienie otwarcia mikrofonu (450 ms) po sygnale dźwiękowym oraz podwyższony próg odcięcia szumu tła silnika/opon.
  - **Głosowe podsumowanie trasy przez lektora PL**: po zakończeniu sesji lektor PL odczytuje na głos wynik trasy (liczba opanowanych zwrotów, skuteczność za pierwszym razem oraz zwroty wymagające powtórki).

---

## 1. Overview & Core Concept

- **Co robi moduł**: Zamienia telefon umieszczony w uchwycie samochodowym (połączony przez Bluetooth lub Android Auto / AUX) w autonomicznego trenera językowego, który nie wymaga patrzenia na ekran ani odrywania rąk od kierownicy.
- **Dla kogo i w jakim kontekście**: Dla kierowcy w trasie lub podczas codziennych dojazdów do pracy, gdzie priorytetem jest 100% bezpieczeństwa na drodze, odporność na szum kabiny samochodowej oraz obsługa opóźnień zestawów głośnomówiących Bluetooth.
- **Kluczowa wartość**: Pełna automatyzacja pętli korekcyjnej (*PL → EN → „Powtórz za mną” w tempie 0.95x → „Powtórz wolniej” w tempie 0.80x → weryfikacja → kolejny zwrot*) połączona ze sterowaniem komendami głosowymi.

---

## 2. User Experience & Visual Design

### Krok po kroku: Przebieg sesji kierowcy

1. **Ekran Przed Ruszeniem (Pre-Drive Setup)**:
   - Wybór poziomu CEFR: duże, czytelne przyciski segmentowe **A1**, **A2**, **B1**, **B2**, **C1–C2** oraz **Wszystkie poziomy** (z licznikiem zwrotów w każdej puli).
   - Wybór kategorii tematycznej: kafelki kategorii (*Wszystkie*, *Codzienne*, *Biznes*, *Praca*, *Podróż*, *Towarzyskie*, *Osobiste*) oraz opcja filtrowania tylko zwrotów nieopanowanych.
   - Przełącznik **Kompensacja Bluetooth w aucie (450 ms + filtr szumu kabiny)** (domyślnie WŁĄCZONY) oraz wybór czasu na odpowiedź (**6s / 8s / 10s**).
   - Duży przycisk główny na dole ekranu: **„Ruszamy — Uruchom Tryb Kierowcy (Hands-Free)”**, który aktywuje blokadę wygaszania ekranu (`navigator.wakeLock.request('screen')`) i otwiera pełnoekranowy kokpit.
2. **Pełnoekranowy Kokpit Podczas Jazdy (Active Driving Cockpit)**:
   - Górny pasek stanu: wskaźnik aktywnej blokady ekranu (*Ekran stale włączony*), licznik trasy (*Zwrot X z Y · Poziom · Kategoria*) oraz przycisk wyciszenia dźwięków.
   - Centralny wyświetlacz HUD (Head-Up Display): bardzo duża czcionka ($28\text{px}$–$36\text{px}$) pokazująca aktualnie wypowiadaną kwestię lektora PL/EN, polskie znaczenie, a podczas korekty lub po zaliczeniu — angielski zwrot podświetlony na zielono.
   - Pasek rozpoznanych komend głosowych: dyskretna informacja o dostępnych komendach głosowych (*Powiedz po angielsku lub użyj komendy: „Podpowiedź”, „Powtórz”, „Dalej”, „Pauza”*).
   - Dolna strefa bezpieczeństwa (Natural Thumb Zone): 3 ogromne kafelki dotykowe ($\ge 76\text{px}$ wysokości), które kierowca może nacisnąć bez wpatrywania się w ekran:
     - **[ PODPOWIEDŹ / POWTÓRZ WZORZEC ]**
     - **[ PAUZA / WZNÓW TRASĘ ]**
     - **[ POMIŃ ZWROT (DALEJ) ]** oraz przycisk **[ ZAKOŃCZ JAZDĘ I ODSŁUCHAJ PODSUMOWANIE ]**.
3. **Ekran i Głosowe Podsumowanie Trasy (Post-Drive Voice Summary)**:
   - Po zakończeniu jazdy (lub wyczerpaniu kolejki) lektor PL automatycznie odczytuje na głos podsumowanie trasy (np. *„Trasa zakończona! Przećwiczyliśmy 12 zwrotów. Za pierwszym razem zaliczyłeś 9 zwrotów, a 3 zwroty przećwiczyliśmy w pętli powtórzeń. Świetna robota za kierownicą!”*).
   - Karta podsumowania wyświetla statystyki trasy oraz listę zwrotów, które sprawiły trudność, z możliwością uruchomienia kolejnej pętli.

### Stylistyka i Ergonomia Samochodowa

- **Kierunek estetyczny**: *Automotive Night Cockpit HUD* — głęboki, matowy grafitowo-czarny podkład (`#070B14` / `bg-slate-950`) zapobiegający odbiciom w przedniej szybie podczas jazdy nocą.
- **Paleta kolorów i sygnalizacja stanu**:
  - 60% Tło kokpitu: ciemny grafit OLED (`slate-950`).
  - 30% Powierzchnie strukturalne: wyraźnie oddzielone kafelki sterowania (`slate-900` z obrysem `slate-800`).
  - 10% Akcenty semantyczne (zawsze połączone z ikoną i etykietą tekstową):
    - Bursztynowy (`amber-400`) — Lektor PL zadaje pytanie / podpowiedź pierwszego słowa.
    - Szmaragdowy (`emerald-400`) — Mikrofon aktywny / Zaliczone na zielono.
    - Turkusowy (`teal-300`) — Wzorcowa wymowa Lektora EN (0.95x / 0.80x).
- **Typografia i czytelność z odległości ramienia ($60\text{–}80\text{ cm}$)**:
  - Główny zwrot na ekranie kokpitu: `clamp(1.65rem, 3.5vw, 2.5rem)`, pogrubiony, z równoważeniem wierszy (`text-balance`).
  - Liczniki czasu i postępu trasy: cyfry tabelaryczne (`tabular-nums`) zapobiegające drganiu układu podczas odliczania sekund.

---

## 3. Key Product Decisions & Trade-Offs

- **Decyzja 1: Kompensacja opóźnienia Bluetooth w samochodzie i filtr szumu kabiny**
  - *Wybrane podejście*: Dodanie bufora przełączania profilu audio Bluetooth (**450 ms** po zakończeniu mowy lektora i sygnale dźwiękowym przed startem mikrofonu) oraz podniesienie progu aktywacji głosu (VAD) w trybie samochodowym z `14%` do `22%`.
  - *Dlaczego*: Systemy multimedialne w autach (Bluetooth Hands-Free Profile / Android Auto) potrzebują ok. 350–450 ms na przełączenie strumienia z odtwarzania na mikrofon, a jednostajny szum opon i nawiewu nie powinien fałszywie przedłużać nagrywania.
- **Decyzja 2: Rozpoznawanie dwujęzycznych komend głosowych („Dalej”, „Powtórz”, „Podpowiedź”, „Pauza”)**
  - *Wybrane podejście*: Warstwa detekcji intencji głosowej analizująca transkrypcję w czasie rzeczywistym przed oceną zwrotu. Jeśli kierowca wypowie krótką komendę sterującą (po polsku lub angielsku: *„dalej / następny / skip / next”*, *„powtórz / jeszcze raz / repeat”*, *„podpowiedź / pierwsze słowo / hint”*, *„pauza / czekaj / pause / stop”*), moduł wykonuje akcję zamiast traktować wypowiedź jako błędną odpowiedź.
  - *Dlaczego*: Zapewnia 100% bezdotykową obsługę nawet wtedy, gdy kierowca kompletnie nie pamięta danego zwrotu i chce usłyszeć podpowiedź pierwszego słowa lub pominąć zwrot.
- **Decyzja 3: 3-stopniowa pętla korekty ze zwolnieniem tempa lektora (0.95x → 0.80x)**
  - *Wybrane podejście*: Maksymalnie 3 próby powtórzenia po błędnej odpowiedzi: Próba 1 w tempie naturalnym (`0.95x`), Próba 2 i 3 w tempie zwolnionym (`0.80x`) z podpowiedzią pierwszego słowa na ekranie, a po 3. próbie płynne przejście do następnego zwrotu.
  - *Dlaczego*: Chroni kierowcę przed frustracją i zablokowaniem sesji na trudnym zwrocie w trakcie prowadzenia auta, jednocześnie dając aż trzy pełne szanse na wyćwiczenie wymowy ze zwolnionym wzorcem.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architektura i przepływ komponentów

```
┌────────────────────────────────────────────────────────────────────────────┐
│                         Główny Stan Aplikacji (App)                        │
│  • Zarządzanie bazą zwrotów (A1–C2 + kategorie) i statystykami SRS         │
│  • Nawigacja dolnego paska (BottomNav) -> nowa zakładka „Kierowca” ('car') │
└──────────────────────────────────────┬─────────────────────────────────────┘
                                       │
                                       ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                 Widok Trybu Samochodowego (CarDriverView)                  │
├──────────────────────────────────────┬─────────────────────────────────────┤
│  1. Konfigurator Przed Trasą         │  2. Pełnoekranowy Kokpit Kierowcy   │
│  • Wybór poziomu: A1, A2, B1, B2,    │  • Screen Wake Lock API (blokada)   │
│    C1–C2 lub Wszystkie               │  • Wyświetlacz HUD (PL + EN + Live) │
│  • Wybór kategorii tematycznej       │  • 3 duże przyciski kciuka (>=76px) │
│  • Filtr hałasu i bufor Bluetooth    │  • Detektor komend głosowych        │
└──────────────────┬───────────────────┴──────────────────┬──────────────────┘
                   │                                      │
                   ▼                                      ▼
┌────────────────────────────────────────────────────────────────────────────┐
│             Silnik Pętli Głosowej Kierowcy & Audio (aiService)             │
│  [Krok 1: Lektor PL mówi zwrot] ──(bufor BT 450ms)──► [Krok 2: Nasłuch EN] │
│        │                                                      │            │
│        │◄──(Komenda: „Podpowiedź” / „Powtórz” / „Dalej”)──────┤            │
│        │                                                      ▼            │
│        │                                            [Ocena wymowy EN]      │
│        │                                              ├─► OK: Dzwonek C-dur│
│        │                                              │   + Wzorzec + Dalej│
│        │                                              └─► Błąd (Próba 1..3)│
│        │                                                  1. „Powtórz za   │
│        │                                                     mną” (PL)     │
│        │                                                  2. Wzorzec EN    │
│        │                                                     (0.95x / 0.8x)│
│        │                                                  3. Ponowny       │
│        │                                                     nasłuch i test│
│        ▼                                                                   │
│  [Krok Końcowy: Głosowe Podsumowanie Trasy odczytywane przez Lektora PL]   │
└────────────────────────────────────────────────────────────────────────────┘
```

### Model danych i stan sesji samochodowej

- **Identyfikator zakładki (`TabType`)**: Rozszerzenie typu nawigacji o `'car'` (domyślnie widoczny w dolnym pasku nawigacji z ikoną samochodu oraz dostępny z karty szybkiego startu na ekranie głównym).
- **Konfiguracja trasy (`CarModeConfig`)**: Zapisywana w pamięci lokalnej przeglądarki (`localStorage`), obejmująca wybrany poziom (`'A1' | 'A2' | 'B1' | 'B2' | 'C1_C2' | 'ALL'`), wybraną kategorię, czas oczekiwania na odpowiedź (`6 | 8 | 10` sekund), tryb kompensacji Bluetooth (`bluetoothDelayEnabled: boolean`) oraz aktywność komend głosowych (`voiceCommandsEnabled: boolean`).
- **Mapowanie interakcji i stanów kokpitu**:
  - *Przejście `setup` → `driving`*: Buduje zdeduplikowaną kolejkę zwrotów dla wybranego poziomu i kategorii, aktywuje `navigator.wakeLock.request('screen')`, wymusza strumień głośności mediów na Androidzie (`STREAM_MUSIC`) i uruchamia asynchroniczną pętlę głosową.
  - *Obsługa komend głosowych w trakcie nasłuchu*: Funkcja `detectDriverVoiceCommand(transcript)` rozpoznaje komendy:
    - `'hint'` (*„podpowiedź” / „hint” / „pierwsze słowo”*) → lektor PL mówi *„Pierwsze słowo to:”*, a lektor EN wymawia pierwsze słowo zwrotu i resetuje odliczanie czasu.
    - `'repeat'` (*„powtórz” / „repeat” / „jeszcze raz”*) → lektor odtwarza pytanie/wzorzec ponownie.
    - `'skip'` (*„dalej” / „następny” / „pomiń” / „skip” / „next”*) → natychmiastowe przejście do następnego zwrotu.
    - `'pause'` (*„pauza” / „czekaj” / „stop” / „pause”*) → wstrzymuje pętlę i lektor PL potwierdza: *„Pauza włączona”*.
  - *Przejście `driving` → `summary`*: Zwalnia mikrofon, oblicza statystyki trasy (liczba zwrotów zaliczonych w 1. próbie, zaliczonych po korekcie 1–3 oraz pominiętych), aktualizuje postęp SRS dla zaliczonych zwrotów i uruchamia funkcję `speakPolishCoachLine` z pełnym głosowym raportem z trasy.
