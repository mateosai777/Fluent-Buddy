# Plan wdrożenia wersji v3.21.8

## 1. Zakres zmian w wersji v3.21.8

### A. Przycisk Odśwież (Refresh) w Aktualizacjach
- **Zmiana zachowania**: Naciśnięcie ikonki Odśwież (Refresh) w karcie **Aktualizacja Aplikacji** służy **wyłącznie do sprawdzenia dostępności nowej wersji** na GitHub i serwerze.
- **Działanie**: Aplikacja pobiera najnowszy manifest OTA, porównuje wersje i wyświetla komunikat o dostępności aktualizacji lub potwierdza, że wersja jest aktualna. Nie uruchamia już automatycznego pobierania ani podmiany plików w tle – instalacja wymaga celowego kliknięcia przycisku „Aktualizuj i zrestartuj”.

### B. Przemianowanie Pakietu Instalacyjnego Android
- Usunięcie oznaczenia „Samsung S22” z nazw plików, etykiet i kart informacyjnych.
- Nowa nazwa pliku instalacyjnego: `FluentBuddy-Android.apk` (zastępuje dawny `FluentBuddy-Samsung-S22.apk`), zachowując pełną kompatybilność z Androidem 8.0 do 15 (ARM64 / TWA).

### C. Dwujęzyczny Lektor AI i Płynne Przełączanie (PL <-> EN)
- **Problem**: Sztuczne brzmienie i kaleczenie polskiego akcentu przez anglojęzyczny syntezator mowy.
- **Rozwiązanie darmowe bez dodatkowych kosztów**: Wykorzystanie inteligentnego zarządzania głosami systemowymi (Web Speech API / Android Native TTS). Gdy Buddy odpowiada po angielsku, używa naturalnego głosu angielskiego (np. Google US English / En-GB HD), a gdy wykrywa wypowiedź po polsku lub wyjaśnienie gramatyczne, automatycznie dynamicznie przełącza silnik TTS na naturalny głos polski (`pl-PL`). Dzięki temu wyjaśnienia brzmią naturalnie i poprawnie fonetycznie.
- **Automatyczny powrót**: Prompt systemowy AI Buddy'ego został rozszerzony o instrukcję: gdy użytkownik mówi lub prosi o wyjaśnienie po polsku, Buddy tłumaczy regułę po polsku, po czym płynnie zachęca do powrotu do konwersacji po angielsku.

### D. Pamięć Buddy, Zainteresowania i Wyłapane Słowa (`fluent-buddy-memory-v1`)
- **Jak to działa**:
  1. **Pamięć długoterminowa**: Buddy w trakcie rozmów zapamiętuje kluczowe fakty o użytkowniku (cele nauki, zawód, ulubione tematy).
  2. **Zainteresowania**: Dodawane ręcznie lub wykrywane automatycznie kategorie tematyczne, które Buddy uwzględnia w scenariuszach rozmów.
  3. **Wyłapane słowa (Weakness Tracker)**: Automatycznie rejestrowane słowa i zwroty, w których użytkownik popełnił błędy gramatyczne lub fonetyczne, aby powracać do nich w formie inteligentnych powtórek w sekcji Espresso i Fiszki.
  4. **Przechowywanie**: Wszystkie dane pamięci są bezpiecznie zapisywane w przeglądarce (`localStorage` klucz `fluent-buddy-memory-v1`) z możliwością pełnego eksportu i importu kopii zapasowej w Ustawieniach.
