# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Projekt

**Saarlouis 1870**: klickbares 3D-Modell der Festungsstadt Saarlouis mit Roden, Fraulautern, Lisdorf und dem Horizont bis 14 km, Zeitraum 1870-1887. Statische Seite mit three.js, ohne Build, Paketmanager und Linter. Oberfläche, Bezeichner, Kommentare und Datenfelder sind deutsch.

## Befehle

```sh
python -m http.server 8000      # Seite unter http://localhost:8000 (file:// geht nicht: Module und fetch)
node tools/check.mjs            # einziger Test: Geometrie, Quellen, Passpunkte, Kollisionen, Naht; nach jeder Änderung an data/*.json
python -I tools/overlay.py data/karte-1882.jpg AUSGABE.jpg [x0 y0 x1 y1] [gitter]   # Objekte über die Karte zeichnen (braucht Pillow)
```

- `overlay.py` nimmt für den Plan von 1767 nur den Originalscan (nicht im Repo, Link in `index.html`). `data/plan-1767.jpg` ist auf `meta.tisch` zugeschnitten und ergäbe falsche Koordinaten.
- `check.mjs` prüft Daten und die Positionen aus `leben.js`. Änderungen an `app.js` im Browser ansehen, auch mit den Ebenen „Alte Karten“ und „Beleggrad“ aus der Leiste.

## Architektur

Ablauf in `app.js`: Daten laden, je Objekt Dreiecke erzeugen, daraus Netze bauen, dann Bedienung und Zeichenschleife.

**Ladeschirm.** `geschafft()` zählt jede geladene Datei, `abschnitt(text)` jeden Bauabschnitt und lässt den Browser zwischendurch zeichnen. Kommt eine Datei oder ein Abschnitt dazu, `LADESCHRITTE` anpassen. Fehler beim Start gehen an `ladefehler()` in `index.html`, die erste Meldung bleibt stehen. Der Grundriss im SVG ist aus `stadt.json` abgeleitet (Pixel durch 10).

**Leiste.** `#leiste` in `index.html` trägt die Ansichten als Knöpfe und die Ebenen als Checkboxen (`mit-leben`, `mit-plan`, `mit-beleg`, `mit-heute`), die unsichtbar über ihrem Symbol liegen. Ihre Höhe steht in `--leiste`, Schilder darunter blendet die Zeichenschleife aus (`leistenhoehe`). Die Farblegende `#belege` klappt unter ihrem Knopf auf. Volles Rot trägt nur die Auswahl, eingeschaltete Ebenen haben eine rote Kante. Das Farbquadrat in der Tafel (`#beleg`) kommt wie die Ebene aus `BELEGE`.

**Koordinaten.** Alle Daten außer `hoehen.json` stehen in Pixeln des Originalscans von 1767 (x rechts, y unten), auch das Umland, dort auch negativ. `welt()` rechnet mit `meta.m_pro_px` in Meter `[x, z]` um. Höhe 0 ist der ebene Talboden, die Grabensohle liegt bei `SOHLE`. Im Umland hebt `gelaende(p)` auf die Hügel aus `hoehen.json` (Raster 100 m, ±14 km um die Tischmitte, 0 = 182 m NN, Talboden bis 190,5 m eben).

**Daten.**
- `stadt.json`: Festungsstadt innerhalb von `meta.tisch`. `umland.json`: alles außerhalb, dazu `flur`, `pfade`, `baeume` und `orte` (schwebende Ortsnamen als `[Name, x, y, Rang]`). `meta.rahmen` ist der Ausschnitt von `karte-1882.jpg` mit feinem Boden, `meta.blick` der größere Bereich, in dem sich die Kamera zentrieren lässt und Objekte stehen dürfen. An der Tischkante muss das Wasser beider Dateien zusammenpassen (Naht-Prüfung).
- `gegenwart.json`: Hologramme, gleicher Aufbau wie `umland.json`. Die Einträge tragen zusätzlich `jahr` (daran erkennt `app.js` sie) und `ansicht` (Blickziel, Standort und Höhe der Kamera).
- `leben.json`: Fahrrouten, Markt, Posten, Herde und Äcker der belebten Szenerie. Keine Objekte und keine Listeneinträge, alles gilt als vermutet.
- `objekte[]`: Geometrie mit `id`, `art`, `beleg` und je nach `art` weiteren Feldern. Polygone laufen im Uhrzeigersinn. `front` zählt die ersten Punkte, die einen Wall tragen, der Rest ist offene Kehle. Die Häuser einer Zeile (`zeilen`) stehen auf der Seite von `nachInnen(a, b)`, auf der Karte also rechts der Laufrichtung. Der `hinweis` in `umland.json` sagt „links“, das gilt nur bei y nach oben.
- `hauptbauten[]`: Einträge in Liste und Infotafel. Sie verweisen über `objekte` auf Objekt-ids und über `quellen` auf das Quellenverzeichnis.
- `fernflur.jpg`: Bodenfarben außerhalb von `meta.rahmen`, ±14 km um die Tischmitte (`FERN` in `app.js`). Innerhalb malt `flurkarte` die Farben aus `flur`. Grobe Baumkronen entstehen in `app.js`, wo das Bild Waldfarbe zeigt.
- `vorgraben` ist ein Polygon, das `land` oder `boden` als Loch ausschneiden. Er muss ganz in genau einer dieser Flächen liegen. Lünetten stehen als `vorwerk` darin, Bauten darauf tragen `sockel: 1.2`. `trocken` lässt das Wasser weg, `tiefe` am `glacis` ist die Breite der Böschung in Metern. `erdwall` trägt die Brustwehr rechts der Laufrichtung. Bei `rayon` sind die Punkte die Pfähle, die Linie dazwischen zeigt `faerbe()` nur bei gewähltem Rayon.
- Vier Arten tragen Besonderheiten: `bach` lässt das letzte Linienstück die Böschung hinablaufen, wenn es in der Saar endet, `hoehe` schneidet ein anklickbares Stück aus dem Gelände von `huegel()`, `fernorte` bündelt Dillingen (ohne die Hütte, die aus eigenen `bau`, `schlot` und `teich` besteht) und die übrigen Orte außerhalb des Rahmens in einem Objekt ohne Listeneintrag, `friedhof` baut Mauer, Wege und Gräber.
- `ruine` baut Mauerreste (`linien`) und Turmstümpfe (`stuempfe`) mit eigenem `wuerfel()`. Der grobe Fernwald lässt um jede Ruine eine Lichtung, die Kronen dort haben Größe 0, damit die Folge von `zufall()` gleich bleibt.
- `umland.json` hat Zeilen mit bis zu 237.000 Zeichen: per Skript auswerten, nicht ganz einlesen.

**Von der Art zur Geometrie.** `baue[art](t, o)` schreibt Dreiecke in den Topf `t`, getrennt nach Oberfläche. `insBild()` macht daraus je Oberfläche ein Netz. Die Oberfläche ergibt sich in `OBERFLAECHE` aus der **Identität** des Farbobjekts: Konstanten aus `F`, `ZIEGEL` und `PUTZ` übergeben, ein neues `THREE.Color` landet ohne Textur in `schlicht`. Netze ab 10.000 Dreiecken teilt `stuecke()` in Kacheln von 4 km.

**Licht und Oberflächen.** Jeder Stoff läuft durch `einbetten()`. Das ergänzt Wolkenschatten und die Umgebungsverdeckung aus dem Höhenbild, einer Draufsicht des Kartenrahmens, die nach dem Bau der Netze einmal gezeichnet wird. Im Shader stehen dann `vWelt`, `rauschen` und `umgebung(stufe)` bereit (mittlere Höhe im Umkreis von rund 2^stufe Metern). Bäume sind instanziert, ihre Form entsteht im Shader aus dem Standort. Umlandbäume wechseln ab `GROB` Metern zu einer einfachen Krone.

**Rauch.** Ein `schlot` mit `rauch: true` bekommt eine stehende Rauchfahne. Sie liegt nicht in `netze`, ist also weder anklickbar noch eingefärbt.

**Belebte Szenerie.** `leben.js` rechnet Wege und Fahrpläne, `stelle(f, zeit)` liefert den Ort einer Figur allein aus der Zeit, ohne Zustand. Deshalb kann `check.mjs` jeden Zeitpunkt prüfen: niemand in Häusern oder im Wasser, Züge halten am Bahnhof. `leben.js` hat einen eigenen `wuerfel()` und ruft `zufall()` nie auf. `app.js` zeichnet je Figurenart ein instanziertes Netz aus `BAUSATZ`, Schatten rechnet `schattennetz`. `uhr` läuft nur, solange `belebt` gilt: Schalter an, Plan und Beleggrad aus.

**Hologramme.** `baueHeute[art](t, o)` schreibt wie `baue` in den Topf, aber mit Farben aus `LICHT`. Die Netze liegen in `hologramme`, nicht in `netze`: ohne Schatten, Beleggrad und Höhenbild, aber anklickbar. Sie werden nach allen anderen Netzen gebaut und rufen kein `zufall()` auf. `schleier` dämpft die Landschaft dahinter, `aufbau` lässt sie beim Einschalten einmal aus dem Boden wachsen. Bewegtes (Autos, Züge, Schiffe, Rotoren) kommt aus `belebeHeute()` in `leben.js`, liegt in `lichter` und ist nicht anklickbar. `erhalten` legt eine goldene Hülle um die Netze der Bauten in `bauten`, `trasse` hat Punkte mit Höhe über dem Gelände `[x, y, Höhe]`. `GRENZE` wächst mit den Blickzielen in `ansicht`. Die Regionalbahn fährt auf `heute-gleis`, nicht auf der Bahn von 1870, die in Fraulautern rund 30 m daneben liegt.

**Sendemasten.** `sendemast` baut je Glied ein Stück Fachwerk. `sturz()` in `leben.js` liefert die Gelenkpunkte für einen Anteil s von 0 bis 1, `verbiege()` rechnet daraus alle Punkte des Netzes. `bewegeMasten()` führt je Mast die Phasen steht, fällt, liegt, wächst. Auslöser ist `schwebt` (Zeiger auf Mast oder Schild) oder `faellig` (Antippen, zweite Wahl in der Liste, wartet auf das Ende der Kamerafahrt).

**Flugzeuge.** Routen, Reisehöhe und Takt stehen an `heute-flugplatz` (`routen`, `plan`). Alle Routen dauern gleich lang (`dauer`), das Tempo ergibt sich aus ihrer Länge. `takt` ist so gewählt, dass die Landung vor dem nächsten Aufrollen liegt. Nach jeder Änderung prüft `check.mjs` Abstände, Hänge, Windräder und Masten.

**Schilder.** `schilder` enthält Hologramme, Ortsnamen und Nummern in der Reihenfolge ihres Vorrangs. Was ein früheres Schild überdecken würde, blendet die Zeichenschleife aus, nur das gewählte bleibt immer stehen. Ein Klick auf ein Schild fährt die Kamera hin (`fliegeZu` oder `ansicht`), ein Klick auf den Bau selbst öffnet nur die Tafel. `GRENZE` reicht bis zu jedem Ortsnamen.

**Neue `art`:** Eintrag in `baue`, dazu je nach Fall `OHNE_PLAN` und die Ausnahmen in `faerbe()`, die Listen in `check.mjs` (Rahmen, Kollisionen) und `FARBEN` in `overlay.py`.

**Zufall.** `zufall()` hat einen festen Startwert, und die Reihenfolge der Aufrufe zählt. Ein eingefügtes Objekt oder ein zusätzlicher Aufruf kann alle danach erzeugten Häuser, Bäume und Äcker verändern. Gezeichnete Bilder und Verzierungen nehmen deshalb `malzufall()`.

**Zeichnen nur bei Bedarf.** Nach jeder sichtbaren Änderung `schmutzig = true` setzen, bei geänderten Schattenwerfern auch `renderer.shadowMap.needsUpdate = true`. Ruht die Kamera, mittelt `verfeinere()` noch `STUFEN` leicht versetzte Bilder zum Standbild und merkt sich dessen Tiefe. Alles Bewegte liegt auf der Ebene `BEWEGT` und fehlt im Standbild. Im Stand legt `zeigeStandbild()` Farbe und Tiefe zurück und zeichnet nur diese Ebene darüber, höchstens 30-mal je Sekunde. Neues Bewegtes gehört deshalb immer auf `BEWEGT` (`layers.set`, gilt nicht für Kinder), sonst bliebe es stehen oder zöge Schlieren.

**Leistung.** Richtwert auf einer integrierten Grafik: unter 12 ms je Bild, unter 16 ms mit neuen Schatten, unter 2 s Ladezeit. Mit `EXT_disjoint_timer_query_webgl2` unter Dauerlast und bei sichtbarem Fenster messen, sonst verfälschen Takt und Drosselung das Ergebnis.

## Regeln für Inhalte

- Jedes Objekt und jeder Hauptbau trägt einen ehrlichen `beleg`: `belegt`, `plan` (1767), `karte` (1882), `atlas` (Festungskarte um 1872 und Rayonplan 1887), `analogie` (Neuf-Brisach) oder `vermutet`. Belege aus Saarlouis gehen vor Werten aus Neuf-Brisach, von dort kommen nur Höhen und Haustypen.
- Nur öffentliche Quellen. Fotos des Städtischen Museums verlinken, nie einbinden.
- `quellen/` enthält geschützte Vorlagen und steht in `.gitignore`: nur auswerten, nie einbinden, einchecken oder ausliefern. Eine Quelle ohne `url` erscheint in der Tafel als reiner Text.
- Neue Quellen und bekannte Lücken auch in `index.html` unter „Quellen und Grenzen des Modells“ nachtragen.
- three.js (r188) liegt absichtlich lokal in `three/`, nicht auf ein CDN umstellen.
