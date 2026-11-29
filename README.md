# 3-plane_crash

Microsite a zároveň inštalovateľná webová aplikácia (PWA) pre jednu konferenciu.
Stack zostáva nezmenený: React + TypeScript + Vite + Bootstrap + Supabase.

Aplikácia má dva pohľady v rovnakom rozložení:

- **návštevník** – `#/` (program) a `#/materials` (materiály),
- **organizátor** – `#/admin`, sprístupnený cez tlačidlo *Organizer* v hlavičke.
  Odhlásenie vždy vráti na návštevnícku domovskú stránku `#/`.

## Spustenie lokálne

```bash
npm install
cp .env.example .env    # doplň VITE_SUPABASE_URL a VITE_SUPABASE_ANON_KEY
npm run dev
```

Bez `.env` sa aplikácia spustí tiež – obe stránky sa naplnia ukážkovým programom
z `src/data/demoGuide.ts` a `#/admin` zobrazí hlášku, že Supabase ešte nie je
nakonfigurovaný.

## Supabase (databáza, súbory, prihlásenie)

1. Vytvor projekt na [supabase.com](https://supabase.com).
2. V **SQL Editore** spusti celý obsah [supabase/schema.sql](supabase/schema.sql).
   Skript je idempotentný – vytvorí tabuľky, indexy, triggery, RLS politiky,
   storage bucket `materials` a nasype ukážkový program (rovnaký ako `demoGuide.ts`).
   Dá sa spustiť opakovane.
   Ak projekt vznikal skôr, stačí takto raz doplniť novšie časti (napr. § 13
   s tabuľkou `announcements`); aplikácia v záložke **Announcement** ponúkne
   presne ten SQL na skopírovanie.
3. V **Authentication → Users** vytvor organizátorský účet (email + heslo).
   V **Authentication → Sign In / Providers** vypni *Allow new users to sign up* –
   admin rozhranie je len pre vopred vytvorené účty.
4. V **Project Settings → API** skopíruj *Project URL* a *anon / publishable* kľúč
   do `.env`:

   ```
   VITE_SUPABASE_URL=https://<projekt>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon-key>
   ```

5. Reštartuj `npm run dev` (premenné `VITE_*` sa čítajú pri štarte).

`anon` kľúč je verejný – čítanie programu je povolené cez RLS politikám, zápis len
prihlásenému používateľovi. Service role kľúč do frontendu nikdy nedávaj.

### Ako sa dáta načítavajú

Všetko číta jediná funkcia `fetchEventGuide()` v `src/data/eventStore.ts`
(4 dotazy: event → miestnosti, program, materiály). Nikdy nevyhodí výnimku –
vráti `{ ok, guide }`, kde `guide.source` je `'supabase'` alebo `'demo'`.
Ak premenné chýbajú, databáza je prázdna alebo zlyhá sieť, použije sa ukážkový
program a `HomePage` na to upozorní tenkým pásom pod hlavičkou. Návštevník teda
nikdy nevidí prázdny rozpis.

Výsledok drží `GuideProvider` v `src/hooks/useEventGuide.tsx` a načíta sa pri
štarte aplikácie. Organizátorský pohľad číta vlastné dáta cez `fetchAdminData()`
(vidí aj koncepty), preto sa po úspešnom uložení v `#/admin` volá `refresh()`,
aby sa zmena prejavila aj v návštevníckych stránkach bez obnovenia prehliadača.
Rovnaký `refresh()` sa spustí pri každej zmene routy, takže program je aktuálny
aj pri prepnutí z `#/admin` na `#/` či `#/materials`.

### Storage pre súbory materiálov

Bucket `materials` (public read) vytvorí `schema.sql`. Organizátor nahráva súbory
priamo z formulára materiálu v `#/admin`; do databázy sa uloží verejná URL.
Nahratý súbor sa okamžite objaví v `#/materials` a je stiahnuteľný.

## Produkčný build a kontrola PWA

Service worker sa registruje **len v produkčnom builde**, preto v `npm run dev` žiadnu
offline funkcionalitu neuvidíš (zámerne, aby cache nekazila hot reload).

```bash
npm run build
npx vite preview --port 4174
```

Potom otvor `http://localhost:4174/` a over v DevTools → Application:

- **Manifest** – `event_guide`, `display: standalone`, ikony 192/512 + maskable.
- **Service Workers** – `sw.js` je `activated`, po reloade je stránka `controlled`.
- **Offline** – zaškrtni „Offline“ a obnov stránku; shell sa musí načítať z cache.
- **Install** – v adresnom riadku (Chrome/Edge) pribudne ikona inštalácie, na stránke
  sa zobrazí aj vlastný banner „Keep the guide on your phone“.

### Ako funguje offline vrstva

`public/sw.js` pri inštalácii stiahne `index.html`, prečíta z neho hashované
`assets/*.js` a `assets/*.css` a uloží ich do cache `event-guide-shell-<verzia>`.
Navigácie idú cez network-first (offline padnú na cached shell), ostatné requesty cez
stale-while-revalidate. Po zmene obsahu zmeň `VERSION` v `sw.js`, čím sa stará cache zahodí.

Dynamické dáta (Supabase REST/Auth/Storage a súbory v `public/materials/`) sa
**neukladajú** do cache, aby sa v appke nikdy nezobrazila stará verzia programu:

- service worker potrebuje poznať doménu Supabase, ktorú v statickom `sw.js` nevidí,
  preto `vite.config.ts` generuje `supabase-origin.json` z `VITE_SUPABASE_URL`,
- requesty s hlavičkou `Range` a odpovede `206 Partial Content` sa preskakujú –
  uloženie čiastočnej odpovede pod plnú URL by natrvalo pokazilo prehrávanie
  videa/audia.

## Štruktúra

```
index.html                 statické meta tagy + PWA linky (titulok/OG generuje Figma plugin)
supabase/
  schema.sql               tabuľky, väzby, RLS, storage bucket, ukážkové dáta
public/
  manifest.webmanifest     identita PWA
  sw.js                    offline shell
  supabase-origin.json     generované pri builde z VITE_SUPABASE_URL
  icons/                   ikony aplikácie
  og-image.png             Open Graph obrázok
  materials/               prílohy k prednáškam
    previews/              náhľady, ktoré prehliadač nevie zobraziť priamo (PDF ku .pptx)
    links/                 landing stránky pre materiály typu "Link"
src/
  main.tsx                 vstupný bod, prepínanie route, registrácia SW
  pages/                   HomePage, MaterialsPage, AdminPage
  components/              SiteHeader, Icon, OrganizerModal, InstallPrompt, MaterialPreviewModal, VenueClock, AnnouncementToast
  data/                    schedule.ts, eventGuide.ts, demoGuide.ts, eventStore.ts, adminStore.ts, materialData.ts, announcementData.ts
  hooks/                   useEventGuide, useAuth, useHashRoute, useInstallPrompt, useNow, useAnnouncement
  lib/                     supabase.ts (klient + isSupabaseConfigured)
  pwa/                     registerServiceWorker
  styles/                  rozdelené CSS (base, header, hero, schedule, modals, materials, admin, announcement, pwa, clock, responsive)
```

## Dáta

- `src/data/schedule.ts` – celá časová logika (fáza dňa, odpočet, formátovanie
  dátumu, pásma). Vďaka tomu zostávajú stránky prezentačné.
- `src/data/demoGuide.ts` – ukážkový program; musí zostať v zhode s `schema.sql` § 11.
- `src/data/eventStore.ts` – jediné čítanie dát (Supabase + fallback na demo).
- `src/data/adminStore.ts` – všetky zápisy, prevod `datetime-local` na čas v pásme
  podujatia a nahrávanie súborov do Storage.
- `src/data/announcementData.ts` – typy oznamov, časovanie (10 s zobrazenie, 20 s
  obnovovanie), krátky SQL na doplnenie chýbajúcej tabuľky.
- `src/data/materialData.ts` – materiály + mapa typov (`materialKinds`) a akcií
  (`materialActions`). Tlačidlá na stránke materiálov sa generujú z typu materiálu,
  takže pridanie nového typu či materiálu nevyžaduje zásah do JSX.

### Dátový model

| Tabuľka | Obsah |
| --- | --- |
| `events` | podujatie: názov, tagline, popis, časové pásmo, poradie |
| `rooms` | miestnosti podujatia (názov, poschodie) |
| `session_types` | typy blokov programu (Keynote, Workshop…) farba + ikona |
| `sessions` | bloky programu: začiatok/koniec, miestnosť, typ, rečník, paralelný blok |
| `materials` | prílohy ku konkrétnemu bloku programu (`session_id`) |
| `announcements` | oznamy organizátora pre návštevníkov (text, `tone`, `expires_at`, `is_published`) |

Všetky časy sú v databáze `timestamptz`; `events.timezone` (IANA názov, napr.
`Europe/Bratislava`) určuje, v akom pásme sa majú zobrazovať a v akom pásme
zadávať. Zmena pásma podujatia preto prepočíta celý program.

### Organizátorský pohľad

`#/admin` má rovnakú hlavičku, hero a typografiu ako zvyšok webu a štyri záložky:

- **Programme** – pridanie/úprava/mazanie blokov programu vrátane času a miestnosti,
- **Materials** – pridanie/úprava/mazanie materiálov vrátane nahratia súboru,
- **Announcement** – oznam pre návštevníkov (zobrazí sa na 10 sekúnd na hornej
  časti každej stránky, dá sa aj predčasne zavrieť),
- **Event & rooms** – údaje podujatia, miestnosti a typy blokov.

Nové podujatie v programe sa zoradí podľa `starts_at`, takže sa samo zaradí na
správne miesto harmonogramu. Každá akcia má viditeľnú spätnú väzbu (ukladám /
uložené / chyba s vysvetlením). Po úspešnom uložení sa obnoví aj spoločný
návštevnícky program, takže nový blok či materiál je vidieť bez reloadu.

#### Oznamy pre návštevníkov

Záložka **Announcement** publikuje krátky oznam (napr. „Prednáška sa presúva do
miestnosti B“). Návštevníci ho vidia ako pruh na hornej časti každej stránky
(`AnnouncementToast`) na 10 sekúnd; dajú sa aj zavrieť krížikom. Živý je
**najnovší publikovaný oznam**, ktorý ešte nevypršal (`expires_at`). Čítanie
obstaráva `fetchLiveAnnouncement()` v `src/data/eventStore.ts` a obnovuje sa
každých 20 sekúnd, takže oznam sa objaví aj bez reloadu stránky.

Oznamy vyžadujú tabuľku `announcements` (§ 13 v `schema.sql`). Ak projekt
vznikol skôr, `#/admin` v záložke Announcement zobrazí jednorazovú kartu
s SQL na skopírovanie a odkazom do SQL Editora – stačí ho vložiť a spustiť.
Zvyšok aplikácie funguje aj bez tejto tabuľky.

### Živý stav programu

Dátum ani fáza dňa nie sú v kóde napevno – aplikácia vždy pracuje s **dnešným**
dňom a reálnym časom. Začiatok a koniec programu sa odvodzujú z dát
(`scheduleStart` / `scheduleEnd`), takže úprava prvého či posledného slotu v
`events` automaticky posunie aj odpočet a hranicu konca.

| Fáza | Kedy | Hero panel | Sekcia programu |
| --- | --- | --- | --- |
| `before` | pred `scheduleStart` | odpočet DAYS / HOURS / MIN / SEC do otvorenia | „Coming up next“ s celým zvyškom dňa |
| `live` | medzi `scheduleStart` a `scheduleEnd` | karty toho, čo práve beží (alebo poznámka „Next up at …“) | „Earlier today“ + „Coming up next“ |
| `ended` | po `scheduleEnd` | správa o konci dňa + CTA na materiály | všetko ako „Earlier today“ + výzva na materiály |

Stav sa prepočítava každú sekundu, takže odpočet je presný a panel sa sám prepne
na `HAPPENING NOW` v momente otvorenia.

Sekcia programu má dve úrovne detailu, prepínané tlačidlom **See whole schedule**
/ **Hide whole schedule**:

- **Kondenzovaný pohľad** (predvolený) – „Earlier today“ so skončenými blokmi a
  „Coming up next“ s najbližšími tromi časovými skupinami. Blok, ktorý práve
  beží, tu zámerne chýba, pretože ho už zobrazuje hero panel.
- **Celý program** – kompletná časová os všetkých blokov (aj skončených)
  s vyznačeným aktuálnym blokom a s detailom po kliknutí.

Po skončení dňa sa „Coming up next“ skryje a namiesto neho sa zobrazí výzva
„That is a wrap“ s odkazom na celý program.

#### Čas miesta konania

Program sa vždy riadi **hodinami miesta konania**, nie hodinami prehliadača.
Miesto je definované na jednom jedinom mieste v dátach (`venue` v
`src/data/demoGuide.ts`, v Supabase stĺpce `events.city` / `events.timezone`):

```ts
export const venue: EventVenue = { city: 'Bratislava', timeZone: 'Europe/Bratislava' }
```

Zmena `city` / `timeZone` (napr. na `Europe/Vienna`) posunie celý program, dátum v
kickeri aj hlavičku bez ďalších zásahov. Logika je v `schedule.ts`:

- `venueWallClock()` prečíta ľubovoľný okamih ako nástenné hodiny daného pásma
  (cez `Intl.DateTimeFormat`, takže letný/zimný čas rieši prehliadač),
- `minuteOfDay()`, `eventPhase()`, `eventDateLabel()`, `eventDateLong()`,
  `clockLabel()` a `zoneLabel()` sú postavené nad ním,
- `eventDay()` vráti **skutočné okamihy** začiatku a konca dnešného programu v pásme
  miesta konania, takže odpočet je obyčajné odčítanie dvoch okamihov.

Vďaka tomu návštevník v Tokiu vidí pri otvorení o hodinu „01 HOUR“ a nie posunuté
„09 HOURS“ – jeho vlastné pásmo do výpočtu nevstupuje.

#### Hodiny v rohu

Komponent `VenueClock` (vpravo dole, na oboch stránkach) ukazuje dva časy:

- **čas miesta konania** s označením pásma (`08:00 CET · Bratislava`),
- **vlastný čas návštevníka** (`16:00 GMT+9 · your time`) – zobrazí sa len vtedy,
  keď sa pásma líšia. Ak je u návštevníka iný kalendárny deň, doplní sa
  `· previous day` / `· next day`.

Chip je `pointer-events: none`, takže nikdy neblokuje obsah pod sebou, a pri
zobrazenom „install“ banneri sa automaticky posunie nad neho. `sameWallClock()`
porovnáva čas **aj** dátum – dve pásma totiž môžu mať rovnaké HH:MM a pritom iný
deň (napr. `UTC+14` a `UTC-10` o 21:00).


### Prehliadanie materiálov v aplikácii

Tlačidlo **View** otvorí materiál priamo v aplikácii (modálne okno), bez sťahovania.
O tom, čo sa zobrazí, rozhoduje `materialViewer()` v tomto poradí:

1. `preview` – voliteľný náhľad (napr. PDF k `.pptx` prezentácii),
2. `url` – externý odkaz, ktorý sa otvorí mimo aplikácie,
3. `file` – súbor, ktorý prehliadač vie zobraziť (PDF, obrázok, video, audio).

Ak ani jedno neplatí, modálne okno ponúkne stiahnutie súboru. Formát sa určuje
podľa prípony (`previewFormat`), takže nový formát = jeden záznam v `previewFormats`.

Materiály typu **Link** sa vykresľujú ako skutočný odkaz (`materialActionHref`
a `materialActionTarget`), nie ako tlačidlo s `window.open`. Odkaz na rovnakú
doménu sa otvorí v tom istom tabe, cudzia doména v novom tabe – klik tak nikdy
nezablokuje blokovač vyskakovacích okien.

### Filtrovanie materiálov

Stránka materiálov je linkovateľná aj s filtrom na konkrétny blok programu:
`#/materials?session=<id>`. Presne takýto odkaz generuje tlačidlo
**Materials for this session** v detaile bloku programu, takže návštevník po
kliknutí nevidí všetky materiály, ale rovno tie k danej session (s hlavičkou
bloku a chipom, ktorý filter zruší). Neznáme `id` (napr. zmazaný blok) sa
ignoruje a zobrazí sa celý zoznam. Adresa je čistý hash, takže sa dá skopírovať,
pridať do záložiek aj obnoviť a filter zostane nastavený.

### Ukážkové súbory

`public/materials/` obsahuje vygenerované placeholdery, aby sa dali všetky vetvy
prehliadača vyskúšať ešte pred nahratím reálnych súborov:

```powershell
py scripts/make-sample-materials.py
```

PDF, PNG a HTML stránky pre odkazy vygeneruje skript sám (iba štandardná knižnica).
Ukážkové videá potrebujú `ffmpeg` – buď na `PATH`, alebo cez premennú `FFMPEG`:

```powershell
$env:FFMPEG = "C:\cesta\k\ffmpeg.exe"; py scripts/make-sample-materials.py
```

Skript vytvára `.webm` (VP9), lebo WebM prehrá každý prehliadač a zároveň ho
zvládne aj orezaný ffmpeg build. Potrebný je `lavfi` vstup, `drawtext` filter a
encodery `libvpx-vp9` + `libopus`. Bez ffmpeg skript videá preskočí a existujúce
súbory nechá tak. Pri nahradzovaní placeholderov reálnymi súbormi stačí prepísať
súbor v `public/materials/` (a pri prezentáciách aj jeho PDF náhľad v
`public/materials/previews/`). Videa nahrané cez admin rozhranie idú do Supabase
Storage, takže sa o lokálne súbory starať netreba.
