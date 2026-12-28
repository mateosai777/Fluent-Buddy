# Szczegółowy Plan Naprawy i Usprawnienia — Fluent Buddy (Prostym Językiem)

Ten dokument opisuje **każdą zmianę i usprawnienie** w taki sposób, aby było całkowicie zrozumiałe bez jakiejkolwiek wiedzy o programowaniu. Dla każdego punktu znajdziesz: **jak działa to dzisiaj (co było nie tak)**, **co dokładnie zmienimy**, **konkretny przykład z życia** oraz **co dzięki temu zyskasz**.

> [!IMPORTANT]
> **Potwierdzone decyzje przed rozpoczęciem prac:**
> - Najpierw wykonamy **wszystkie pilne naprawy (Etap P0)**, potem etapami **ważne usprawnienia nauki (Etap P1)**, a na końcu **drobne szlify (Etap P2)**.
> - Poziom surowości oceniania mówienia będzie **do Twojego wyboru** (*Łagodny / Zrównoważony / Rygorystyczny* + osobny przełącznik dla przeczeń typu *„not”*).
> - W planie uwzględniamy **3 wygodne przyciski w Android Auto**, **stabilny mikrofon przy zablokowanym ekranie telefonu Samsung Galaxy S22** oraz **zabezpieczenie funkcji aktualizacji aplikacji**.
> - Najwyżej w kolejce usprawnień znajdują się **osobny kalendarz powtórek dla słówek A0** oraz **współpraca czatu AI Buddy z kalendarzem powtórek**.
> - Każda wprowadzona paczka zmian automatycznie podniesie numer wersji aplikacji i będzie gotowa do wysłania na GitHub.

---

## Przegląd Całej Kolejności Prac

```text
┌──────────────────────────────────────────────────────────────────────┐
│ CZĘŚĆ 1 — PILNE NAPRAWY (P0): Fundament rzetelnej i bezpiecznej nauki│
│  1. Jeden sprawiedliwy „egzaminator” mówienia we wszystkich trybach  │
│  2. Uczciwy kalendarz powtórek (bez przeskakiwania na 30 dni w 1 min)│
│  3. Lepsza pamięć Twojego rozmówcy AI Buddy                          │
│  4. Stabilny tryb samochodowy (bez fałszywych zaliczeń i gubienia)   │
│  5. Przyciski na ekranie auta + bezpieczny mikrofon w kieszeni       │
│  6. Uczciwe statystyki wymowy i tempa mówienia                       │
│  7. Ochrona aktualizacji aplikacji przed osobami z zewnątrz          │
└────────────────────────────────┬─────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────┐
│ CZĘŚĆ 2 — WAŻNE USPRAWNIENIA NAUKI (P1)                              │
│  8. Osobny kalendarz powtórek dla pojedynczych słów (poziom A0)      │
│  9. Rozmowa z AI Buddy automatycznie aktualizuje powtórki            │
│ 10. Delikatniejsze znikanie polskiej podpowiedzi w aucie             │
│ 11. Ćwiczenie płynności „4 / 3 / 2” (mówienie coraz szybciej)        │
│ 12. Krótka rozgrzewka myślowa przed rozmową                          │
│ 13. Korekta jako podpowiedź do poprawy, nie tylko gotowiec           │
│ 14. Porządki w bazie zwrotów                                         │
└────────────────────────────────┬─────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────┐
│ CZĘŚĆ 3 — DODATKOWE ULEPSZENIA (P2)                                  │
│ 15. Czytelniejsze podsumowania postępów i drobne szlify z trasy      │
└──────────────────────────────────────────────────────────────────────┘
```

---

## CZĘŚĆ 1 — Pilne Naprawy (P0)

### 1. Jeden wspólny i sprawiedliwy „egzaminator” mówienia

- **Jak jest teraz (problem):**  
  W aplikacji działa obecnie aż **7 różnych sposobów sprawdzania**, czy dobrze powiedziałeś angielskie zdanie — osobno w Fiszkach, Treningu dziennym, Fast-Talk, Słuchawkach w kieszeni, szufladzie ze zwrotami, Trybie samochodowym i w czacie. Każdy „egzaminator” ocenia inaczej i bywa skrajnie pobłażliwy.
  - Przykład: masz powiedzieć *„I’m not out of the office.”* („Nie ma mnie poza biurem”), a mówisz **dokładnie odwrotnie**: *„I’m out of the office.”* („Jestem poza biurem”). Aplikacja daje Ci **92% i ZALICZONE!**
  - Przy większości zwrotów (1139 z 1190) możesz w ogóle nie powiedzieć ostatniego słowa, a i tak dostajesz zaliczenie.
  - Przy 61 z 63 zdań z przeczeniem możesz zgubić słowo *„not”*, a aplikacja i tak bije brawo.
- **Co dokładnie zmienimy:**  
  Stworzymy **jednego wspólnego egzaminatora**, z którego będzie korzystać **każde miejsce w aplikacji**. Ten egzaminator:
  1. Sprawdza **całe słowa**, a nie tylko fragmenty liter.
  2. Sprawdza **kolejność słów** (np. *„You can go?”* zamiast *„Can you go?”* nie przejdzie jako identyczne pytanie).
  3. Rozumie **normalne skróty i liczby** — więc *„I’m”* i *„I am”* oraz *„20”* i *„twenty”* traktuje tak samo (nie karze Cię za naturalną mowę).
  4. Rozumie **wykropkowane miejsca** (`…`) jako dowolne słowo, które sam wstawiasz (np. imię, miejsce, liczbę).
  5. **Wykrywa przeczenia** (*not, don’t, doesn’t, didn’t, never, no, can’t, won’t*) i porównuje, czy nie zmieniłeś sensu zdania na przeciwny.
  6. **Pokazuje Ci prosty powód**, jeśli odpowiedź nie przeszła — np. *„Zgubiłeś przeczenie: not”*, *„Brakuje końca zdania”*, *„Zamieniona kolejność słów”*.
- **Twój wybór poziomu surowości (ustawiasz w Ustawieniach):**
  - **Łagodny** — idealny na rozgadanie się. Akceptuje drobne potknięcia, a przy zgubionym przeczeniu obniża wynik i daje wyraźne ostrzeżenie zamiast surowego zera.
  - **Zrównoważony** *(polecany domyślnie)* — wymaga całych słów, dobrej kolejności i pilnuje przeczeń oraz końcówki zdania.
  - **Rygorystyczny** — tryb egzaminacyjny. Odrzuca odpowiedź przy zgubionym przeczeniu, braku ostatniego słowa lub przestawionej kolejności.
  - Dodatkowo dostaniesz osobny przełącznik: *„Zawsze odrzucaj odpowiedź, gdy zgubię przeczenie (np. not)”*.
- **Co dzięki temu zyskasz:**  
  Pewność, że kiedy aplikacja mówi „Świetnie, umiesz to!”, to naprawdę powiedziałeś poprawne zdanie o właściwym znaczeniu — i to niezależnie od tego, w której zakładce ćwiczysz.

---

### 2. Uczciwy i mądry kalendarz powtórek

- **Jak jest teraz (problem):**  
  System powtórek przypomina o zwrotach w odstępach **1 → 3 → 7 → 14 → 30 dni**. Niestety dziś ma cztery poważne luki:
  1. Jeśli powiesz ten sam zwrot **5 razy jednego dnia**, aplikacja natychmiast przeskakuje wszystkie poziomy i uznaje, że pamiętasz go na **30 dni** — mimo że minęło dopiero 5 minut!
  2. W Trybie samochodowym jedna dobra odpowiedź potrafi **dodać dwa kroki naraz**.
  3. Gdy się pomylisz i nie pamiętasz zwrotu, kalendarz **w ogóle nie cofa** go do częstszych powtórek — po prostu nic nie robi.
  4. Gdy zwrot dostanie etykietę „Opanowany”, **znika z codziennych powtórek na zawsze**, więc po miesiącu można go zwyczajnie zapomnieć.
- **Co dokładnie zmienimy:**
  1. **Limit raz dziennie:** Ten sam zwrot może wydłużyć swój odstęp (np. z 1 na 3 dni) **najwyżej raz dziennie** i tylko wtedy, gdy rzeczywiście był dziś do powtórki. Kolejne powtórzenia tego samego dnia utrwalają pamięć, ale nie „oszukują” kalendarza.
  2. **Jedno zaliczenie na rundę:** Każda ukończona runda w aucie liczy zwrot dokładnie raz.
  3. **Mądra reakcja na pomyłkę:** Jeśli zapomnisz zwrotu, aplikacja **skraca czas do kolejnej powtórki** (wraca szybciej, np. już jutro), żebyś mógł go naprawdę utrwalić.
  4. **Powrót „Opanowanych”:** Nawet dobrze znane zwroty wrócą na krótkie sprawdzenie po upływie wyznaczonego terminu (np. po 30 dniach), abyś ich nie tracił z pamięci.
- **Co dzięki temu zyskasz:**  
  Kalendarz powtórek zacznie działać tak, jak naprawdę działa ludzki mózg — bez sztucznego „nabijania” postępów i bez zapominania wcześniej nauczonych zwrotów.

---

### 3. Lepsza pamięć Twojego rozmówcy AI Buddy

- **Jak jest teraz (problem):**  
  AI Buddy ma notatnik z informacjami o Tobie, ale przed rozmową „zagląda” w niewłaściwe miejsca:
  - Po 40 rozmowach dostaje **najstarsze** słowa (nr 1–6), starą sesję (nr 26) i stare wyrażenia (nr 26–30) — jakby czytał pamiętnik sprzed miesięcy zamiast notatki z wczoraj.
  - Lista Twoich **powtarzających się błędów** (które aplikacja skrupulatnie zapisuje!) w ogóle **nie jest pokazywana** AI Buddy’emu przed rozmową, więc nie może Ci pomóc ich wyeliminować.
- **Co dokładnie zmienimy:**
  1. Przed każdą rozmową Buddy dostanie **najświeższe** zapisane słowa, **ostatnie** tematy rozmów i najnowszą sesję.
  2. Do notatki trafią również Twoje **powtarzające się błędy** — dzięki temu Buddy może naturalnie wplatać sytuacje w rozmowie, w których przećwiczysz właśnie to, z czym najczęściej się mylisz.
- **Co dzięki temu zyskasz:**  
  Poczucie, że rozmawiasz z prawdziwym nauczycielem, który pamięta, o czym mówiliście wczoraj i nad jakimi błędami obecnie pracujecie.

---

### 4. Stabilny i dokładny Tryb Samochodowy

- **Jak jest teraz (problem):**  
  Audyt wykrył 25 drobnych i poważniejszych problemów w jeździe. Trzy są krytyczne:
  1. **Przedwczesne zaliczanie w pół zdania:** Gdy telefon dopiero *zgaduje*, co mówisz (zanim skończysz zdanie), aplikacja potrafi już „zatrzasnąć” zaliczenie. Przykład z audytu: miałeś powiedzieć słowo *„table”* („stół”), a przez ułamek sekundy mikrofon usłyszał *„room”* („pokój”) — aplikacja uznała to za **86% i zaliczone!**
  2. **Zacinający się mikrofon po pauzie:** Kiedy włączysz pauzę (np. na rozmowę lub telefon) i potem wznowisz naukę, mikrofon potrafi już nie zacząć słuchać ponownie.
  3. **Gubienie i podwójne przeskakiwanie na przyciskach kierownicy:** Naciśnięcie „Następny / Poprzedni” na kierownicy potrafi albo nie zadziałać, gdy lektor czyta wzór zdania, albo przeskoczyć dwa zwroty naraz.
- **Co dokładnie zmienimy:**
  1. **Ocena dopiero po dokończeniu zdania:** Aplikacja poczeka, aż przestaniesz mówić i mikrofon odda pełne, ostateczne zdanie — dopiero wtedy zdecyduje, czy jest zaliczone.
  2. **Pewny powrót mikrofonu po pauzie:** Po każdym wznowieniu nauki lub zakończeniu innej czynności mikrofon zostanie uruchomiony na czysto od nowa i pokaże wyraźny znak, że słucha.
  3. **Przyciski kierownicy zawsze posłuszne:** Każde kliknięcie wykona dokładnie **jedną** akcję — nawet wtedy, gdy lektor akurat czyta wzorcowe angielskie zdanie (najpierw grzecznie go wyciszy, potem od razu przejdzie dalej).
- **Co dzięki temu zyskasz:**  
  Bezpieczną, płynną naukę podczas jazdy bez odrywania rąk od kierownicy i bez irytacji, że aplikacja „zaliczyła bzdurę” albo przestała Cię słuchać.

---

### 5. Wygodniejszy Android Auto i mikrofon przy zablokowanym telefonie (Samsung S22)

- **Ważna informacja o ekranie za kierownicą (Audi Virtual Cockpit):**  
  System Android pozwala rysować pełny obraz na ekranie między zegarami **wyłącznie aplikacjom nawigacyjnym** (takim jak Mapy Google). Żadna aplikacja do nauki języków nie może tam wyświetlić pełnej listy czy przycisków — to ograniczenie samego systemu Android i Audi, nie błąd aplikacji. Nadal możesz jednak widzieć tam aktualny tekst zwrotu jako tytuł „utworu”.
- **Co dokładnie zmienimy tam, gdzie system na to pozwala:**
  1. **3 szybkie przyciski na ekranie centralnym auta:** Obecnie nie ma tam żadnego dodatkowego przycisku. Dodamy trzy duże, bezpieczne podczas jazdy przyciski:
     - **Powtórz** — jeszcze raz odczyta bieżący zwrot,
     - **Następny** — od razu przeskoczy dalej,
     - **Trudne** — oznaczy zwrot do częstszej powtórki, bez patrzenia w telefon.
  2. **Stabilne słuchanie w kieszeni (zablokowany ekran S22):** W nowszych wersjach Androida system potrafi po cichu wyłączyć mikrofon aplikacji, gdy ekran telefonu jest zgaszony, jeśli nie jest ona wyraźnie oznaczona jako *aktywnie używająca mikrofonu*. Dodamy to oficjalne oznaczenie w wersji na Androida (po wprowadzeniu zmian trzeba będzie jednorazowo zainstalować nowy plik instalacyjny `.apk` i przetestować jazdę z zablokowanym ekranem).
- **Co dzięki temu zyskasz:**  
  Wygodną obsługę lekcji prosto z dużego ekranu w Audi oraz dużo większą pewność, że telefon nie przestanie Cię słyszeć, gdy schowasz go zablokowanego do kieszeni lub schowka.

---

### 6. Uczciwe statystyki wymowy, tempa i poziomu (np. C1)

- **Jak jest teraz (problem):**  
  Jeśli podczas ćwiczenia wpiszesz 14 słów **z klawiatury** zamiast powiedzieć je na głos, aplikacja potrafi potraktować to jak wzorową wypowiedź ustną i przyznać świetne tempo mówienia, wysoką ocenę wymowy i poziom **C1**.
- **Co dokładnie zmienimy:**  
  Wprowadzimy prostą zasadę: **wyniki dotyczące mówienia** (tempo słów na minutę, ocena wymowy, szacowany poziom ustny) będą liczone **wyłącznie wtedy, gdy rzeczywiście użyłeś mikrofonu**. Jeśli pisałeś z klawiatury, odpowiedź nadal sprawdzi poprawność zdania, ale wyraźnie oznaczy, że nie było nagrania głosu i nie zawyży statystyk wymowy.
- **Co dzięki temu zyskasz:**  
  Prawdziwy obraz Twoich postępów w mówieniu — bez „prezentów” od klawiatury.

---

### 7. Zabezpieczenie funkcji aktualizacji aplikacji (bezpieczeństwo)

- **Jak jest teraz (problem):**  
  Funkcje na serwerze odpowiedzialne za **pobieranie aktualizacji** oraz **wysyłanie zmian na GitHub** nie wymagają obecnie żadnego hasła ani logowania i mogą przyjmować polecenia z dowolnej strony internetowej oraz z dowolnego podanego adresu źródłowego. W praktyce oznacza to, że ktoś z zewnątrz (jeśli poznałby adres serwera) mógłby spróbować nadpisać pliki aplikacji niepożądanymi danymi.
- **Co dokładnie zmienimy (prostym językiem):**
  1. **Zamknięcie na klucz:** Aktualizowanie plików oraz wysyłanie zmian na GitHub będzie wymagało **hasła administratora** (sprawdzanego wyłącznie przez serwer, nigdy nie zapisywanego w jawnej postaci w przeglądarce). Przy pierwszym użyciu bez skonfigurowanego hasła aplikacja pokaże jednorazowy formularz jego ustawienia.
  2. **Tylko zaufane źródło:** Serwer przyjmie aktualizacje wyłącznie z bezpiecznych adresów (HTTPS) Twojego własnego repozytorium GitHub — odrzuci każde inne źródło.
  3. **Tylko właściwy folder:** Każdy pobierany plik zostanie sprawdzony, czy trafia dokładnie do katalogu aplikacji, a nie w inne miejsce na serwerze.
  4. **Tylko Twoje urządzenia:** Zablokujemy przyjmowanie poleceń aktualizacji z obcych stron internetowych — dostęp będzie miała tylko sama aplikacja i Twój telefon z zainstalowanym pakietem Android.
- **Co dzięki temu zyskasz:**  
  Spokój, że nikt niepowołany nie podmieni plików aplikacji ani nie uruchomi niechcianej wysyłki na Twoje konto GitHub.

---

## CZĘŚĆ 2 — Ważne Usprawnienia Nauki (P1)

Po zamknięciu i sprawdzeniu wszystkich napraw z Części 1, wdrożymy ulepszenia nauki — zaczynając od **dwóch, które wskazałeś jako najważniejsze**.

### 8. ★ Priorytet P1: Osobny kalendarz powtórek dla słówek A0

- **Jak jest teraz:**  
  Pojedyncze słowa (np. wyłapane z rozmowy) są oddzielone na poziomie **A0**, ale nie mają własnej daty kolejnej powtórki. Albo wiszą w jednym worku, albo łatwo o nich zapomnieć.
- **Co się zmieni:**  
  Każde słówko A0 dostanie **własną datę powtórki**, własny licznik na dziś (oddzielny od pełnych zwrotów A1–C2) oraz będzie podlegać tym samym uczciwym zasadom kalendarza (maks. 1 awans dziennie i szybszy powrót po błędzie).
- **Co zyskasz:**  
  Pojedyncze trudne wyrazy z rozmów nie będą mieszać się ze zdaniami, ale też nigdy nie zginą — wrócą dokładnie wtedy, gdy możesz zacząć je zapominać.

---

### 9. ★ Priorytet P1: Rozmowa z AI Buddy automatycznie zasila powtórki

- **Jak jest teraz:**  
  Możesz ćwiczyć godzinę w swobodnej rozmowie z AI Buddy, używać poprawnie trudnych zwrotów z listy albo ciągle robić w nich błąd — a Twój kalendarz powtórek **w ogóle o tym nie wie**.
- **Co się zmieni:**  
  Po Twojej wypowiedzi w rozmowie aplikacja sprawdzi, czy użyłeś zwrotu (lub słowa) z Twojej listy:
  - jeśli użyłeś go **poprawnie** — zaliczy powtórkę (z zachowaniem zasady maks. 1 awans dziennie);
  - jeśli popełniłeś w nim **błąd** — odnotuje to i szybciej przypomni ten zwrot w codziennych powtórkach.
- **Co zyskasz:**  
  Rozmowa przestanie być „obok” fiszek — stanie się naturalnym i najlepszym sposobem na zaliczanie powtórek.

---

### 10. Stopniowe znikanie polskiej podpowiedzi w Trybie samochodowym

- **Dlaczego to ważne:** Jeśli zawsze najpierw widzisz/słyszysz gotowe polskie tłumaczenie, mózg przyzwyczaja się do ciągłego tłumaczenia słowo w słowo.
- **Co się zmieni:** Dla zwrotów, które znasz już coraz lepiej, polska podpowiedź będzie stopniowo wygaszana (np. najpierw pełna, potem krótkie skojarzenie/podpowiedź sytuacyjna, a na końcu samo myślenie po angielsku). W każdej chwili możesz ją przywołać jednym dotknięciem.

---

### 11. Ćwiczenie płynności „4 / 3 / 2”

- **Na czym polega:** Jedna z najskuteczniejszych metod z nauki języków. Opowiadasz tę samą krótką historię **trzy razy**:
  - najpierw masz na nią **4 minuty** (na spokojnie),
  - potem tę samą historię opowiadasz w **3 minuty** (płynniej),
  - na koniec w **2 minuty** (szybko i naturalnie, bez zatrzymywania się).
- *(Dla krótszych sesji możesz też wybrać szybki wariant np. 90 / 60 / 45 sekund).*
- **Co zyskasz:** Wyraźne przyspieszenie mówienia i mniej „yyy…” bez konieczności uczenia się nowych słówek.

---

### 12. Krótka rozgrzewka myślowa przed rozmową

- **Jak jest teraz:** Od razu zaczynasz rozmowę z AI Buddy „na zimno”.
- **Co się zmieni:** Opcjonalne 20–30 sekund przygotowania przed startem: temat rozmowy + 3 pomocne zwroty, które warto wpleść + jedno pytanie na start, żebyś od razu wiedział, co powiedzieć.
- **Co zyskasz:** Mniejszy stres przed odezwaniem się i bogatsze zdania już od pierwszej wypowiedzi.

---

### 13. Korekta jako podpowiedź do samodzielnej poprawy

- **Jak jest teraz:** Przy błędzie od razu dostajesz gotową poprawną wersję.
- **Co się zmieni:** Opcjonalny tryb, w którym aplikacja najpierw daje krótką wskazówkę (np. *„Sprawdź czasownik przy podawaniu wieku”*) i daje Ci szansę **samemu się poprawić** — dopiero potem pokazuje gotową odpowiedź.
- **Co zyskasz:** Mózg zapamiętuje poprawkę znacznie głębiej, gdy sam do niej dojdzie.

---

### 14. Porządki i przegląd bazy zwrotów

- **Co się zmieni:** Jednorazowe uporządkowanie drobnych nieścisłości w danych (np. wykryte w audycie pary ze słowami o podobnym znaczeniu, opisy i przykłady użycia) bez kasowania żadnych Twoich postępów ani własnych zwrotów.

---

## CZĘŚĆ 3 — Dodatkowe Szlify (P2)

- Czytelniejsze podsumowania trendów (np. pokazanie, ile realnych błędów wyeliminowałeś z miesiąca na miesiąc).
- Drobne poprawki wygody ekranów wynikające bezpośrednio z testów drogowych na **Samsung Galaxy S22** i **Audi A4 B9.5 MIB3**.
- Uporządkowanie podpowiedzi ekranowych tak, aby wszystko było zrozumiałe jednym rzutem oka.

---

## Bezpieczny Sposób Realizacji (Krok po Kroku)

Aby nic nie popsuć w Twoich dotychczasowych danych i łatwo sprawdzać postępy, będziemy pracować małymi, sprawdzonymi krokami:

1. **Paczka 1 (P0):** Wspólny egzaminator mówienia (z wyborem surowości) + zabezpieczenie statystyk mówienia (`hadSpeech`).
2. **Paczka 2 (P0):** Uczciwy kalendarz powtórek + lepsza pamięć AI Buddy (najnowsze sesje i powtarzające się błędy).
3. **Paczka 3 (P0):** Poprawki Trybu samochodowego + 3 przyciski Android Auto + mikrofon w tle na Androida (potem nowa kompilacja pliku `.apk` do testu na S22).
4. **Paczka 4 (P0):** Ochrona hasłem i kontrola źródeł dla aktualizacji OTA oraz wysyłki na GitHub.
5. **Paczka 5 (P1):** Osobny kalendarz powtórek dla A0 + połączenie rozmów AI Buddy z powtórkami.
6. **Paczka 6 (P1/P2):** Pozostałe ulepszenia nauki (4/3/2, rozgrzewka, korekta jako podpowiedź, zanikanie polskiej podpowiedzi, porządki w bazie).

**Po każdej paczce:** aplikacja zostanie sprawdzona pod kątem błędów, przetestowana na rzeczywistych przykładach (m.in. zdanie *„I’m not out of the office.”*), podniesiemy jej numer wersji, zaktualizujemy dokumentację oraz przygotujemy przycisk do wysłania zmian na GitHub. Wszystkie Twoje dotychczasowe zwroty i postępy pozostaną bezpiecznie zachowane.

---

## Komentarz Ekspercki: Perspektywa Programisty i Lingwisty

### Opinia doświadczonego programisty (architektura, jakość i bezpieczeństwo)

Z inżynierskiego punktu widzenia wyniki audytu wskazują na klasyczny efekt bardzo szybkiego rozwoju produktu: poszczególne funkcje powstawały sprawnie i spełniały bieżącą potrzebę, ale **kluczowe reguły biznesowe zaczęły żyć w wielu kopiach jednocześnie**. Najważniejsze wnioski techniczne:

1. **Jedno źródło prawdy zamiast siedmiu kopii (największy zysk za najmniejszy koszt)**  
   Posiadanie siedmiu różnych sposobów oceniania zdania gwarantuje, że każda kolejna poprawka naprawi jedno miejsce, a sześć innych zostanie ze starym błędem. Wydzielenie jednego wspólnego silnika oceny i jednego wspólnego mechanizmu aktualizacji powtórek to najważniejsza decyzja architektoniczna w całym planie — bez niej każda rozbudowa funkcji będzie mnożyć błędy.
2. **Testy automatyczne na „bolesne przypadki”**  
   Przy silniku oceny mowy i kalendarzu powtórek nie wystarczy „przeklikać raz i wygląda dobrze”. Te dwie rzeczy muszą mieć zestaw powtarzalnych testów (tzw. siatkę bezpieczeństwa): zgubione przeczenie, brak końcówki, skróty (*I’m / I am*), liczby (*20 / twenty*), wielokropek, 5 sukcesów tego samego dnia oraz pomyłka na opanowanym zwrocie. Dzięki temu żaden przyszły rozwój nie zepsuje tego po cichu.
3. **Stan i zdarzenia ważniejsze niż „strojenie progów”**  
   Błędy w Trybie samochodowym (zaliczenie na pół-słowie, martwy mikrofon po pauzie, podwójny przeskok z kierownicy) nie biorą się ze złej czułości mikrofonu, lecz z wyścigów czasowych: decyzja zapada na *tymczasowym* domyle telefonu zamiast na *ostatecznym* wyniku, a zdarzenia z przycisków i audio nie mają jednoznacznej blokady kolejności. Dopóki te przejścia stanów nie są twardo uporządkowane, podnoszenie progów procentowych tylko zamaskuje problem.
4. **Rzetelność pomiarów (`hadSpeech`) i pamięć modelu**  
   Mieszanie danych z klawiatury i mikrofonu w jednej metryce niszczy wiarygodność wykresów — oddzielenie źródła wejścia jest trywialne, a natychmiast przywraca sens ocenom tempa i wymowy. Podobnie z pamięcią AI Buddy: samo odwrócenie kolejności (najnowsze zamiast najstarszych) oraz dołączenie listy powtarzających się błędów dramatycznie poprawia jakość rozmowy **bez zwiększania kosztów zapytań do AI**.
5. **Realizm wobec ograniczeń Android Auto i bezpieczeństwa**  
   Z próbą obejścia ograniczeń Audi Virtual Cockpit nie warto walczyć — system celowo dopuszcza tam wyłącznie nawigację. Skoncentrowanie się na 3 przyciskach akcji na ekranie centralnym i właściwym oznaczeniu usługi mikrofonu w tle na Androidzie daje realny, zgodny z wytycznymi systemu efekt. Natomiast zamknięcie tras aktualizacji i wysyłki na GitHub hasłem, kontrolą źródła i ścisłą listą dozwolonych adresów to absolutne minimum higieny produkcyjnej — nie warto z tym czekać do „kiedyś”.
6. **Ryzyko, o którym trzeba pamiętać przy wdrożeniu**  
   Nowe reguły SRS i kolejka A0 zmienią rytm wyświetlania zwrotów użytkownika, więc kluczowa jest **pełna zgodność ze starymi danymi zapisanymi w telefonie** (żadne zwroty ani historia nie mogą zniknąć). Dla zmian w Android Auto niezbędny będzie prawdziwy test drogowy po instalacji nowego pliku `.apk` — żadna symulacja w przeglądarce nie zastąpi zachowania Samsunga Galaxy S22 z wygaszonym ekranem w Audi MIB3.

---

### Opinia specjalisty lingwistyki stosowanej i metodyki nauczania języków (SLA)

Z punktu widzenia badań nad przyswajaniem języka drugiego **Fluent Buddy ma wyjątkowo mocny fundament produktowy** (bardzo rzadkie połączenie: język polski jako L1 + nauka mówienia w realnym kontekście za kierownicą + gotowe zwroty zamiast pojedynczych słów + powtórki rozłożone w czasie). Jednocześnie obecne błędy z audytu uderzają dokładnie w fundamenty skutecznej nauki — i dlatego ich naprawa przyniesie ogromny skok jakościowy:

1. **Błąd przeczenia to nie „literówka”, lecz błąd komunikacyjny najwyższej wagi**  
   W lingwistyce odróżnia się błędy powierzchowne (np. zgubiony przedimek *a/the*, który zwykle nie blokuje zrozumienia) od błędów **odwracających wartość logiczną wypowiedzi**. Powiedzenie *„I’m out of the office.”* zamiast *„I’m not out of the office.”* całkowicie zmienia sens — w pracy czy rozmowie telefonicznej prowadzi do realnego nieporozumienia. Zaliczenie takiej wypowiedzi na 92% tworzy najgroźniejsze zjawisko w nauce języka: **fałszywe poczucie opanowania** i utrwalanie błędnego nawyku. Wybieralny tryb surowości (z domyślną ochroną przeczeń) to świetne rozwiązanie dydaktyczne: początkującemu pozwala nie tracić motywacji na drobiazgach, a jednocześnie nigdy nie przepuszcza odwróconego sensu.
2. **Dlaczego „5× tego samego dnia = 30 dni spokoju” przeczy nauce o pamięci**  
   Efekt powtórek rozłożonych w czasie (*spaced repetition*) działa wyłącznie wtedy, gdy **między próbami zdążysz odrobinę zapomnieć** i mózg musi wykonać realny wysiłek wydobycia zwrotu z pamięci (*retrieval practice*). Pięć poprawnych odpowiedzi w ciągu jednej jazdy to tzw. **pamięć krótkotrwała i iluzja płynności** — brzmi łatwo tu i teraz, ale po tygodniu wiedza znika. Limit jednego awansu dziennie, cofanie interwału po błędzie i powrót zwrotów „Opanowanych” przywracają naukowy sens całemu harmonogramowi.
3. **Interferencja języka polskiego (L1) wymaga aktywnego przypominania**  
   Polacy uczący się angielskiego stale wpadają w te same pułapki myślowe (np. *I have 20 years old*, podwójne przeczenie, dosłowne *do a photo*, *depend from*). To, że lista powtarzających się błędów (`recurringMistakes`) była zbierana, ale niewykorzystywana w rozmowie, oznaczało marnowanie najcenniejszego sygnału diagnostycznego. Gdy AI Buddy zna te błędy, może realizować **zindywidualizowane ćwiczenie w naturalnym kontekście**, a nie tylko losową pogawędkę.
4. **Dlaczego oddzielenie słów (A0) od gotowych zwrotów (A1–C2) jest wzorcowe**  
   Współczesna metodyka mocno podkreśla tzw. podejście leksykalne: płynna mowa nie polega na składaniu zdań cegiełka po cegiełce z pojedynczych słówek w głowie, lecz na **przywoływaniu gotowych klocków** (*chunks*). Oddzielna kolejka A0 z własnymi datami pozwala utrwalić brakujące pojedyncze wyrazy, nie zaśmiecając treningu całych naturalnych zwrotów.
5. **Siła usprawnień z Etapu P1 (to już poziom najlepszych kursów na świecie)**  
   - **Połączenie rozmowy z powtórkami** domyka lukę między „ćwiczeniem” a „prawdziwym użyciem” (*transfer to real communication*).  
   - **Zanikanie polskiej podpowiedzi** uwalnia mózg od nawyku tłumaczenia w głowie (*odcięcie pośrednictwa L1*) i przesuwa ucznia w stronę bezpośredniego myślenia po angielsku.  
   - **Technika 4 / 3 / 2** to jedna z najlepiej przebadanych metod budowania płynności mówienia: powtarzając tę samą historię w krótszym czasie, nie uczysz się nowych słów, tylko **przyspieszasz dostęp do tych, które już znasz**, i redukujesz zacinanie.  
   - **Krótka rozgrzewka przed rozmową** (*pre-task planning*) pozwala uaktywnić słownictwo jeszcze przed stresem pierwszej odpowiedzi, co w badaniach wyraźnie poprawia złożoność i płynność zdań.  
   - **Wskazówka zamiast gotowej odpowiedzi** (*prompting przed recast*) zmusza mózg do samodzielnej korekty — a samodzielnie naprawiony błąd zostaje w pamięci wielokrotnie dłużej niż bierna lektura poprawki.

---

### Wspólny werdykt obu perspektyw

> [!NOTE]
> **Kolejność P0 → P1 jest w pełni uzasadniona zarówno technicznie, jak i dydaktycznie.**  
> Dokładanie kolejnych funkcji nauki (4/3/2, rozgrzewki, integracji czatu z powtórkami) na zepsutym egzaminatorze mowy i wadliwym kalendarzu powtórek przypominałoby dokładanie kolejnych pięter na krzywym fundamencie — użytkownik uczyłby się szybciej, ale **utrwalał nieprecyzyjne nawyki**. Najpierw sprawiedliwa ocena, uczciwy kalendarz, pamięć błędów i stabilny tryb auta (P0), a potem funkcje maksymalizujące płynność i myślenie po angielsku (P1).

