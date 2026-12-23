# 📱 Pakiet instalacyjny na Androida (`FluentBuddy-Android.apk` · `v3.30.0` · Build `4200`)

Wejdź w aplikacji w zakładkę **Ustawienia** (lub **Kierowca**) → kliknij **„📥 Pobierz i zainstaluj nowy plik APK (v3.30.0)”** (plik zapisze się jako `FluentBuddy-Android.apk`).

**Aktywny link przez który można wejść do aplikacji lub pobrać plik `.APK` bezpośrednio z przeglądarki:**  
👉 **`https://ais-dev-zmkm3usybkxtwbqoxp6lb4-524543330935.europe-west2.run.app`**

---

## 🚗 Jak dodać Fluent Buddy do Android Auto w Audi A4 B9.5 (2023 MIB3) — 3 kroki:

1. **Zainstaluj nowy plik `FluentBuddy-Android.apk` (`v3.30.0`)**: Sama aktualizacja OTA wewnątrz aplikacji aktualizuje tylko interfejs WWW, natomiast usługa samochodowa `CarMediaBrowserService` (w tym **3 przyciski akcji na ekranie auta: `Powtórz`, `Następny`, `Trudne`**, praca w tle z mikrofonem `FOREGROUND_SERVICE_MICROPHONE` na Androidzie 14+ oraz `webView.resumeTimers()`) jest rejestrowana w systemie Android dopiero podczas instalacji nowego pliku `.APK`.
2. **Włącz 2 opcje w Ustawieniach programisty Android Auto w telefonie**:
   - Otwórz **Ustawienia Android Auto** w telefonie → przewiń na sam dół i stuknij **10 razy w pole „Wersja”**, aby odblokować tryb programisty,
   - Kliknij menu **⋮** (prawy górny róg) → **Ustawienia programisty**,
   - Na samej górze ustaw **„Tryb aplikacji” (Application mode) ➔ „Deweloper”**,
   - Na samym dole zaznacz **„Nieznane źródła” (Unknown sources) ✓**.
3. **Zaznacz aplikację w „Dostosuj menu aplikacji”**:
   - Zamknij i ponownie otwórz ustawienia Android Auto → wejdź w **„Dostosuj menu aplikacji”** → zaznacz **Fluent Buddy ✓**.
   - Po sparowaniu z Audi MMI aplikacja automatycznie przejmuje kanał muzyczny (`CONTENT_TYPE_MUSIC` + `AUDIOFOCUS_GAIN` + niesłyszalny sygnał nośny PCM) i **wycisza radio samochodowe FM/DAB**, obsługuje sterowanie z kierownicy (`>>|`, `|<<`, `Play/Pause`) oraz 3 przyciski ekranowe (`Powtórz`, `Następny`, `Trudne`), działa stabilnie przy wygaszonym ekranie AMOLED (0 nitów) i po zablokowaniu telefonu, a w **Trenerze Interaktywnym** zalicza wyłącznie końcowy wynik rozpoznawania mowy (`isFinal`), wznawia mikrofon po pauzie i przy błędzie odtwarza wzorzec EN (od 2. próby wolniej w tempie `0.80x`).

