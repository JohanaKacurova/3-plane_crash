# 3-plane_crash

Microsite a zároveň inštalovateľná webová aplikácia (PWA) pre jednu konferenciu.
Stack zostáva nezmenený: React + TypeScript + Vite + Bootstrap.

## Spustenie lokálne

```bash
npm install
npm run dev
```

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

## Štruktúra

```
index.html                 statické meta tagy + PWA linky (titulok/OG generuje Figma plugin)
public/
  manifest.webmanifest     identita PWA
  sw.js                    offline shell
  icons/                   ikony aplikácie
  og-image.png             Open Graph obrázok
  materials/               prílohy k prednáškam
    previews/              náhľady, ktoré prehliadač nevie zobraziť priamo (PDF ku .pptx)
    links/                 landing stránky pre materiály typu "Link"
src/
  main.tsx                 vstupný bod, prepínanie route, registrácia SW
  pages/                   HomePage, MaterialsPage
  components/              SiteHeader, Icon, OrganizerModal, InstallPrompt
  data/                    events.ts, materialData.ts
  hooks/                   useHashRoute, useInstallPrompt
  pwa/                     registerServiceWorker
  styles/                  rozdelené CSS (base, header, hero, schedule, modals, materials, pwa, responsive)
```

## Dáta

- `src/data/events.ts` – program, miestnosti, časy.
- `src/data/materialData.ts` – materiály + mapa typov (`materialKinds`) a akcií
  (`materialActions`). Tlačidlá na stránke materiálov sa generujú z typu materiálu,
  takže pridanie nového typu či materiálu nevyžaduje zásah do JSX.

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

Bez ffmpeg skript videá preskočí a existujúce súbory nechá tak. Pri nahradzovaní
placeholderov reálnymi súbormi stačí prepísať súbor v `public/materials/` (a pri
prezentáciách aj jeho PDF náhľad v `public/materials/previews/`).
