# Saarlouis 1870

Klickbares 3D-Modell der Festungsstadt Saarlouis und der Nachbarorte Roden, Fraulautern, Lisdorf, Ensdorf, Wallerfangen, Beaumarais, Picard und Neuforweiler, wie sie zwischen 1870 und 1887 ausgesehen haben könnten. Privates Hobbyprojekt, gebaut mit [three.js](https://threejs.org/) aus historischen Karten und öffentlichen Quellen.

- Festung mit Wällen, Gräben und Toren nach dem Plan von 1767, Außenwerke, Fort Rauch und Rodener Schanze nach einer Festungskarte um 1872, Umland nach den Messtischblättern von 1882
- Festungsrayon mit seinen Grenzpfählen nach einem Plan von 1887
- 62 Orte und Bauten mit Beschreibung, Datierung und Quellen
- Plan von 1767 und Karte von 1882 lassen sich über das Modell legen
- Belebte Szenerie mit rund 1.300 Figuren: Spaziergänger, Marktstände, exerzierende Soldaten, Kutschen, Ochsengespanne, Schafherde, Fähren und Züge, die am Bahnhof halten (abschaltbar)
- Symbolleiste über der Karte für Ansichten und Ebenen: belebte Szenerie, alte Karten, Beleggrad, Gegenwart
- 39 Fixpunkte der Gegenwart als zuschaltbare Hologramme, vom Kleinen Markt über der alten Festungsbrücke (1890) über Evangelische Kirche, Förderturm Duhamel, Stadtgarten, Westwall, vier Brücken, Autobahndreieck, B 405, L 139, Holzmühle, IKEA, Walzwerk, Friedhof Neue Welt, Teufelsburg und Sendehalle Europe 1 bis zum Saarpolygon. Autos, Regionalbahn, Schiffe und Windräder bewegen sich, vom Flugplatz Düren starten Sportflugzeuge, die gesprengten Sendemasten stürzen beim Berühren ein, erhaltene Bauten von 1870 leuchten golden
- Schwebende Ortsnamen und ein Kompass, der nach Norden dreht, zentriert und die Ansicht zurücksetzt
- Ein Klick auf eine Nummer, ein Hologramm-Schild oder einen Ortsnamen fährt die Kamera dorthin
- Der Beleggrad jedes Objekts lässt sich einfärben: belegt, aus Plan oder Karte, Analogie oder vermutet

## Starten

Es gibt keinen Build und nichts zu installieren. Die Seite braucht einen lokalen Webserver und einen Browser mit WebGL:

```sh
python -m http.server 8000
```

Danach <http://localhost:8000> öffnen. Unter Windows erledigt beides ein Doppelklick auf `start.bat`. Ziehen dreht, das Mausrad zoomt, die Pfeiltasten verschieben. Ein Klick auf einen Bau oder einen Listeneintrag öffnet die Beschreibung.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `index.html`, `app.js` | Oberfläche und Modell |
| `leben.js` | Wege, Fahrpläne und Figuren der belebten Szenerie und der bewegten Hologramme |
| `geometrie.js` | Ebene Geometrie, gemeinsam für Modell und Prüfung |
| `data/stadt.json` | Festungsstadt: Grundrisse, Bauten, Quellen |
| `data/umland.json` | Nachbarorte, Saar, Straßen, Bahn, Fluren |
| `data/gegenwart.json` | Hologramme der Gegenwart mit Beschreibungen und Quellen |
| `data/leben.json` | Belebte Szenerie: Fahrrouten, Markt, Posten, Herde |
| `data/hoehen.json` | Höhenraster bis 14 km um die Stadt |
| `data/fernflur.jpg` | Wald, Wiesen, Felder und Straßen außerhalb des Kartenrahmens |
| `tools/check.mjs` | Prüft die Modelldaten: `node tools/check.mjs` |
| `tools/overlay.py` | Zeichnet die Objekte zur Kontrolle über eine Karte (braucht Pillow) |
| `three/` | three.js, lokal eingebunden |

Koordinatensystem und Architektur beschreibt [CLAUDE.md](CLAUDE.md).

## Grenzen des Modells

- Wohnhäuser sind Typen, kein einzelnes ist rekonstruiert.
- Die Höhen von Wall und Graben sind von der Schwesterfestung Neuf-Brisach übertragen, für Saarlouis also nicht belegt.
- Im Umland sind Abweichungen von 10 bis 25 Metern möglich.
- Außerhalb des Kartenrahmens sind Orte, Gewässer, Wald und Wiesen vereinfacht. Wo keine Karte von 1882 vorlag, gelten die heutigen Waldgrenzen.
- Die belebte Szenerie ist erfunden. Belegt ist nur der Rahmen, etwa der Große Markt als Exerzierplatz.
- Die Hologramme sind eine Auswahl. Lagen und Umrisse sind belegt, mehrere Höhen vermutet.
- Das Schloss Beaumarais fehlt. Es stand 1870 am Platz des heutigen Ford-Hochhauses.
- Die Ruine der Teufelsburg um 1870 ist eine Annahme, ihr Grundriss folgt den heute sichtbaren Mauern.
- Von Reduits, Blockhäusern, Fort Rauch und Rodener Schanze sind nur die Grundrisse belegt, Höhen und Aussehen sind vermutet.

## Quellen und Lizenzen

| Material | Herkunft | Lizenz |
|---|---|---|
| `data/plan-1767.jpg` | [Plan de Sarrelouis, 1767](https://commons.wikimedia.org/wiki/File:Plan_de_Sarrelouis_-_btv1b53100452z.jpg), BnF, zugeschnitten | gemeinfrei |
| `data/karte-1882.jpg` | Messtischblätter [6606 Saarlouis](https://www.deutschefotothek.de/documents/obj/71057033) und [6706 Ludweiler](https://www.deutschefotothek.de/documents/obj/71057066), SLUB / Deutsche Fotothek, zusammengesetzt, gedreht und eingepasst | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.de) |
| `data/fernflur.jpg` | aus denselben Messtischblättern und [6605 Gr. Hemmersdorf](https://www.oldmapsonline.org/map/slub/10000522), SLUB / Deutsche Fotothek, berechnet und ergänzt; Waldgrenzen außerhalb der Blätter von OpenStreetMap | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.de), ODbL |
| `data/grosser-markt-1900.jpg` | [Großer Markt um 1900](https://commons.wikimedia.org/wiki/File:Saarlouis_Gro%C3%9Fer_Markt_1900.jpg), Wikimedia Commons | gemeinfrei |
| Außenwerke um 1872 | Geschichtlicher Atlas für das Land an der Saar, Blatt Saarlouis (R. Kretschmer, Institut für Landeskunde im Saarland, 1985) | geschützt, nur ausgewertet, nicht enthalten |
| Festungsrayon, Höfe, Holzmühle | Rayon-Übersichtsplan der Festung Saarlouis, Dezember 1887, Stadtarchiv Saarlouis | nur ausgewertet, nicht enthalten |
| Lage, Maßstab, erhaltene Bauten und Umrisse der Hologramme | © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright) | ODbL |
| Höhen der Hügel und der Bergehalde | [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), vergröbert | siehe Link |
| Höhen in Neuf-Brisach | [IGN](https://geoservices.ign.fr/) | siehe Link |
| `data/texturen/` | [Poly Haven](https://polyhaven.com/textures) | CC0 |
| `three/` | three.js | [MIT](three/LICENSE) |

Die Einzelnachweise zu den Bauten stehen in der Infotafel des Modells. Fotos des Städtischen Museums Saarlouis sind nur verlinkt.

Der eigene Code (`index.html`, `app.js`, `leben.js`, `geometrie.js`, `tools/`) steht unter der [MIT-Lizenz](LICENSE). Sie gilt nicht für `data/` und `three/`, dort gelten die Lizenzen aus der Tabelle. Die JSON-Dateien in `data/` enthalten Angaben aus OpenStreetMap und den Messtischblättern, bei Weitergabe sind deren Bedingungen zu beachten.
