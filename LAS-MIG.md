# SortBro – smart mejlsortering för Thunderbird

© SortBro

> Tilläggets id är `lasfilter@lokala-verktyg.invalid` och installationsfilen heter `SortBro-Thunderbird.xpi`. Versionen står i `addon/manifest.json`.

Ett Thunderbird-tillägg med ett eget svenskt och engelskt gränssnitt (MV2, Thunderbird 140+). Det flyttar ett mejl som matchar dina regler först när Thunderbird har markerat det som läst **och** det inte längre visas i någon mejlflik eller något meddelandefönster. Tillägget börjar alltid i **testläge utan flyttar**.

## Nyheter i 1.0.81

- **Lugnare logg.** Ett öppet mejl som väntar skrivs i loggen var 5:e minut i stället för var 4:e sekund. Felrapporten slår ihop likadana rader ("×225").
- **Snällare svep.** Svarar Thunderbird långsamt tar svepet längre pauser. En mapp som inte hann svara får 20 s nästa gång. Startsvepet väntar 2 minuter så att Thunderbird hinner synka.
- **Färre falska fel.** Öppna mejlet igen efter flytt och kontrollen av flyttmålet görs om en gång innan det räknas som fel.
- **Avbryt svep** och **förlopp** ("regel 1 av 9, mapp 30 av 43"). Bevakningen fortsätter.
- **Öppet mejl som väntar** visas med hur länge och en knapp **Gå dit**.
- **Kör bara den här regeln** erbjuds när du sparat en ny regel.
- **Knappens färg:** grön = går, gul = väntar, röd = stoppad.
- **Röda dagar och semester:** vila på svenska helgdagar och aftnar, och välj semester från–till.
- **Årsräknare:** "SortBro har flyttat N mejl åt dig i år" under Aktivitet.
- Fel som inte kommit tillbaka på 48 timmar flyttas från "Ej åtgärdade fel" till historiken.
- `Uppdatera-SortBro.bat` visar en länk till den nya bat-filen om signaturen inte stämmer.

## Nyheter i 1.0.80

1.0.79 publicerades aldrig. Allt nedan kommer med 1.0.80.

- **Rättat: "Stäng fliken" kunde stoppa bevakningen.** Hann Thunderbird inte stänga fliken, till exempel mitt i ett stort svep, stoppades hela SortBro med "internal_error". Nu får du ett lugnt besked och bevakningen fortsätter. Samma skydd gäller alla knappar som bara visar eller läser något.
- **Ny signeringsnyckel.** Använder du `Uppdatera-SortBro.bat`: ladda ner den nya en gång från releasesidan. Thunderbirds egen uppdatering påverkas inte.
- **Loggverktygen har fått en egen rad.** De nio knapparna under **Teknisk aktivitet** låg tidigare utspridda i rubrikraden och kunde dela upp sig olika beroende på fönsterbredd. Nu bildar de en jämn verktygsrad under rubriken, med gruppetiketten "Loggverktyg" för skärmläsare.
- **Jämna förslagskolumner.** Inkorgens avsändare och ämnesord ligger i ett rutnät med etiketten ovanför, så att domäner och ord kan jämföras lodrätt. På telefon blir det en kolumn.
- **Läsbara radlängder.** Loggens förklaringar hålls inom en bekväm radlängd i stället för att spänna över hela kortet.
- **Hjälpsidan är en centrerad läskolumn.** Rubrik, introduktion och hjälpkort följer samma kolumn i stället för att lämna en tom yta till höger.
- **Regelkortets knappar** behåller sin naturliga bredd på surfplatta i stället för att bli två tunga halvbreda block. På telefon staplas de som förut.
- **Telefonvyn:** loggknapparna tar två kolumner, och aktivitetstabellen behåller sina kolumner med egen vågrät rullning så att tidsstämplar inte bryts mitt i.

Verifierat med **757 automatiska tester** (inklusive sju nya layoutvakter), **646 DOM-kontroller** och en Chromium-genomgång av alla fem flikarna i sju lägen (420–1 600 px, ljust/mörkt, kompakt/luftig/extra luftig och stor text) utan vågrät överflytning.

## Nyheter i 1.0.78

- **Luftigare layout.** Standardläget "Luftig" har fått mer luft mellan kort, fält, rader och knappar.
- **Nytt läge: Extra luftig.** Det ger ännu mer luft och väljs under Inställningar → Layout. Kompakt är som förut.
- Textstorleken ändras aldrig av layoutvalet. I smala fönster blir det mindre luft, så att allt får plats.
- **Ny signeringsnyckel.** Använder du `Uppdatera-SortBro.bat`: ladda ner den nya en gång från releasesidan. Den gamla säger STOPP vid 1.0.78 och senare. Thunderbirds egen uppdatering påverkas inte.

## Nyheter i 1.0.77

- **Lås upp mappar.** Varje spärrad mapp eller spärrat konto visas nu på en egen rad överst i SortBro. Raden visar mappen, sedan när den är spärrad och orsaken. Med **Lås upp** låser du upp just den mappen, och med **Lås upp alla** låser du upp alla. Ett svep startar direkt, så att mejl som väntat flyttas.
- Upplåsning rör aldrig en osäker flytt eller ett stopp av hela motorn. För sådana används fortfarande "Rensa spärr och fortsätt".

## Nyheter i 1.0.76

- **När en spärr hävs startar ett svep direkt.** Mejl som kom in medan målmappen var spärrad, till exempel Fortnox-fakturor i inkorgen, flyttas då med en gång i stället för vid nästa timsvep. Under viloperioden väntar svepet tills vilan är slut.

## Nyheter i 1.0.75

- **Spärrade mappar läks av sig själva.** En spärrad mapp provas igen efter 2, 10, 30 och 60 minuter och sedan var 3:e timme. Den kontrolleras på samma sätt som före en flytt. Svarar den hävs spärren och mejlen flyttas dit igen. Svarar den inte ligger spärren kvar.
- **En stor mapp som är långsam spärras inte längre.** Hinner en mapp inte svara under ett svep hoppas den över och provas igen vid nästa svep. Förut spärrades den i flera dagar, och då kunde inga mejl heller flyttas till den (till exempel Fortnox-mapparna).
- Aktiva spärrar syns nu också under "kvarvarande fel" i Kopiera dagens loggar och i hälsorapporten.

## Nyheter i 1.0.74

- **Öppet mejl väntar inte längre.** Visas ett mejl som ska flyttas i en egen flik eller ett eget fönster markeras fliken och stängs. Visas det i förhandsvisningen släpps markeringen. Mejlet flyttas och öppnas sedan igen i målmappen: i en ny flik, eller i ett eget fönster om det låg i ett sådant.
- SortBros läsfönster och olästa mejl rörs aldrig. Svarar någon flik inte väntar mejlet som förut.
- Du kan stänga av det under Inställningar: "Öppet mejl: stäng fliken, flytta och öppna mejlet igen i målmappen". Det är på från början.

## Nyheter i 1.0.73

- **Kopiera dagens loggar** tar nu med alla kvarvarande ej åtgärdade fel, oavsett dag, och fortfarande alla dagens rader ur tekniska loggen.
- **Spärrar syns:** läget visar alla spärrade mappar och konton, och svepraden visar `sparrade=` och `avvisade=`. Matchade mejl kan inte längre försvinna tyst ur ett svep.
- **Hälsorapporten** räknar nu även svep från äldre versioner, så den varnar inte längre i onödan för "inget svep kördes".

## Nyheter i 1.0.72

- **Kopiera dagens loggar:** knappen (förut *Kopiera alla loggar*) kopierar läget just nu och alla rader från i dag ur fellogg och teknisk logg, inget från tidigare dagar.

## Nyheter i 1.0.71

- **Signerade uppdateringar:** `Uppdatera-SortBro.bat` installerar bara en fil som är signerad med SortBros nyckel. En ändrad fil stoppas, även om kontrollsumman har bytts ut. Releasen har nu tio filer, bland dem `SortBro-Thunderbird.xpi.sig`.
- **Daglig hälsorapport:** varje morgon skriver loggen en rad om gårdagen (flyttade, överhoppade, fel, svep och kontrollsvep) och säger till om något saknas. Senaste raden finns också i felrapporten.

## Nyheter i 1.0.70

- **Kopiera alla loggar:** en knapp på översikten och under Aktivitet kopierar felrapport, fellogg och hela tekniska loggen i ett klick. Nekas urklipp visas texten markerad i loggfönstret (fliken *Alla loggar*).

## Nyheter i 1.0.69

- **Koppla avsändaren till regel:** högerklicka på ett mejl → *SortBro: Koppla avsändaren till regel* → välj regel. Från-adressen läggs till som ett ELLER-villkor direkt, och en bock visar regler som redan har adressen. *Fler val…* öppnar den vanliga dialogen.

## Nyheter i 1.0.68

- **Färre falska krockvarningar:** en regel på exakt Från-adress krockar inte längre med en regel på en annan domän (t.ex. wordpress@limoeurope.com mot fortnox.se).

## Nyheter i 1.0.67

- **Tydligare krockvarning:** varningen säger nu vilka villkor som gör att ett mejl kan matcha båda reglerna, t.ex. "Domän är exakt fortnox.se och Ämne innehåller wordpress", i stället för en tom parentes.

## Nyheter i 1.0.66

- **Kontrollsvep:** dagens första automatiska svep läser alla mappar för alla regler utan cache.
- **Svepvakt:** svep direkt när viloperioden slutar, och ett uteblivet svep körs inom 5 minuter.
- **Cachen gäller högst 3 timmar,** sedan läses mappen om.

## Nyheter i 1.0.65

- **Rättat:** det automatiska svepet hoppade över Inkorgen för alla regler utom den första. Nu letar varje regel i alla sina mappar.

## Nyheter i 1.0.64

- **Inget låser kön:** en flik som inte svarar på 1 minut hoppas över, och övriga mejl flyttas. Mejl som vi vet att fliken visar flyttas inte.
- **Läsfönster max 1 minut utan svar:** visar fönstret inget på 1 minut stängs det, mejlet tas igen senare och nästa mejl tas.
- **Viloperiod:** vardagar 20:00–08:30 och hela helgen vilar alla regler. Ändra under Inställningar.

## Nyheter i 1.0.63

- Läsfönstret: knappen heter nu ”Stäng och flytta” – mejlet flyttas direkt när du stänger.

## Nyheter i 1.0.62

- Stänger du läsfönstret flyttas just det mejlet direkt – före resten av kön.

## Nyheter i 1.0.61

- **Läsfönstret är öppet tills du gör ett val.** SortBro stänger aldrig sitt läsfönster självt. Det gäller även när Thunderbird är långsamt, när fönstret kommer fram sent eller när visningen inte hann bekräftas. Visas mejltexten senare räknas visningen som bekräftad, och mejlet flyttas när du stänger fönstret. Gick det inte att bekräfta visas mejlet igen efter att du stängt fönstret.
- En uppdatering av SortBro väntar medan ett läsfönster är öppet.
- Ett läsfönster räknas inte längre som stängt bara för att Thunderbird inte listar det. Mejlet flyttas alltså inte medan du läser.

## Nyheter i 1.0.60

- **Väntetiden går att ställa in, 1 minut som standard.** Under **Inställningar → Sortering & säkerhet** väljer du hur länge en regel får stå still innan nästa regel tas: 1, 3, 5, 10 eller 30 minuter.
- **Du ser vilken flik som inte svarar.** När Thunderbird inte svarar på frågan om vilket mejl som visas står fliken under beskedet överst. Där ser du typ (mejlflik eller meddelandeflik), mapp, fönster, sedan när och antal försök. Med **Gå till fliken** kommer du direkt dit. **Stäng fliken** stänger den efter att du bekräftat. Huvudfönstrets första mejlflik kan inte stängas. Samma uppgifter skrivs i loggen.
- **Kopiera felrapport.** En knapp under **Aktivitet**, och i beskedet överst när något väntar, kopierar en rapport till urklipp. Den innehåller versioner, läget just nu, regeln med turen, väntande regler med orsak, flikar som inte svarar, ej åtgärdade fel och de senaste två timmarnas tekniska logg. Ingen mejltext ingår. Regelnamn och mappnamn kan finnas med. Nekas urklipp visas rapporten i loggfönstret så att du kan kopiera den själv.

## Nyheter i 1.0.59

- **3 minuter i stället för 15.** Står en regel still i 3 minuter tas nästa regel. Turen går tillbaka när orsaken är borta.
- **Läsfönstret läggs överst.** När SortBro öppnar ett mejl för läsning ber tillägget Thunderbird att lägga fönstret överst och ge det fokus. Det gäller både före och efter flytt.

## Nyheter i 1.0.58

- **En regel i taget.** Kön körs alltid en regel åt gången, i den ordning mejlen köades. En regel behåller turen tills den inte har fler mejl att flytta.
- **Står regeln still i 15 minuter tas nästa regel.** Det kan bero på att Thunderbird inte svarar, att läsfönstret är öppet eller att mejlet inte går att läsa. Orsaken och tiden sparas i loggen och visas i rutan överst så länge regeln väntar, även hela natten. När orsaken är borta, till exempel när Thunderbird svarar igen, går turen tillbaka till den väntande regeln.

## Nyheter i 1.0.57

- **Andra regler fortsätter efter 15 minuter.** Ibland svarar Thunderbird inte på frågan om vilket mejl som visas. Då väntar bara regeln vars mejl behöver svaret. Efter 15 minuter fortsätter de andra reglerna, och den väntande regeln tas igen så fort Thunderbird svarar. Inget mejl flyttas utan ett säkert svar.
- Svarar en mejlflik inte används de markerade mejlen i fliken som svar. Ett mejl som visas i en mejlflik är alltid markerat, så svaret blir lika säkert.

## Nyheter i 1.0.56

- **Ingen stoppad bevakning när läsfönstret är långsamt.** Hinner Thunderbird inte skapa läsfönstret väntar mejlet och provas igen: efter 1, 2, 5 och sedan 10 minuter i taget. Ingenting flyttas under tiden.
- **Kvarblivna läsfönster spärrar inte längre.** Ett läsfönster som blev kvar efter en tidsgräns, utan något mejl som väntar på det, stängs automatiskt. Sedan fortsätter flyttarna.
- Medan Thunderbird inte svarar på frågan om vilka mejl som visas öppnas inga nya Före-fönster.

## Nyheter i 1.0.55

- **Flytta först – visa sedan i läsfönstret.** En ny kryssruta i regeln, under valet för mejlfönstret. Kryssa i den för de regler där du vill ha det. Mejlet flyttas först och visas sedan i SortBros läsfönster, på samma sätt som Före-fönstret. Det gäller alla mejl som regeln flyttar, lästa som olästa. Ett fönster åt gången: nästa mejl från en sådan regel flyttas när du stänger fönstret. Andra regler påverkas inte.
- Om läsfönstret inte går att öppna är flytten ändå klar. Det skrivs i loggen, men bevakningen stoppas inte. Medan nya läsfönster är pausade väntar mejlen från regeln.

## Nyheter i 1.0.54

- **Svepen läser om bara det som ändrats.** Förr glömde SortBro hela mappbilden så fort något hände, så varje timsvep läste om alla mappar. Nu glöms bara mappen där ett mejl kom in, ändrade lässtatus eller flyttades till eller från. Övriga mappar jämförs fortfarande mot antal mejl och olästa. Den dagliga rensningen och knappen **Rensa cachen nu** läser om allt som förut.
- **En mapp i taget.** Efter varje mapp som svepet faktiskt läser får Thunderbird en halv sekunds paus innan nästa.
- **Läsfönstret öppnas även under ett svep.** Regler som visar mejlet före flytt behöver inte vänta tills ett långt svep är klart. Det är fortfarande högst ett fönster åt gången.
- **Ett mejl som inte svarar i tid stoppar inte bevakningen.** Mejlet väntar och provas igen efter 1, 2, 5 och 10 minuter. Ingen flytt har startat. Först efter fyra misslyckade försök i rad stoppas bevakningen som förut.

## Nyheter i 1.0.53

- **Visa logg direkt i appen.** Knappen **Visa logg** finns på översikten (även när bevakningen är stoppad), under Aktivitet och i Inställningar. Där kan du växla mellan fellogg och teknisk logg, kopiera, spara eller uppdatera. Att visa loggen ändrar ingenting.
- **Långsamt läsfönster stoppar inte längre bevakningen.** Om Thunderbird inte hinner öppna SortBros läsfönster väntar mejlet och provas igen efter 1, 2, 5 och 10 minuter. Ingen flytt har startat. Först om det misslyckas fyra gånger i rad stoppas bevakningen som förut. Andra fönsterfel stoppar direkt, precis som tidigare.

## Nyheter i 1.0.52

- **Svepet köar alla andra mejl medan ett flyttas.** Flyttarna går fortfarande ett i taget med 1 sekunds paus, men svepet väntar inte längre på varje flytt. Kön rymmer 100 mejl åt gången. Resten tas när det blir plats eller i nästa svep.

## Nyheter i 1.0.51

- **Ett mejl i taget.** SortBro flyttar ett mejl, väntar tills Thunderbird har bekräftat flytten och tar sedan en paus på 1 sekund innan nästa mejl flyttas. Två flyttar körs aldrig samtidigt.
- **Svepet väntar medan ett mejl flyttas.** Det letar inte i nästa mapp förrän flytten är klar (högst 30 sekunder per väntan).

## Nyheter i 1.0.50

- **Thunderbird låser sig inte längre när visningsfrågan inte besvaras.** Medan SortBro väntade på svar om vilket mejl som visas startade varje kontroll nästa direkt, hundratals gånger per sekund. Nu väntar kontrollen till den visade tiden ("Nytt försök kl."). Inget flyttas medan svaret är osäkert, precis som förut.
- **Loopspärr:** kommer fler än 20 kontroller inom 2 sekunder pausar SortBro i 2 sekunder och skriver det en gång i loggen.
- **Lugnare logg:** samma `tick`-rad skrivs bara när läget ändras eller en gång i minuten.

## Nyheter i 1.0.49

- **Dina uppgifter ligger kvar vid uppdatering.** Vid varje versionsbyte sparar SortBro först en orörd kopia av regler, inställningar och inlärda förslag (de tre senaste versionsbytena).
- **Oläsbara regler skrivs aldrig över.** Kan en ny version inte läsa dina sparade regler lämnas de orörda, och ingen tom säkerhetskopia ersätter den gamla – tills du själv importerar eller återställer en kopia.
- **Skarpare logotyp och ikoner.** Ny logotyp utan suddiga skuggor, en egen variant för små storlekar, nya symboler i appen och tryckfiler i `branding/`.
- **Kortare releasesida och README**, och stöd via Ko-fi och PayPal direkt på GitHub. Donationsmenyn i appen finns kvar.

## Nyheter i 1.0.48

- **Självläkande osäkra flyttar:** när en flytt saknar kvitto (`uncertain_move`) letar SortBro själv upp mejlet med dess Message-ID efter 2, 5, 15 och 30 minuter och sedan varje timme. Ligger mejlet i målet och inte i källan räknas flytten som klar. Ligger det kvar i källan och inte i målet blev flytten aldrig av. Är alla försök kända hävs spärren av sig själv och ett svep tar igen det som missats. Finns en kopia på båda ställena, inget mejl alls eller ett sökfel ligger spärren kvar – SortBro gissar aldrig. Felrutan visar när nästa kontroll görs.
- **Hängande kontroller släpps:** om ett Thunderbird-anrop aldrig svarar släpps kontrollen efter tre minuter, i stället för att kön står still tills Thunderbird startas om. En flytt som redan har startat rörs aldrig, och den gamla kontrollen kan inte flytta något om den vaknar senare.
- **Pulsen kan inte tystna:** ett fel i en enskild del av bakgrundspulsen stoppar inte längre resten, och en egen vakt startar om pulsen om den har stått still i över en minut.
- **Lugnare omstarter:** kommer samma stopp tillbaka direkt efter en automatisk omstart dubblas väntetiden (20 min, 40 min, 80 min … högst 4 timmar). En timme utan stopp nollställer väntetiden.
- **Säkrare tillägg:** innehållspolicyn blockerar nu även plugin-objekt, `<base>` och formulärnavigering (`object-src 'none'; base-uri 'none'; form-action 'none'`). Releasekontrollen stoppar en release om tillägget får nya rättigheter, laddar kod utifrån, använder `eval` eller råkar innehålla test- eller skriptfiler.
- **Städad release-sida med alla filer:** varje release har nu alla nio filer löst – XPI, kontrollsumma, `updates.json`, de tre Windows-skripten, handboken, hela zippen och `SHA256SUMS.txt` – och en releasetext med nyheter, installation och kontrollsummor. Bara den senaste versionen och bryggan v1.0.0 ligger kvar som releaser. Äldre versioner finns kvar som git-taggar.
- **Säkrare publicering:** GitHub-verktygen är låsta till exakta commit-SHA, rättigheterna är minsta möjliga, taggen måste stämma med versionen och arbetsflödet hämtar tillbaka filerna från GitHub och jämför dem med det som byggdes.

Verifierat med **644 automatiska tester** (17 nya för självläkning och releasesäkerhet) och **581 DOM-kontroller**. Chromium-layoutkontrollen kunde inte köras i den här miljön (ingen webbläsare). Gränssnittsändringen är en textrad i felrutan.

## Nyheter i 1.0.47

- **Gammalt visningsstopp rensas vid start:** en sparad `display_error`-spärr från versioner före 1.0.41 återuppstår inte längre som **STOPPAD** efter uppdateringen. SortBro väntar i stället på visningsfrågan och flyttar ingenting medan svaret är okänt.
- **Feloggen städas i samma steg:** den historiska visningsspärren tas bort när motorn startar frisk, så felloggen inte visar ett fel som redan är åtgärdat.
- **Automatisk omstart är kvar** för andra stopp, men en gammal visningsspärr behöver inte längre vänta i 20 minuter.

Verifierat med **627 automatiska tester** och **581 DOM-kontroller**; den tidigare Chromium-layoutkontrollen (104 kontroller) påverkas inte av denna bakgrundsändring.

## Nyheter i 1.0.46

- **Bara en branch:** `main` är borttagen och GitHubs standardbranch är `arena/4044d6f0-lasfilter`. Den gamla huvudhistoriken finns kvar i taggen `archive/main-91d6ab2`. Inga merges eller PR:er har använts.
- **Regelinspektören från 1.0.45 är oförändrad:** tidslinjen visar fortfarande varje villkors faktiska värde och en tydlig slutsats.

## Nyheter i 1.0.45

- **Regelinspektör 2.0:** panelen **🔍 Varför ligger mejlet här?** visar nu en tidslinje för regeln – varje villkor med mejlets faktiska värde, om det stämde, hur många villkor som krävdes (alla eller minst ett) och en tydlig slutsats. Det gäller både regeln som vinner och den närmaste regeln när ingen matchar.
- **Ingen gissning:** storlek visas i kB, datum som ÅÅÅÅ-MM-DD och avsändare/ämne/mottagare med det värde som faktiskt jämfördes. Panelen läser fortfarande bara mejlets huvuden och ändrar eller flyttar ingenting.

Verifierat med **626 automatiska tester**, **581 DOM-kontroller** och **104 Chromium-layoutkontroller** (320–2 560 px, ljust/mörkt, alla fem vyer och regelinspektören).

## Nyheter i 1.0.44

- **Arkivstädningen fungerar även på Windows:** sökningen efter gamla arkivmappar matchar både `/` och `\`, och rensningen kontrollerar den normaliserade sökvägen innan något tas bort. Dagens tre filer och sjudagarsarkivet är oförändrade.

## Nyheter i 1.0.43

- **Manuella svep rensar också åtgärdade svepfel:** när ett svep lyckas tas en tidigare `sweep_error` bort ur felloggen, oavsett om svepet startades automatiskt eller med knappen.
- **Dokumentationen om branch och standardbranch är korrigerad:** arbetet sker endast på `arena/4044d6f0-lasfilter`; `main` är en orörd baslinje eftersom GitHub-rollen i sessionen saknade behörighet att byta standardbranch. Ingen merge eller PR har gjorts.

## Nyheter i 1.0.42

- **Dagens logg är exakt tre filer:** `lasfilter-logg.txt` (teknisk), `sortbro-aktivitet.txt` (läsbar aktivitet) och `sortbro-fellogg.txt` (samlad fellogg). Alla tre ligger i `Hämtade filer/Lasfilter/logs/`.
- **Gårdagens logg arkiveras:** de tre filerna flyttas till `Lasfilter/logs/arkiv/ÅÅÅÅ-MM-DD/` och raderas automatiskt efter **7 dagar**. Dagens filer skrivs alltid om på samma plats, så det finns aldrig mer än tre aktuella loggfiler.
- **Felloggen visar bara sådant som inte är åtgärdat:** när en visningskontroll, oläståterställning, flytt, svep eller automatisk omstart lyckas tas just den feltypen bort automatiskt. Historiska fel från äldre versioner rensas vid en frisk start. Den manuella knappen **Rensa åtgärdade fel** finns kvar för resten.
- **Säker skrivning:** ett misslyckat filanrop försöker igen efter högst en minut i stället för att starta en oändlig skrivloop. Felloggen skrivs även när de andra filerna inte kunde sparas.
- **En arbetsbranch:** allt arbete, alla releaser och alla uppdateringar går från `arena/4044d6f0-lasfilter`, som också är GitHubs standardbranch. `main` är borttagen; den gamla historiken finns i arkivtaggen `archive/main-91d6ab2`.

Verifierat med **625 automatiska tester**, **577 DOM-kontroller** och **822 Chromium-layoutkontroller** (320–2 560 px, ljust/mörkt, fem vyer).

## Nyheter i 1.0.41

- **Visningsfrågan kan inte längre stoppa SortBro:** när Thunderbird inte svarar på `getDisplayedMessages` provas även `getDisplayedMessage` för samma flik. Svarar ingen av dem väntar SortBro i stället för att sätta en spärr. Inga mejl flyttas medan svaret är okänt, men bevakningen fortsätter och nästa försök görs automatiskt.
- **Ett eget vänteläge i gränssnittet:** gult besked med klockslag för nästa försök och knappen **Försök igen nu**. Det är inte samma sak som ett stopp och kräver ingen manuell rensning.
- **Lugnare logg:** en långsam visningsfråga loggas som en enda informationsrad, inte som ett nytt `display_error` varje gång. Historiska fel från äldre versioner ligger kvar i 7-dagarsarkivet tills de gallras eller du väljer **Rensa åtgärdade fel**.
- **Säkerhetsregeln är oförändrad:** om svaret är okänt flyttas ingenting. Direktläge och regler som inte väntar på stängd visning påverkas inte.

Verifierat med **623 automatiska tester** (nya tester för fallback, vänteläge och omedelbart nytt försök), **577 DOM-kontroller** och **822 Chromium-layoutkontroller** (320–2 560 px, ljust/mörkt, fem vyer).

## Nyheter i 1.0.40

- **Seg visningskontroll stoppar inte längre motorn:** när Thunderbird inte hinner svara på vilket mejl som visas (tidigare efter 0,4 s) skjuts just den flytten upp och provas igen efter 5 s, 15 s, 30 s, 1 min, 2 min och sedan var 5:e minut. Tidsgränsen är nu 2–2,5 s och växer för varje försök (högst 8 s). Under tiden flyttas inget som kan vara öppet; direktregler och bevakningen fortsätter som vanligt. Efter 10 misslyckanden i rad väntar SortBro fem minuter i taget i stället för att skapa en spärr.
- **Automatisk omstart efter 20 minuter:** om bevakningen ändå stoppas försöker SortBro starta den igen 20 minuter senare, även om Thunderbird startats om under tiden. Därefter körs ett svep för att ta igen det som missats. Ett **osäkert flyttförsök** och **oläsbar lagring** startas aldrig om automatiskt – där krävs fortfarande **Rensa spärr och fortsätt**. En paus som du själv har valt ligger kvar. Felrutan visar klockslaget för nästa försök.
- **Olästa mejl hittas igen efter IMAP-synk:** när ett flyttat mejl ska hållas oläst och Thunderbird har bytt mejlets id i målmappen letas det upp igen via Message-ID. Raden `aterstall_olast_misslyckades` ersätts av en enda informationsrad när mejlet inte går att hitta.
- **Tydligare logg:** återställningen av ett sparat stopp vid uppstart skriver vad som hände, i stället för en tom felrad. Mejl som markeras lästa i en regels målmapp loggas som **redan i målmappen**, och mejl där regeln finns men läsläget inte tillåter flytt loggas som sådana, i stället för ”ingen regel matchar”.

Verifierat med **620 automatiska tester** (11 nya för uppskjuten visningskontroll, automatisk omstart, olästa mejl efter id-byte och loggtexterna) och **575 DOM-kontroller**.

## Nyheter i 1.0.39

- **Ett märke överallt:** ny, skarpare logotyp med ett gemensamt vektormärke för appikon, webbgränssnitt och verktygsfält. `branding/SortBro-logo.svg` är redigerbar master för tryck, med horisontell lockup och färg-/marginalguide i `branding/README.md`.
- **Skarpare ikoner:** enhetligt 24 px-rutnät, 2 px linje och `geometricPrecision`; applogotypen är alltid `icon.svg` i stället för en nedskalad 32 px-rasterbild. Årstiderna färgar fortfarande verktygsfältets ikon och hero-bilden.
- **Sorterbara loggkolumner:** klicka på **Tid**, **Händelse**, **Nivå** eller **Antal** i aktivitetstabellen. Pilen och `aria-sort` visar ordningen; tangentbord och skärmläsare fungerar. Standarden är nyast först och behåller den snabba tilläggsritningen.
- **Rensa åtgärdade fel:** en egen knapp under Aktivitet tar bort felposter ur den separata felloggen. Den är avstängd så länge en spärr, ett pågående jobb eller en aktiv felorsak finns kvar, och rör aldrig regler, kö eller flyttjournal.
- **Sjudagarsarkiv:** teknisk logg och fellogg behåller de senaste **7 dagarna** (högst 5 000 rader). Äldre poster gallras automatiskt. Båda loggarna skrivs fortfarande samlade till `Hämtade filer/Lasfilter/logs/`.
- **Säkrare uppdatering:** uppdateringskontrollen försöker en gång per dygn, strax efter midnatt, och kontrollerar en extra gång att ingen flytt startat efter att skrivningarna spolats ut. Uppdateringsskriptet verifierar hash och aktiv version, startar Thunderbird **minimerat** och tar bort den tillfälliga säkerhetskopian först när den nya versionen är aktiv.
- **Ingen terminal:** `SortBro-Uppdatera-Tyst.vbs` startar uppdateringen utan konsolfönster. `Uppdatera-SortBro.bat` startar automatiskt om sig via den när den finns. `Schemalagg-SortBro-00.bat` skapar en tyst nattlig uppgift klockan 00:00.
- **Hårdare regler i repot:** `AGENTS.md` samlar branchregeln (endast `arena/4044d6f0-lasfilter`, aldrig `main`, aldrig merge/PR), releasekravet (alltid höjd version och **Latest**), logg-/uppdateringskraven, testkraven och regeln om 10 nya förslag efter varje tionde chattmeddelande.
- **Inte tillämpligt i SortBro:** egen profilflik och kryssruta i en projektskapare. SortBro har varken profiler eller projekt; inga tomma platshållare har lagts in.

Verifierat med **609 automatiska tester**, **575 DOM-kontroller** och **987 Chromium-layoutkontroller** (320–2 560 px, ljust/mörkt, fem vyer, redigerare, donation och 2× DPI). Riktig Thunderbird-/Windows-körning av `.bat`, `.vbs` och schemaläggningen kan inte göras i den här miljön och är därför statiskt granskad.

## Skillnaden mot vanliga filter

Thunderbirds egna filter körs när mejlet kommer in. Detta tillägg körs händelsestyrt via Thunderbirds egna gränssnittsprogram (läst-markering, visning, flytthändelse) och ändrar därför **inte** `msgFilterRules.dat`, `prefs.js` eller någon profilfil. Det samexisterar med dina befintliga filter; stäng av filter som redan flyttar samma mejl vid mottagandet, eftersom tillägget inte blockerar dem. Undantaget är den frivilliga **import och export av filterfilen**: där skriver tillägget en fil åt dig och läser en fil du själv väljer, men det rör aldrig profilens egen `msgFilterRules.dat` – den byter du ut själv när Thunderbird är stängt (se *Thunderbirds egna filter* nedan).

”Läst” är Thunderbirds läst-markering, inte en bedömning av att du har läst färdigt. Ett mejl som öppnas i en flik eller ett meddelandefönster räknas som läst, men flyttas först när alla visningar är stängda och två sekunder har gått.

## Installation

1. Kontrollera att Thunderbird är **140 eller senare** (Hjälp → Om Thunderbird).
2. Öppna Inställningar → Tillägg och teman → kugghjulet → **Installera tillägg från fil…** och välj `SortBro-Thunderbird.xpi`.
3. Tillåt behörigheterna när Thunderbird frågar. De förklaras under ”Integritet”.
4. Starta om Thunderbird om det efterfrågas. Klicka sedan på kuvertikonen i verktygsfältet eller öppna Inställningar → Tillägg → SortBro → Inställningar.
5. Tillägget körs varje gång Thunderbird startar. Ingen separat autostart behövs.

Inga filer installeras någon annanstans, och inga externa program krävs.

## Din första regel

1. Öppna en mejlflik och markera ett befintligt mejl där, exempelvis en faktura.
2. Öppna **Regler → Ny från markerat mejl** för att fylla konto och första villkoret. Editorn visas i stället för regellistan.
3. Kryssa i ett eller flera källkonton, välj en gemensam målmapp, lägg till fler villkor vid behov (OCH/ELLER) och **Spara regel**.
4. **Testa markerat** visar om villkoren matchar och varför en flytt eventuellt inte sker nu. Testet flyttar aldrig något.
5. När du är nöjd: skicka eller ta emot ett nytt mejl, läs det, gå vidare till nästa. I testläge simuleras bevakningen och räknas som prov.
6. Välj **Aktivera flytt** först när proven ser rätt ut. Då utförs riktiga flyttar för framtida läst-markeringar.

Redan lästa gamla mejl massbehandlas inte. Vill du testa på ett sådant, välj **Bevaka markerat läst →** i nederkanten; det köar just det mejlet.

## Samma regel för flera konton

I regelredigeraren finns **Konton som regeln ska läsa**. Kryssa i de konton som ska omfattas och välj **en gemensam målmapp**. Exempel: Fortnox-mejl från både privatkontot och arbetskontot kan flyttas till samma Fakturor-mapp, även i ett tredje konto eller i Lokala mappar. Kontovalet ändrar inte målet automatiskt och **Spara regel** krävs innan ändringen gäller.

- Samma villkor, läst-/olästval, före-/eftervisning och eventuella fördelningar gäller för alla valda konton. Fördelningsmål och årsmappar är också gemensamma, inte ett mål per konto.
- Regelns svep och diagnos omfattar vanliga mappar i alla valda konton. Målmapparna undantas från svepet, liksom tidigare specialmappar. Inkommande mejl och läst-markeringar använder samma kontoval.
- Endast uttryckligen markerade konton ingår. Nya konton läggs inte till automatiskt. Minst ett konto krävs; ett saknat sparat konto visas som saknat och ersätts inte med ett annat konto.
- Gamla regler behåller sitt enda konto. Flerkontovalet sparas i ett extra fält, **sourceAccounts**, medan det första kontot behålls i **sourceAccount** för befintliga arbetsflöden. Stöd för flera konton kräver **SortBro 1.0.30 eller senare**.
- JSON-export/import och veckobackuper bevarar hela kontovalet. Vid import måste de uttryckligen angivna kontona finnas; tillägget gissar inte ersättningskonton i en annan profil. Thunderbirds egna filterfiler gäller per konto och kan inte bevara detta val: flerkontoregler hoppas därför över med en tydlig förklaring i **msgFilterRules.dat-exporten**. Använd SortBros JSON-export för dessa regler.
- Kögräns, felskydd, testläge och läsfönstrets säkerhetskontroller gäller även när fler konton används. Kontrollera först regeln i testläge, särskilt vid flytt mellan konton.

## Snabbare vägar till en färdig regel

- **Föreslagna regler → Skapa från ett förslag (snabbregeln):** Inkorgens ledtrådar och snabbskapandet har en egen flik.
  - **Klickbara förslag:** SortBro läser Inkorgen en gång och visar *Avsändare i Inkorgen* och *Ord i ämnesrader* med antal mejl. Ett klick fyller fälten – du behöver aldrig kunna en exakt adress. Återkommande avsändare och ord som redan har en regel föreslås aldrig.
  - **Fler förslag när du vill:** de åtta vanligaste avsändarna och de sex vanligaste ämnesorden visas direkt; resten ligger bakom **＋ visa fler**. Varje förslag bär en ledtråd – *"Vanligaste adressen: order@klarna.se · Senaste ämnet: Order bekräftad"* – och ett **✕** döljer ett förslag du inte vill se. *Visa dolda förslag igen* tar tillbaka dem.
  - **Live-räkning som säger sanningen:** så snart fältet har ett värde står det i klartext hur många mejl regeln flyttar **just nu** – *"3 mejl i Exempelkonto matchar just nu"*. Siffran gäller bara **kontot målmappen ligger i**, precis som regeln själv, och den räknar bara mejl som faktiskt flyttas: är några olästa och kryssrutan *Flytta olästa mejl* är av står det *"2 av 3 flyttas nu – 1 olästa väntar på att läsas"* i stället för ett löfte som inte hålls. Är Inkorgen större än de 400 senaste mejlen som läses står det också, i stället för att låtsas att siffran är hela Inkorgen. Ingenting sparas förrän du klickar.
  - **Räkningen är omedelbar:** Inkorgen läses en gång och återanvänds i två minuter, så siffran kommer direkt när du skriver. **↻ Läs Inkorgen igen** läser om allt, och efter en flyttning räknas det från början igen.
  - **Klarspråk i stället för villkor:** raden under målmappen skriver ut exakt vad regeln gör: *"Flytta mejl från klarna.se till Fakturor"*. Skriver du ett löst ord (t.ex. `klarna`) blir villkoret *avsändaren innehåller klarna*; skriver du en full domän (`klarna.se`) eller adress (`order@klarna.se`) blir det en exakt träff. Ämnesord blir alltid *innehåller*.
  - **Ett klick till färdig regel:** **＋ Skapa regel** sparar regeln i Regler utan att lämna förslagsfliken, **⚡ Lägg till och flytta nu** sparar och kör den direkt mot Inkorgen.
  - **＋ Ny mapp** föreslår ett mappnamn ur det du skrev: `klarna.se` → *Klarna*, `wordpress@limoeurope.com` → *Limoeurope*.
  - Kryssrutorna *Flytta olästa mejl* (förkryssad) och *Öppna i nytt fönster* styr regeln direkt; årsmappar förblir avstängda som standard. Kryssar du ur *Flytta olästa mejl* ändras siffran direkt, så du ser vad som händer innan du sparar.
  - **Snabbregeln minns:** målmappen du använde sist är förvald nästa gång du använder Föreslagna regler, och **Esc** tömmer fältet när du ångrar dig.
  - Allt sker lokalt: förslagen bygger bara på avsändare, ämnesrader och antal – ingen mejltext lämnar datorn, och ingenting skapas utan ditt klick.
- **＋ Importera domäner/adresser till en befintlig regel:** i regelredigeringen, under villkoren, finns en ruta där du klistrar in en eller flera domäner/adresser – en per rad, med komma, semikolon eller mellanslag. Varje rad blir ett **villkor i just den regeln**, utan att de gamla villkoren rörs.
  - Adress (`order@klarna.se`) och domän (`klarna.se`) blir **exakta träffar**; ett löst ord blir *avsändaren innehåller*. Klamrar och `mailto:` städas bort automatiskt.
  - Flera villkor kopplas ihop med **"minst ett av villkoren"** (flera avsändare betyder ju eller) – rutan säger till när kombinationen ändras och hur många villkor som lades till.
  - **Dubbletter hoppas över** och räknas upp i klartext (*"2 hoppades över (dubbletter eller regeln är full)"*), och regeln kan aldrig få fler än **8 villkor**.
  - Ändringen ligger i utkastet tills du trycker **Spara regel** – då sparas en regelkopia först, precis som vanligt.
  - Snabbvägen: i **⚡ Skapa regel på tio sekunder** väljer du *Lägg till i: \<regel\>* i listan och trycker knappen – då läggs avsändaren in i den regeln direkt, och **⚡ Lägg till och flytta nu** kör den också. Har regeln villkor sedan tidigare frågar SortBro först, eftersom nya avsändare blir alternativ (ELLER).
- **1-klicksmallar:** *Fakturor & Kvitton*, *Order & Leverans*, *Nyhetsbrev*, *System & Notiser* och *Bokföring* fyller i regelnamn och villkor. Om en mapp med passande namn finns väljs den automatiskt som mål; annars väljer du målmapp och sparar.
- **＋ Ny mapp:** skapar målmappen direkt i Thunderbird (via tilläggets mapp-API) och väljer den som mål. Mappen kan skapas både från regelkortet och från snabbformuläret.
- **Högerklicksmeny på mejl:** markera ett enda mejl i Thunderbirds mejllista och välj **SortBro: Lägg avsändaren i en befintlig regel…** eller **SortBro: Skapa regel från avsändaren…**.
  - Väljaren visar adressen, befintliga regler och deras målmappar. **Bara denna e-postadress** är standard; **Alla avsändare på domänen** kräver ett uttryckligt val.
  - För en befintlig regel visas källa, mål och villkor före/efter ändringen. **Spara ändringen** sparar utan manuell körning. **Spara och kör regeln nu** kräver ytterligare bekräftelse och kontrollerar hela regelns källa, inte bara det högerklickade mejlet. Ordinarie bevakning fortsätter enligt befintliga inställningar efter sparning.
  - Ett enda villkor kan få ett ELLER-alternativ, och ELLER-regler kan utökas. **Regler med flera OCH-villkor breddas inte automatiskt**; välj en separat ny regel i stället. Dubbletter och redan täckande exakta domänvillkor upptäcks. Fulla regler får inte fler än åtta villkor.
  - För en ny regel öppnas ett osparat utkast i editorn; välj målmapp och granska innan du sparar. En saknad eller ogiltig avsändaradress ersätts aldrig med ämnesraden.
  - Avbryt/Escape ändrar inget i regeln eller ditt pågående editorutkast. Om en sparning skulle ersätta ett osparat utkast frågar SortBro först.

## Mejlfönster före eller efter flytten

I regelredigerarens steg 3 kan du välja **När ska mejlfönstret öppnas?** när regeln får behandla olästa mejl och fönsteröppning är på.

- **Före flytten – vänta tills fönstret stängs:** hämtar mejlkroppen från källmappen innan något fönster skapas. Texten visas i SortBros eget läsfönster, inte i Thunderbirds meddelandefönster som i vissa installationer blir vitt. Flytten kräver kvitto från den fyllda textsidan, stängt fönster samt två sekunder utan annan visning. Att bara öppna fönstret eller markera mejlet läst räcker inte.
- **Säker textvisning:** vanlig text föredras. HTML-mejl omvandlas till text; skript, externa bilder och aktiva länkar körs inte. Bilagornas namn visas men själva bilagorna öppnas i Thunderbird. Textvisningen ändrar inte originalets läststatus. Innehållet hålls endast i minnet tills fönstret stängs, inte i logg, export eller lagring.
- **Före är förvalt vid skapande i editorn och snabbregeln.** Vid första starten av 1.0.24 ställs befintliga regler med fönsteröppning om till Före. Källa, mål, villkor och övriga val bevaras. Det sker en gång; senare uttryckliga tidsval skrivs inte över. Importerade regelval bevaras.
- **Efter verifierad flytt till målmappen:** finns kvar som uttryckligt alternativ. Här krävs en entydig träff med rätt Message-ID och datum i målmappen, ingen träff kvar i källmappen och läsbart innehåll. Den tidigare native-/RFC822-visningsvägen används endast för detta alternativ och kan fortfarande påverkas av Thunderbirds visningsproblem.
- **Om texten inte kan visas:** inget flyttkvitto ges. Exempel är frånkopplad server, tom kropp, enbart bildinnehåll eller för stort innehåll (textgräns 2 097 152 tecken). Bevakningen stoppas och mejlet lämnas i källmappen. Kontrollera mejlet i Thunderbird och välj **Rensa spärr och fortsätt** för ett nytt försök. Att SortBro stänger en misslyckad visning ger aldrig klartecken för flytt.
- **Omstart och andra visningar:** ett kvarvarande eget läsfönster spärrar flyttar tills det har stängts. En sparad väntemarkering ensam räcker inte som kvitto efter omstart. Testläge/provkörning öppnar inte läsfönster, och bara ett eget före-fönster öppnas åt gången.

Textvisningen och stängningsspärren testas automatiskt, men din Thunderbird-/IMAP-installation behöver fortfarande kontrolleras med ett testmejl.

### Stängknapp och paus för nya läsfönster

När texten har visats och kvitterats heter knappen **Stäng och flytta**. När du stänger flyttas just det mejlet direkt, före resten av kön (efter cirka två sekunder, och bara om mejlet inte är öppet någon annanstans). Om texten inte kan visas står det bara **Stäng mejlet**, och ingen flytt godkänns.

Under **Pausa nya läsfönster** i läsfönstret eller **Inställningar → Sortering & säkerhet** finns tre val:

- **15 minuter** eller **1 timme:** visar en sluttid och återupptar automatiskt när tiden gått ut, även efter datorvila eller omstart.
- **Tills jag fortsätter:** ligger kvar tills du trycker **Fortsätt med nya läsfönster**.

Att välja en längd sparar inget förrän du trycker **Pausa nya fönster**. Pausen gäller nya **Före-fönster**: mejl som ännu väntar på visning ligger kvar och flyttas inte i stället för att öppnas. Ett redan öppnat mejl flyttas direkt när du stänger det. Övrig sortering och det uttryckliga Efter-läget påverkas inte. För att stoppa all sortering använder du den vanliga **Pausa**-knappen.

En synlig pausrad med **Fortsätt** finns i huvudgränssnittet även om du har stängt läsfönstret. Pausen lagras separat och ändrar varken regler, deras version, globala bevakningspausen eller osparade utkast. Veckobackupens rytm påverkas inte.

## Thunderbirds egna filter – läs in dem och skriv ut dina egna

Du som redan har fyrtio filter behöver inte skriva om dem. Under **Regler → Importera & exportera regler** finns kortet **🔁 Thunderbirds egna filter**:

- **⇪ Importera filterfil…** läser din `msgFilterRules.dat` och visar varje filter som en rad: namn, de villkor som gick att översätta, en rullista för målmappen och en kryssruta. **Ingenting skapas förrän du trycker på knappen**, och knappen räknar bara de rader som har en målmapp. Filen hittar du via *Hjälp → Felsökningsinformation → Öppna mappen* och sedan `ImapMail/<server>/` eller `Mail/Local Folders/`.
- **⤓ Exportera som filterfil** skriver dina SortBro-regler som en `msgFilterRules.dat` i samma format som Thunderbird 140 använder (version 9). Filen laddas ner till Hämtade filer – du lägger själv in den i profilmappen medan Thunderbird är stängt. **Ta en kopia av den gamla filen först.** Tillägget rör aldrig profilen själv.

**Det här översätts:** avsändare, till, kopia, ämne, storlek och datum; jämförelserna innehåller, är lika med, börjar med, slutar med samt större/mindre/äldre/nyare. *Alla adresser*, *vilken adress som helst* och *till eller kopia* blir den närmaste SortBro-varianten och raden säger att det är en ungefärlig översättning. Storlek räknas om mellan byte (Thunderbird) och kB (SortBro) åt båda hållen.

**Det här går inte – och därför står det rakt ut på raden:**

| I filterfilen | Varför | Vad du ser |
|---|---|---|
| Villkor på mejltexten (`body`) | SortBro matchar inte brevvästen | raden är urkryssad: *Villkor på mejltexten (body) kan SortBro inte matcha* |
| Negerade villkor (`doesn't contain`, `isn't`) | SortBro kan inte uttrycka "inte" | *Negerade villkor (doesn't contain / isn't) kan SortBro inte uttrycka* |
| `condition="ALL"` | filtret matchar allt och har inget villkor att översätta | *Filtret matchar allt (ALL) och har inget villkor att översätta* |
| Blandade OCH/ELLER | SortBro kombinerar antingen alla eller minst ett | *Blandade OCH/ELLER kunde inte översättas exakt* |
| Filter som bara markerar läst, byter etikett eller skräppostmarkerar | SortBro flyttar mejl | *Åtgärder som inte följer med: Mark read, JunkScore* |
| Filter utan flytt | det finns ingen målmapp att ärva | *Filtret flyttar inga mejl* |
| Målmapp som saknas hos dig | mappen kanske heter något annat | *Ingen målmapp matchade "Fakturor" – välj en* |

Inget villkor tappas tyst: varje rad visar exakt vad som inte följde med, och du kan välja målmapp för hand på de rader där namnet inte gick att matcha. Filtren är dessutom urkryssade om de var avstängda i Thunderbird, så de importeras avstängda.

**Om något inte går vägen:** filtren sparas ett i taget om en gemensam sparning skulle fallera, så ett enda filter som motorn inte kan använda **inte fäller de andra**. Du får då *Klarade: 3 · kunde inte sparas: 1* och den felande raden ligger kvar i listan med orsaken i klartext (*Kunde inte sparas: Ange ett regelnamn, högst 100 tecken*) – resten är redan inflyttade och klara. SortBro har plats för högst åtta villkor per regel: ett filter med fler importeras med de åtta första och raden säger *3 villkor fick inte plats (SortBro har högst 8 per regel) – lägg till dem i regelredigeraren*. Ingenting tappas tyst.

Åt andra hållet gäller samma ärlighet: regler med fördelningar (olika mål per ämne), årsmappar eller läsläge skrivs som vanliga filter, och rapporten under kortet säger vilka delar Thunderbird inte kan ta emot. Villkor på årtal (*före/efter innevarande år*) och regler utan villkor skrivs inte alls – i stället står det vilka de är.

**Kontoadressen:** Thunderbird skriver mottagningen som en full adress, till exempel `imap://anna%40exempel.se@imap.exempel.se/Ekonomi/Fakturor`. SortBro lär sig ditt kontos adress när du importerar en filterfil en gång, sparar den lokalt i dina inställningar och återanvänder den – klistrar du in den för hand en gång kommer du också undan med det. Adressen måste börja med `imap://`, `mailbox://` eller `pop3://`; allt annat avvisas med en begriplig rad i stället för att hamna i filen. För ett lokalt konto skrivs `mailbox://nobody@Local%20Folders/…` automatiskt. Saknas adressen blir det ingen fil – och kortet säger precis vad som fattas i stället för att skriva något påhittat.

## Arkivering – och varför olästa mejl kan vänta

SortBro arkiverar **ingenting av sig självt**. Det finns ingen inbyggd årsarkivering som körs i bakgrunden: en regel gör precis det du har ställt in, och inget mer.

- **Arkivera äldre mejl** (🗄️ i mallraden) fyller i *Datum · Är äldre än 90 dagar* och väljer en mapp som heter *Arkiv*/*Archive* om den finns. Ändra 90 till valfritt antal dagar. Åldersvillkoret rullar framåt av sig självt.
- **Årsmappar är ett valfritt tillval per regel – aldrig obligatoriskt.** Kryssrutan **Valfritt: lägg varje år i en egen årsmapp under målmappen** (steg 3) är **avstängd som standard** och kan **alltid kryssas av igen**: regeln flyttar då till den vanliga målmappen. Inga mallar och inga snabbfilter slår på årsmappar, och en målmapp som redan *är* en årsmapp (t.ex. `Arkiv/2025`) får aldrig en årsmapp inuti sig. Kryssar du i den hamnar tidigare års mejl i `Arkiv/2023`, `Arkiv/2024`, `Arkiv/2025` och så vidare. Mappen skapas automatiskt när den behövs (högst tolv per session); går det inte att skapa används den vanliga målmappen i stället och inget mejl tappas bort. Mejl som redan ligger i rätt årsmapp köas aldrig om.
- **Villkoren *Är före/efter innevarande år*** finns kvar i villkorslistan för dig som vill bygga en egen årssregel. De behöver inget värde alls: de jämförs med kalenderns innevarande år vid varje körning, så regeln fortsätter betyda ”tidigare år” även nästa år.

### Olästa mejl: rutan bestämmer

Kryssrutan **Flytta även olästa mejl direkt** i steg 3 styr läsläget för regeln:

- **Kryssad** → regeln får även behandla olästa mejl. **Öppna olästa mejl i ett nytt fönster** styr om fönstret ska öppnas, och **När ska mejlfönstret öppnas?** väljer före eller efter flytten (se avsnittet ovan). Före väntar på stängning; Efter verifierar mål och källa innan öppning. Valen gäller bara den regeln. Utan fönster flyttas mejlet utan automatisk öppning.
- **Omarkerad** → olästa mejl ligger kvar och flyttas först när du har läst dem och lämnat dem (minst två sekunder utan visning i någon flik eller något fönster).

Under **Avancerat: läsläge & olika mål beroende på ämne** finns samma sak som fyra läslägen: *enligt standard*, *endast lästa*, *både olästa och lästa* samt *endast olästa* – kryssrutan håller sig i synk med läget.

### Nya villkor i regler

| Fält | Jämförelser | Exempel |
|---|---|---|
| **Till (mottagare)** | innehåller / är lika med / börjar med / slutar med | `faktura@` |
| **Kopia (Cc)** | innehåller / är lika med / börjar med / slutar med | `ekonomi@` |
| **Storlek** | är större än / är mindre än (kB) | större än 500 |
| **Datum** | är äldre än / är nyare än (dagar) samt är före år / är efter år / är före innevarande år / är efter innevarande år | före 2026 |

Storlek och datum skrivs som tal (kB respektive dagar eller årtal) och valideras innan regeln sparas. Åldersvillkoren räknas mot tiden för svepet, så *äldre än 90 dagar* glider framåt av sig själv. Villkoren **Är före/efter innevarande år** behöver inget värde alls: de jämförs med kalenderns innevarande år vid varje körning, så en regel för "tidigare år" fortsätter att stämma även nästa år i stället för att fastna på ett årtal.

## Kör alla regler – och se varför mejlen inte flyttas

Du behöver inte vänta på nästa automatiska körning eller på att nya mejl kommer in:

- **▶ Kör alla regler nu** (knappen högst upp i regellistan, och *Kör alla regler nu* under **Flyttstatus**) sveper igenom alla aktiva regler direkt och berättar exakt vad som hände: hur många mejl som granskades, hur många som matchade samt hur många som köades eller väntar till nästa körning. Knappen läser alltid om **alla** mappar – den smarta mappcachen används bara av de tidsstyrda svepen, så en manuell körning kan aldrig gömma ett gammalt mejl. Inkommande mejl bevakas precis som vanligt under tiden.
- **🔎 Varför flyttas inte mejlen?** (i regelredigeraren) är en **läsbar diagnos** av just den regel du har öppen. Ingenting flyttas, ingenting köas och den fungerar även när bevakningen är pausad eller står i **Testläge**. Panelen svarar i klartext:
  - *redo* – antalet mejl som matchar och flyttas vid nästa körning,
  - *olästa och väntar* – matchande mejl som står på **Endast lästa mejl** och därför väntar tills du har läst dem,
  - *redan i målmappen* (eller i sin årsmapp),
  - *redan hanterade* – mejl som redan köats eller flyttats,
  - samt upp till fem exempelrader med ämne och avsändardomän.
  Avslutningsvis påminner panelen om regeln står i Testläge, om tillägget är pausat/stoppat eller om motorn har en fellåsning.
- **✔ Tillåt olästa mejl och flytta dem nu:** knappen i diagnospanelen (syns när det finns olästa mejl som matchar) kryssar i *Flytta även olästa mejl direkt*, sparar regeln och kör alla regler – ett klick i stället för att leta i inställningarna.
  - **Ett klick från OCH till ELLER:** är villkoren olika varianter av samma mejl (t.ex. "WordPress Alert", "Wordfence activity" och avsändaren `wordpress@`) räcker det att byta kombinationen till **Minst ett av villkoren** – då flyttas mejlet så snart **något** av villkoren stämmer. Diagnosen visar hur många mejl det skulle bli och har en knapp som gör bytet, sparar regeln och kör alla regler.
  - **Villkor för villkor:** panelen listar varje villkor med antal träffar (`0 träffar` i rött). Står regeln på **Alla måste stämma** och ett villkor har 0 träffar säger panelen rakt ut att ingenting kan matcha och att du ska ta bort villkoret eller byta till **Minst ett av villkoren**.
  - **Matchar ingenting visas i stället vad som ligger i mapparna:** panelen listar då upp till fem av de mejl som granskades (Inkorgen först) med ämne och avsändardomän, så att du kan jämföra med villkoren. Det är snabbaste sättet att se varför en regel inte nappar – t.ex. att ämnet är *"Wordfence activity for 12 oct, 2026…"* medan regeln letar efter texten *WordPress Alert*, och avsändaren är webbplatsens egen domän i stället för wordpress.com.

### Loggen: tyst när inget är fel, läsbar när något är det

- **Pausad eller stoppad bevakning larmar inte.** Automatiska svep (timintervallet och svepet vid start) hoppar över i tysthet när bevakningen är pausad eller stoppad – du får ingen "Tekniskt fel"-rad för att du själv har tryckt Pausa. Är motorn stoppad av ett fel skrivs **en** tydlig notis i stället för en rad per försök.
- **Starten tar igen det som missades.** SortBro sveper **alltid en gång när Thunderbird startar**, när bevakningen är på och det finns aktiva regler – även om timersvepet är avstängt. Var det senaste svepet mer än ett intervall sedan (datorn har varit avstängd, locket stängt, Thunderbird stängt över natten) sker det **direkt**, efter mindre än en sekund, i stället för att vänta en hel timme. Tiden för senaste svepet sparas i Thunderbirds lagring, så starten vet hur länge sedan det var även efter en omstart; sveprutan under **Flyttstatus → Detaljer om sorteringen** visar därför rätt nästa tid direkt. Raden `svepet ar forsenat sedan forra gangen - tar igen det direkt vid start` skrivs i loggen när det händer.
- **Ett svep som väntar för länge tas igen.** SortBro kontrollerar klockan varannan sekund. Upptäcker den ett glapp på över två minuter – datorn har sovit – och svepet samtidigt är försenat, körs det direkt i stället för att vänta på nästa intervall. Det är samma logik som vid start, bara utan omstart.
- **Övergående startfel försöks om i tysthet.** Direkt efter att Thunderbird har startat kan kontona svara "inte redo" ännu. Vid en start görs två tysta försök: efter 10 sekunder och efter ytterligare en minut. Under drift räcker ett försök efter 15 sekunder. Först därefter, om det fortfarande misslyckas, skrivs: *Tekniskt fel – Automatiskt svep misslyckades (sweep_error) – kontrollera att regelns käll- och målmappar finns kvar och går att skriva i.*
- **Svepraden i loggen säger varför inget flyttas.** Varje svep skriver `skannade=… matchade=… i_mal=… klara=… koade=…`: `matchade` är mejl som träffades av regeln, `i_mal` sådana som redan låg i målmappen/sin årsmapp och `klara` sådana som redan var hanterade. Är `matchade=0` finns det helt enkelt inget som matchar regeln.
- **▶ Kör alla regler nu väntar in en pågående körning** i stället för att rapportera noll: pågår redan ett svep (t.ex. startsvepet) väntar knappen in det och visar hela körningens siffror. Är bevakningen pausad eller stoppad säger knappen det rakt ut, och om ett svep verkligen fallerar visas felmeddelandet som en toast i stället för att tigas ihjäl. Varje klick ger exakt **en** körning och en rapport – knappen har bara en klickhanterare.

### Automatiskt varje timme – med bevakning kvar

**Kör alla regler automatiskt (rekommenderas)** under **Inställningar → Sortering & säkerhet** kör samma svep automatiskt med valfritt intervall (steg om 15 minuter, standard **60 minuter = en gång i timmen**). Detta är *utöver* den händelsestyrda bevakningen: nya mejl som kommer in till Inkorgen hanteras direkt när de anländer, och olästa mejl som du just har läst flyttas så snart de har lämnat visningen. Intervallsvepet fångar upp allt övrigt – till exempel mejl som legat i andra mappar, mejl som blev lästa i ett annat program och regler som följer kalendern vid årsskiftet. Statusraden under **Flyttstatus → Detaljer om sorteringen** visar när nästa automatiska körning sker och att inkommande mejl bevakas hela tiden.

## Design, språk och årstider

- **Ren och skarp yta:** lokala systemteckensnitt, standardvikter och ingen påtvingad antialiasing. Rubriker, knappar och små etiketter ritas med jämn vikt i stället för att bli tunna eller grumliga. Inga externa teckensnitt eller ikonfiler hämtas; gränssnittet fungerar helt offline.
- **Enhetliga linjeikoner:** flikar, sökfältet, temaknappen och donationsknappen använder samma lokala SVG-ikoner med 20 px storlek, jämn stroke och `geometricPrecision`. De ärver textfärgen och är dolda för skärmläsaren när en synlig etikett redan räcker.
- **Skärmbredden används bättre:** arbetsytan kan bli 1 480 px, 1 560 px och 1 680 px i mycket breda fönster, medan formulär och inställningstexter hålls smala nog att läsas. Smala fönster staplar innehållet; flikarna radbryts i två balanserade rader och knapparna blir jämna två- eller enkolumnsrader i stället för att klippas.
- **Pekytor och tillgänglighet:** minst 44 px klickytor på pekskärm, tydlig fokusram utan mjuka skuggor, stöd för ökad kontrast, tvingade systemfärger och minskad rörelse. Innehållet fungerar från 320 px till mycket breda fönster.
- **Ljust, mörkt eller följ systemet** väljs under **Inställningar → Utseende**. Färgerna är kontrollerade för läsbarhet i båda lägena, och fokusmarkeringen syns tydligt vid tangentbordsnavigering. Årstidstemat finns kvar som frivillig färgaccent.
- **Kör alla regler nu** finns i den alltid synliga statusraden på startsidan, bredvid Pausa och flyttläget. Knappen använder samma manuella körning som regellistans knapp och respekterar paus, stopp och testläge.
- **Tillbaka till startsidan** finns både högst upp och längst ned i regelredigeraren. Båda sparar ingenting, behåller utkastet och sätter fokus på en synlig kontroll.
- **Svenska & Engelska** växlas direkt i toppbaren (*SV · Svenska* / *EN · English*).
- **Årstidsteman** (*Auto · 🌸 Vår · ☀️ Sommar · 🍂 Höst · ❄️ Vinter*). Årstiden färgar gränssnittet, hälsningen, det dynamiska SVG-landskapet i hero-kortet, SortBro-logotypen och verktygsfältsikonen. *Auto* följer kalendern; ett manuellt val ligger kvar tills du ändrar det.
- **Animerad puls** på sifferkorten när antalet regler, köade mejl, flyttar eller matchningar ändras.
- **Hjälp → Donationer** öppnar en egen dialog i appen med **Swish standard-QR** samt knappar till PayPal och Ko-fi. PayPal och Ko-fi har inga QR-koder. Ingen separat stödsida. Mottagaruppgifterna är fasta i appen och gåvor är frivilliga; inget låses upp. Swish-beloppet gäller bara Swish. För PayPal/Ko-fi väljs beloppet hos tjänsten.

## Ingen antalsbroms – större körningar delas upp

Från **1.0.34** finns ingen spärr baserad på antalet matchande mejl. Varken den tidigare gränsen på 50 mejl eller jämförelsen med tidigare körningar används. Det gäller alla regler, även regler för flera konton. Reglaget och svarsknapparna för antalsbromsen är borttagna.

- **En felaktig regel kan flytta hela inkorgen utan extra antalsspärr.** Granska källa, mål och villkor och använd testläge/provkörning först.
- **Kön är fortfarande begränsad till 100 jobb åt gången**, inte 100 flyttar totalt. När kön töms kan fler tas in; kvarvarande mejl tas i fortsatta svep. Om automatiken är avstängd kan du köra regeln igen manuellt. En mapp med uppskjutna jobb markeras inte som färdig i cachen, även om meddelandeantalet är oförändrat i testläge.
- **Övriga skydd är kvar:** paus, läsvillkor, läsfönstrets väntan, testläge, journalföring och stopp vid lagringsfel eller osäkra flyttar. Sådana stopp släpps inte av den här ändringen.
- **Avstängda regler förblir avstängda.** Uppdateringen aktiverar inte Fortnox eller någon annan regel som du har stängt av. Slå på den själv om den ska köras igen.
- Äldre inställningar, regelkopior och antalshistorik kan inte återinföra antalsbromsen. Gamla bromshändelser går fortfarande att läsa i loggen; de betyder inte att en ny antalsspärr är aktiv.

## "Varför ligger det här mejlet här?"

Knappen **🔍 Varför ligger mejlet här?** i regellistan svarar på den fråga man ställer sig mest när man börjar lita på automatiken. Markera ett mejl i Thunderbird – i vilken mapp som helst – och tryck på knappen.

Panelen svarar på tre saker:

1. **Vilken regel som gäller** och vart mejlet skulle flyttas: *"Regeln 'Fakturor' gäller och skulle flytta mejlet till Jobb · Fakturor."*
2. **Vad som stoppar flytten**, om något gör det: mejlet är oläst men regeln flyttar bara lästa, mejlet visas just nu, det ligger redan i kön, det är redan hanterat, målmappen hittades inte.
3. **Varför ingen regel matchar**, när ingen gör det – med de tre närmaste reglerna och de villkor som fällde avgörandet: *"'Nyhetsbrev' – 1 av 3 villkor stämmer · Ämne innehåller nyhetsbrev – matchar inte."*

Under svaret finns **Regelns väg – villkor för villkor**: en numrerad tidslinje med ✓/✗, det faktiska värdet (*"Mejlet har: example.se"*, *"Mejlet har: 2 kB"*), antalet villkor som stämmer, om regeln kräver alla eller minst ett, och en slutsats – *redo att flytta*, *läget stoppar*, *villkoren räcker inte* eller *ligger redan i målmappen*. Tidslinjen visas även för den närmaste regeln när ingen matchar, så att man ser exakt vilket villkor som fällde avgörandet.

Under **Alla regler som prövas** listas varje regel med en rad: *matchar*, *matchar inte*, *annan mapp*, *avstängd* eller *stoppad*. Där ser man direkt om en annan regel tog mejlet före.

**Ett mejl som redan ligger i sin målmapp får också ett svar.** Då är det ingen konflikt att regelns källmapp är en annan – tvärtom är det förklaringen: *"Mejlet ligger i målmappen Jobb · Fakturor – det är hit regeln 'Fakturor' skickar det."* Förgreningar räknas: ligger mejlet i grenens mål, är det grenen som förklarar det.

Uppslaget **läser bara mejlets huvuden** (avsändare, ämne, datum, storlek, mapp och lässtatus). Det ändrar ingenting, flyttar ingenting och sparar ingenting. Det kräver ingen ny behörighet – `messagesRead` räcker, och det är samma behörighet som svepet redan använder.

## Konfliktvarning – två regler, samma mejl

Två aktiva regler kan matcha samma mejl och vilja skicka det till olika mappar. Då är det **ordningen** som avgör: svepet kör reglerna uppifrån och ned, och den första som matchar får mejlet. Det syns nu direkt i regellistan:

> ⚠ Kan krocka med "Fakturor" – båda kan matcha samma mejl (Domän). Den här regeln ligger först och vinner.

Den andra regeln får samma varning med omvänd förklaring: *"Den regeln ligger först och vinner. Flytta upp den här om den ska gälla i stället."* Pilarna i regellistan ändrar ordningen.

**Varningen är försiktig med flit.** Den visas bara när SortBro kan visa att båda reglerna *kan* träffa samma mejl:

- Reglerna måste läsa samma mapp (samma källmapp, eller en mapp som ligger i den kontoregel den andra regeln använder).
- Villkoren måste kunna gälla samtidigt. *Domän = gmail.com* och *Domän = hotmail.com* varnar aldrig, och inte heller *större än 100 kB* mot *mindre än 50 kB*.
- Reglerna måste ha **olika** målmappar. Samma mål är ingen konflikt – ordningen spelar då ingen roll.
- Avstängda regler räknas inte.

Villkoren jämförs som text och intervall: *börjar med anna@* och *innehåller anna@* kan båda stämma, men *börjar med anna@* och *börjar med bob@* kan aldrig gälla samma adress. En regel med **ELLER** prövas villkor för villkor – det räcker att ett av dem kan sammanfalla med den andra regeln.

## Provkörning – regeln räknar innan den flyttar

En ny regel är den enda som är osäker. Därför kan du i steg 3 kryssa **Provkör i 7 dagar innan regeln flyttar något**. Regeln är då aktiv och räknar som vanligt, men flyttar ingenting.

- **Provkörningen påverkar inte dina andra regler.** En regel i provkörning hoppas över när mejlen ska sorteras, så ett mejl som skulle ha fångats av en provkörande regel går vidare till nästa regel precis som om den inte fanns. Inget mejl blir liggande för att du testar.
- **Räkningen är ärlig.** SortBro sparar fingeravtrycket på varje mejl som regeln skulle ha flyttat, så samma mejl räknas bara en gång – även om svepet går varje timme i en vecka.
- **Ingen flytt under provkörningen.** Räknarna sparas separat och ändrar inte läsvillkor, paus eller felskydd.
- **I regellistan** bär regeln märket **TEST · 3 dagar kvar**.
- **När veckan är slut** dyker en rad upp ovanför regellistan: *Regeln "Fakturor" skulle ha flyttat 34 mejl.* med tre val – **Aktivera regeln**, **Förläng 7 dagar** eller **Stäng av regeln**. Ingenting händer förrän du svarar.

Kryssrutan sparar ett slutdatum i regeln. Den som redan har en pågående provkörning ser dagarna kvar bredvid rutan, och att kryssa ur den avslutar provkörningen direkt.

## SortBro lär av dina egna flyttar

När du själv drar mejl till en mapp lägger SortBro märke till det. Efter **tre likadana flyttar inom sju dagar** – samma avsändardomän till samma mapp – dyker en rad upp i regellistan:

> **Lär av din flytt** – Du har flyttat 3 mejl från klarna.se till Fakturor. Vill du att SortBro sköter det åt dig?

med **Skapa regel**, **Inte nu** och **Sluta föreslå**.

- **Bara det nödvändiga sparas:** avsändardomän, källmapp, målmapp, antal och tidpunkt. Aldrig ämnesrad, namn, adress eller mejltext – och posterna gallras automatiskt efter sju dagar.
- **SortBros egna flyttar räknas aldrig.** Bara flyttar som du gjort själv i Thunderbird.
- **Papperskorgen och Skräppost lär inte ut något.** En flytt dit är en rensning, inte en sortering.
- **Ingenting skapas utan ett klick.** Regeln som skapas får domänvillkoret *är lika med* och målmappen du själv använde; den granskas innan den sparar något. Finns redan en likadan regel skapas ingen dubblett.
- **Sluta föreslå** stänger av funktionen permanent tills du slår på den igen (den finns kvar i inställningarna).

## Säkerhetsmekaniker

- Högst ett flyttförsök per meddelande. Journalen skrivs före försöket och rensas automatiskt bara efter ett giltigt flyttkvitto: Thunderbirds flytthändelse eller en entydig kontroll av både mål och källa. Ett avbrutet eller osäkert försök pausar motorn och upprepas inte.
- Vid osäkerhet eller ändrade regler rensas väntande jobb; redan registrerade spärrar rensas endast manuellt efter din egen kontroll.
- Regeländringar och växling mellan test/flytt ökar regelversionen och gör gamla köade jobb ogiltiga.
- Flyttar godkänns bara mellan vanliga mappar, även mellan konton, när källan tillåter borttagning och målet tillåter mottagning. Specialmappar, sökmappar, skrivskydd och regelkedjor med loopar avvisas. Vid ett fel görs ingen kopiering som reserv.
- Oläst-markering, ändrad källmapp eller en öppnad visning stoppar en väntande flytt.
- Kön är begränsad till 100 väntande jobb; när gränsen nås töms kön och resten väntar till nästa svep. Väntande jobb kan återställas efter omstart om Message-ID, datum, storlek och källmapp är entydiga; ett gammalt sessions-id återanvänds aldrig.

### Felsökning utan automatiska åtgärder

Under flyttstatus visas **Felsökning – endast läsning** när ett fel finns. Fäll ut guiden för att se:

- incident-ID och tid, exakt kontrollsteg och en säker feltyp;
- om flytt-API:t anropades: **ja**, **nej** eller **okänt**;
- om hela motorn har stannat eller bara ett bestämt konto/en bestämd mapp är spärrad;
- kontroller att göra i Thunderbird och regelredigeraren. Guiden läser bara sparad status: den flyttar inga mejl, skapar inga mappar, gör inga nya flyttförsök och rensar inga spärrar.

Ett tydligt avgränsat mappfel före flytt spärrar mappen som både källa och mål. Saknade valda konton spärras var för sig. Oberoende konton och mappar kan fortsätta; ett fel i ett gemensamt mål spärrar däremot alla flyttar som behöver det målet. Okänd kontostatus, visningsfel, lagringsfel och osäkra flyttar stoppar hela motorn. Spärrarna sparas över omstart och spärrade flyttar görs inte om automatiskt.

**Omstart, Pausa/Återuppta och byte mellan test/flytt rensar inte spärrarna.** Efter egen kontroll kan du välja **Rensa spärr och fortsätt** utanför guiden. Knappen kräver en separat bekräftelse och rensar alla felspärrar och osäkra flyttjournaler; den kan återuppta sorteringen, men reparerar inte orsaken. Kontrollera osäkra flyttar i både källa och mål först. Vid återstart kan ett gammalt journalfört försök ha okänd anropsstatus: journalen skrivs före API-anropet. Ett redan sparat exakt fel behålls när det finns.

Den nya diagnosen sparar inte exception-meddelanden, stackar, ämnesrader eller mejlkroppar. Den använder uppräknade felkoder och interna konto-/mapp-/regel-ID:n. Guiden visar mappnamn från den vanliga mapplistan när de finns. Äldre fel kan inte i efterhand få en exakt diagnos.

## Integritet och behörigheter

Behörigheter som Thunderbird visar: läsa konton och mappar (`accountsRead`), skapa mappar i kontot när du själv trycker *＋ Ny mapp* (`accountsFolders`), läsa meddelandehuvuden, flytta meddelanden, markera läst vid återställning, lägga till val i högerklicksmenyn på mejl (`menus`), lagra egna inställningar lokalt och spara exporterade filer (`downloads`).

Datorns nätverk används aldrig: tilläggets säkerhetspolicy är `connect-src 'none'`. Swish-QR-koden ritas helt lokalt i gränssnittet.

Lagrade data är egna regelinställningar, fem regelkopior, köjournal och en teknisk händelselogg med endast räknare. Ingen logg eller export innehåller mejltexter, ämnesrader eller fullständiga adresser. Allt lagras i Thunderbirds eget tilläggsutrymme. Tillägget öppnar inga nätverksanslutningar.

## Startsvepet – vad som händer när Thunderbird startar

| Situation | Vad SortBro gör |
| --- | --- |
| Senaste svepet är äldre än intervallet (t.ex. över natten) | Sveper **direkt** (800 ms efter start) och loggar varför |
| Nyligen svept | Sveper en gång efter 3 sekunder, så att kontona hinner svara |
| Timersvepet avstängt | Sveper **ändå en gång vid start** – det är då kön från förra gången tas om hand |
| Bevakningen pausad eller stoppad | Ingenting. Starten är tyst, precis som resten |
| Datorn har sovit | Klockglappet upptäcks inom två sekunder; är svepet försenat körs det direkt |
| Kontona svarar inte ännu | Två tysta försök (10 s och 60 s) innan något skrivs i loggen |

## Cachen – snabba svep utan att bli gammal

För att ett svep ska gå fort behöver SortBro inte läsa om hela kontot varje gång. Därför minns den varje mapps meddelandetal: har en mapp 412 mejl och 3 olästa i dag som i går, finns det inget nytt att leta efter där, och mappen hoppas över på under en millisekund. Det är samma princip som en webbläsares cache – och samma svaghet: den kan bli inaktuell.

SortBro glömmer en mapp när den **vet** att mappen ändrats: ett mejl flyttas till eller från den, ett nytt kommer in eller en läsmarkering ändras där (sedan 1.0.54 bara den mappen, inte hela cachen). Sparas en regel glöms allt. Men en ändring som sker någon annanstans – en annan dator, en telefon, webbmail, eller serverns egna filter – skickar ingen sådan signal. Därför töms cachen också **en gång per dygn**, och du kan tömma den själv när du vill.

**Under Inställningar → Cache:**

- **Rensa cachen automatiskt en gång per dygn** – på som standard. En ny dag räknas från din lokala klocka, inte UTC. Dagen sparas, så en omstart samma dag rensar inte igen och en lång session utan omstart kommer ändå ikapp.
- **Rensa cachen nu** – knappen fungerar även om du stängt av den automatiska rensningen. Kvittot säger hur många mappar som läses om vid nästa svep.
- Raden bredvid säger när det senast hände: *"Senast rensad i dag 09:12"*, *"…i går 21:40"* eller *"…för 3 dagar sedan"*. Är automatiken avstängd står det också.

**Vad som aldrig rensas.** Kön, journalen och minnet av redan hanterade mejl är inte cache – de är det som hindrar samma mejl från att hanteras två gånger. Inte heller provkörningens räknare rörs. Ett test i `tester/safety.test.cjs` avvisar ändringar som skulle tömma något av dem.

**Mitt i en flytt väntar rensningen.** Skulle cachen rensas medan mejl är på väg ut ur kön kan nästa svep hoppa över en mapp som faktiskt ändrats. Därför rensas ingenting så länge kön inte är tom – den automatiska väntar till nästa minut, den manuella säger *"Vänta tills flytten är klar"*.

En rensning flyttar inga mejl och ändrar inga regler. Det enda som händer är att nästa svep läser om mapparnas storlek, vilket tar några sekunder extra en gång.

## Reglerna säkras automatiskt

Dina regler är det enda som inte går att återskapa. Därför skriver SortBro en **säkerhetskopia av reglerna** till Hämtade filer, utanför Thunderbirds profil. Backuperna har sin egen undermapp (`Lasfilter/Regelbackuper/`) så att de aldrig blandas ihop med loggfilen eller annat i appmappen:

- **`Hämtade filer/Lasfilter/Regelbackuper/sortbro-regler-backup.json`** – den senaste uppsättningen.
- **`Hämtade filer/Lasfilter/Regelbackuper/sortbro-regler-ÅÅÅÅ-MM-DD.json`** – en daterad **veckokopia**, en per vecka (ISO-vecka, måndag–söndag). De senaste **12 veckorna** behålls; äldre veckofiler städas bort automatiskt (bara SortBros egna daterade filer i den egna undermappen – din manuella export och loggfilen rörs aldrig).

**Båda filerna skrivs en gång i veckan**, när veckan byts. Tidigare skrevs den senaste filen om vid varje regeländring; det gjorde ett skrivsteg av varje sparning utan att skydda något extra, för en kopia som skrivs tjugo gånger i timmen är ingen kopia. Vill du ha en färsk fil direkt finns knappen **⇩ Backa upp reglerna nu** under **Inställningar → Loggar & automatiska säkerhetskopior**, tillsammans med kryssrutan **Backa upp reglerna automatiskt** (på som standard).

Veckan som senast fick en kopia sparas i Thunderbirds lagring, så en omstart mitt i veckan inte skriver en extra kopia. **Har Thunderbird stått öppen i veckor utan omstart skrivs kopian ändå** – pulsen frågar en gång i minuten om veckan bytts. Ett misslyckat försök (full skiva, nekad skrivning) görs om, men högst en gång i timmen.

**Vad veckotakten kostar:** ändrar du regler på måndagen och något går fel på tisdagen finns den nya versionen ännu inte i filen – den skrivs först när veckan byts. De fem senaste regelversionerna finns fortfarande kvar inne i tillägget (under *Regelkopior*), och knappen skriver filen direkt när du vill. Vill du hellre ha filen uppdaterad vid varje regeländring igen, säg till.

**Varför utanför profilen?** Om tillägget en dag är borta ur Thunderbird – avinstallerat, avstängt av signaturkontrollen eller ersatt av en nyare version – så följer tilläggets egna ögonblicksbilder med i fallet. Filen i Hämtade filer ligger kvar på disken. Du hämtar tillbaka allt genom att importera den under **Regler** (*Importera*), precis som en vanlig export.

Filen har samma format som den manuella exporten (`format: lasfilter-rules`), så båda vägarna fungerar lika: exportera manuellt eller lita på den automatiska kopian. Loggen får en rad varje gång kopian skrivs (`reglerna backade upp: 12 st …`), och om skrivningen misslyckas står det i loggen i stället för att felet tigs ihjäl.

## Var filerna hamnar – allt i appmappens undermappar

SortBro skriver aldrig något löst i Hämtade filer och aldrig utanför appmappen. Allt hamnar i **`Hämtade filer/Lasfilter/`** och dess undermappar, en mapp per sort:

| Mapp | Innehåll | Skapas av |
| --- | --- | --- |
| `Hämtade filer/Lasfilter/logs/` | Dagens tre filer: `lasfilter-logg.txt` (teknisk), `sortbro-aktivitet.txt` (läsbar) och `sortbro-fellogg.txt` (endast ej åtgärdade fel). Gårdagens filer ligger i `arkiv/ÅÅÅÅ-MM-DD/` i sju dagar. `sortbro-tekniklogg-ÅÅÅÅ-MM-DD.json` skapas när du trycker *Exportera logg*. | loggrutan under Inställningar → Loggar & automatiska säkerhetskopior, och *Exportera logg* under Aktivitet |
| `Hämtade filer/Lasfilter/Regelbackuper/` | `sortbro-regler-backup.json` + en daterad veckokopia | automatisk säkerhetskopia en gång per vecka, eller *⇩ Backa upp reglerna nu* |
| `Hämtade filer/Lasfilter/Regler/` | `sortbro-regler-ÅÅÅÅ-MM-DD.json` (alla regler) och `sortbro-regel-<namn>.json` (en regel) | *Exportera* i Regler |
| `Hämtade filer/Lasfilter/Filterfiler/` | `msgFilterRules.dat` – filterfilen du själv kopierar in i profilen | *Skriv ut dina regler som filterfil* i Regler |

**Samma sökvägar på Windows, macOS och Linux.** Sökvägarna skrivs med `/` och läggs under systemets nedladdningsmapp, som ligger i användarens hemkatalog på alla tre systemen – `%USERPROFILE%\Downloads` på Windows, `~/Downloads` på macOS och Linux (och `Hämtade filer` heter mappen på svenska Windows). Under mappen skapas undermapparna automatiskt av Thunderbirds nedladdnings-API, precis som när webbläsaren sparar en fil i en undermapp. Sökvägarna kommer från en enda källa i koden och visas i gränssnittet, så att texten och filen aldrig kan peka på olika ställen.

Exporterna sparar **utan att fråga** var filen ska ligga: de går till mappen ovan och kvittot visar hela sökvägen. Vill du i stället välja plats själv vid export, säg till – då blir det en kryssruta för det.

## En enda fellogg för snabb felsökning

Börja i **`Hämtade filer/Lasfilter/logs/sortbro-fellogg.txt`**. Filen samlar SortBros registrerade fel från sorteringsmotorn, svep och diagnos, säkerhetskopiering, filloggning och gränssnittet. Vanliga lyckade flyttar och annan normal aktivitet är bortfiltrerade. **Endast fel som inte har åtgärdats automatiskt ligger kvar.** När en visningskontroll, oläståterställning, flytt, svep eller automatisk omstart lyckas tas just den feltypen bort; äldre historiska visnings- och återställningsfel rensas vid en frisk start. Den manuella rensningen finns kvar för fel som inte har en automatisk motpart.

- **Senaste felet först**, med UTC-tid, händelse, antal och tillgänglig detalj/felkod. Huvudet anger SortBro-version, Thunderbird-version och installationstyp för **aktuell session**, inte versionen vid varje historiskt fel.
- **Högst 5 000 felposter från de senaste 7 dagarna**, sparade separat i tillägget och återlästa vid omstart. En livlig vanlig logg tränger därför inte undan felhistoriken. Äldre internlogg migreras första gången; redan bortgallrade händelser kan inte återskapas.
- **Dagens tre filer** skrivs automatiskt tillsammans: teknisk logg, läsbar aktivitetslogg och fellogg. Stänger du av rutan under **Inställningar → Loggar & automatiska säkerhetskopior** skrivs ingen av dem. En oförändrad fellogg skrivs inte om efter varje lyckad flytt.
- **Arkiv i sju dagar:** vid dygnsbytet flyttas gårdagens tre filer till `logs/arkiv/ÅÅÅÅ-MM-DD/`. Äldre arkivmappar raderas automatiskt. Dagens filer ligger alltid kvar direkt i `logs/`.
- **Manuellt:** välj **Aktivitet → Spara samlad fellogg**. Det fungerar även när automatisk filloggning är av. Samma filnamn används, så du slipper många lösa rapporter.
- Misslyckas ett filanrop sparas en felkod internt, utan att det startar en oändlig skrivloop. Nästa försök görs efter högst en minut. Om disken inte går att skriva till kan förstås inte heller felloggen sparas där.

**Avgränsning:** detta är SortBros egen felrapport, inte en läsare för befintliga filer på disken. Den läser inte Thunderbirds interna fellogg, andra tilläggs loggar, Windows-loggar eller uppdateringsskriptets utdata. Inga nya behörigheter behövs. Nya rapporter om oväntade skriptfel innehåller endast en fast felkod, aldrig rå exception-text, stackspår eller mejltext. En tom rapport betyder *inga registrerade fel i den sparade historiken*, inte att varje del av Thunderbird har kontrollerats.

## Uppdatera tillägget på din dator

**Första gången måste du installera filen för hand.** Den version du har installerad nu vet inte var den ska leta efter nya versioner — den kunskapen kom först med den här byggden. Efter det sköter Thunderbird uppdateringarna själv.

### En gång, för hand

Hämta `SortBro-Thunderbird.xpi` från **Releases** — inte från grenen eller filistan:

`https://github.com/Tokke2/Lasfilter/releases/latest`

1. Thunderbird → **Verktyg → Tillägg och teman** (Ctrl+Skift+A)
2. **Kugghjulet** uppe till höger → **Installera tillägg från fil…**
3. Välj filen och starta om Thunderbird.

**Avinstallera inte först.** Regler, inställningar, logg och kö ligger i tilläggets eget lager inuti Thunderbird, och det lagret töms vid en avinstallation. Filen har samma id som den installerade versionen, så Thunderbird byter ut den gamla rakt över. Tryck gärna *⇩ Backa upp reglerna nu* före uppdateringen; det kostar tre sekunder.

Kontrollsumman för filen ligger i `SortBro-Thunderbird.xpi.sha256` om du vill kontrollera den manuellt.

### Sedan automatiskt

Manifestet innehåller en uppdateringsadress:

```
https://github.com/Tokke2/Lasfilter/releases/latest/download/updates.json
```

Den pekar på **senaste release** — inte på en gren, inte på `main` och inte på en fast tagg. `updates.json` talar om vilken version som är nyast, var XPI-filen ligger och vilken SHA-256 den har; även XPI-länken går via `releases/latest/download/`:

```
https://github.com/Tokke2/Lasfilter/releases/latest/download/SortBro-Thunderbird.xpi
```

Thunderbird frågar den ungefär **en gång i dygnet**, och direkt när du väljer *Sök efter uppdateringar* i kugghjulsmenyn i Tillägg. Hittar den en högre version hämtas filen, kontrolleras mot hashen och installeras vid nästa omstart.

### Tyst omstart – och en kontroll per dygn

När Thunderbird har hämtat en ny version tar SortBro den i bruk själv. Tillägget väntar tills ingen flytt och inget svep pågår, laddar sedan om sig självt och fortsätter med den nya koden. **Inget fönster, ingen fråga, ingen omstart av Thunderbird** — kön och reglerna ligger i lagringsutrymmet och plockas upp igen. Ett SortBro-fönster som står öppet laddar om sig självt i samma stund, så sidfoten visar den version som faktiskt körs.

Hur ofta det letas efter en ny version bestämmer **Thunderbird**, inte tillägget: en kontroll vid start och sedan enligt inställningen `extensions.update.interval`, som är `86400` sekunder — ett dygn. Tillägget kan inte be om en extra kontroll. Anropet `runtime.requestUpdateCheck` finns nämligen bara som en deklaration i Thunderbird; det är märkt `"unsupported": true` i `toolkit/components/extensions/schemas/runtime.json` och har ingen implementation. SortBro använder det om det någon gång dyker upp, men i dag står det still.

SortBro försöker också själv en gång per dygn, så nära midnatt som den vanliga pulsen hinner. Anropet finns dock inte implementerat i Thunderbird, så i praktiken är det `extensions.update.interval` som avgör. Vill du kontrollera exakt klockan 00:00 kan du köra **Schemalagg-SortBro-00.bat** en gång: den skapar en tyst schemalagd uppgift som startar uppdateraren varje natt. Uppgiften heter *SortBro daglig uppdatering* och kan tas bort i Aktivitetshanteraren.

**Sidfoten kan ändå visa fel version — det var en riktig bugg i 1.0.1.** Texten står nämligen som reserv i `ui.html`, och den skrevs bara om när språket byttes. Kör man svenska (som är standard) byts språket aldrig, så sidfoten behöll den version som råkade stå i HTML-filen — `v1.0.0` — även om 1.0.1 var installerad. Från 1.0.2 skrivs sidfoten om direkt vid start, och `ui.html`-reserven höjs av `tools/ship.sh` tillsammans med de andra versionstalen.

En **flik eller ett fönster som redan var öppet** när uppdateringen kom fortsätter dessutom att köra den gamla versionens kod, och då visas den gamla versionen tills sidan laddats om. Sidan laddas om automatiskt nästa gång den hör av sig till bakgrunden — varje ärende bär med sig vilken version sidans kod har, och bakgrunden laddar om fliken om den inte stämmer med den installerade. Fram till dess räcker det att stänga fönstret och öppna det igen (eller trycka **Ctrl+R**).

**Adressen är inbakad i den installerade kopian** och kan inte ändras i efterhand. Därför följer den `releases/latest` i stället för en fast tagg: en installation gjord i dag hittar även versionen som släpps om ett år, utan att du installerar om något.

### Uppdatera med ett dubbelklick

Thunderbird sköter uppdateringen själv — men den letar **vid start och sedan en gång i dygnet**, så en ny version kan ligga osedd i upp till ett dygn. Vill du inte vänta finns `Uppdatera-SortBro.bat` i repot och som bilaga på release-sidan. Dubbelklicka på den.

Skriptet gör hela jobbet själv:

1. letar upp profilen och läser vilken version Thunderbird **faktiskt använder** ur dess egen databas (`extensions.json`), inte bara ur filen,
2. hämtar `updates.json` från senaste release och jämför siffrorna,
3. laddar ner XPI-filen och **räknar kontrollsumma innan något rörs** — stämmer den inte avbryts allt och din installation lämnas orörd,
4. stänger Thunderbird snällt (aldrig `taskkill /f`),
5. sparar undan den gamla XPI-filen i `Lasfilter/Backup` i profilen — de fem senaste behålls,
6. lägger in den nya filen och kontrollsummar den igen på plats,
7. startar Thunderbird och läser tillbaka versionen ur `extensions.json`.

Sedan skriver den ut antingen `Klart. 1.0.5 ar aktiv i Thunderbird.` eller, om Thunderbird inte tog filen, en förklaring och vad du gör i stället.

```
  Installerad:  1.0.2
  Senaste:      1.0.5
  Automatik:    ja, Thunderbird letar själv med 24 timmars mellanrum

  Uppdaterar 1.0.2 till 1.0.5 ...
  Nedladdning:   OK 203 kB
  Thunderbird:   stangt
  Filen:         utbytt, kopia sparad
  Thunderbird:   startat

  Klart. 1.0.5 ar aktiv i Thunderbird.
  Dina regler och installningar ligger kvar.
```

Raden **Automatik:** berättar vad Thunderbird själv tänker göra, läst ur profilens egna filer — bara läsning, aldrig skrivning: `extensions.update.enabled` och `extensions.update.interval` i `prefs.js`, och tilläggets egen `applyBackgroundUpdates` i `extensions.json` (0 = av, 1 = som standard, 2 = på). Står det *ja, Thunderbird letar själv med 24 timmars mellanrum* behöver du aldrig köra filen — den finns bara för att slippa vänta. Står det *nej* säger raden under var du slår på det igen.

**En gammal fil kan lura dig.** Fram till 1.0.5 fanns ett separat skript som bara *kontrollerade* versionen; det frågade *"Visa nedladdningssidan nu? [J/N]"* och öppnade i bästa fall en webbsida. Det togs bort i 1.0.6. Får du den frågan har du en gammal kopia kvar i Hämtade filer: kör `Uppdatera-SortBro.bat` i stället, så görs hela jobbet — och `/kolla` på samma fil jämför bara.

**Vad skriptet aldrig gör:** det skriver inte i `extensions.json`, Thunderbirds databas över installerade tillägg — den äger Thunderbird. Det ändrar ingen inställning i Thunderbird och rör inga mejl eller regler. Det byter ut en fil och startar om programmet, precis som en manuell installation hade gjort.

Två växlar: `/kolla` jämför bara och ändrar ingenting, `/tyst` ställer inga frågor och skriver en rad till loggen — den går att lägga i Windows Schemalagda uppgifter om du vill ha det helt utan handpåläggning:

```
Uppdatera-SortBro.bat /tyst
```

Två saker att veta: skriptet är bara för Windows, och det tittar bara i den vanliga profilplatsen. Har du flyttat profilen, eller kör en bärbar Thunderbird, säger det att det inte hittar någon installation — det betyder inte att tillägget saknas. Är installationen uppackad till en mapp i stället för en XPI-fil byter skriptet ingenting, utan hänvisar till *Installera tillägg från fil…*. Relaterade tester ligger i `tester/safety.test.cjs`: ren ASCII med CRLF, en etikett till varje `goto`, kontrollsumman före bytet, kopian före bytet, och förbud mot att skriva i `extensions.json` eller tvinga igenom en stängning.

### Varför inte från tilläggets egen sida?

Kort svar: det går inte, och det är Thunderbird som sätter gränsen — inte en inställning vi kan ändra.

- Ett tillägg har **inget API för att installera ett tillägg**, inte ens sig självt. `management`-behörigheten kan slå av och på andra tillägg, men aldrig lägga in ett nytt — och den behörigheten har SortBro aldrig haft.
- `runtime.requestUpdateCheck()` finns inte i Thunderbird; anropet svarar `unsupported`. Tillägget kan alltså inte ens be Thunderbird om att leta.
- `runtime.reload()` laddar om den version som redan ligger på plats. Det är den som gör den tysta omstarten i 1.0.3 — men den hämtar ingenting.
- SortBros egen säkerhetsmodell stänger dessutom dörren: `connect-src 'none'` betyder att gränssnittet inte får göra ett enda nätanrop. Att hämta en fil därifrån är inte möjligt utan att först riva spärren, och den spärren är poängen med hela tillägget.

Det som *är* automatiskt är därför fördelat: Thunderbird hämtar och installerar, SortBro startar om sig själv tyst när filen är hämtad, och `Uppdatera-SortBro.bat` är genvägen för den som inte vill vänta på dygnskontrollen. Texten under *Hjälp* i gränssnittet säger samma sak, så frågan besvarar sig själv nästa gång.

### Varje släpp höjer versionen

Thunderbird jämför **versionsnummer**, inte filinnehåll. En ny fil med samma nummer räknas inte som en uppdatering, hur mycket som än ändrats inuti. Därför höjs patchsiffran vid varje släpp — 1.0.1, 1.0.2, 1.0.3 — och det är hela skillnaden mellan "filen ligger på GitHub" och "tillägget uppdateras".

`tools/ship.sh` gör hela kedjan i ett svep:

1. höjer patchversionen i `manifest.json`, `ui.js` och `updates.json`,
2. bygger XPI:n och skriver kontrollsumman,
3. kör alla tester i `tester/` plus DOM-kontrollerna,
4. kontrollerar att versionen står lika i alla tre filerna,
5. committar, pushar och skapar taggen `v1.0.1`.

`tools/ship.sh --check` bygger och testar utan att publicera.

Sidfoten i gränssnittet läser versionen ur `runtime.getManifest().version`, så den kan aldrig säga en annan version än den som faktiskt är installerad.

### Filerna läggs på releasen automatiskt

Inget laddas upp för hand. När en versionstagg pushas körs `.github/workflows/release-assets.yml`, som kontrollerar att hashen stämmer med filen och att `updates.json` säger samma version, och sedan lägger **tre filer** som bilagor — på två ställen:

| Fil | Varför den ligger lös |
|---|---|
| `updates.json` | Thunderbird hämtar den över HTTP. Adressen är dessutom inbakad i varje redan installerad kopia och kan inte ändras i efterhand. |
| `SortBro-Thunderbird.xpi` | Samma sak — Thunderbird laddar ner filen direkt och kan inte packa upp något. |
| `SortBro-<version>.zip` | Allt det andra: XPI:n, kontrollsumman, `updates.json`, `Uppdatera-SortBro.bat` och den här handboken. Ett paket i stället för fyra lösa filer. |

De två första **måste** ligga löst; det går inte att lägga dem i zippen utan att uppdateringarna slutar fungera. Zippen byggs av `tools/package_zip.sh` vid varje släpp och versionshanteras inte. Låg det gamla lösplock kvar på en äldre release tar arbetsflödet bort det, så varje release alltid ser likadan ut.

På två ställen:

- **releasen för den nya taggen** (`v1.0.1`, `v1.0.2` …), som är den `releases/latest` pekar på,
- **bryggan `v1.0.0`**, alltså den release som kopior installerade före den här ändringen fortfarande läser. Utan den skulle de aldrig se en nyare version. Bryggan får samma filer varje gång och behöver aldrig röras för hand.

Ett test i `tester/safety.test.cjs` avvisar bygget om adressen skulle peka på `main`, på en rå fil (`raw.githubusercontent.com`) eller på en fast tagg, och ett annat om arbetsflödet slutar uppdatera bryggan. GitHub kan cacha release-filer i några minuter, så en alldeles färsk uppdatering kan dröja en stund innan Thunderbird ser den.

En detalj som kostade en halvtimme: flyttas en tagg till en ny commit utan att versionsnumret ändras — vilket händer när bara filer utanför `addon/` rättas — lägger GitHub releasen som **utkast** och flyttar samtidigt tillbaka `releases/latest` till den äldre releasen. Uppdateringsadressen slutar då peka på den nya versionen. Arbetsflödet rättar det själv i sista steget: det hämtar release-id:t, publicerar releasen igen, gör den till senaste och avbryter om `releases/latest` ändå inte pekar rätt. Det syns i loggen som `v1.0.1 ar publicerad och senaste`.

**Signering:** Thunderbird kräver i dag inte signerade tillägg (till skillnad från Firefox), så det här fungerar med vår osignerade fil — det är samma förutsättning som gjorde att du kunde installera den för hand. Skulle Mozilla börja kräva signatur måste XPI:n signeras hos AMO som *unlisted*, och då måste `update_url` samtidigt tas bort: AMO avvisar paket som pekar på en egen uppdateringsfil.

## Om tillägget försvinner ur Thunderbird

**SortBro avinstallerar aldrig sig självt.** Tillägget innehåller inga anrop som kan ta bort eller stänga av ett tillägg (`uninstallSelf`, `management.uninstall`, `management.setEnabled`) och saknar medvetet behörigheten `management` – utan den är en avinstallation tekniskt omöjlig inifrån. Det kontrolleras av ett eget test vid varje bygge (`tester/safety.test.cjs`).

Om tillägget ändå är borta vid nästa start är det Thunderbird som har stängt av det, och det finns två vanliga orsaker:

- **Tillfällig installation (utvecklingsläge).** Ett tillägg som lästs in med *Läs in tillfälligt tillägg* lever bara till nästa omstart. Det ser ut som om tillägget avinstallerade sig, men det är så en tillfällig inläsning fungerar.
- **Sidoladdad fil.** Ligger XPI-filen i Thunderbirds profilmapp (`extensions/`) i stället för att vara installerad via Tilläggshanteraren kan Thunderbird stänga av den – särskilt om signaturkontrollen (`xpinstall.signatures.required`) är påslagen.

SortBro läser sin egen installationstyp vid start och säger till i klartext i stället för att du ska behöva gissa:

- **En varningsrad högst upp i gränssnittet** när installationen är tillfällig eller sidoladdad, med besked om hur du gör den permanent: *Tillägg → kugghjulet ⚙ → Installera tillägg från fil…* (välj XPI-filen). Raden kan döljas och kommer tillbaka nästa gång gränssnittet öppnas.
- **Loggfilens huvud** får raden `Installation: <typ>` (`normal`, `development`, `sideload`, `admin` eller `other`), och startraden skriver `thunderbird <version> sortbro <version> installation <typ>`. Är tillägget borta nästa gång kan du alltså läsa i `Hämtade filer/Lasfilter/logs/lasfilter-logg.txt` hur det var installerat – och se om en Thunderbird-uppdatering kom strax innan.

Installationstypen läses med `management.getSelf()`, som enligt Thunderbirds egen dokumentation fungerar **utan** någon ny behörighet. Behörighetslistan är oförändrad. Och även om tillägget stängs av förlorar du ingenting: reglerna ligger redan i `Hämtade filer/Lasfilter/Regelbackuper/` och importeras tillbaka under **Regler**.

## Teknisk logg

Händelserna skrivs till aktivitetssidan och kan exporteras som JSON under Aktivitet. Händelserna är start, sparade inställningar, sparade regler, återställda jobb, köade, simulerade prov, bekräftade flyttar, överhoppade, spärrade köer och generiska fel. Rensning sker efter 7 dagar, högst 5000 rader.

Dagens tre filer skrivs automatiskt: **`lasfilter-logg.txt`** (teknisk), **`sortbro-aktivitet.txt`** (läsbar aktivitet) och **`sortbro-fellogg.txt`** (endast ej åtgärdade fel). De uppdateras varje gång något händer och ligger i `Hämtade filer/Lasfilter/logs/`; gårdagens filer flyttas till `logs/arkiv/ÅÅÅÅ-MM-DD/`. Den tekniska filen har två uppgifter utöver aktivitetslistan:

- **Huvudet visar båda versionerna och installationstypen** (*Version:* tilläggets, *Thunderbird:* programmets, *Installation:* hur tillägget installerades), och den första raden efter en start är `thunderbird <version> sortbro <version> installation <typ>`.
- **Den är det sista spåret om tillägget skulle försvinna** ur Thunderbird. Filen ligger kvar på disken även om tillägget tas bort, så de sista raderna visar när det hände och i vilken Thunderbird-version det senast kördes – till exempel om en uppdatering av Thunderbird kom strax innan.

### Kopiera alla fel till en chatt

Öppna **Aktivitet → Kopiera alla fel**. När kopieringen bekräftas kan du klistra in med **Ctrl+V** (Mac: **⌘V**). Det är hela den sparade, separata felloggen – högst **5 000 fel från de senaste 7 dagarna**, inte bara de rader som syns i aktivitetstabellen. Tidsstämplar, felkoder, antal och versionsuppgifter följer med. Vanlig aktivitet och mejltexter ingår inte.

Om Thunderbird nekar urklippsåtkomst visas i stället en skrivskyddad textruta. Välj **Markera hela felloggen**, tryck **Ctrl+C** (Mac: **⌘C**) och klistra sedan in texten här i chatten. Inga extra behörigheter krävs. Texten ändras inte när aktivitetstabellen uppdateras och **Stäng texten** tömmer bara kopieringsrutan, inte felarkivet. Förhandsvisningens kopior är märkta som exempeldata.

Granska loggen innan du delar den: detaljrader kan innehålla regelnamn och domäner. Om chatten inte tar emot hela texten kan du spara felloggen som TXT och bifoga filen i stället.

### Välja plats för en fellogg

**Aktivitet → Spara fellogg som…** öppnar Thunderbirds spara-dialog, där du väljer mapp och filnamn. Under **Inställningar → Loggar & automatiska säkerhetskopior → Välj plats för en loggkopia** finns både **Spara fellogg som…** och **Spara logg som…** (den fullständiga tekniska textloggen).

Platsvalet gäller **manuella ögonblickskopior**, inte den löpande loggningen. Den automatiska loggen ligger kvar under **Lasfilter/logs/** i Thunderbirds hämtningsmapp. Tilläggets nuvarande API och behörigheter kan inte välja en valfri permanent automatisk loggmapp utanför hämtningsmappen. SortBro sparar ingen absolut målsökväg och flyttar inte gamla loggar. Ingen reservfil skapas på annan plats om du avbryter dialogen eller får ett fel. Den äldre knappen **Spara samlad fellogg** behåller sin vanliga export till hämtningsmappen.

### Spara en loggkopia i Dokument

1. Öppna **Aktivitet → Spara logg som…**.
2. Välj **Dokument → Lasfilter → logs** i Thunderbirds spara-dialog. Skapa mapparna där om de saknas.
3. Spara den föreslagna textfilen **sortbro-tekniklogg-ÅÅÅÅ-MM-DD.txt**.

Detta är en **manuell ögonblickskopia**, inte en flytt av den automatiska loggen. Kopian innehåller både vanlig aktivitet, detaljrader och fel samt aktuella versionsuppgifter. Den kan sparas även när automatisk fillogg är avstängd. Loggen kan innehålla regelnamn och domäner – granska den innan du delar den.

Tillägget kan inte automatiskt välja Dokument eller härleda mappen där XPI-filen installerades från. Du väljer platsen i dialogen; ingen absolut sökväg sparas av SortBro. Automatisk loggning fortsätter i **Hämtade filer/Lasfilter/logs/**. Vid Avbryt eller fel görs ingen tyst reservnedladdning till en annan mapp. Beskedet ”exporten har startats” betyder att Thunderbird har accepterat nedladdningen, inte att filskrivningen har verifierats färdig.

## Gränser som du bör känna till

- Flytten bekräftas av Thunderbirds lokala flytthändelse eller entydiga mappkontroller via Thunderbird, inte av en separat kvittens från din IMAP-server. Kontrollera mål- och källmapp i Thunderbird efter aktivering.
- Om ett annat filter eller en annan åtgärd redan har flyttat eller raderat meddelandet registreras det som överhoppat eller spärrat, beroende på läge.
- Röda dagar, frånvaro och arbetsflöden hanteras inte. Ställ in paus manuellt vid behov.
- Återställning efter omstart fungerar endast för meddelanden med stabilt Message-ID och entydig träff i källmappen.

Testresultat står under respektive versionsnyhet nedan. Din egen Windows/IMAP-miljö är ett separat godkännandesteg; börja med en provmapp och testläge.

## Nyheter i 1.0.38

- **Skarpare på högupplösta skärmar.** Logotypen visas i exakt 32 px och väljer 32- eller 64 px-källa efter skärmens pixelkvot (`1x`/`2x`) i stället för att alltid skalas ned från 64 px. Rubrikerna har ingen negativ teckenbredd längre, och textskalningen följer systemets DPI och textstorlek.
- **Tydligare text och kolumner.** Rubriker balanseras över raderna, längre brödtext får jämnare radbrytning och långa tabeller kan rulla i sidled i stället för att trycka ut layouten. Sifferkolumner använder redan jämna siffror.
- **Jämnare smala layouter.** På telefon staplas statusknapparna när texten annars skulle radbrytas ojämnt, och flikikonerna linjerar med första textraden i tvåradiga etiketter.
- **Snabbare och energisnålare.** Bakgrunden väcks varannan sekund bara när det finns jobb, läsarpaus eller en väntande uppdatering – annars var femtonde sekund. Statusmeddelanden samlas i 250 ms, gränssnittet ritar högst en status per 120 ms, dolda flikar väntar, tunga listor ritas bara i sin vy och säsongsteckningen byggs inte om vid varje status. Loggen skrivs samlat efter 1,2 s och en gammal inkorgsbild släpps ur minnet.
- **Oförändrade skydd.** Inga nya behörigheter, inga ändrade regler och ingen ändrad donationsdialog.

Verifierat med **606 automatiska tester, 568 DOM-kontroller och 3 894 Chromium-kontroller** vid 15 bredder från 320 till 2 560 px, fem vyer, ljust och mörkt läge, regelredigerare och donationsdialog samt 2x-DPI. Kontrollerna omfattar horisontell overflow, klippt text, klickytor, ikonstorlek, skarp SVG-rendering, rubrikernas teckenbredd, logotypens källa och kontrast. **Ingen native Thunderbird-körning har gjorts här.** Installera ovanpå befintlig version utan att avinstallera.

## Nyheter i 1.0.37

- **Skarpare text och ikoner.** Påtvingad antialiasing och `optimizeLegibility` är borttagna, teckenvikterna är standardvikter och brödtexten har normal teckenbredd. Ikonerna ritas i ett jämnt 20 px-rutnät med skarp SVG-rendering och full täckning. Fokus är en solid ram i stället för en mjuk skugga.
- **Layout för hela skärmen.** Arbetsytan växer till 1 680 px på mycket breda skärmar och fungerar ned till 320 px. Flikarna radbryts i två balanserade rader på telefon, regelknapparna blir jämna två- eller enkolumnsrader och inställningsfälten anpassar antalet kolumner efter bredden. Regelredigeraren hålls på en läsbar maxbredd.
- **Bättre pekytor och tillgänglighet.** Klickytor blir minst 44 px på pekskärm, fokusmarkeringen är skarp, och gränssnittet stödjer ökad kontrast, tvingade systemfärger samt minskad rörelse. Inga nya behörigheter och inga ändrade regler.

Verifierat med **602 automatiska tester, 568 DOM-kontroller och 1 460 Chromium-kontroller** vid 15 bredder från 320 till 2 560 px, fem vyer, ljust och mörkt läge samt regelredigerare och donationsdialog. Kontrollerna omfattar horisontell overflow, klippt text, klickytor, ikonstorlek, skarp rendering och kontrast. **Ingen native Thunderbird-körning har gjorts här.** Installera ovanpå befintlig version utan att avinstallera.

## Nyheter i 1.0.36

- **Två vägar tillbaka från en regel.** Regelredigeraren har nu en tillbaka-knapp både högst upp och längst ned. Båda går till startsidan (regellistan), sparar ingenting och behåller ett osparat utkast. Fokus landar på **Fortsätt redigera**.
- **Kör alla regler nu på startsidan.** Den alltid synliga statusraden har fått en egen knapp för den manuella körningen, bredvid Pausa och flyttläget. Den använder samma körning som knappen i regellistan och rapporterar granskade mejl, matchningar och köade flyttar. Paus, stopp och testläge respekteras precis som förut.
- **Oförändrade skydd och behörigheter.** Inga nya behörigheter, inga ändrade regler och ingen ändrad donationsdialog.

Verifierat med **600 automatiska tester, 568 DOM-kontroller och 111 Chromium-kontroller** vid 360–1 600 px i ljust och mörkt läge. Kontrollerna täcker båda tillbaka-knapparna, fokus, utkast, den manuella körningen och horisontell overflow. **Ingen native Thunderbird-körning har gjorts här.** Installera ovanpå befintlig version utan att avinstallera.

## Nyheter i 1.0.35

- **Ny, renare design med bättre typografi.** Lokala systemteckensnitt, tydligare rubriker och läsbar radhöjd. Inga externa teckensnitt, inga nya behörigheter och inga nätanrop.
- **Enhetliga ikoner.** Flikarna, sökfältet, temaknappen och donationsknappen använder samma lokala linjeikoner i stället för blandade textglyfer. Temaknappen visar sol eller måne beroende på nästa val.
- **Bättre användning av skärmbredden.** Regellistan och arbetsytan kan bli 1 480 px bred (1 560 px i mycket breda fönster), medan formulär och inställningstexter hålls läsbara. Vid smala fönster radbryts flikarna i stället för att skymmas.
- **Tema med kontrast.** Ljust, mörkt eller följ systemet har genomarbetade ytor, statusfärger och fokusmarkering i båda lägena. Årstidstemat finns kvar som frivillig accent.
- **Tydligare detaljer.** Fullbreddsplus och emojier som kunde bli tomma rutor i vissa teckensnitt är ersatta med vanliga tecken eller SVG-ikoner. Rörelser respekterar inställningen för minskad rörelse.

Verifierat med **600 automatiska tester, 561 DOM-kontroller samt 96 Chromium-layouter och 3 donationslayouter**. Layouterna täcker 360–1 920 px, ljust/mörkt, 12/14/20/24 px text, svenska/engelska samt alla fem flikar. Kontrast, fokus, ikonstorlek, horisontell overflow och formulärbredd kontrolleras automatiskt. **Ingen native Thunderbird-körning har gjorts här.** Installera ovanpå befintlig version utan att avinstallera.

## Nyheter i 1.0.34

- **Antalsbromsen borttagen för alla regler.** Inga stopp vid 51 träffar eller på grund av tidigare normalnivå. Inga gamla reglage eller svarsknappar finns kvar.
- **Kögränsen 100 är kvar som batchning.** Uppskjutna mejl läses om vid nästa svep även i testläge med oförändrat mappantal.
- **Dina val och övriga skydd bevaras.** Avstängda regler aktiveras inte. Paus, läsfönster, läsvillkor, lagringsskydd, osäkra flyttar, provkörningsräknare och veckobackuper är kvar. Donationsdialogen är oförändrad.

Verifierat med **595 automatiska tester, 557 DOM-kontroller och 64 Chromium-layouter** (SV/EN, ljust/mörkt, 360/600/840/1280 px, 12/14/20/24 px; inställningar och donationsdialog). Regressionstester täcker 250 träffar i tre batcher i både flytt- och testläge, 80 träffar över flera konton, äldre konfiguration/regelkopior, avstängd Fortnox-regel och sparade provkörningsräknare. De gamla bromstesterna är ersatta med tester av det nya beteendet. **Ingen native Thunderbird-/IMAP-körning har gjorts här.** Installera ovanpå befintlig version utan att avinstallera.

Äldre versionsnyheter nedan beskriver dåtidens funktioner; uppgifter om antalsbromsen gäller inte från 1.0.34.

## Nyheter i 1.0.33

- **QR endast för Swish.** Donationsdialogen under **Hjälp → Donationer** behåller lokal Swish standard-QR, beloppsval och meddelandet SortBro.
- **PayPal och Ko-fi har endast knappar.** Deras QR-rutor, visa/dölj-knappar, händelsehanterare, extra stilar och översättningstexter är borttagna. De fasta betalningslänkarna är oförändrade; belopp väljs hos respektive tjänst.
- **Endast via appen.** SortBro-anpassad dialog och tacktext, ingen egen stödsida. Inga externa QR-tjänster, nya behörigheter eller ändringar i flyttmotor, regler eller veckobackuper.

Verifierat med **599 automatiska tester, 571 DOM-kontroller och 64 Chromium-layouter** (SV/EN, ljust/mörkt, 360/600/840/1280 px, 12/14/20/24 px). Testerna kontrollerar uttryckligen att bara Swish har QR, att PayPal/Ko-fi är knappar och att inga externa anrop sker när dialogen används. Swish-payloaden avkodas oberoende. **Ingen riktig betalning eller native Thunderbird-körning har gjorts här.**

## Nyheter i 1.0.32

- **Ny stil i Hjälp → Donationer.** Stödsidesexemplet är anpassat till SortBro, i den befintliga dialogen: grönt och varmt guld, tydliga kort för Swish, PayPal och Ko-fi, beloppsknappar och personlig tacktext. Inga recepttexter, påhittade procenttal eller nya betalningsvillkor har följt med.
- **Ljust, mörkt och smala fönster.** Betalningskorten ligger bredvid varandra när det finns plats och staplas annars. Hela innehållet, även rubriken, kan rullas medan Stäng-knappen finns kvar. Tangentbordsfokus, Escape och återgång till menyn är bevarade. Dekorativa knappövergångar används bara när minskad rörelse inte har valts.
- **Oförändrad betalning och integritet.** Swish använder samma lokala C-format, valfritt helt belopp och meddelandet SortBro. PayPal-/Ko-fi-knappar och deras lokala QR-länkar är kvar; belopp väljs hos respektive tjänst. Ingen extern QR-tjänst, nätverkskod, ny behörighet eller separat stödsida. Flyttmotor, spärrar, regler och veckobackuper är oförändrade.

Verifierat med **598 automatiska tester, 576 DOM-kontroller och 64 Chromium-layouter** (SV/EN, ljust/mörkt, 360/600/840/1280 px, 12/14/20/24 px). QR-formatet avkodas av en oberoende QR-avkodare. **Ingen riktig Swish-, PayPal- eller Ko-fi-betalning har genomförts här; ingen ny native Thunderbird-körning.** Installera ovanpå befintlig version utan att avinstallera.

## Nyheter i 1.0.31

Endast de valda förslagen **1, 3 och 4** från den senaste förslagslistan:

- **Exakt felsteg.** Flyttfel, mapp-/kontokontroller, läsfönster, visningskontroller och journalskrivning får strukturerad diagnos med uppgift om flyttanropet startat. Råa undantagstexter sparas inte i den nya diagnosen.
- **Säker isolering.** Avgränsade fel före flytt spärrar berörd mapp eller saknat konto. Oberoende flöden fortsätter, men gemensamma mål respekterar spärren. Spärrade flöden får inga automatiska nya flyttförsök.
- **Skrivskyddad guide på svenska och engelska.** Visar stoppets omfattning, steg, anropsstatus och manuella kontrollpunkter. Upplåsning sker endast med separat bekräftelse utanför guiden.
- **Osäkerhet förblir ett stopp.** Omstart rensar inte längre osäkra försök. Ett misslyckat/oklart mappuppslag eller en visning som inte svarar får inte tolkas som att mejlet/fliken är borta. En sparad exakt diagnos bevaras över omstart; korrupt journal behålls tills användaren uttryckligen bekräftar rensning.

Verifierat med **596 automatiska tester, 571 DOM-kontroller och 48 Chromium-layouter** (SV/EN, ljust/mörkt, 600/840/1280 px, 12/14/20/24 px). Testerna använder simulerade Thunderbird-API:er. **Inte provat med riktiga Thunderbird-/IMAP-flyttar här.** Det tidigare rapporterade felets grundorsak är inte bevisat löst; nästa fel får bättre diagnos. Inga nya behörigheter eller körberoenden, inga automatiska omförsök och ingen ändring av veckobackuper, donationer eller uppdateringskälla.

## Nyheter i 1.0.30

- **Flera källkonton, ett gemensamt mål.** Kryssrutor ersätter det ensamma kontovalet i regelredigeraren. Valen behålls vid språkbyte, statusuppdatering, sparning, återöppning och JSON-export. Målkontot väljs fortfarande separat.
- **Hela kedjan använder kontovalet.** Matchning, inkommande mejl, läst-markeringar, svep, diagnos, konflikter och regelsökning känner till samtliga valda konton. Köjournalen använder mejlets faktiska källmapp, även vid en läst-händelse i ett annat konto eller en undermapp, inte regelns ursprungliga ankarmapp.
- **Ingen tyst utvidgning.** Befintliga regler får inte fler konton. Saknade konton visas och valideras; nya konton måste kryssas i. Ingen automatisk ersättning av konton vid import av flerkontoregler.
- **Säker export.** SortBros JSON-format och veckobackuper bevarar kontolistan. Den enklare Thunderbird-filterfilen hoppar över flerkontoregler med förklaring i stället för att tappa kontovalet utan besked.

Verifierat med **565 automatiska tester, 557 DOM-kontroller och 48 Chromium-layouter** (SV/EN, ljust/mörkt, 600/840/1280 px, 12/14/20/24 px). Nya tester täcker gemensamt mål, faktiskt käll-ID, läsfönster och stängningsväntan i andra kontot, återställd kö, olästa/ej valda konton, sammanlagd säkerhetsbroms, kögräns 100, provkörning, årsmappar, fördelningar och export/import. **Riktiga Thunderbird-/IMAP-flyttar mellan konton har inte testats här.** Inga nya behörigheter eller körberoenden. Tidigare rapporterat **move_error** är inte bevisat löst av detta släpp.

## Nyheter i 1.0.29

- **Kopiera alla fel.** Kopiera hela det sparade felarkivet med versionshuvud direkt från Aktivitet. Om urklippet nekas visas en skrivskyddad, markerbar text utan falsk framgångsbekräftelse. Inga nya behörigheter.
- **Välj plats för båda textloggarna.** Ny **Spara fellogg som…**, plus åtkomst till båda spara-dialogerna från Inställningar. De fyra knapparna delar ett klickskydd så att flera spara-dialoger inte öppnas samtidigt.
- **Tydliga gränser.** Manuell kopia är inte automatisk loggplats. Befintliga exporter, automatiska loggfiler och veckobackuper är oförändrade. Ingen logg rensas av kopieringen och ingen reservfil skapas vid avbruten spara-dialog.

Verifierat med **533 automatiska tester, 545 DOM-kontroller och 24 Chromium-layouter** (SV/EN, 600/840/1280 px, 12/14/20/24 px, ljust/mörkt). Testerna omfattar hela felarkivet, kopiering av 5 000 poster utan avkortning, nekat/saknat urklipp, tangentbord, dubbelklick och simulerade svar för spara/start/Avbryt/fel. Riktig Thunderbird-/Windows-urklippsåtkomst och spara-dialog är inte testade här. Det rapporterade **move_error** efter läsfönstret är **inte diagnostiserat eller åtgärdat** av denna ändring; flyttmotorn och dess säkerhetskontroller är oförändrade.

## Nyheter i 1.0.28

- **Swish, PayPal och Ko-fi i samma donationsdialog.** Under **Hjälp → Donationer** finns nu också knappar till PayPal och Ko-fi. Den korta, personliga texten om frivilligt stöd och gratis funktioner är kvar.
- **Knapp eller QR-länk.** Öppna PayPal/Ko-fi med knappen eller välj **Visa QR-kod** och skanna med mobilkameran. QR-koderna genereras lokalt utan någon extern QR-tjänst. Knapparna och QR-koderna leder till samma fasta adresser. Länkar öppnas separat med skydd mot åtkomst till ursprungsfönstret och utan referrer.
- **Swish standard är oförändrat.** Valfritt helt belopp och meddelandet **SortBro**. Skanna denna kod med **Swish-appen**, inte PayPal-/Ko-fi-koderna. Swish-beloppet följer inte med till de andra tjänsterna – där väljs beloppet separat.
- **Ingen betalningshantering i tillägget.** Kontrollera mottagaren hos tjänsten innan du betalar. SortBro ser inte betaluppgifter eller betalningsstatus. Externa tjänster har egna villkor och integritetspolicyer. Mottagaruppgifterna kan inte redigeras i appens inställningar.

Verifierat med **523 automatiska tester, 530 DOM-kontroller och 48 Chromium-layouter** (SV/EN, ljust/mörkt, 400/840/1280 px, 12/14/20/24 px). Swish- och länk-QR avkodas med en oberoende testavkodare. Webbläsartesterna kontrollerar länkaktivering med simulerade externa svar; inga verkliga betalningar, mottagarkonton eller skanningar i betalappar har verifierats. Inga nya tilläggsbehörigheter eller körberoenden. Licensen, flyttmotorn, uppdateringen och veckobackupen är oförändrade.

## Nyheter i 1.0.27

- **Donationer under Hjälp.** En egen dialogruta ersätter stödfliken och den långa stödsidan. Varm, kort text om frivilligt stöd till utveckling, felsökning och Thunderbird-kompatibilitet – inga nivåer, påhittade siffror eller betalväggar.
- **Bara Swish standard-QR.** Fast mottagare, meddelandet **SortBro**, knappar för 25/50/100/200 kr och eget helt belopp 1–99 999 kr. Belopp och meddelande kan ändras i Swish. Kontrollera alltid mottagare och belopp i Swish före godkännande.
- **Lokalt och utan betalningsspårning.** QR-bilden skapas i tillägget utan externa tjänster. Ingen betalning utförs av SortBro och ingen betalningsbekräftelse visas. Ogiltigt belopp döljer QR-koden så att en gammal summa inte råkar användas. PayPal, Ko-fi och mobilkamera-läget är borttagna.
- **Lätt att öppna och stänga.** Tangentbordsfokus stannar i dialogen. Stäng, Escape eller klick utanför återgår till Hjälp. Regler, osparade utkast och inställningar påverkas inte. Svensk/engelsk text och ljust/mörkt tema.

Verifierat med **521 automatiska tester och 518 DOM-kontroller**. En oberoende QR-avkodare läser mottagare, belopp och Swish-format ur de genererade QR-bilderna. **48 Chromium-layouter** har kontrollerats (SV/EN, ljust/mörkt, 400/840/1280 px, 12/14/20/24 px). Ingen verklig betalning eller skanning med Swish-appen har testats här. Inga nya tilläggsbehörigheter eller körberoenden; QR-avkodaren är endast ett utvecklingstest. Licensvalet är fortfarande öppet och ingen LICENSE-fil har lagts till. Flyttmotor, uppdatering och veckobackup är oförändrade.

## Nyheter i 1.0.26

- **Spara logg som… under Aktivitet.** En manuell fullständig textlogg med spara-dialog, så att du kan välja Dokument → Lasfilter → logs.
- **Tydlig skillnad mot automatisk loggning.** Den manuella kopian uppdateras inte automatiskt; bakgrundsloggningen och de befintliga exportknapparna behåller sina sökvägar under Hämtade filer.
- **Avbryt utan reservfil.** Inga tysta nedladdningar till en annan mapp vid avbruten dialog eller skrivfel. Dubbelklick öppnar inte flera dialoger. Förhandsvisningen låtsas inte spara en fil.
- **Samma loggformat.** Textkopian och bakgrundsfilen använder samma formattering och versionsuppgifter. Huvudet förklarar att detaljrader kan innehålla regelnamn och domäner.

Verifierat med **513 automatiska tester, 498 DOM-kontroller och 24 Chromium-layouter** (SV/EN, 600/840/1280 px, 12/14/20/24 px, ljust/mörkt, tangentbord och simulerade svar för start/Avbryt/fel). Den riktiga Thunderbird-/Windows-dialogen är **inte testad här**. Inga nya behörigheter eller tilläggsberoenden. Flyttmotorn, läsfönsterpausen, uppdateringen och veckobackupen är oförändrade.

## Nyheter i 1.0.25

Endast de valda förslagen **3 och 4**:

- **Tydligare stängknapp:** ”Stäng och flytta när övriga visningar är stängda” efter bekräftad textvisning. Ingen ändring av när flytten tillåts; vid visningsfel står det fortsatt bara ”Stäng mejlet”.
- **Pausa nya läsfönster:** 15 minuter, 1 timme eller tills du fortsätter. Finns i läsfönstret och under Sortering & säkerhet, med aktuell status och Fortsätt även i huvudgränssnittet.
- **Väntande mejl skyddas:** pausen hoppar aldrig över förevisningen för att flytta direkt. Ett redan öppnat mejl får avslutas, medan nästa väntar. Även paus under kroppshämtning hanteras utan falskt visningsfel. Pausvalet sparas över omstart och tidsstyrda pauser tar hänsyn till datorvila.
- **Oförändrade regler och behörigheter:** ingen ny behörighet eller tilläggsberoende, ingen ändring av uppdatering eller veckobackup. Osparade regelutkast bevaras vid paus/fortsätt och språkbyte.

Verifierat med **503 automatiska tester, 491 DOM-kontroller och 48 Chromium-layouter** för läsfönster och inställningar (SV/EN, 600/840/1280 px, 12/14/20/24 px, ljust/mörkt, tangentbordsstyrning och fokus). Thunderbird-API:erna är simulerade. **Inte provat i riktig Thunderbird eller Windows här.** Installera ovanpå befintlig version utan att avinstallera.

## Nyheter i 1.0.24

- **Ny förevisning i eget läsfönster.** Rätt meddelandehuvud från Thunderbird visade sig inte räcka som bevis för att kroppen faktiskt syns. Nu hämtas kroppen först och visas som säker text i en egen sida, som kvitterar när texten har lagts ut.
- **Flytta först efter stängning.** Ingen flytt medan fönstret är öppet. Misslyckad hämtning, tom text, fel sessionskvitto och paus under hämtning lämnar mejlet kvar.
- **Befintliga fönsterregler får Före vid första starten.** Övriga regelinställningar bevaras. Nya regler i editorn, mallarna och snabbregeln får också Före. Senare egna val respekteras.
- **Ingen aktiv mejl-HTML i tilläggssidan.** Text används i stället för körbar HTML. Inga fjärrbilder, skript eller externa anrop. Bilagor visas som namn och öppnas i Thunderbird. Inga nya tilläggsbehörigheter eller beroenden.

Verifierat med **489 automatiska tester, 479 DOM-kontroller och 24 Chromium-layouter för läsfönstret** (SV/EN, 600/840/1280 px, 12/14/20/24 px, ljust/mörkt). Webbläsartestet kontrollerar också att inga externa resurser laddas och att kvitto ges först efter visad text. **Inte provat i riktig Thunderbird eller Windows här.** Installera ovanpå befintlig version utan att avinstallera.

## Nyheter i 1.0.23

- **Före eller efter per regel.** Före öppnar i källmappen och väntar på stängt fönster samt två sekunder utan annan visning. Befintliga regler behåller Efter.
- **Verifierad efteröppning.** Entydigt mål, tom källa, rätt datum och läsbart innehåll krävs; inget globalt Message-ID-reservanrop som kan välja fel kopia.
- **Skydd mot vita rutor.** Felaktig egen visning stängs. En lokal meddelandekopia kan användas som reservväg, men måste också verifieras. Misslyckad förevisning stoppar flytten.
- **Väntan överlever läst-markering.** Ingen flytt medan det egna fönstret är öppet, även med direktläge. Provkörning, paus, regeländringar och omstart omfattas av säkerhetskontrollerna.
- **Oförändrade behörigheter och uppdatering.** Inga nya beroenden i tillägget, ingen ändring av CSP eller den inbyggda uppdateringen via Releases.

Verifierat med **474 automatiska tester, 479 DOM-kontroller och 24 Chromium-layouter** (SV/EN, 600/840/1280 px, 12/14/20/24 px text, ljust/mörkt, tangentbordsval och sparning/återläsning). Testerna använder simulerade Thunderbird-API:er. **Inte provat i riktig Thunderbird eller Windows här.** Installera ovanpå befintlig version, utan att avinstallera.

## Nyheter i 1.0.22

- **Lägg avsändaren i en befintlig regel via högerklick.** Två namngivna menyval i Thunderbirds mejllista öppnar samma granskare: befintlig regel eller nytt utkast. Exakt adress är förvalt; hela domänen är ett aktivt val.
- **Granska före sparning.** Regelväljaren visar målmapp. Förhandsvisningen visar regelns namn, källa, mål och villkoren före/efter. Källa, mål, läsläge, olästhantering, årsmappar, provkörning och alternativa mål bevaras vid tillägget. En avstängd regel aktiveras inte automatiskt.
- **Inga tysta logikändringar.** Regler med flera OCH-villkor kan inte breddas med ett nytt ELLER-alternativ i detta flöde. Välj en separat ny regel i stället. Dubbletter, fulla regler och saknade avsändaradresser stoppas med förklaring. Kontrollen finns även i bakgrunden, inte bara i gränssnittet.
- **Spara och kör är skilda val.** Spara startar ingen manuell körning. Spara och kör frågar först och gäller hela regelns källa; testläge, paus, läsläge och säkerhetsbroms gäller fortfarande. Om körningen misslyckas efter en lyckad sparning står det uttryckligen att regeln redan är sparad.
- **Utkast och samtidighet skyddas.** Avbryt behåller utkastet, dubbelklick startar inte flera sparningar och ändrad regelversion kräver ny granskning. Ett nytt högerklick ersätter inte avsändaren i en redan öppen dialog. Mappdialoger får avslutas innan en väntande avsändardialog öppnas.
- **Samma tillgänglighet som resten av SortBro.** Svenska/engelska, tangentbord, återställt fokus, ljust/mörkt och textstorlek 12–24 px. Vid stor text rullar dialoginnehållet medan åtgärdsknapparna ligger kvar synliga.

Thunderbirds **inbyggda uppdatering via GitHub Releases är oförändrad**. Inget nytt uppdateringsskript, hjälpprogram, tilläggsberoende eller någon ny behörighet har lagts till. Veckobackup och befintliga reglers funktion ändras inte förrän du själv sparar en ändring.

Verifierat med **448 automatiska tester, 468 DOM-kontroller och 24 webbläsarlayouter** (600/840/1280 px, 12/14/20/24 px text, ljust/mörkt, SV/EN och båda tätheterna). Webbläsartestet använder simulerade Thunderbird-API:er och provar faktisk tangentbordsnavigation, meddelandehändelser, köade högerklick, mappdialoger och sparning. **Inte provat i riktig Thunderbird eller Windows här.** Installera den nya XPI:n ovanpå den befintliga; avinstallera inte först.

## Nyheter i 1.0.21

- **Sex tydligt namngivna flikar:** Regler, Föreslagna regler, Aktivitet, Inställningar, Hjälp och Stöd SortBro. Sidomenyn med små ikoner är ersatt av en flikrad över hela arbetsytan. Piltangenter och Home/End byter flik; vid mycket stor text kan flikraden rullas i sidled utan att hela sidan blir bredare.
- **Regler visar först bara listan.** Öppna en regel eller välj Ny tom regel / Ny från markerat mejl för att visa editorn. **Alla regler** och **Fortsätt redigera** växlar utan att spara eller kasta utkastet. Import/export och Thunderbirds filter ligger samlat i en utfällbar del under listan.
- **Föreslagna regler har egen plats.** Inkorgschips, Läs Inkorgen igen, snabbregeln, mallar och inlärda förslag finns kvar. Ett förslag skapar aldrig en regel utan ditt val. Om en åtgärd skulle ersätta ett osparat editorutkast frågar SortBro först, även när utkastet finns i en annan flik.
- **Lugnare layout på alla flikar.** Aktivitet samlar statistik, kökontroll, felsökning och logg. Inställningar är indelade i fem utfällbara grupper. Introduktion och kom-igång-steg ligger under Hjälp; Stöd har samma lugnare kortstil som resten.
- **Tydligare typografi.** Lokal Segoe UI Variable / Segoe UI / systemfont, tydligare rubriker, jämnare mellanrum och bredare arbetsyta. Textstorlek 12–24 px, kompakt/luftig layout, radavstånd, årstidstema och svenska/engelska finns kvar. Inga typsnitt hämtas från nätet.
- **Säkerheten är kvar i blickfånget.** Flyttstatus, paus och test-/flyttläge är åtkomliga i varje flik. Fel och säkerhetsbromsens varningar ligger utanför flikarna och döljs inte när du navigerar. Längre statusförklaringar finns under Detaljer om sorteringen.

Detta är en omorganisation av gränssnittet, inte en ändring av reglernas matchning, mapp-ID:n, flyttmotor eller veckobackup. Osparade utkast bevaras när du byter flik i det öppna fönstret; detta är **inte** återställning av osparade utkast efter stängning eller omstart.

Verifierat med **431 automatiska tester, 430 DOM-kontroller och 24 webbläsarlayouter**, med alla sex flikar samt editorn i varje layout (600, 840 och 1280 px; 12, 14, 20 och 24 px text; ljust/mörkt, SV/EN och båda tätheterna). Dessutom provat faktisk tangentbordsnavigation, utkast vid språkbyte, avbrutna förslagsåtgärder, mappdialog och synliga felkontroller. Ingen körning i riktig Thunderbird eller Windows har gjorts här. Installera XPI:n ovanpå den befintliga; avinstallera inte först.

## Nyheter i 1.0.20

- **Mappträd i stället för lång rullgardinslista.** Välj e-postkonto och klicka **Bläddra bland mappar…**. En större dialog visar utfällbara mappar och undermappar. Den sparade målmappens föräldrar öppnas så att du kan hitta tillbaka till den.
- **Sök och kontrollera före val.** Sök i mappnamn och hela sökvägen, med stöd för svenska tecken och flera sökord. Sökningen visar träffarna med deras föräldrar. Under trädet visas hela sökvägen för den markerade mappen.
- **Bekräfta uttryckligen.** Markering, sökning eller kontobyte inne i dialogen ändrar inte regelutkastet. Först **Välj denna mapp** överför målvalet. **Avbryt**, Escape och klick utanför dialogkortet behåller det tidigare målet. Bekräftelsen sparar inte själva regeln och startar inga flyttar.
- **Samma väljare i alla målflöden.** Huvudregel, snabbregel, fördelningar och filterimport använder trädet. Även överordnad mapp vid **Ny mapp** kan väljas så; där finns också ett uttryckligt val av kontots rot. Kontot där mappen ska skapas bevaras korrekt när dialogerna öppnas ovanpå varandra.
- **Tangentbord och tillgänglighet.** Upp/ned, höger/vänster och Home/End navigerar. Enter eller mellanslag markerar, men bekräftelse sker med knappen. Dialogen håller fokus inne och lämnar tillbaka det till rätt öppningsknapp. Svenska/engelska, ljus/mörk vy och stor text stöds.

Mapp-ID:n bevaras även vid flytt mellan konton eller lika mappnamn. Eventuella strukturrader utan en verklig mapp kan fällas ut men aldrig väljas som mål. Saknade mål ersätts inte automatiskt. Inga nya behörigheter, externa tilläggsberoenden eller ändringar av sparade regler och backupfrekvens.

Verifierat med **431 automatiska tester, 386 DOM-kontroller och 24 webbläsarlayouter**, inklusive faktisk tangentbordsnavigation, nästlade dialoger och bekräftelse över kontogränser. Ingen körning i riktig Thunderbird har gjorts här. Installera den nya XPI:n ovanpå den befintliga och öppna SortBro på nytt; avinstallera inte först.

## Nyheter i 1.0.19

Endast de valda förslagen **1 och 2** från den senaste förslagslistan är genomförda:

- **ELLER/OCH mellan villkoren.** Mellan raderna står **ELLER** när minst ett villkor räcker, och **OCH** när alla måste stämma. Ett enda villkor får ingen onödig kopplingsrad. Visningen följer tillägg, borttagning, regelbyte och språkbyte; skärmläsare får kombinationens förklaring via villkorsgruppens beskrivning.
- **Så fungerar regeln.** Huvudredigeraren har en sammanfattning ovanför kontroll- och sparknapparna: konto, full målsökväg och samtliga villkor med rätt ELLER/OCH. Läsval, olästhantering, årsmappar och ordnade fördelningar redovisas också, liksom avstängd regel, provkörning, paus, testläge och motorfel när de gäller. Saknade värden och mål visas tydligt. Sammanfattningen följer även mallar, exempelmejl och importerade villkor.

Exempel: *Flytta mejl från kontot Exempelkonto till Exempelkonto · Webb om ämnet innehåller ”Wordfence” ELLER ämnet innehåller ”WordPress” ELLER avsändaradressen innehåller ”wordpress@”.*

Detta är en beskrivning av redigerarens fält, inte en provkörning. Den ändrar inte sparade regler, kör inga mejlsökningar och sparar eller flyttar ingenting. Regelprioritet och säkerhetskontroller gäller fortfarande. Förslagen **3–10** är inte genomförda. Inga nya behörigheter, tilläggsberoenden eller ändringar i backupfrekvensen.

Verifierat med **423 automatiska tester och 349 DOM-kontroller**, samt 24 webbläsarlayouter med svenska/engelska, ljus/mörk vy och 12/24 px text vid 600/784/1200 px fönsterbredd. Detta ersätter inte ett körtest i riktig Thunderbird.

## Nyheter i 1.0.18

- **Nya regler använder ”Minst ett ska stämma” som standard.** Det räcker med något av villkoren, inte alla. Detta gäller både redigeraren och nya regler från snabbflödet eller en inlärd flytt. Steg 2 förklarar nu standardvalet tydligt på svenska och engelska.
- Exempel: ämnet innehåller **Wordfence ELLER WordPress ELLER** avsändaren innehåller **wordpress@**. Även enbart avsändaren räcker då, oavsett ämne. Om inget villkor stämmer matchar inte regeln.
- **Redan sparade och importerade regler behåller sitt val.** För att ändra en befintlig regel: öppna den, välj **Minst ett ska stämma** i steg 2 och klicka **Spara automatisk flytt**. **Alla ska stämma** finns kvar för regler som uttryckligen behöver kräva flera saker samtidigt.
- Matchning ändrar inte paus, testläge, säkerhetsbroms eller väntan på läst/lämnat mejl. Övriga flyttkrav gäller fortfarande.

## Nyheter i 1.0.17

- **E-postkonto först, sedan målmapp.** Samma väljare används i huvudregeln, snabbregeln, fördelningar och filterimporten. Kontonamnet kompletteras med e-postadress när Thunderbird tillhandahåller den. Sök i hela mappsökvägen och läs den valda sökvägen under fältet. Sparade mapp-ID:n och mål i andra konton bevaras. Vid kontobyte måste du själv välja en ny mapp; ingen första mapp gissas fram.
- **Ny mapp i rätt konto.** Dialogen utgår från målkontot, även när källkontot är ett annat. Samma namn tillåts i olika konton eller föräldramappar. En verklig dubblett bland syskon stoppas även om åäö är skrivna med kombinerade Unicode-tecken. En mapp skapad i snabbflödet ändrar inte huvudregelns utkast.
- **Svenska tecken.** Normaliserad jämförelse av mappnamn/sökvägar i importer, hela avsändaradresser med internationella domäner, ämnesförslag och loggtext. Å, ä och ö fortsätter vara egna bokstäver – de blir inte a eller o. Filterfiler läses som UTF-8, med Windows-1252 som reserv för äldre Windows-filer. JSON och filterexport bevarar svenska namn och villkor. Tvetydiga mappträffar väljs inte automatiskt.
- **Tydligare regeltest.** **Kontrollera** visar *stämmer / stämmer inte* för varje villkor på det markerade mejlet, samt paus, testläge och regelns provkörning när de gäller. En förklaring vid villkoren visar skillnaden mellan **Alla ska stämma** och **Minst ett ska stämma**. Testet flyttar ingenting och skriver inte om regeln.
- **Luftigare smal layout.** Villkorsvärden får en egen rad i smala fönster eller vid stor text. Mappval, långa sökvägar, fördelningar och importgranskning får utrymme att radbrytas. Svenska/engelska, ljus/mörk vy, tangentbord och textstorlek 12–24 behålls.

**Exempel: varför ett WordPress-mejl inte matchar.** Om regeln kräver ämne *Wordfence*, ämne *WordPress* och avsändare *wordpress@*, med **Alla ska stämma**, måste samma mejl uppfylla alla tre. Ett WordPress-uppdateringsmejl utan ordet Wordfence matchar inte. Byt inte slentrianmässigt hela regeln till **Minst ett**: då kan även enbart avsändaren räcka. Separata regler kan användas om olika ämnen ska kombineras med samma avsändarkrav. I läget *Endast lästa* väntar en matchande regel dessutom tills mejlet är läst och inte längre visas.

Inga sparade regler skrivs om, inga nya behörigheter eller tilläggsberoenden införs, och backupfrekvensen är oförändrad. Installera den nya XPI:n ovanpå den befintliga – **avinstallera inte först**, eftersom det kan radera sparade regler och inställningar.

## Nyheter i 1.0.16

De valda förslagen **1, 6, 7, 9, 10, 11, 14, 22, 23, 24 och 25** är genomförda:

| Förslag | Förbättring |
| --- | --- |
| 1 | Regelsökningen söker i namn, villkor, konton, käll-/målmappar och alternativa mål. Flera sökord måste alla finnas, men kan matcha olika delar av regeln. Sökningen är bokstavlig, inte reguljära uttryck. |
| 6 | **Dölj introduktion / Visa introduktion** fäller ihop hälsning, illustration och kom-igång-steg. Paus, flyttläge och säkerhetsvarningar är fortfarande åtkomliga. Valet sparas över omstart. |
| 7 | **Avancerat → Utseende & grundläge → Layout:** Kompakt eller Luftig. Det ändrar avstånd och padding, aldrig textstorleken. |
| 9 | Prioritetsnumret visas i regellistan. Både menyns och editorns omordning visar de två regelnamnen och deras gamla/nya positioner och kräver godkännande. Första matchande regel vinner. |
| 10 | Mappdialogen håller tangentbordsfokus inne i dialogen. Escape, Avbryt, bakgrundsklick och lyckad mappskapning återlämnar fokus till öppningsknappen. Bakgrunden är inaktiv medan dialogen är öppen. |
| 11 | Misslyckade DOM-kontroller ger nu felkod. Ett regressionstest framkallar ett fel för att bevisa detta. Både det lokala släppskriptet och GitHub-arbetsflödet stoppar före publicering om testerna fallerar. |
| 14 | Automatiska tester jämför svenska och engelska nycklar, platshållare och använda text-/tillgänglighetsetiketter. Dynamiska villkorsfält och borttagningsknappar får översatta namn även efter språkbyte. |
| 22 | Gemensam textskala ersätter de mycket små etiketterna. Småtexter använder minst 12 CSS-pixlar och växer med vald grundstorlek. |
| 23 | **Textstorlek** erbjuder 12–24. Vid stor text växlar arbetsytan till en kolumn och villkorsfälten flödar om. Inga externa typsnitt laddas ned. |
| 24 | **Radavstånd i lästext:** Normalt eller Extra luftigt. Gäller förklaringar och detaljer, utan att ändra kontrollernas textstorlek. |
| 25 | Räknare, tider och prioritet använder tabellsiffror. Tekniska loggvärden och sökvägsfält använder monospace; långa tekniska texter kan radbrytas. |

Utseendevalen sparas lokalt. Snabba ändringar köas så att inställningarna inte skriver över varandra. Äldre installationer får Luftig layout, Normalt radavstånd och synlig introduktion; den tidigare valda textstorleken behålls. Inga nya behörigheter, ingen ändrad backupfrekvens och inga automatiska regeländringar.

## Nyheter i 1.0.15

- **Tydligare lista över skapade regler:** namn, målmapp, prioritet och på/av-status visas direkt. Långa villkor och inställningar tar inte längre plats i varje rad.
- **En meny per regel, under ⋯:** Redigera, Kör nu, Duplicera, Exportera, Flytta upp, Flytta ned och Ta bort. Under **Detaljer & inställningar** finns käll-/målmappar, villkor, alternativa mål samt valen för olästa mejl och nytt fönster.
- **Kompakta konfliktvarningar:** en synlig rad visar antal möjliga överlappningar. Fäll ut den för att se vilka regler som berörs och vilken som har företräde. Säkerhetsbromsen är oförändrad.
- **Säkra menyval:** borttagning namnger regeln och kräver godkännande; export använder den sparade regeln, inte ett annat utkast. Duplicering skapar bara ett utkast. Omordning fungerar även i en filtrerad lista. Osparade ändringar skyddas.
- Menyn kan stängas med Escape eller klick utanför. Den ligger i sidans flöde, fungerar i smala fönster och har svenska och engelska etiketter. Körknappen uppdateras vid paus och motorfel även när inga regler ändrats.

## Nyheter i 1.0.14

- **Copyright:** © SortBro visas i appens sidfot och dokumentationen. Licensvillkoren är oförändrade.

## Nyheter i 1.0.13

- **Loggmappen heter nu `logs`**, med små bokstäver. Den tekniska loggen, den samlade felloggen och manuella loggexporter skrivs till `Hämtade filer/Lasfilter/logs/`.
- Äldre filer i `Lasfilter/Loggar/` ligger kvar; de flyttas eller raderas inte automatiskt. All ny loggskrivning använder `logs/`.

## Nyheter i 1.0.12

- **Samlad fellogg:** `logs/sortbro-fellogg.txt` ger en gemensam startpunkt för felsökning, med senaste felet först och aktuella versionsuppgifter.
- **Separat felhistorik:** upp till 5 000 fel från de senaste 7 dagarna behålls över omstarter, utan att normal aktivitet tränger undan dem.
- **Spara manuellt under Aktivitet**, eller låt den befintliga inställningen för automatisk filloggning skriva båda loggfilerna.
- Fel vid säkerhetskopiering, årsmapp, mappsökning och enskild misslyckad flytt klassas nu som fel i stället för enbart detaljlogg. Oväntade skriptfel rapporteras med fasta koder utan rå feltext.

## Nyheter i 1.0.11

- **Uppdateringsskriptet svarar på om Thunderbird sköter det själv.** En ny rad, *Automatik:*, läser profilens inställningar och skriver ut svaret i klartext — *ja, Thunderbird letar själv med 24 timmars mellanrum*, eller *nej, automatiken är avstängd i Thunderbird* med en rad om var den slås på. Bara läsning; skriptet skriver fortfarande aldrig i Thunderbird.
- **Rätt rubrik.** Skriptets egen beskrivning sa att det *frågar innan det gör något* — det har det inte gjort sedan 1.0.5, och `/kolla` är sedan dess ett läge i samma fil, inte ett eget skript.
- **Kontrolläget pekar vidare.** `/kolla` säger nu uttryckligen att samma fil laddar ner och byter ut åt dig när växeln inte är satt.

## Nyheter i 1.0.10

- **Säkerhetskopian skrivs en gång i veckan – inte vid varje regeländring.** Förut skrevs `sortbro-regler-backup.json` om varje gång du sparade en regel. Det blev ett extra skrivsteg i varje sparning utan att skydda något mer. Nu skrivs båda filerna när veckan byts, eller direkt med knappen *Backa upp reglerna nu*.
- **Veckokopian skrivs även om Thunderbird aldrig startas om.** Pulsen frågar en gång i minuten om veckan bytts, så en session som står öppen i veckor inte längre kan missa sin kopia. Ett misslyckat försök görs om, högst en gång i timmen.
- **Ett test vaktar att allt hamnar i appmappens undermappar.** Varje filskrivning måste gå genom `Lasfilter/logs/`, `Lasfilter/Regelbackuper/`, `Lasfilter/Regler/` eller `Lasfilter/Filterfiler/` – ingenting får hamna löst i Hämtade filer.

## Nyheter i 1.0.9

- **Cachen kan rensas – automatiskt en gång per dygn.** Den smarta mappcachen sparar varje mapps meddelandetal så att ett svep kan hoppa över mappar som inte ändrats. Den tömdes när SortBro fick en signal om en ändring, men en ändring från en annan dator eller från serverns egna filter skickar ingen sådan signal. Nu töms den också en gång i dygnet, med din lokala klocka som dagräknare, och dagen sparas så att en omstart inte rensar i onödan.
- **Knappen "Rensa cachen nu"** under Inställningar → Cache, med en rad som säger när det senast hände. Den fungerar även om du stängt av den automatiska rensningen.
- **Ingenting annat rörs.** Kön, journalen, minnet av hanterade mejl, provkörningens räknare och bromsens historik är inte cache. Ett test vaktar det.

## Nyheter i 1.0.8

- **Tredje svaret på säkerhetsbromsen: Ta bort regeln.** Förut fanns *Flytta ändå* och *Stäng av regeln* – ville man bli av med regeln fick man stänga av den och sedan leta upp den i listan. Nu finns knappen där varningen redan står. Den frågar en gång till, med regelns namn i frågan och en påminnelse om att en kopia sparas under *Regelkopior & säkerhet*, och säger du nej händer ingenting alls. Reglerna säkras före borttagningen, så den går att hämta tillbaka.

## Nyheter i 1.0.7

- **En zip i stället för fyra lösa filer.** Release-sidan har nu tre bilagor: XPI:n, `updates.json` och `SortBro-<version>.zip` med allt övrigt — kontrollsumman, Windows-skriptet och handboken. De två första måste ligga löst eftersom Thunderbird hämtar dem över HTTP och adressen till `updates.json` redan sitter inbakad i installerade kopior; resten hade bara varit lösplock.
- **Gamla bilagor städas automatiskt.** Låg det kvar en kontrollsumma eller ett skript från en tidigare release tar arbetsflödet bort den, så varje release ser likadan ut.

## Nyheter i 1.0.6

Ett städpass som hittade en bugg.

- **Säsongsikonen i verktygsfältet fungerar nu.** Koden byggde sökvägen `season-spring-16.png`, men filerna hette `season-var-16.png`, `season-sommar-…`, `season-host-…` och `season-vinter-…`. `setIcon` letade alltså efter sexton filer som inte fanns, felet slukades av en tom `catch`, och ikonen stod stilla hela året. Filerna har fått de engelska namnen som `SEASONS` använder, och ett test ser till att varje årstid och storlek finns på riktigt.
- **Bara det aktiva finns kvar.** Tjugo säsongsikoner blev sexton (128-pixlarna anropades aldrig), dubbletten `Lasfilter-Thunderbird.xpi` är borta, liksom de döda testskripten `ui_smoke.py`, `build_native_fixture.py`, `native-driver.js` och `native-ui.js` samt den fristående `stod.html` — stödvyn finns i gränssnittet. Källkodsarkivet för releasen innehåller nu bara det som används.

## Nyheter i 1.0.5

- **Uppdateringen kan göras med ett dubbelklick.** `Uppdatera-SortBro.bat` ersätter det gamla skript som bara kontrollerade: den jämför versioner, laddar ner, kontrollsummar, sparar undan den gamla filen, lägger in den nya, startar Thunderbird och läser tillbaka vilken version som blev aktiv. `/kolla` kontrollerar bara, `/tyst` går att schemalägga.
- **Hjälpen svarar på uppdateringsfrågan.** Under *Hjälp* står det nu varför en ny version kan dröja upp till ett dygn och varför ett tillägg inte kan installera sig självt — samma förklaring som står här ovan, fast där frågan uppstår.

## Nyheter i 1.0.4

Ett kvalitetspass utan nya funktioner – samma gränssnitt, samma knappar, men mindre arbete bakom varje bild.

- **Listorna ritas bara om när deras innehåll ändrats.** Under ett svep skickar bakgrunden status högst var hundrade millisekund, och förr byggdes hela gränssnittet om varje gång: upp till 5 000 loggrader och 200 regelrader slängdes och återskapades för att en siffra i sidhuvudet ändrats. Nu jämförs en signatur per lista, och bara den lista som faktiskt ändrats ritas om. Loggen lägger dessutom till nya rader i stället för att bygga om tabellen, så raderna behåller sin plats och scrollen hoppar inte.
- **Högst en statusförfrågan i taget.** Kom det tio ändringar i sekunden skickades tio förfrågningar iväg, och svaren kunde komma ikapp varandra så att en äldre status ritades över en nyare. Nu ligger en i luften och högst en på kö.
- **Loggraden för omstarten finns kvar.** Den tysta omstarten loggade "byter till version …" och startade om direkt – men loggen skrivs med en halv sekunds fördröjning, så just den raden försvann. Nu spolas loggen och arbetskön ut innan tillägget laddas om.
- **Snabbmenyn följer språkvalet.** Högerklicksmenyn *Skapa filter från detta mejl* var den enda texten i tillägget som alltid stod på svenska. Nu byts titeln när språket byts, i båda riktningarna.

Testerna är nu 353 stycken plus 188 DOM-kontroller, och de nya vaktar just det här: att en oförändrad lista inte ritas om, att de gamla loggraderna behålls när nya kommer, att loggen är skriven före omstarten och att menyn har en titel på båda språken.

## Nyheter i 1.0.3

- **Tyst omstart när en ny version har hämtats.** SortBro lyssnar på att en uppdatering finns, väntar tills ingen flytt eller inget svep pågår och laddar då om sig själv. Inget fönster, ingen fråga, ingen omstart av Thunderbird. Har något hängt i trettio minuter byts versionen ändå — kön ligger i lagringsutrymmet och plockas upp igen.
- **Kontrollen sker en gång per dygn.** Tillägget försöker själv strax efter midnatt och använder Thunderbirds kontroll när anropet finns. I dag är anropet inte implementerat; då gäller `extensions.update.interval` (86400 sekunder). Schemaläggningshjälpen kan köra en tyst kontroll exakt 00:00.

## Nyheter i 1.0.2

- **Sidfoten visar alltid rätt version.** Den skrevs bara om när språket byttes, så en svensk installation visade kvar versionen som stod i `ui.html`. Nu skrivs den om direkt vid start, och reservtexten i `ui.html` höjs automatiskt vid varje släpp.
- **Öppna fönster upptäcker uppdateringen.** En flik som var öppen när tillägget uppdaterades kör kvar sin gamla kod och visar därför den gamla versionen. Den laddas nu om automatiskt första gången den hör av sig till bakgrunden — utan behörigheten `tabs`, som aldrig läggs till.

## Nyheter i 1.0.1

- **Automatisk uppdatering som faktiskt slår igenom.** Uppdateringsadressen följer senaste release, varje släpp höjer patchversionen, och sidfoten läser versionen ur manifestet. Förr kunde filerna på GitHub bytas ut utan att Thunderbird såg någon ny version — nu räcker det att en ny version publiceras.
- **`tools/ship.sh`** gör hela kedjan: höjer versionen, bygger, testar och publicerar.
- **Fyra nya testvakter** mot tysta uppdateringsfel: adressen får inte peka på `main` eller en rå fil, den måste följa senaste release, arbetsflödet måste uppdatera bryggreleasen `v1.0.0`, och versionen måste stå lika i manifest, `updates.json` och gränssnitt.

## Nyheter i 1.0.0 (SortBro)

- **Motor och kö:** max 100 väntande jobb i kön, och flyttar sker parallellt medan kön byggs (svepet väntar aldrig på en full kö). När kön når 100 töms den innan fler läggs till.
- **Smart mapp-cache:** tomma mappar och mappar som är oförändrade sedan förra svepet utan träffar hoppas över på under 1 ms i stället för att skannas om. Cachen invalideras vid nya mejl, ändrad lässtatus, genomförd flytt och regeländring, så inget kan missas. Den är dessutom knuten till regelversionen: sparar du en regel läses alla mappar om, så ett ändrat villkor även fångar gamla mejl.
- **Säker IMAP-flytt:** progressiv verifiering via flytthändelsen och kontroll i mål- och källmapp. Gamla osäkra försök rensas vid omstart och ger inga falska `uncertain_move`-stopp.
- **Inget popup-kaos vid mass-svep:** under ett pågående svep, eller när kön redan är lång, öppnas aldrig nya fönster – mejlen flyttas och behålls bara som olästa.
- **Regler och utbyte:** upp till 200 regler med direktkontroller per regelrad, snabbskapande, sex 1-klicksmallar (inkl. 🗄️ Arkivera äldre mejl), egen mappskapning, högerklicksmeny samt JSON-export/import (ersätt eller lägg till) med automatisk mappmatchning.
- **Fler villkor:** Till, Kopia (Cc), Storlek (kB) och Datum (dagar eller årtal) utöver avsändare, domän och ämne.
- **Valfria årsmappar:** årsarkivering är inget förval utan en kryssruta per regel (avstängd som standard). Kryssar du i den hamnar tidigare års mejl i `Arkiv/2025` – annars flyttas mejlen till den målmapp du valt.
- **Olästa mejl flyttas när rutan är kryssad:** *Flytta även olästa mejl direkt* gör att matchande olästa mejl flyttas med en gång i alla mappar, i stället för att vänta tills de är lästa. Är *Öppna flyttade olästa mejl i nytt fönster* också kryssad öppnas mejlet **efter** flytten och alltid i målmappen – aldrig som en tom ruta.
- **Kör alla regler nu:** en knapp sveper igenom alla aktiva regler direkt och rapporterar granskade mejl, cachade mappar, matchningar och köade flyttar.
- **Thunderbirds egna filter:** importera din `msgFilterRules.dat` och få dina befintliga filter som färdiga SortBro-regler – eller exportera dina SortBro-regler som en filterfil Thunderbird förstår. Det som inte kan översättas står rakt ut per regel, och ingen fil skrivs utan känd kontoadress.
- **Snabbregeln (⚡ Skapa regel på tio sekunder):** klickbara förslag från Inkorgen (avsändare och ämnesord med antal), *Hämta från markerat mejl* för att fylla i avsändaren direkt från det mejl du har markerat, live-räkning av hur många mejl regeln träffar, en mening i klarspråk om vad regeln gör och två knappar – *Skapa regel* eller *Lägg till och flytta nu*. Villkoret räknas ut automatiskt: full domän/adress blir exakt träff, ett löst ord blir *innehåller*.
- **Varför flyttas inte mejlen?:** läsbar diagnos per regel som förklarar om mejlen väntar på att bli lästa, redan ligger i målmappen, redan är hanterade eller inte matchar villkoren – med exempelrader och påminnelse om Testläge/paus.
- **Automatiskt varje timme:** standardintervallet är 60 minuter och körs vid sidan av den händelsestyrda bevakningen av inkommande mejl. Statusraden visar nästa automatiska körning.
- **Säkerhetsbromsen:** en regel som plötsligt vill flytta tio gånger fler mejl än vanligt – och minst 50 – stoppas innan något flyttas. Raden högst upp erbjuder *Flytta ändå* eller *Stäng av regeln*, och ingenting rör sig förrän du har svarat.
- **Konfliktvarning:** två aktiva regler som kan träffa samma mejl och skicka det till olika mappar får en varning i regellistan, med förklaring om vilken som ligger först och vinner. Analysen är försiktig och varnar bara när den kan visa att båda verkligen kan matcha.
- **"Varför ligger det här mejlet här?":** markera ett mejl och få veta vilken regel som gäller, vart det skulle flyttas och vad som i så fall stoppar – med en tidslinje där varje villkor visar mejlets faktiska värde och en tydlig slutsats. De närmaste reglerna visas när ingen matchar.
- **Provkörning per regel:** kryssa *Provkör i 7 dagar* och regeln räknar vad den skulle ha flyttat utan att röra något. Efter veckan väljer du aktivera, förlänga eller stänga av – och räkningen är exakt, aldrig samma mejl två gånger.
- **Lär av din flytt:** flyttar du själv tre mejl från samma domän till samma mapp föreslår SortBro en regel. Bara domän, mapp och antal sparas, och inget skapas utan ett klick.
- **Fönstervalet vid regelskapning:** *Öppna olästa mejl i ett nytt fönster efter flytten* är regelns eget val, gråtonat när regeln inte flyttar olästa mejl.
- **Öppna `ui.html`-flikar laddas om** automatiskt när tillägget installeras eller startas om.

## Nyheter i 1.3

- **Målmapp i vilket konto som helst:** du kan nu välja en målmapp i ett annat konto än källmappen, till exempel flytta från IMAP-inkorgen till ett lokalt arkivkonto. Tillägget kontrollerar fortfarande att källmappen tillåter borttagning och att målmappen tillåter mottagning innan något köas, och loopkontrollen gäller som tidigare. Skanningen av befintliga mejl rör fortfarande bara det konto regeln läser från.
- **Timvis automatisk flytt:** alternativet *Kör alla regler automatiskt* sveper igenom aktiva regler en gång i timmen (valfritt intervall i steg om 15 minuter, standard 60). Standard är på, och bevakningen av inkommande mejl fortsätter samtidigt. I testläge räknas träffarna som prov och inget flyttas.
- **Direktläge, även för olästa:** i inställningarna kan du byta flyttsätt från *När mejlet är läst och stängt* till *Direkt, även olästa*. I direktläge flyttas nya matchande mejl så fort de anländer, utan att vänta på att du läser dem.
- **Tydlig indikator:** när ett oläst mejl flyttas i direktläge öppnas det automatiskt i ett eget fönster, så att du ser vad som flyttades och kan läsa det där. Stäng fönstret när du är klar; mejlet ligger redan i målmappen. Indikatorn kan stängas av, men direktläget rekommenderas inte utan den.
- **Snabbtangent för svep:** *Ctrl+Shift+L* kör ett svep direkt. Ändra tangenten under Verktyg → Tillägg → Hantera tilläggssnabbkommandon i Thunderbird.

## Nyheter i 1.1 och 1.2

- **Finfördelning i en regel:** under målmappen kan du lägga till fördelningar, exempelvis *Ämne innehåller Faktura → Ekonomi/Fakturor* och *Ämne innehåller Order → Order*. Första träffen styr; övriga mejl går till regelns vanliga målmapp. Fördelningar räknas in i loop- och mappkontrollerna.
- **Sortera befintliga lästa:** knappen skannar regelns kontos faktiska mappar, inklusive undermappar men utom regelns målmappar (grundmål och fördelningar), efter lästa mejl som matchar regelns villkor oavsett var de ligger nu. Träffar köas med sin aktuella mapp som källa och flyttas till regelns mål genom samma skyddsvägar. I testläge räknas träffar som prov. Olästa mejl hoppas över i läsläget. Högst 500 meddelanden per skanning.
