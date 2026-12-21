# Plan rozbudowy bazy A1–B1 (+300 zwrotów), audytu CEFR i powtórek z raportów tras

Rozbudowa bazy **Fluent Buddy** z 890 do **1190 unikalnych zwrotów** (po **+100** nowych praktycznych wyrażeń na poziomach **A1**, **A2** i **B1**), połączona z naprawą wykrytych błędów klasyfikacji CEFR oraz możliwością uruchomienia powtórki trudnych zwrotów bezpośrednio z zapisanego raportu trasy.

---

## Przegląd decyzji i potwierdzone założenia

> [!IMPORTANT] Poniższe decyzje zostały potwierdzone w Twoich odpowiedziach i wyznaczają pełny zakres tego etapu.

- **Wielkość rozbudowy:** **+300 nowych zwrotów** — po **100** na poziom **A1**, **100** na **A2** i **100** na **B1** (docelowo ok. 286 zwrotów na A1, 319 na A2 i 311 na B1 — realnie jeszcze więcej na A1/A2 po naprawie błędnych przypisań z C1/C2).
- **Priorytety tematyczne:**
  1. Życie codzienne, small talk i znajomi
  2. Podróże, hotel, restauracja i droga (auto, lotnisko, stacja, pyt. o drogę)
  3. Krótkie reakcje, potwierdzenia i pytania do płynnej rozmowy
- **Ulepszenia funkcjonalności:**
  1. **Pełny audyt jakości, duplikatów i błędnych poziomów CEFR** (wstępna analiza wykazała już poważne rozjechanie ręcznej mapy poziomów!).
  2. **Powtórki trudnych zwrotów wprost z raportów trasy** w zakładce **Raporty i Postępy** (uruchomienie kolejki w **Trybie samochodowym — Trener Interaktywny** jednym kliknięciem).
- **Domyślne założenie zachowujące bezpieczeństwo postępów:** Istniejące identyfikatory zwrotów, przy których użytkownik może mieć zapisany status *„Już umiem”* lub licznik *„Osłuchano w Radiu”*, nie są usuwane — duplikaty zastępowane są lub łączone bez utraty danych z pamięci przeglądarki.

---

## 1. Co wykryła analiza obecnej aplikacji? (Dlaczego same „nowe zwroty” to za mało)

Wstępny audyt bazy 890 zwrotów ujawnił **3 konkretne problemy**, które obecnie osłabiają naukę na poziomach A1–B1:

1. **Poważnie rozjechana mapa poziomów CEFR (`66` martwych reguł + błędne przypisania do C1/C2):**
   - Ze 196 wpisów ręcznej korekty poziomów aż **66 wskazuje na nieistniejące ID**.
   - Część prostych, codziennych zwrotów A1/A2 została błędnie wypchnięta na **C1 / C2** i **znika z filtrów A1–B1** — np.:
     - *„Is breakfast included?”* → obecnie **C1**
     - *„Can I pay contactless?”* → obecnie **C1**
     - *„Enjoy your meal!”* → obecnie **C1**
     - *„It looks like rain.”* → obecnie **C2**
     - *„I owe you one.”* / *„You're always welcome here.”* → obecnie **C1**
     - *„Break a leg!”* / *„Better late than never.”* → obecnie **C1**
2. **Nierówna gęstość kategorii na A1:**
   - Obecnie na A1 kategoria **Towarzyskie (`Social`)** ma tylko **18 zwrotów** (przy 62 w *Codziennych*), a **Praca** i **Podróże** odpowiednio 23 i 27. Na A2 i B1 każda kategoria ma 31–41 zwrotów, więc w dłuższych trasach samochodowych (25–50 pozycji) pula A1 szybko się wyczerpuje i włącza się tryb powtórek.
3. **Brak domknięcia pętli „Raport → Natychmiastowa powtórka błędów”:**
   - Raporty z **Trenera Interaktywnego** już zapisują dokładny wynik każdej próby, ale nie pozwalają jednym kliknięciem zebrać zwrotów oznaczonych jako **„Do powtórki”** lub **„Zaliczone po korekcie”** i uruchomić z nich krótkiej trasy poprawkowej w aucie.
4. **3 pary dokładnych duplikatów** w bazie (*„Is breakfast included?”*, *„Let me check my calendar.”*, *„Let's call it a day.”*).

---

## 2. Projekt rozbudowy +300 zwrotów (A1 / A2 / B1) i doświadczenie użytkownika

### Rozkład +300 nowych zwrotów (po 100 na poziom)

Każdy poziom otrzyma po 100 krótkich, naturalnych, **gotowych do mówienia na głos** zwrotów (dobranych pod rozpoznawanie mowy STT i rytm jazdy w aucie — bez długich, książkowych zdań), w proporcji dopasowanej do Twoich 3 priorytetów:

- **~35 zwrotów / poziom:** Życie codzienne, small talk, spotkania ze znajomymi (wyrównanie m.in. luki w *Towarzyskich A1*)
- **~35 zwrotów / poziom:** Podróże, hotel, restauracja, lotnisko, stacja benzynowa i droga (realne sytuacje kierowcy i turysty)
- **~30 zwrotów / poziom:** Krótkie reakcje, potwierdzenia, uprzejme prośby, pytania uzupełniające i „podtrzymywacze” rozmowy (kluczowe do przełamania blokady mówienia)

### Przykładowa progresja poziomów
- **A1 (+100):** krótkie, bezpośrednie frazy 2–6 słów (np. *„Table for two, please.”*, *„Where can I park?”*, *„Really? That's nice!”*, *„Hold on, please.”*, *„Is it far from here?”*).
- **A2 (+100):** naturalne zdania codzienne i pytania uprzejme (np. *„Could we sit by the window?”*, *„I think I took the wrong turn.”*, *„Sounds good to me.”*, *„How long does it take to get there?”*).
- **B1 (+100):** bardziej elastyczne reakcje, zwroty łączące i sytuacyjne w podróży / rozmowie (np. *„Do you mind if I check that?”*, *„We'd better head out soon.”*, *„I didn't quite catch what you said.”*, *„Could you recommend a local place to eat?”*).

### Kluczowe przepływy użytkownika

1. **Automatyczna aktualizacja bazy bez utraty postępów:**
   - Po wejściu do aplikacji nowe zwroty i poprawione poziomy CEFR automatycznie dołączają się do istniejącej kolekcji użytkownika, zachowując wszystkie dotychczasowe statusy *„Już umiem”*, daty powtórek SRS i liczniki *„Osłuchano w Radiu”*.
2. **Powtórka trudnych zwrotów wprost z raportu trasy:**
   - Otwierasz dowolny raport **Trenera Interaktywnego** w **Raporty i Postępy**.
   - W nagłówku sekcji **„Przebieg trasy w Trybie Samochodowym”**, gdy w raporcie są zwroty **„Do powtórki”** lub **„Zaliczone po korekcie”**, pojawiają się czytelne przyciski:
     - **„Powtórz trudne zwroty w aucie (N)”** — uruchamia od razu trasę **Trenera Interaktywnego** z kolejki złożonej wyłącznie z tych trudnych zwrotów (najpierw niezaliczonych *„Do powtórki”*, potem *„Po korekcie”*).
     - Opcjonalny przełącznik/przycisk **„Tylko niezaliczone (M)”**, jeśli w raporcie występują oba typy i chcesz skupić się wyłącznie na nieudanych.
   - Aplikacja przechodzi do **Trybu samochodowego** z gotowym banerem wybranej kolejki z raportu i przyciskiem **START** (bez automatycznego startu mikrofonu bez Twojego kliknięcia, żeby było bezpiecznie).
3. **Zachowanie spójności wizualnej:**
   - Wszystkie nowe elementy (przyciski powtórki w raporcie, baner aktywnej kolejki naprawczej w kokpicie startowym) korzystają z istniejących stylów Tailwind aplikacji (ciemny/jasny motyw, spójne ikony, zaokrąglenia i akcenty kolorystyczne `indigo` / `amber` / `rose`, bez dodatkowych okien dialogowych i bez zbędnych etykiet).
   - Przyciski reagują natychmiast, wyświetlają dokładną liczbę zwrotów w nawiasie, a w przypadku gdy wszystkie zwroty z raportu zostały zaliczone za 1. razem — nie zaśmiecają ekranu nieaktywnym przyciskiem.

---

## 3. Kluczowe decyzje produktowe i kompromisy

- **Naprawa i audyt mapy CEFR przed dodaniem nowych zwrotów:**
  - *Podejście:* Najpierw czyścimy 66 martwych wpisów, prostujemy błędne przypisania C1/C2 dla prostych zdań i sprawdzamy wszystkie istniejące zwroty pod kątem realnej trudności, poprawności językowej oraz dokładnych duplikatów.
  - *Dlaczego:* Dodawanie nowych zwrotów bez naprawy mapy pozostawiłoby bałagan w pulach A1–B1 (i nadal ukrywałoby proste zwroty hotelowo-restauracyjne pod poziomem C1).
  - *Alternatywa odrzucona:* Usunięcie całej mapy poziomów (odrzucone, bo część korekt z B1→B2 i B2→C1 jest trafna i cenna).
- **Bezpieczna obsługa 3 duplikatów bez kasowania ID:**
  - *Podejście:* Zamiast usuwać obiekty z listy (co mogłoby zerwać historię w `localStorage`), zduplikowane pozycje zostaną zamienione na unikalne, praktyczne odpowiedniki na właściwym poziomie albo wyraźnie oznaczone tak, by pula nie dublowała identycznych angielskich zdań w tej samej serii.
  - *Dlaczego:* Zero ryzyka utraty postępów w SRS i raportach.
- **Przejrzysty podział nowych pakietów + automatyczny test jakości:**
  - *Podejście:* Nowe 300 zwrotów zostanie zorganizowanych w czytelne, modularne pakiety dla A1, A2 i B1 i zweryfikowanych skryptem sprawdzającym: brak duplikatów tekstowych (case-insensitive / bez interpunkcji), unikalne ID, niepuste polskie tłumaczenia, konteksty, przykłady użycia oraz brak nieistniejących ID w mapie korekt CEFR.
  - *Dlaczego:* Łatwa rozbudowa w przyszłości (np. gdy później zechcesz dodać B2/C1) i pewność, że żaden zwrot nie ma błędu technicznego ani powtórki.
- **Ręczne potwierdzenie START po przejściu z raportu do Trybu samochodowego:**
  - *Podejście:* Kliknięcie *„Powtórz trudne zwroty w aucie”* przygotowuje niestandardową kolejkę w **Trybie samochodowym** i pokazuje wyraźny baner (*„Tryb poprawkowy z raportu: N zwrotów”* + możliwość wyjścia do pełnej puli), a nagrywanie rusza dopiero po kliknięciu **START**.
  - *Dlaczego:* Chroni przed niespodziewanym uruchomieniem mikrofonu/TTS, gdy przeglądasz raporty np. w cichym miejscu.

---

## 4. Architektura i strategia danych *(Referencja techniczna)*

```text
┌────────────────────────────────────────────────────────────────────────┐
│               ROZBUDOWANA I ZWERYFIKOWANA BAZA ZWROTÓW                 │
│  Istniejące zwroty (890, audyt CEFR + bez duplikatów)                  │
│  + Nowy pakiet A1 (+100) · A2 (+100) · B1 (+100) = 1190 zwrotów        │
│  (Codzienne/Small talk · Podróże/Hotel/Restauracja/Droga · Reakcje)    │
└───────────────────────────────┬────────────────────────────────────────┘
                                │ automatyczne scalenie po ID
                                │ (zachowanie statusów SRS i Radio)
                                ▼
┌────────────────────────────────────────────────────────────────────────┐
│         Pamięć lokalna aplikacji + Stan główny (App State)             │
│  • Lista zwrotów użytkownika (status, SRS, ekspozycja Radio)           │
│  • Historia zapisanych raportów tras (wyniki i transkrypcje STT)       │
│  • Tymczasowa kolejka poprawkowa z wybranego raportu                   │
└──────────────┬─────────────────────────────────────────┬───────────────┘
               │                                         │
               ▼                                         ▼
┌──────────────────────────────┐         ┌───────────────────────────────┐
│   Widok Raportu Trasy        │  klik   │   Tryb Samochodowy (Kierowca) │
│  • Filtry: 1. próba / Po     ├────────►│  • Wczytana kolejka trudnych  │
│    korekcie / Do powtórki    │         │    zwrotów z raportu          │
│  • Przycisk „Powtórz trudne  │         │  • Baner „Powtórka z raportu” │
│    zwroty w aucie (N)”       │         │    z możliwością resetu       │
│  • Przycisk „Tylko           │         │  • Start Trenera Interakt.    │
│    niezaliczone (M)”         │         │    po kliknięciu START        │
└──────────────────────────────┘         └───────────────────────────────┘
```

### Model danych i mapowanie interakcji
- **Nowe zwroty A1 / A2 / B1:** Każdy wpis ma unikalne ID, naturalny angielski zwrot, trafne polskie tłumaczenie (zoptymalizowane do czytania na głos przez lektora PL), krótki kontekst sytuacyjny, przykładowe zdanie użycia, kategorię oraz zweryfikowany poziom CEFR.
- **Kolejka naprawcza z raportu:** W stanie głównym aplikacji przechowywana jest opcjonalna lista identyfikatorów zwrotów oraz etykieta źródłowego raportu (np. nazwa i data trasy).
  - Kliknięcie przycisku powtórki w widoku raportu filtruje pozycje raportu według wybranego zakresu (`needs_review` oraz opcjonalnie `after_retry`), mapuje je do aktualnych obiektów zwrotów (włącznie z bezpiecznym dopasowaniem po tekście, jeśli zwrot był własny), ustawia kolejkę w stanie aplikacji i przełącza widok na **Tryb samochodowy** w trybie **Trener Interaktywny**.
  - W **Trybie samochodowym** użytkownik widzi baner potwierdzający wybraną listę z raportu oraz przycisk pozwalający wyczyścić tę listę i wrócić do standardowych filtrów puli.
  - Po zakończeniu lub rozpoczęciu standardowej jazdy kolejka raportowa może zostać wyczyszczona jednym kliknięciem, a sama trasa zapisze się już jako nowy raport w **Raporty i Postępy**.
- **Weryfikacja końcowa po wdrożeniu:** Automatyczny audyt bazy (liczba zwrotów per poziom i kategoria, 0 martwych ID w mapie CEFR, 0 dokładnych duplikatów) oraz sprawdzenie kompilacji i typów TypeScript.
