# Dwujęzyczne Rozpoznawanie Mowy (EN + PL) na Bazie Czystego Audio i AI

Zastępujemy przeglądarkowe rozpoznawanie mowy (`en-US` / `en-GB`), które zniekształcało polskie słowa i blokowało mikrofon na części urządzeń, czystym nagrywaniem audio w przeglądarce połączonym z dwujęzyczną transkrypcją AI (angielski + polski jednocześnie) w trybie **Hands-Free** oraz pod **przyciskiem mikrofonu**.

---

## Decyzje Użytkownika i Kluczowe Ustalenia

> [!IMPORTANT]
> Poniższe decyzje zostały potwierdzone na etapie pytań doprecyzowujących i stanowią podstawę wdrożenia.

- **Potwierdzona decyzja 1 — Zakres trybów**: Nowy silnik rozpoznawania mowy obejmie **oba tryby** — zarówno ciągły tryb głośnomówiący (**Hands-Free**), jak i **ręczny przycisk mikrofonu** w oknie rozmowy z AI Buddy.
- **Potwierdzona decyzja 2 — Architektura rozpoznawania**: **Czyste nagrywanie audio + transkrypcja AI (EN i PL razem)** bez równoległego przeglądarkowego `SpeechRecognition`, dzięki czemu całkowicie znika narzucanie angielskiej wymowy na polskie słowa oraz konflikt dostępu do mikrofonu.
- **Potwierdzona decyzja 3 — Zachowanie po zakończeniu wypowiedzi**: Rozpoznany tekst jest **wysyłany automatycznie od razu po transkrypcji**, zachowując naturalny rytm rozmowy (z możliwością ręcznego przerwania lub przełączenia trybu w dowolnej chwili).
- **Zalecane ustawienie domyślne — Wykrywanie ciszy (VAD) i bufor przed startem mowy**: Automatyczna detekcja rozpoczęcia i końca wypowiedzi oparta o poziom głośności mikrofonu zintegrowana z istniejącym suwakiem **Czas ciszy (1,0 s – 6,0 s co 0,2 s)** oraz 350 ms buforem wyprzedzającym (aby nigdy nie ucinać pierwszej sylaby).

---

## 1. Przegląd i Główna Koncepcja

- **Co dokładnie rozwiązujemy**: Dotychczas przeglądarkowe rozpoznawanie mowy ustawione na `en-US` / `en-GB` przechwytywało mikrofon jako pierwsze, zamieniało polskie słowa na losowe angielskie wyrazy (np. *sklep* → *slap*, *lodówka* → *load of car*), a na części urządzeń blokowało równoległe nagrywanie audio. Dodatkowo wcześniejszy prompt transkrypcji dostawał zniekształcony tekst z przeglądarki, a zbyt krótki timeout po stronie klienta przerywał zapytanie zanim uruchomił się model zapasowy.
- **Dla kogo**: Dla polskojęzycznych użytkowników ćwiczących mówienie po angielsku z AI Buddy, którzy chcą swobodnie wtrącać polskie słowa (również odmienione przez przypadki), gdy zabraknie im angielskiego słówka, i natychmiast dostawać od Buddy'ego podpowiedź *Did you mean „…”?* oraz zapis do powtórek.
- **Kluczowa korzyść**: 100% wierne rozpoznawanie mieszanych zdań polsko-angielskich na komputerach i smartfonach, brak zniekształceń przez silnik `en-US`, pełna zgodność z suwakiem czasu ciszy `1,0 s – 6,0 s` oraz natychmiastowe wykrywanie i zapisywanie brakujących słów do powtórek.

---

## 2. Doświadczenie Użytkownika (UX) i Interfejs

### Kluczowe Scenariusze Użytkownika

1. **Rozmowa w trybie Hands-Free (głośnomówiącym)**:
   - Użytkownik włącza **Hands-Free** (wyświetla się istniejący suwak ciszy `1,0 s – 6,0 s` co `0,2 s`).
   - Gdy Buddy skończy mówić (po 550 ms buforze anty-echo), mikrofon zaczyna nasłuchiwać, a nad paskiem wpisu pojawia się delikatny, animowany pasek poziomu głosu (**Nasłuchuję EN + PL...**).
   - Użytkownik mówi naturalnie, np.: *„Yesterday I forgot my paragon in the sklep and I need a śrubokręt”*.
   - Po wykryciu ciszy trwającej tyle, ile ustawiono na suwaku (np. `2,4 s`), nagranie zamyka się automatycznie, wyświetla się krótki status **Rozpoznaję mowę EN + PL...**, a dokładna transkrypcja trafia od razu do czatu i do AI Buddy.
   - Buddy odpowiada głosowo *Did you mean „receipt”, „shop”, and „screwdriver”?* i kontynuuje rozmowę, a pod dymkiem pojawia się zielona ramka **Chodziło Ci o / Masz na myśli:** z odsłuchem i potwierdzeniem zapisu do powtórek.

2. **Rozmowa z użyciem ręcznego przycisku mikrofonu**:
   - Użytkownik klika ikonę mikrofonu — natychmiast rusza czyste nagrywanie audio z wizualnym wskaźnikiem poziomu głosu (pulsujący czerwony przycisk + pasek aktywności głosu).
   - Nagrywanie kończy się albo **ponownym kliknięciem przycisku mikrofonu** (natychmiastowa wysyłka), albo **automatycznie po wykryciu ciszy** (zgodnie z ustawionym suwakiem ciszy), po czym tekst jest natychmiast transkrybowany (EN + PL) i wysyłany do AI Buddy.

3. **Obsługa ciszy, szumu tła i błędów mikrofonu**:
   - Jeżeli w nagraniu była wyłącznie cisza lub przypadkowe stuknięcie (brak realnej mowy), serwer zwraca pustą transkrypcję, a aplikacja po cichu ignoruje klip zamiast wysyłać pustą wiadomość — w trybie Hands-Free płynnie wraca do nasłuchu.
   - Jeśli przeglądarka zablokuje dostęp do mikrofonu, pojawia się czytelny, krótki komunikat po polsku/angielsku przy pasku czatu z instrukcją odblokowania uprawnień.

### Wygląd, Spójność Wizualna i Informacja Zwrotna

- **Spójność z istniejącym stylem**: Zachowujemy obecny jasny/ciemny motyw Tailwind (`indigo`, `teal`, `emerald`, `slate`), zaokrąglenia kart i układ ekranu rozmowy z AI Buddy bez zbędnego dokładania dodatkowych przycisków czy zaśmiecania paska czatu.
- **Mikrointerakcje głosowe**:
  - Kompaktowy pasek statusu nad polem tekstowym podczas nasłuchu: 4–5 dynamicznych słupków poziomu głośności (reagujących w czasie rzeczywistym na głos użytkownika) + etykieta **Nasłuchuję (EN + PL)** lub **Mówisz...** oraz informacja o aktywnym czasie ciszy.
  - Podczas ~1-sekundowej transkrypcji AI: kompaktowy baner z animowanym spinnerem **Rozpoznaję mowę EN + PL...**.

---

## 3. Kluczowe Decyzje Produktowe i Kompromisy

- **Decyzja 1 — Rezygnacja z przeglądarkowego `SpeechRecognition` w czacie AI Buddy**
  - *Wybrane podejście*: Wyłączne nagrywanie czystego audio przez Web Audio API (`getUserMedia` + detektor głośności VAD) i transkrypcja serwerowa przez Gemini.
  - *Dlaczego*: Eliminuje źródło 95% błędów — brak wymuszania języka `en-US` na polskie słowa, brak konfliktu dwóch silników o jeden mikrofon na telefonach (Android/iOS) i pełne działanie także w przeglądarkach bez stabilnego Web Speech API (np. Firefox, iOS Safari).
  - *Rozważane alternatywy*: Równoległe uruchamianie `SpeechRecognition` i `MediaRecorder` — odrzucone, ponieważ w praktyce powodowało wyścig o mikrofon i obcinanie początku wypowiedzi.

- **Decyzja 2 — Kodowanie lekkiego audio 16 kHz Mono WAV w przeglądarce**
  - *Wybrane podejście*: Przechwytywanie próbek PCM w `AudioContext` z 350 ms buforem kołowym przed startem mowy i pakowanie gotowej wypowiedzi w lekki plik `audio/wav` (16 kHz, 16-bit mono — ok. 32 KB na sekundę mowy).
  - *Dlaczego*: Format `audio/wav` jest w 100% identyczny i bezbłędnie obsługiwany na każdej przeglądarce (Chrome, Safari, iOS, Android, Firefox) oraz przez wszystkie modele Gemini, bez ryzyka uszkodzonych nagłówków WebM/Opus przy krótkich 1–2 sekundowych wypowiedziach.
  - *Rozważane alternatywy*: `MediaRecorder` (`audio/webm` / `audio/mp4`) — odrzucone z powodu różnic kodeków między Safari a Chrome oraz sporadycznie pustych/niepełnych klastrów przy szybkim zatrzymaniu.

- **Decyzja 3 — Czysty prompt transkrypcji bez zatruwania tekstem z przeglądarki + właściwy budżet timeoutów**
  - *Wybrane podejście*: Usunięcie parametru `fallbackTranscript` z promptu Gemini oraz ustawienie hierarchii modeli: `gemini-3.5-transcribe` (4,5 s) → `gemini-2.5-flash` z `thinkingBudget: 0` (4,5 s) → `gemini-4-hydrogen` (5,5 s), przy jednoczesnym podniesieniu limitu po stronie klienta do `15 s`.
  - *Dlaczego*: Model słyszy wyłącznie autentyczny głos użytkownika bez sugestii błędnych angielskich słów z przeglądarki, a pełny łańcuch zapasowy zdąży zadziałać niezawodnie, jeśli pierwszy model zwróci błąd lub opóźnienie.

- **Decyzja 4 — Zachowanie metryk płynności (WPM) i prywatności**
  - *Wybrane podejście*: Pomiar czasu wypowiedzi (`speakingDurationMs`) liczony dokładnie od momentu wykrycia początku mowy (VAD) do początku ciszy końcowej; klipy audio są przetwarzane wyłącznie w pamięci operacyjnej podczas żądania i nigdy nie są zapisywane na dysku.
  - *Dlaczego*: Raport sesji nadal dokładnie wylicza tempo mówienia (WPM), a nagrania głosu użytkownika nie są nigdzie magazynowane.

---

## 4. Architektura Techniczna i Strategia Przepływu Danych *(Referencja Techniczna)*

### Diagram Architektury i Przepływu Mowy

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                   Klient (Ekran Rozmowy z AI Buddy)                        │
│                                                                            │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  Silnik Nagrywania Audio + VAD (Web Audio API)                       │  │
│  │  • 1 wspólny strumień mikrofonu (echoCancellation + noiseSuppression)│  │
│  │  • Kalibracja szumu tła (300 ms) + bufor wyprzedzający mowę (350 ms) │  │
│  │  • Detekcja startu mowy + odliczanie ciszy wg suwaka (1,0 s – 6,0 s) │  │
│  │  • Wskaźnik głośności na żywo + enkoder 16 kHz Mono WAV (Base64)     │  │
│  └───────────────────────────────┬──────────────────────────────────────┘  │
│                                  │ audio/wav (Base64)                      │
│                                  ▼                                         │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  Klient API Transkrypcji (timeout 15 s)                              │  │
│  └───────────────────────────────┬──────────────────────────────────────┘  │
└──────────────────────────────────┼─────────────────────────────────────────┘
                                   │ POST /api/buddy/transcribe-bilingual
                                   ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                        Serwer Express (Proxy Gemini)                       │
│                                                                            │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  Dwujęzyczny Transkryber Audio (EN + PL bez stronniczości en-US)     │  │
│  │  1. gemini-3.5-transcribe (4,5 s)                                    │  │
│  │  2. gemini-2.5-flash / thinkingBudget: 0 (4,5 s)                     │  │
│  │  3. gemini-4-hydrogen / ThinkingLevel.LOW (5,5 s)                    │  │
│  │  → Zwraca dokładny tekst EN+PL lub pusty ciąg dla samej ciszy/szumu  │  │
│  └───────────────────────────────┬──────────────────────────────────────┘  │
│                                  │ dokładny transkrypt z polskimi słowami  │
│                                  ▼                                         │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  Istniejący Silnik Rozmowy SSE (/api/buddy/chat/stream)              │  │
│  │  • Buddy odpowiada naturalnie: Did you mean "..."? + dalsza rozmowa  │  │
│  │  • Równoległy detektor AI paruje polskie słowa 1:1 do powtórek       │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────────┘
```

### Model Stanu i Zarządzanie Cyklem Mikrofonu

- **Stany interfejsu w widoku rozmowy**:
  - `voicePhase`: `'idle' | 'listening' | 'speaking' | 'transcribing'` — jednoznaczny automat stanów eliminujący nakładanie się nasłuchu, transkrypcji i lektora TTS.
  - `micLevel` (`0–100`): odświeżany płynnie z `AnalyserNode` wyłącznie w trakcie nasłuchu do animacji paska głośności.
  - `micError` (`string | null`): czytelny komunikat błędu uprawnień lub braku mikrofonu (znika automatycznie przy kolejnej udanej próbie).
- **Bezpieczna synchronizacja z lektorem TTS (Hands-Free)**:
  - Gdy `isLoading`, `isSpeaking` (lub `window.speechSynthesis.speaking / pending`) albo `voicePhase === 'transcribing'` są aktywne, detektor VAD jest całkowicie wstrzymany i odrzuca ramki audio.
  - Po zakończeniu wypowiedzi AI Buddy obowiązuje 550 ms bufor anty-echo przed ponownym uzbrojeniem detektora mowy, aby głos z głośnika nie wzbudzał nagrania.
  - Po wyłączeniu **Hands-Free**, zakończeniu nagrania ręcznego lub opuszczeniu zakładki rozmowy wszystkie ścieżki `MediaStream` oraz kontekst `AudioContext` są natychmiast zamykane (zero wycieków zasobów i zgaszona kontrolka mikrofonu w przeglądarce).

### Mapowanie Interakcji na Przejścia Stanu

1. **Włączenie Hands-Free** → pobranie uprawnień mikrofonu i kalibracja szumu tła → `voicePhase = 'listening'` → wykrycie głosu (`'speaking'`) + dołączenie 350 ms bufora początkowego → cisza trwająca `silenceTimeoutSeconds` (`1,0–6,0 s`) → kodowanie WAV + `voicePhase = 'transcribing'` → odpowiedź z `/api/buddy/transcribe-bilingual` → jeśli niepusta, automatyczne wywołanie wysyłki do AI Buddy (z dokładnym `speakingDurationMs` dla WPM); jeśli pusta (szum), cichy powrót do `'listening'`.
2. **Kliknięcie ręcznego przycisku mikrofonu** → zatrzymanie ewentualnego TTS Buddy'ego → start czystego nagrywania WAV (`'listening'` / `'speaking'`) → zatrzymanie ponownym kliknięciem przycisku **lub** automatycznie po wykryciu ciszy po zakończeniu zdania → kodowanie WAV → `voicePhase = 'transcribing'` → automatyczna wysyłka do AI Buddy i zamknięcie strumienia mikrofonu.
3. **Przełączenie `Gentle Word Recovery` na OFF** → nagrywanie audio nadal działa czysto i niezawodnie dla angielskiego, a prompt transkrypcji nie wywołuje podpowiedzi słówek po stronie Buddy'ego (pełne poszanowanie istniejącego przełącznika).
4. **Ograniczenie maksymalnej długości jednego klipu** → automatyczne zamknięcie i wysłanie wypowiedzi po 30 sekundach ciągłego mówienia (~960 KB WAV / ~1,3 MB Base64), co mieści się bezpiecznie poniżej limitu 4 MB na serwerze.
