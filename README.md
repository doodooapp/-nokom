# Pengekontroll

Ein personleg økonomiapp som viser **kvar pengane går**, kor mykje du har **disponibelt fram til neste løn**, og kva **faste trekk** du har (abonnement, husleige, Klarna, Resurs, Walley …).

Appen er laga for CSV-filer frå **SpareBank 1 (SMN)**, men kan òg lese andre bankfiler.

## Personvern

- Alle data blir lagra **berre i nettlesaren på eininga di**. Appen sender ingenting nokon stad og har ingen server.
- Dette repoet er **offentleg** og inneheld berre programkoden. Legg **aldri** bankfiler (`.csv`) eller backupfiler her. `.gitignore` stoppar dei vanlegaste filnamna.
- Slettar du nettlesardata, forsvinn dataa i appen. Ta backup under **Meir → Data og backup**.

## Funksjonar

| Side | Innhald |
|---|---|
| **Oversikt** | Disponibelt til lønning (+ per dag). Når lønningsdag er sett, følgjer oversikta **perioden frå løn til løn** (elles kalendermånader): inn/brukt/spart, budsjettstatus, kvar pengane gjekk samanlikna med snittet, utvikling siste 6 periodar og stader du brukar mest. |
| **Liste** | Alle transaksjonar med søk og filter på periode og kategori. Trykk for å endre kategori. Appen kan hugse valet som ein regel. **+** for kontantkjøp og liknande. |
| **Plan → Budsjett** | Tak per kategori per periode, med forslag frå det du faktisk brukar, framdriftslinjer og åtvaring nær/over taket. |
| **Plan → Sparing** | Sparemål (t.d. buffer) med framdrift og frist. Overføringar til kontoen du merkjer som sparekonto blir fordelte på måla automatisk. Appen reknar ut kor mykje du må setje av per lønning. |
| **Plan → Gjeld** | Klarna, Resurs, Walley og anna kreditt: estimert saldo, når du er ferdig (med rente), snøballmetoden og «kva om du betaler X kr meir». Betalingane blir rekna med i det disponible. |
| **Plan → Faste** | Faste utgifter, automatiske forslag, og gjennomgang av abonnement med pris per år («behald / sei opp / sagt opp» og åtvaring om trekk etter oppseiing). |
| **Utvikling** | Stolpediagram og tabell per kategori for dei siste 6 periodane. |
| **Importer** | CSV-import med førehandsvising, dublettkontroll, kolonneval for ukjende format og erstatting av manuelle føringar. |
| **Meir** | Lønningsdag, forventa løn, sparing per lønning, kontoar, kategoriar, reglar og backup. |

### Slik blir «Disponibelt til lønning» rekna ut

```
Inntekt i perioden (eller forventa løn viss løna ikkje er importert enno)
− brukt hittil i perioden
− overført til sparing
− faste utgifter og gjeldsbetalingar som ikkje er trekte enno i perioden
− det som står att av «sparing per lønning»
= disponibelt  →  delt på dagar til neste løn = per dag
```

Fell lønningsdagen på helg eller ein raud dag (til dømes 1. juledag), blir han flytta til bankdagen før. Det kan endrast til bankdagen etter. Kjem løna inntil 10 dagar for tidleg (t.d. før jul), startar den nye perioden den dagen.

## Hente fil frå SpareBank 1 SMN

1. Logg inn i nettbanken på sparebank1.no (enklast på PC).
2. Opne brukskontoen og gå til transaksjonane.
3. Vel periode, til dømes dei siste tre månadene, og trykk **Eksporter**. Vel CSV.
4. Opne **Importer** i appen og vel fila.

Formatet appen kjenner att: `Dato;Beskrivelse;Rentedato;Inn;Ut;Til konto;Fra konto`. Det eldre formatet `Dato;Forklaring;Rentedato;Ut fra konto;Inn på konto` blir òg kjent att. Ser fila annleis ut, kan du velje kolonnane sjølv.

## Få appen på mobilen

Appen er ei vanleg nettside (PWA) som kan installerast på heimeskjermen og fungerer utan nett.

1. På GitHub: **Settings → Pages → Build and deployment**.
2. Vel **Deploy from a branch**, vel greina med koden og mappa **/ (root)**, og trykk **Save**.
3. Etter eit par minutt ligg appen på `https://doodooapp.github.io/-nokom/`.
4. På iPhone: opne adressa i Safari → Del-knappen → **Legg til på Heim-skjerm**. På Android: Chrome-menyen → **Installer app**.

Dataa ligg på kvar eining for seg. Brukar du appen både på PC og mobil, kan du flytte data med backupfila.

## Utvikling

Ingen avhengigheiter. Krev berre Node 20+ (og Playwright for nettlesartesten).

```bash
npm start           # lokal tenar på http://localhost:8080
npm test            # einingstestar av kjernelogikken (node --test)
npm run test:e2e    # ende-til-ende-test i Chromium
npm run check       # syntakssjekk + kontroll av cache-lista i service workeren
npm run fixtures    # lag testfilene i tests/fixtures på nytt (oppdikta data)
```

Struktur:

- `js/core/`: rein logikk utan DOM (CSV, beløp, datoar, kategorisering, statistikk, periodar, budsjett, sparemål, gjeld, abonnement, utvikling, lagring). Testane brukar dei same filene som appen.
- `js/ui/`: sidene i appen.
- `sw.js`: offline-støtte. **Auk `VERSION` i `sw.js` og `APP_VERSION` i `js/main.js` ved kvar endring**, elles får ikkje installerte appar den nye versjonen.
