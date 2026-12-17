# AGENTS.md – SortBro

Detta är de hårda reglerna för allt arbete i det här repot. De gäller även efter byte av chatt, modell eller verktyg. Läs hela filen innan du ändrar kod, branch, release eller dokumentation.

## 1. Branch och git

- **Endast en arbetsbranch (hård regel):** `arena/4044d6f0-lasfilter`. Den är både arbetsbranch och standardbranch. Allt arbete, alla commits, alla pushar och alla releasekontroller går till den.
- **Arbeta aldrig mot `main`.** `main` finns inte längre; den får inte återskapas för utveckling, force-push, merge eller release. Den gamla historiken finns i arkivtaggen `archive/main-91d6ab2`.
- **Skapa aldrig en ny branch** för ett nytt chatmeddelande eller för att en annan chatt börjar om. Fortsätt på den aktuella branchen.
- **Merge eller pull request är förbjudet.** Publicera via `tools/ship.sh` och tagg, aldrig via PR.
- Om chatten börjar om och arbetsträdet ser fel ut: hämta `origin/arena/4044d6f0-lasfilter` och återställ till den senaste släppta commiten. Hitta inte på en ny branch.
- Andra branchar ska tas bort. Deras historik bevaras vid behov som en `archive/...`-tagg, inte som branch.
- Standardbranchen ska alltid vara den branch som appens uppdatering och chatten arbetar från. Efter varje release kontrolleras att inga andra branchar finns.
- Om en framtida GitHub-roll saknar behörighet att kontrollera branchar ska det rapporteras öppet. Det får aldrig lösas med merge, PR eller force-push.

## 2. Release – alltid, vid varje kodändring

- Varje kodändring som påverkar tillägget ska sluta i en ny patchversion och en publicerad release.
- Använd alltid `bash tools/ship.sh`. Den höjer versionen, bygger XPI, kör testerna, verifierar hash/adresser, committar, pushar och taggar.
- Höj aldrig versionen för hand före `ship.sh`. Manifest, `updates.json`, `ui.js` och `ui.html` måste följas åt.
- Releasen ska markeras som **Latest** och `releases/latest` ska peka på den nya versionen.
- `v1.0.0`-bryggan ska ha exakt samma `updates.json`, XPI och ZIP som den nya releasen. Verifiera det efter CI.
- Verifiera efter publicering: CI grön, release inte draft/prerelease, `latest` rätt, XPI-hash och `updates.json`-hash identiska på båda releaserna.
- Appens updater jämför versionsnummer och filhash. En ändrad fil utan höjd version får aldrig släppas.
- Ingen release utan gröna tester. Ingen release från `main`. Ingen release via PR.
- **Release-sidan (2026-12, 1.0.48):** varje release har alla tio filer löst (XPI, `.sha256`, `.sig` (sedan 1.0.71), `updates.json`, `Uppdatera-SortBro.bat`, `SortBro-Uppdatera-Tyst.vbs`, `Schemalagg-SortBro-00.bat`, `LAS-MIG.md`, `SortBro-<version>.zip`, `SHA256SUMS.txt`) och en releasetext från `tools/release_notes.py`. Ersätter den tidigare regeln om tre filer.
- Bara den senaste versionen och bryggan `v1.0.0` ligger kvar som releaser; arbetsflödet städar resten. **Taggar tas aldrig bort.**
- `LAS-MIG.md` måste ha avsnittet `## Nyheter i <version>` innan `ship.sh` körs, annars avbryts releasen.
- GitHub-verktyg i arbetsflöden låses till exakta commit-SHA. Nya rättigheter i manifestet kräver att listan i `tools/verify_release.py` ändras med avsikt.

## 3. Uppdatering och omstart

- Uppdateringskontroll sker vid start och därefter **en gång per dygn, vid 00:00** så nära pulsen hinner. Thunderbirds egen `extensions.update.interval` är reservväg.
- En nedladdad uppdatering får bara laddas om när ingen flytt, inget svep och ingen spärr pågår. Kontrollera igen efter att skrivningarna spolats ut.
- Efter en lyckad uppdatering ska appen starta om automatiskt (tillägget laddar om sig) och öppna igen utan fråga. Öppna flikar med gammal kod ska laddas om.
- Uppdateringsskriptet ska verifiera SHA-256, manifesterad version och att Thunderbird faktiskt kör den nya versionen innan det räknas som lyckat.
- **Efter lyckad uppdatering ska den tillfälliga säkerhetskopian för den gamla versionen tas bort.** Regler och inställningar ligger kvar i Thunderbirds lagring.
- Uppdateraren får inte lämna ett terminalfönster. Starta via den tysta VBS-startaren när den finns; Thunderbird startas minimerat.
- Ett misslyckat uppdateringsförsök ska återställa den gamla filen och lämna en tydlig felrad – aldrig en halv installation.
- **En uppdatering får aldrig skriva över appens lokalt sparade uppgifter** (regler, inställningar, inlärda förslag, kö, säkerhetskopior). Ingen kod får anropa `storage.local.clear/remove`. Vid versionsbyte sparas en orörd kopia i `updateSnapshots` (högst tre) innan något annat körs. Kan den nya versionen inte läsa reglerna låses lagringen (`storage_protected`): ingen vanlig sparning och ingen automatisk säkerhetskopia, förrän användaren själv importerar eller återställer en kopia. En automatisk säkerhetskopia av tomma regler får aldrig ersätta en fil på disken. Uppdateringsskriptet rör bara XPI-filen och `Lasfilter\Backup`.

## 4. Loggar, fel och arkiv

- **Dagens logg är exakt tre filer** i `Hämtade filer/Lasfilter/logs/`:
  - `lasfilter-logg.txt` – teknisk applogg,
  - `sortbro-aktivitet.txt` – läsbar aktivitetslogg,
  - `sortbro-fellogg.txt` – en samlad fellogg med endast fel som inte är åtgärdade.
- **Gårdagens tre filer arkiveras** i `Lasfilter/logs/arkiv/ÅÅÅÅ-MM-DD/` och raderas automatiskt efter **7 dagar**. Dagens filer ligger alltid kvar direkt i `logs/`. Loggar sparas i **7 dagar**; historiken är ett rullande sjudagarsarkiv, inte en evig logg.
- Felloggen ska **automatiskt ta bort fel som är åtgärdade**. En lyckad visningskontroll, oläståterställning, flytt, svep eller automatisk omstart rensar just den feltypen. Den manuella, bekräftade rensningen finns kvar som komplement.
- Så länge en spärr, ett pågående jobb eller en aktiv felorsak finns kvar ska den manuella rensningsknappen vara avstängd.
- Feloggsexporten ska vara komplett för den sparade historiken och visa tid, händelse, antal och detalj/felkod.
- Loggar får aldrig innehålla mejltext, ämnesrader eller avsändaradresser.
- Loggarna skrivs samlat. Ett misslyckat filanrop får vänta högst en minut innan nästa försök och får aldrig starta en oändlig skrivloop.

## 5. Prestanda, minne och energi

- Bakgrunden ska vara billig när inget händer: snabb puls bara vid kö, läsarpaus eller väntande uppdatering; annars långsam.
- Statusmeddelanden och UI-ritningar ska samlas. Dolda flikar ska inte hämta eller rita status.
- Tunga listor (upp till 5 000 loggrader) ritas bara i den vy där de syns.
- Säsongsteckning och andra stora DOM-träd får inte byggas om när inget ändrats.
- Stora cachar ska släppas när de inte längre är färska. Ingen obegränsad Map/Set-tillväxt.
- Nya beroenden i tillägget är förbjudna utan uttryckligt godkännande. Testverktyg får ligga utanför `addon/`.

## 6. Gränssnitt, skärpa och skärmar

- Fungera från **320 px till minst 2 560 px** och i ljust/mörkt läge, normal och stor text.
- Hög DPI: använd vektor där det går och 1x/2x-raster där vektor inte finns. Skala inte ned en 64 px-bild till en godtycklig 38 px-ruta.
- Ingen suddig text: inga negativa teckenbredder på rubriker, ingen påtvingad `optimizeLegibility`, inga halva pixlar för ikoner.
- Rubriker får balanseras, brödtext får jämn radbrytning och kolumner ska hålla sig inom sin bredd.
- Allt viktigt ska synas utan onödig scroll; långa tabeller får rulla i sidled i stället för att trycka ut layouten.
- Klickytor minst 44 px på pekskärm. Fokus ska vara tydligt. `prefers-reduced-motion`, `prefers-contrast` och `forced-colors` ska respekteras.
- Nya ikoner ska vara lokala SVG-symboler i 24 px-rutnät, aldrig externa filer eller textglyfer.
- Logotypen ska använda samma vektormärke överallt. `branding/SortBro-logo.svg` är master och får inte ersättas av en rasterbild i gränssnittet.
- Logotyp och appikoner byggs bara med `tools/build_icons.cjs` från en källa: platta färger, inga filter eller skuggor, kanter på hela pixlar, egen förenklad variant för 16–32 px. `addon/icon.svg` ska vara identisk med mastern. Tryckfiler: `SortBro-logo-horizontal-print.svg` (konturerad text) och `SortBro-logo-2048.png`.

## 7. Funktioner som bara gäller vissa appar

- Profilflik, projektkontroll och liknande byggs **endast** om appen faktiskt har profiler/projekt. SortBro har det inte; lägg inte in tomma platshållare.
- Terminalfönster, fönsterstorlek och start-minimerat gäller bara de startvägar som appen faktiskt har. Thunderbird-tillägget startar inget eget terminalfönster.
- Ta inte bort eller byt namn på lagrad data, regler eller flyttjournal utan migrering och tester.

## 7b. Självläkning

- Självläkning får aldrig gissa. Ett osäkert flyttförsök hävs automatiskt bara när Message-ID-sökningen ger exakt ett mejl på ett ställe och inget på det andra.
- Oläsbar lagring (`invalid_storage`) och lagringsfel läks aldrig automatiskt.
- En startad flytt (`inflight`) får aldrig släppas av en vakt. Hängande kontroller släpps med ny epok så att den gamla inte kan flytta något.
- Automatiska omstarter har växande väntetid, så att ett ihållande fel aldrig ger en tät slinga.
- **En regel i taget (hård regel, 2026-12, 1.0.58):** kön körs alltid en regel åt gången. Står regeln still längre än den inställda väntetiden tas nästa regel. Väntetiden är `ruleWaitMinutes`: 1, 3, 5, 10 eller 30 minuter, **standard 1 minut** (2026-12-08, 1.0.60; tidigare fast 3 minuter, dessförinnan 15). Orsaken och tiden sparas och visas så länge regeln väntar, även hela natten. Turen går tillbaka till den väntande regeln när orsaken är borta, till exempel när Thunderbird svarar igen.
- **Stängt läsfönster (2026-12, 1.0.62):** när användaren stänger ett bekräftat Före-läsfönster flyttas just det mejlet direkt, före resten av kön (regeln får turen). Aldrig flytt utan bekräftad visning.
- **Spärrar läks (2026-12, 1.0.75):** en mapp- eller kontospärr (alltid före flyttanrop) provas igen med samma kontroller som före en flytt, efter 2, 10, 30 och 60 min och sedan var 3:e timme. Bara ett lyckat svar häver spärren. En tidsgräns i mappsökningen under ett svep ger ingen spärr: mappen hoppas över och provas nästa svep.
- **Knappar stoppar aldrig bevakningen (2026-12, 1.0.79):** ett fel i en knapp som bara visar, läser eller styr en flik (`App.uiOnlyTypes`, t.ex. `status`, `closeStuckTab`, exporter) ger ett besked i gränssnittet men stoppar aldrig motorn. Bara sparande/flyttande ärenden och `storage_error` får stoppa vid okänt fel.
- **Mappcachen gäller per regel (2026-12, 1.0.65):** en mapp som är oförändrad får bara hoppas över för den regel som redan har läst den. En regels svep får aldrig göra att en annan regel hoppar över mappen.
- **Lugnare svep och logg (2026-12, 1.0.81):** en rad som upprepas (t.ex. "visas fortfarande i någon flik") skrivs högst var 5:e minut via `engine.quietDebug`. En mapp som inte svarade i tid får dubbel tidsgräns (20 s) nästa gång; svarar Thunderbird långsamt (>2 s) blir pausen mellan mappar lika lång som svaret, högst 5 s. Startsvepet väntar 2 min (`App.startSweepDelayMs`). "Avbryt svep" (`cancelSweep`) avbryter bara svepet – aldrig bevakningen eller kön. Felrapporten slår ihop likadana debug-rader (×antal); flyttar och fel skrivs alltid en och en.
- **Fel som inte kommer tillbaka (2026-12, 1.0.81):** ett fel vars sort (text utan siffror) inte setts på 48 h flyttas från "Ej åtgärdade fel" till `oldErrors` (högst 200, 7 dagar). Aldrig under ett stopp, en spärr eller en pågående flytt.
- **Röda dagar och semester (2026-12, 1.0.81):** viloperioden kan vila på svenska helgdagar och aftnar (`restHolidays`, på som standard). Semester (`vacationFrom`/`vacationTo`, högst ett år) vilar hela dagar även när viloperioden är avstängd.
- **Signerade uppdateringar (2026-12, 1.0.71):** XPI:n signeras (RSA-3072, SHA-256). **Sedan 1.0.80:** finns GitHub-hemligheten `SORTBRO_SIGNING_KEY` signerar arbetsflödet (fel nyckel stoppar). Finns den inte måste `ship.sh` ha signerat lokalt med `.signing/sortbro-release.key` (gitignorerad), och arbetsflödet verifierar den signaturen. Utan lokal nyckel skriver `ship.sh` platshållaren `SIGNERAS-AV-GITHUB`, som arbetsflödet aldrig godtar utan hemlighet. Den privata nyckeln får **aldrig** committas, visas i chatt eller ligga någon annanstans på GitHub än som hemlighet. Den publika nyckeln ligger i `tools/signing/` och är inbyggd i `Uppdatera-SortBro.bat`, som vägrar installera en fil utan giltig signatur. Byt aldrig nyckel i tysthet: en ny nyckel kräver ett nytt skript hos användaren, så fråga användaren först. Thunderbirds egen automatiska uppdatering kontrollerar bara `update_hash` och kan inte kontrollera signaturen. **Nyckelbyte 1.0.78 (2026-11-30):** den gamla privata nyckeln försvann med arbetsmiljön; användaren valde ny nyckel. Bat-filer från 1.0.71–1.0.77 vägrar 1.0.78+ och måste laddas ner på nytt en gång. **Nyckelbyte 1.0.80:** nyckeln försvann igen och hemligheten kom aldrig fram till GitHub (1.0.79 publicerades aldrig, taggen finns). Användaren bad mig ordna allt: ny nyckel, lokal signering. Bat-filer från 1.0.78 vägrar 1.0.80+ och laddas ner en gång.
- **Daglig hälsorapport (2026-12, 1.0.71):** första pulsen varje ny dag skriver en rad `halsorapport <datum>: …` om gårdagen (flyttade, hoppade, test, fel, svep, kontrollsvep) och visar den i felrapporten. Varje svep skriver `svep klart: …`.
- **Skyddsnät för svep (2026-12, 1.0.66):** dagens första automatiska svep är ett kontrollsvep utan cache; en svepvakt sveper när viloperioden slutar och när ett svep uteblivit (intervall + 5 min); en cachepost gäller högst 3 timmar. Inget av detta får tas bort.
- **Viloperiod (regel, 2026-12, 1.0.64):** vardagar 20:00–08:30 och hela helgen (fredag 20:00 till måndag 08:30) vilar alla regler: inga flyttar, inga automatiska svep, inga nya läsfönster. Tiderna och helgvilan går att ändra; på som standard. Ett mejl vars läsfönster användaren själv stänger flyttas ändå.
- **Hoppa över i stället för att stanna (regel, 2026-12, 1.0.64):** inget får låsa hela kön. Varje väntan på svar är högst 1 minut: en flik som inte svarat på 1 minut hoppas över (mejl som vi vet att fliken visar skyddas fortfarande), och ett läsfönster som inte visat mejlet på 1 minut stängs, mejlet läggs sist och nästa mejl tas.
- **Läsfönstret (2026-12, 1.0.61):** ett läsfönster som visar mejltexten är öppet tills användaren gör ett val. Koden får aldrig stänga det självt, varken vid tidsgräns, sen visning eller uppdatering (undantag sedan 1.0.64: ett fönster som inte visat något på 1 minut). Uppdateringar väntar medan ett läsfönster är öppet.
- **Visningskontroll (2026-12, 1.0.57):** svarar Thunderbird inte på frågan om vilket mejl som visas står bara regeln vars mejl väntar på svaret. Efter den inställda väntetiden fortsätter andra regler, och den väntande regeln tas igen när svaret kommer. Inget flyttas utan säkert svar – utom att en flik som inte svarat på 1 minut hoppas över (1.0.64). En tidsgräns i läsfönstret stoppar aldrig bevakningen.

## 8. Förslagslistor

- När användaren ber om 25 nya förslag ska alla 25 skrivas **i chatten**, inte bara i en fil. En sammanfattning får också ligga i `25-NYA-FORSLAG.md`.
- Efter varje tionde chattmeddelande ska en ny lista med **10 nya förslag** visas i chatten. Förslag får inte återanvändas från tidigare listor.
- Listan ska vara konkret: namn, nytta för användaren, prioritet och grov insats.
- Inget förslag byggs förrän användaren väljer nummer, om inte uppdraget uttryckligen säger det.

## 9. Hårda regler och dokumentation

- När användaren skriver **`- hård regel`** eller **`regel`** ska regeln skrivas in här och/eller i relevant dokumentation i samma ändring.
- Regler får inte bara ligga i chatten. De ska finnas i repot och följa med i nästa release.
- Ändra inte tidigare hårda regler tyst. Om en regel ersätts ska den gamla raderas eller markeras som ersatt med datum.
- Dokumentationen ska vara på svenska, tydlig och utan påståenden som inte är testade.
- **Lite text på releasesidan och i README.** Releasetexten (`tools/release_notes.py`) är högst fem korta punkter, en installationsrad, en stödrad och XPI-hashen. README är några rader. Detaljer hör hemma i `LAS-MIG.md`.
- **Inga personuppgifter** i repo, dokumentation eller release – inga namn, privata mejladresser, telefonnummer eller lokala sökvägar. Undantag: donationsuppgifterna (Swish, PayPal, Ko-fi) i appens donationsmeny, `README.md`, `.github/FUNDING.yml` och stödraden i releasetexten. Copyright skrivs `© SortBro`.

## 10. Test- och kvalitetskrav före klar

- Kör minst:
  - `npm ci --prefix tester`
  - `node --test tester/*.test.cjs`
  - `node tester/dom_check.cjs`
  - Chromium-layoutkontrollen från 320 till 2 560 px, ljust/mörkt, alla vyer, redigerare och donationsdialog.
- Nya funktioner ska ha egna tester. Ändrad logik får inte bara verifieras med en skärmbild.
- Inga tysta beroende- eller gränssnittsbrott: om ett ID, en klass eller en text används i test måste den finnas i HTML/CSS/JS.
- Testa att gamla data och gamla regler fortfarande läses. Testa att `updates.json` och XPI-hash stämmer.
- Rapportera alltid vad som inte kunnat testas, särskilt native Thunderbird/Windows/IMAP.
- Först när alla tester är gröna och releasen är verifierad får uppgiften kallas klar.
