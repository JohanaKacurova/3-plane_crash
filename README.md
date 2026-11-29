# event_guide (3-plane_crash)

Microsite a inštalovateľná PWA pre jednu konferenciu: program, materiály a AI
asistent na plánovanie. React 19 + TypeScript + Vite 8 + Bootstrap 5 + Supabase.

## Požiadavky

- Node **^20.19.0 alebo >=22.12.0** (požiadavka Vite 😎
- voliteľne Supabase projekt – bez neho beží ukážkový program

## Spustenie

npm install
Copy-Item .env.example .env    # macOS/Linux: cp .env.example .env
npm run dev

Otvor http://localhost:8443. Port sa dá zmeniť cez PORT, ale strictPort
znamená, že pri obsadenom porte dev server spadne (neskočí na iný).

**Bez .env to funguje tiež** – namiesto databázy sa použije ukážkový program
z src/data/demoGuide.ts a #/admin zahlási, že Supabase nie je nastavený.

## .env

| Premenná | Význam |
| --- | --- |
| VITE_SUPABASE_URL | Project URL (Project Settings → API) |
| VITE_SUPABASE_ANON_KEY | anon / publishable kľúč |
| VITE_EVENT_SLUG | ktorý riadok public.events sa načíta, default tech-forward |
| VITE_N8N_CHAT_WEBHOOK_URL | AI asistent – chat |
| VITE_N8N_CONFIRM_WEBHOOK_URL | AI asistent – Approve / Reject |

Všetky sú nepovinné. AI asistent sa zapne len vtedy, keď sú nastavené *obe* n8n
premenné. Po každej zmene .env reštartuj npm run dev.

## Reálne dáta zo Supabase

1. Vytvor projekt a v *SQL Editore* spusti celý [supabase/schema.sql](supabase/schema.sql)
   (je idempotentný, dá sa pustiť opakovane).
2. Skopíruj Project URL a anon key do .env, nastav VITE_EVENT_SLUG.
3. Reštartuj npm run dev.
4. *Organizátor:* vytvor účet v Authentication → Users a pridaj ho do
   public.admin_users, inak #/admin zobrazí „This account cannot edit the
   programme“ a každý zápis padne na 42501:

   
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'organizer@example.com'
   on conflict (user_id) do nothing;
   

Registráciu (Allow new users to sign up) nechaj zapnutú – návštevníci si
zakladajú účty kvôli osobnému rozvrhu a rezerváciám. Právo editovať program to
nedáva, to určuje len admin_users.

## Produkčný build

npm run build
npm run preview    # http://localhost:8443

Service worker sa registruje *len v produkčnom builde*, takže offline režim
v npm run dev neuvidíš. Pri nasadení na statický hosting musia byť n8n URL
absolútne (proxy /n8n existuje len vo vývojovom serveri) a routing je hashový,
takže hosting nepotrebuje rewrite pravidlo na index.html.

## Keď niečo nefunguje

- *pás „This is the demo programme“* – nesedí VITE_EVENT_SLUG s events.slug,
  chýba .env, alebo je Supabase nedostupné.
- **#/admin odmietne účet** – chýba riadok v admin_users (viď vyššie).
- *AI asistent píše „Assistant is not connected yet“* – chýba jedna z n8n
  premenných, alebo si po zmene .env nereštartoval dev server.
- *obsadený port 8443* – ukonči proces, alebo spusti s iným PORT.

## Štruktúra (skratka)

src/pages/       HomePage, MaterialsPage, AdminPage, AssistantPage
src/components/  hlavička, modály, tlačidlá programu
src/data/        čítanie a zápis dát (eventStore, adminStore, personalStore…)
src/hooks/       routing, auth, program, osobný rozvrh
src/lib/         Supabase klient, n8n chat
supabase/        schema.sql
public/          manifest, sw.js, ikony, statické materiály
localhost