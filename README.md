# Web Route PLAYER & EDITOR

Web Route PLAYER & EDITOR este o aplicație web pentru transformarea unui traseu GPX/KML într-o prezentare interactivă pe hartă. Poți încărca o rută, o poți împărți pe zile, poți adăuga puncte de interes cu fotografii și clipuri video, apoi poți reda traseul ca o animație care se oprește automat în locurile importante.

Aplicația rulează local în browser. Pentru hărți și bibliotecile externe folosește CDN-uri, deci este necesară conexiune la internet pentru afișarea completă a hărții și a iconițelor.

## Funcții principale

- Încarcă fișiere GPX sau KML și extrage traseul principal.
- Importă și exportă proiecte în format JSON.
- Afișează ruta pe hartă cu segmente colorate pentru fiecare zi.
- Permite definirea zilelor direct prin click pe traseu.
- Permite adăugarea punctelor de interes direct pe traseu.
- Păstrează punctele noi ca temporare până la apăsarea butonului **Salvează**.
- Afișează liste separate pentru **Zile** și **Puncte de interes** în panoul din dreapta.
- Permite comutarea panoului din dreapta între modurile **Player** și **Editor**.
- Calculează distanța și timpul estimat pentru ruta completă sau pentru ziua selectată.
- Redă animația traseului cu viteza configurabilă.
- Oprește automat animația la punctele de interes și afișează descrierea plus media atașată.
- Deschide prezentarea unui punct salvat prin click direct pe markerul lui de pe hartă.
- Include control din tastatură pentru play/pause cu tasta `Space`.
- Include control din tastatură pentru graficul de altitudine cu tasta `G`.
- Include control din tastatură pentru încadrarea întregii rute cu tasta `R`.
- Include buton fullscreen pentru hartă.
- Include grafic de altitudine dacă ruta importată conține date de altitudine.

## Pornire

Pe Windows 11, cea mai simplă pornire este prin dublu-click pe:

```text
start.bat
```

Acest fișier pornește automat serverul local și deschide aplicația în browser la adresa:

```text
http://127.0.0.1:4173/
```

Alternativ, aplicația poate fi pornită din terminal prin serverul local inclus:

```powershell
npm start
```

După pornire, deschide adresa afișată în terminal, de obicei:

```text
http://127.0.0.1:4173/
```

Deschiderea directă a fișierului `index.html` poate funcționa parțial, dar serverul local este recomandat pentru încărcarea corectă a resurselor și pentru comportamentul stabil al hărții.

## Flux de utilizare

1. Apasă **Încarcă GPX/KML** pentru a importa un traseu nou.
2. Sau apasă **Încarcă Ruta** pentru a restaura un proiect JSON salvat anterior.
3. Completează titlul proiectului în panoul din stânga.
4. Ajustează viteza medie pentru calculul timpului estimat.
5. Folosește harta pentru a adăuga zile și puncte de interes.
6. Folosește comenzile din cardul **Animație** pentru redare.
7. Apasă **Descarcă Ruta (.json)** pentru a salva proiectul curent.

## Segmentarea pe zile

Pentru a împărți traseul în zile:

1. Dă click pe traseu.
2. Alege **Termină ziua aici**.
3. Completează numele zilei și culoarea.
4. Apasă **Salvează**.

Cardurile din lista **Zile** sunt doar pentru afișare și deschiderea editorului. Ele nu modifică direct traseul. Editorul permite schimbarea numelui și a culorii sau ștergerea zilei. La ștergere apare o confirmare pentru a evita eliminarea accidentală.

Aplicația are o paletă de 10 culori pentru zile. Dacă traseul are mai mult de 10 zile, culorile se refolosesc în aceeași ordine.

Aplicația pornește implicit în modul **Player**. În acest mod, click pe un card de zi pornește redarea acelei zile. În modul **Editor**, același card deschide editorul zilei.

## Puncte de interes

Pentru a adăuga un punct de interes:

1. Dă click pe traseu.
2. Alege **Adaugă punct**.
3. Completează titlul, descrierea și media dorită.
4. Apasă **Salvează**.

Dacă apeși **Cancel** sau închizi popupul din `x`, punctul nou este eliminat și nu rămâne nici pe hartă, nici în listă. Punctele deja salvate pot fi editate ulterior din lista **Puncte de interes**.

Click pe markerul unui punct salvat deschide popupul de prezentare, util pentru afișarea rapidă a unui loc fără să aștepți redarea automată a rutei.

În modul **Player**, click pe un card din lista **Puncte de interes** deschide popupul de prezentare al punctului. În modul **Editor**, același card deschide editorul punctului.

Un punct de interes poate conține:

- titlu;
- descriere;
- una sau mai multe fotografii prin URL;
- una sau mai multe fotografii încărcate din calculator, incluse direct în JSON ca `data:`/Base64;
- unul sau mai multe linkuri YouTube.

Fotografiile sunt afișate într-o zonă 16:9. Imaginile cu alt raport sunt afișate cu benzi de completare, fără deformare.

## Redarea traseului

Cardul **Animație** conține:

- buton pentru ziua precedentă;
- buton pentru play;
- buton pentru pauză;
- buton pentru stop;
- buton pentru restartul rutei de la început;
- buton pentru ziua următoare;
- selector pentru viteza animației;
- bară simplă de progres pentru poziția curentă pe rută;
- buton pentru graficul de altitudine, când sunt disponibile date.

În timpul redării, aplicația evidențiază ziua și punctul de interes curent. Când markerul ajunge la un punct de interes, animația se oprește, harta face zoom-in, iar popupul afișează doar povestea punctului: titlu, descriere și media. Butonul **Continuă Ruta** închide popupul, face zoom-out la traseul activ și reia redarea.

În popupul de prezentare, fotografiile sunt afișate înaintea clipurilor video. După ce fotografiile au fost parcurse, clipurile video pornesc automat când devin slide-ul activ, dacă browserul și platforma video permit redarea integrată.

Poți apăsa `Space` pentru play/pause, `G` pentru deschiderea sau închiderea graficului de altitudine și `R` pentru zoom to fit pe toată ruta, cu excepția momentelor în care cursorul este într-un câmp de text.

## Redarea unei singure zile

Bara de progres din cardul **Animație** afișează poziția curentă pe traseu. Pentru redarea unei singure zile, comută panoul din dreapta în modul **Player** și apasă cardul zilei dorite:

- animația pornește de la începutul zilei;
- statisticile afișează distanța și timpul estimat doar pentru ziua respectivă;
- graficul de altitudine, dacă este activ, afișează doar segmentul acelei zile;
- harta se încadrează pe segmentul selectat.

În modul **Player**, butoanele **Încarcă GPX/KML** și **Descarcă Ruta (.json)** sunt dezactivate pentru a evita modificările accidentale în timpul prezentării. Activează modul **Editor** pentru import, export și editare.

La revenirea la redarea normală, aplicația afișează din nou statistica pentru ruta completă.

## Graficul de altitudine

Butonul **Grafic altitudine** devine activ doar dacă ruta conține date de altitudine. Fișierele GPX includ de obicei aceste informații, dar nu toate rutele le au.

Când graficul este pornit:

- harta se micșorează pentru a face loc graficului sub ea;
- graficul ocupă zona de jos a ferestrei hărții;
- axa X afișează distanța în kilometri;
- sunt afișate 12 marcaje egal distribuite de la `0 km` până la lungimea maximă a rutei sau a zilei selectate;
- punctul curent de pe grafic se mișcă în sincron cu markerul de pe hartă.

Când graficul este închis, harta ocupă din nou tot spațiul disponibil.

## Import și export JSON

Exportul JSON salvează:

- metadatele proiectului;
- traseul brut convertit în GeoJSON;
- zilele definite;
- punctele de interes salvate;
- media atașată punctelor de interes;
- viteza medie.

Fotografiile încărcate din calculator sunt salvate direct în JSON ca șiruri `data:image/...;base64,...`. Acest lucru face proiectul mai portabil, dar mărește dimensiunea fișierului exportat cu aproximativ 33% față de dimensiunea originală a imaginilor.

Punctele de interes temporare, nesalvate, nu sunt incluse în export.

Structura principală a proiectului:

```json
{
  "version": "1.0",
  "metadata": {
    "title": "Numele Traseului",
    "totalDistanceKm": 12.5,
    "averageSpeedKmh": 70
  },
  "rawGeoJSON": {},
  "days": [],
  "waypoints": []
}
```

## Structura fișierelor

- `index.html` definește structura interfeței și încarcă bibliotecile externe.
- `styles.css` conține layoutul, panourile, popupurile, harta, slideshow-ul și stările vizuale.
- `app.js` conține logica principală pentru hartă, import, export, zile, waypointuri, statistici și graficul de altitudine.
- `animation.js` conține motorul de animație bazat pe `requestAnimationFrame`.
- `server.ps1` pornește serverul local folosit de `npm start`.
- `start.bat` pornește serverul local și deschide automat aplicația în browser pe Windows 11.
- `package.json` definește comanda de pornire.
- `app.ico` este iconița aplicației folosită ca favicon și poate fi folosită și pentru scurtături Windows.
- `logo.svg` este logo-ul vectorial al aplicației.
- `readme.md` este această documentație și este afișat în aplicație din footer.

## Biblioteci folosite

- Leaflet pentru hartă, straturi, linii, markere și popupuri.
- MapLibre GL și `maplibre-gl-leaflet` pentru randarea stilului vectorial OpenFreeMap.
- `@tmcw/togeojson` pentru conversia fișierelor GPX/KML în GeoJSON.
- FontAwesome pentru iconițele din interfață.

## Note utile

- Pentru rezultate bune, folosește rute GPX cu densitate suficientă de puncte.
- Datele de altitudine depind de fișierul importat; aplicația nu le generează automat.
- Linkurile către fotografii trebuie să fie accesibile public din browser. Pentru fotografii care nu au link direct, folosește opțiunea de încărcare din calculator.
- Redarea clipurilor YouTube poate depinde de restricțiile impuse de YouTube pentru încorporare.
- Dacă harta pare necentrată după schimbarea dimensiunii ferestrei sau după activarea graficului, aplicația încearcă să refacă automat încadrarea pe ruta activă.

**@ concept și realizare vlad39**
