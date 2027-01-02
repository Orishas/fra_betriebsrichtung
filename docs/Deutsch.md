# FRA Betriebsrichtung für Home Assistant

[English README](../README.md) · [Einrichtung](#einrichtung) · [Dashboard](#dashboard) · [Entitäten](#entitäten) · [Events](#events) · [Automationen](#automationen) · [Fehlersuche](#fehlersuche)

Welche Betriebsrichtung gilt gerade am Frankfurter Flughafen? Wann wird es bei
dir voraussichtlich lauter oder ruhiger? Die Integration vergleicht die aktuelle
Betriebsrichtung und die Prognose mit deiner Einstellung für den Wohnort.
Sie misst keinen Schallpegel.

## Schnellstart

1. [Richte die Integration ein](#einrichtung) und wähle die Richtung, bei der du Fluglärm hörst.
2. Füge **FRA Betriebsrichtung** zum Dashboard hinzu. Tippe auf einen Tag für die Zeitabschnitte.
3. Übernimm die [Beispielautomation](Ereignisse.md), wenn eine Meldung bei Änderungen aktualisiert werden soll.

Die Karte zeigt [möglichen Fluglärm](images/transition.png) und kennzeichnet
die [Zeitumstellung](images/clock.png). Rechts steht die Lärmdauer des Tages.

| Westbetrieb | Ostbetrieb |
| --- | --- |
| ![Westbetrieb mit erwartetem Fluglärm ab 14 Uhr](images/days.png) | ![Ostbetrieb mit erwarteter Ruhe ab 14 Uhr](images/east.png) |

Die Bilder zeigen Beispieldaten. Für eine interaktive Vorschau lade den
[Quellcode des aktuellen Releases](https://github.com/Orishas/fra_betriebsrichtung/releases/latest)
als ZIP herunter, entpacke ihn vollständig und öffne [tests/preview.html](../tests/preview.html)
im Browser. Die Vorschau läuft ohne Verbindung zu deiner Installation.

## Einrichtung

Du brauchst Home Assistant Core ab 2026.4.0 und eine Internetverbindung.

1. Suche in HACS nach **FRA Betriebsrichtung** und lade die Integration herunter.
   Falls sie fehlt, füge `https://github.com/Orishas/fra_betriebsrichtung`
   als benutzerdefiniertes Repository der Kategorie **Integration** hinzu.
2. Starte Home Assistant neu. Öffne **Einstellungen → Geräte & Dienste →
   Integration hinzufügen** und wähle **FRA Betriebsrichtung**.
3. Wähle die **lärmverursachende Betriebsrichtung** für deinen Standort.
   Ist es bei Ostbetrieb lauter, wähle `BR 07` (Standard). Bei Westbetrieb
   wähle `BR 25`.
4. Stelle die **Vorwarnzeit** ein. Der Standard beträgt 60 Minuten. Möglich
   sind 0 bis 360 Minuten in Fünferschritten. Bei 0 hast du keinen Vorlauf.

Du kannst die Werte später in den Optionen ändern. Die Integration lässt
sich einmal einrichten. Für eine manuelle Installation kopiere den ganzen
Ordner `custom_components/fra_betriebsrichtung` einschließlich `www` in das
Konfigurationsverzeichnis. Die Datei muss danach unter
`config/custom_components/fra_betriebsrichtung/manifest.json` liegen.
Fahre mit Schritt 2 fort.

## Dashboard

Füge im Dashboard die Karte **FRA Betriebsrichtung** hinzu. Die Integration
registriert sie automatisch. Für eine manuelle Karte genügt dieser Eintrag.

```yaml
type: custom:fra-betriebsrichtung-card
```

| Aufgeklappter Tag | Kompakte Ansicht |
| --- | --- |
| ![Tagesdetails mit Zeitfenstern und sieben Stunden Fluglärm](images/details.png) | ![Kompakte Zeitachse mit Datumsleiste](images/compact.png) |

- **Tagesansicht** — Tippe auf den Tag oder die Stundenzahl rechts.
  Die Liste zeigt Beginn, Ende und Dauer der einzelnen Abschnitte.
  Bei kurzen Abschnitten fokussiert Tab die ganze Zeile. Mit den Pfeiltasten
  wechselst du zwischen Abschnitten. Doppelte Ortszeiten bei der Zeitumstellung
  enthalten die Zeitzone.
- **Kompaktansicht** — Tippe auf das Datum unter dem Balken. Mit Tab und
  den Pfeiltasten kannst du Zeiträume erkunden. Balken und Datum scrollen
  gemeinsam. Bei einem Tageswechsel siehst du beide Daten. Escape schließt den Hinweis.
  Bei einer Aktualisierung bleibt der gewählte Zeitraum markiert, solange
  er weiterhin verfügbar ist.
- **Zeitachse** — Eine durchgehende Farbe steht für Ruhe, schräge Streifen
  für Fluglärm, Punkte für einen Wechsel und eine gestrichelte Umrandung für
  eine Prognoselücke. Die Tagesgrenzen richten sich nach der Browserzeit.
- **Tagesbilanz** — „≥ 3 h“ bedeutet mindestens drei Stunden prognostizierten
  Fluglärm. Wechsel und Lücken bleiben offen. „Offen“ ist keine Zusage,
  dass der Tag ruhig bleibt. Mit `include_current: true` zählt vom gemeldeten
  Beginn bis zum letzten Update des Richtungssensors die bestätigte
  Betriebsrichtung. Die Tagesdetails zeigen bestätigte Stunden und den
  Prognoseanteil getrennt, sobald Fluglärm bestätigt ist. Für Zeiten ohne
  Beobachtung zählt die Prognose, sofern vorhanden. Vier bestätigte und
  neun erwartete Stunden ergeben zum Beispiel 13 Stunden. Die Bilanz beruht
  auf der Betriebsrichtung und misst keinen Schallpegel.
- **Fortschritt** — Der Balken erscheint, wenn der Beginn der aktuellen
  Betriebsrichtung bekannt ist und die Prognose bis zum Wechsel durchgehend
  vorliegt. Die Landebahnen sind schematisch dargestellt.

Mit `show_history: true` und `include_current: true` siehst du bei bekannter
Lärmrichtung den [Wochenverlauf](images/week.png). Er umfasst heute und sechs
vorherige Kalendertage in der Browser-Zeitzone. Die Prozentzahl zeigt, welcher
Teil des ganzen Tages bestätigt ist. Ein Strich bedeutet fehlende Messwerte.
Der Sensor für 168 Stunden verwendet ein gleitendes Zeitfenster.

Mit `show_quality: true` zeigt die Karte, wie oft eine vorhergesagte Richtung
später bestätigt wurde. Für jede volle UTC-Stunde zählt die erste eindeutige
Prognose mit 60 bis 120 Minuten Vorlauf. Der Prognosesensor zählt Treffer
(`matching_samples`) und überprüfbare Stichproben (`verified_samples`) der
letzten sieben Tage. Fehlende Beobachtungen bleiben außen vor. Die Trefferquote
sagt nichts über den exakten Wechselzeitpunkt aus.

Ab v0.7.4 speichert die Integration bis zu sieben Tage bestätigter Zeiträume
lokal in Home Assistant. Sie bleiben nach einem Wechsel und einem Neustart
erhalten. Beim Entfernen der Integration wird ihr eigener Verlauf gelöscht.
Das Attribut `observed_periods` enthält Beginn, Ende und Richtung. Es steht
am Richtungssensor oder bei fehlenden Ist-Daten am Prognosesensor.
Frühere Wechsel lassen sich ohne Beobachtungen nicht rekonstruieren.
Mit `include_current: false` zeigt die Zeitachse ausschließlich die Prognose.
Die Karte blendet dann auch den aktuellen Betrieb, das Statussymbol und den
Wochenverlauf aus. Bei fehlender Ist-Meldung kann die Karte die eingestellte
Lärmrichtung aus dem Attribut `noise_direction` des Prognosesensors übernehmen.
Damit bleibt der Wochenverlauf im Ersatzbetrieb verfügbar. Das Windmodell
kann die aktuelle Betriebsrichtung nicht bestätigen.

Der Umwelthaus-Zeitstempel gehört zur Prognose. Ohne gesonderte Angabe zum
Betrieb fehlt `current_last_update`. Der Betriebsbeginn steht in
`current_since_start`. Nicht existierende Berliner Ortszeiten entfallen.
In der doppelten Herbststunde nutzt das Windmodell eindeutige Nachbarwerte im
Dreistundenabstand. Sonst bleibt der Zeitpunkt offen. Bei mehrdeutigem
Betriebsbeginn bleibt die Dauer unbekannt.

Bei einem laufenden Übergang, einer Lücke oder widersprüchlichen Daten
zeigt die Karte die Unsicherheit an. Einen Countdown gibt es nur bei
durchgehender Prognose bis zum Wechsel. Bei gemischter Richtung zeigt
„Fluglärm möglich ab“ den frühesten Beginn (`possible_start`). „Fluglärm
prognostiziert ab“ bezeichnet das nächste Zeitfenster mit ausschließlich
deiner Lärmrichtung (`single_direction_start`), sofern vorhanden. Das Attribut
`transition` kennzeichnet einen gemischten Beginn am Sensor für den nächsten
Fluglärm. Der Quellenstand kommt vom Anbieter. Die Fußzeile zeigt separat
den letzten erfolgreichen Abruf (`last_success`) der Integration.

Bei zwei Anbietern ordnet die Fußzeile den Quellenstand dem jeweiligen
Anbieter zu. Richtungs- und Prognosesensor liefern dafür, soweit bekannt,
`current_source`, `current_last_update`, `forecast_source` und
`forecast_last_update`. Fehlt die Zeit des Windmodells, bleibt sie offen.
Die bisherigen Felder `source` und `last_update` beschreiben das Gesamtergebnis.

So erhältst du eine kompakte Karte für drei Tage ohne großen Statusbereich.

```yaml
type: custom:fra-betriebsrichtung-card
layout: compact
days: 3
show_hero: false
```

Im visuellen Editor kannst du Landebahnen, Fortschritt, nächste Phasen und
Tagesbilanz einzeln einblenden. Die ersten drei benötigen den Statusbereich.
Eine eigene Lärmrichtung in der Karte verändert nur deren Anzeige.
Für Sensoren und Events gelten die Integrationseinstellungen.
Fehlt eine fest eingetragene Entität, zeigt die Karte einen Hinweis.
Ohne bekannte Lärmrichtung siehst du BR 07 und BR 25 ohne persönliche
Lärmprognose oder Tagesbilanz.
[Alle Kartenoptionen und Standardwerte](../README.md#card-options)

## Entitäten

Kontrolliere die tatsächlichen IDs unter **Entwicklerwerkzeuge → Zustände**.
Bei älteren Installationen können sie mit `fra_fra_betriebsrichtung_` beginnen.

| Entität | Was sie dir sagt |
| --- | --- |
| `sensor.fra_betriebsrichtung_current_direction` | Aktuell bestätigte Betriebsrichtung |
| `sensor.fra_betriebsrichtung_forecast` | Nächster prognostizierter Abschnitt, möglicher Wechsel oder Zusammenfassung |
| `sensor.fra_betriebsrichtung_next_aircraft_noise` | Beginn des nächsten passenden Zeitfensters, sofern bekannt |
| `binary_sensor.fra_betriebsrichtung_aircraft_noise` | Die aktuelle Betriebsrichtung entspricht deiner Lärmrichtung |
| `binary_sensor.fra_betriebsrichtung_aircraft_noise_warning` | Bei aktuell ruhiger Richtung liegt der nächste passende Beginn innerhalb der Vorwarnzeit |
| `sensor.fra_betriebsrichtung_next_change` | Nächster Wechsel bei durchgehender Prognose |
| `sensor.fra_betriebsrichtung_next_quiet` | Beginn der nächsten Ruhephase |
| `sensor.fra_betriebsrichtung_noise_today` | Bestätigte Stunden seit Frankfurter Mitternacht |
| `sensor.fra_betriebsrichtung_noise_forecast_today` | Prognostizierte Stunden bis Frankfurter Mitternacht |
| `sensor.fra_betriebsrichtung_noise_yesterday` | Bestätigte Stunden am Vortag |
| `sensor.fra_betriebsrichtung_noise_last_7_days` | Bestätigte Stunden in den letzten 168 Stunden |
| `sensor.fra_betriebsrichtung_current_duration` | Minuten seit gemeldetem oder abgesichertem Beginn |
| `sensor.fra_betriebsrichtung_data_source` | Verwendete Quellen, anfangs deaktiviert |
| `sensor.fra_betriebsrichtung_last_success` | Letzter erfolgreicher Abruf, anfangs deaktiviert |
| `binary_sensor.fra_betriebsrichtung_fallback` | Ersatzquelle beteiligt, anfangs deaktiviert |

Das Attribut `slots` enthält die gelieferten Prognoseabschnitte.
`next_slot` bezeichnet den nächsten Abschnitt, der jetzt oder später beginnt.
Der Prognosesensor zeigt den letzten laufenden Abschnitt bis zu seinem Ende
weiter an. Dabei entsteht kein neuer Beginn für Vorwarnungen oder Events.
Bei einem Wechsel wie `BR 07 / BR 25` können beide Lärmrichtungen eine
Vorwarnung auslösen. [Alle Attribute](../README.md#entity-attributes)

## Events

Die [Event-Referenz](Ereignisse.md) enthält alle 15 Events, die Felder und
Beispielautomationen für Lärm- und Ruheankündigungen.
`warning_id` bleibt während einer Warnung über mehrere Änderungen hinweg
gleich. `revision` steigt mit jeder Nachricht. Beim Neuladen mit gleichen
Einstellungen bleiben Kennung und Revision erhalten. Neue Korrekturen
sind möglich. Bereits erreichte Schwellen werden nicht erneut gemeldet.
Verstreicht ein vorgezogener Termin ohne Wechsel, bleibt die Warnung mit
`awaiting_confirmation` offen, solange ein früher angekündigter späterer
Termin noch aussteht. Eine unabhängige Folgephase kann gleichzeitig eine
eigene Warnung auslösen. Der Sensor zeigt vorrangig den kommenden Termin.
Die Diagnose enthält `active_warning_count` und `active_warnings`.

- `fra_betriebsrichtung_noise_warning_restored` meldet die Rückkehr eines ausdrücklich abgesagten Lärmbeginns.
- `fra_betriebsrichtung_quiet_warning_cancelled` hebt eine angekündigte Ruhephase bei eindeutigem Gegenbeleg auf.
- `fra_betriebsrichtung_quiet_rescheduled` meldet alten und neuen Beginn mit Verschiebung in Minuten.
- `fra_betriebsrichtung_quiet_warning_restored` reaktiviert einen ausdrücklich abgesagten Ruhebeginn.

Eine Lücke allein löst weder Absage noch Wiederherstellung aus.

Ein Sensor zeigt dir den Zustand. Ein Event eignet sich für eine einmalige
Reaktion auf eine Änderung. Die fünf zusätzlichen Events gibt es ab v0.7.1.

| Event | Auslöser |
| --- | --- |
| `fra_betriebsrichtung_direction_changed` | Die bestätigte Richtung wechselt. `old_direction` und `new_direction` enthalten die beiden Werte. |
| `fra_betriebsrichtung_noise_started` | Die bestätigte Richtung wechselt zu deiner Lärmrichtung. |
| `fra_betriebsrichtung_noise_ended` | Die bestätigte Richtung wechselt von deiner Lärmrichtung weg. |
| `fra_betriebsrichtung_noise_warning` | Bei ruhigem Betrieb fällt ein passender Start in deine Vorwarnzeit. `starts_in_minutes` enthält den verbleibenden Vorlauf. |
| `fra_betriebsrichtung_forecast_changed` | Zeitfenster ändern sich, erscheinen oder entfallen. Bei reiner Textprognose zählt die erkannte Richtung. |
| `fra_betriebsrichtung_source_changed` | Die verwendete Quelle oder Quellenkombination wechselt. `fallback_used` zeigt, ob die Ersatzquelle Daten beigetragen hat. |

Das Event `forecast_changed` ignoriert abgelaufene Abschnitte und einen
mitwandernden Beginn des laufenden Zeitfensters. Änderungen der Zukunft
und Prognoselücken bleiben relevant. `change_type` unterscheidet Ergänzung
(`added`), Wegfall (`removed`), Zeitänderung (`timing`), Richtungsänderung
(`direction`) und Textprognose (`summary`). `first_changed_slot` enthält das
erste betroffene Zeitfenster, bei Textprognosen `null`. `previous_direction`
und `new_direction` zeigen die Richtungen. `affects_next_noise` gibt an, ob
sich die nächste Lärmphase oder das Ende der laufenden Lärmphase geändert hat.
Direkt aufeinanderfolgende Zeitfenster derselben Richtung bilden für Warnungen
und den nächsten Lärmbeginn eine Phase. Lücken trennen Phasen. Der Prognosesensor
behält die ursprünglichen Zeitfenster bei.

**Beispiel mit BR 07 und 60 Minuten Vorwarnzeit**

Bei aktuellem Westbetrieb und einem prognostizierten Ostbetrieb ab 14 Uhr
kann um 13 Uhr die Vorwarnung eintreffen. Erst wenn die Quelle den Wechsel
bestätigt und die Integration ihn abruft, folgen gleichzeitig der
Richtungswechsel und der Lärmbeginn. Für eine einzelne Nachricht genügt
eines dieser beiden Events.

Beim Start oder Neuladen legt die erste erfolgreiche Abfrage die aktuelle
Richtung als Vergleichswert fest. Bereits gespeicherte Warnungen können bei
dieser Abfrage verschoben, abgesagt oder wiederhergestellt werden.
Eine bereits laufende Vorwarnung wird nicht nachgeholt. Derselbe Startzeitpunkt
wird je Vorwarnzeit einmal gemeldet. Du kannst zusätzlich zur Hauptwarnzeit
weitere Zeiten für Fluglärm wählen, etwa 120 und 15 Minuten. Der Binärsensor
und die Ruhevorwarnung nutzen die Hauptwarnzeit. Werden mehrere Schwellen
gleichzeitig erreicht, gilt die kürzeste fällige Zeit (`warning_minutes`). Ein neuer
Beginn kann eine weitere Warnung auslösen. Verschiebt sich ein angekündigter
Start von 14 auf 15 Uhr und wieder zurück, erhältst du zwei Verschiebungsmeldungen.
Die bereits versandte Warnung für 14 Uhr wird bei derselben Schwelle nicht wiederholt.
Das gilt auch bei mehreren Prüfungen genau um 14 Uhr. Eine Vorwarnzeit von
0 Minuten greift nur bei einer Prüfung exakt zum Beginn. Für eine Meldung
beim bestätigten Wechsel nutze `fra_betriebsrichtung_noise_started`.

Am Warnsensor gehört `warning_starts_in_minutes` zum angekündigten Beginn
`warning_start`. Der bestehende Wert `starts_in_minutes` gehört zum nächsten
prognostizierten Lärmabschnitt `next_slot`. Bei einer Lücke oder einer
Ruheankündigung können diese Werte voneinander abweichen.

Liefert die Ersatzquelle vorübergehend nur eine Prognose, bleibt die letzte
bestätigte Richtung intern gespeichert. Bei der Rückkehr vergleicht die
Integration sie mit der neuen Bestätigung. Sie kann weder den exakten
Wechselzeitpunkt noch zwischenzeitliche Wechsel rekonstruieren.

Zum Prüfen öffne **Entwicklerwerkzeuge → Ereignisse** und lausche auf den
vollständigen Event-Namen. Eine unveränderte Aktualisierung löst keinen
Richtungswechsel aus. [Felder aller Events](../README.md#events)

## Automationen

Kopiere jeden Block einzeln in den YAML-Editor einer neuen Automation.
Die Beispiele zeigen eine Benachrichtigung in Home Assistant an.

### Vorwarnung erhalten

```yaml
alias: "FRA – Fluglärm angekündigt"
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_noise_warning
actions:
  - action: persistent_notification.create
    data:
      title: "Fluglärm erwartet"
      message: >-
        In {{ trigger.event.data.starts_in_minutes }} Minuten wird
        {{ trigger.event.data.noise_direction }} erwartet.
```

### Bestätigten Wechsel melden

```yaml
alias: "FRA – Betriebsrichtung gewechselt"
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_direction_changed
actions:
  - action: persistent_notification.create
    data:
      title: "Frankfurt Flughafen"
      message: >-
        Wechsel von {{ trigger.event.data.old_direction }} auf
        {{ trigger.event.data.new_direction }}.
```

### Morgens die aktuelle Richtung prüfen

Die Aktion `fra_betriebsrichtung.refresh` wartet auf einen neuen Abruf.
Bei einem Fehler bricht die Automation standardmäßig ab. Sind nur
Prognosedaten verfügbar, kann `noise_active` den Wert `null` haben.
Bei zeitlich festgelegten Abschnitten zeigt `forecast_direction` wie der
Prognosesensor den nächsten Abschnitt oder den letzten noch laufenden an.
`next_noise_slot` berücksichtigt nur passende Starts ab jetzt.
Die folgende Bedingung lässt ausschließlich eine bestätigte Lärmrichtung durch.

```yaml
alias: "FRA – Fluglärm am Morgen"
triggers:
  - trigger: time
    at: "06:00:00"
actions:
  - action: fra_betriebsrichtung.refresh
    response_variable: fra
  - condition: template
    value_template: "{{ fra.noise_active is true }}"
  - action: persistent_notification.create
    data:
      title: "FRA"
      message: "Bei {{ fra.current_direction }} ist hier Fluglärm zu erwarten."
```

### Weitere Sensoren und Events

Die zusätzlichen Sensoren haben ebenfalls das Präfix `fra_betriebsrichtung_`.
`next_change` benötigt eine durchgehende Prognose. `next_quiet` meldet
den nächsten bekannten Beginn einer Ruhephase. `noise_today`,
`noise_yesterday` und `noise_last_7_days` zeigen bestätigte Stunden
für heute, gestern und die letzten 168 Stunden. `noise_forecast_today`
gilt für den Rest des Frankfurter Tages. Prüfe bei Teilsummen
`covered_minutes`, `coverage_percent` und `complete`. Ohne Abdeckung
bleibt der Wert unbekannt. `current_duration` zählt Minuten.
Die Diagnosesensoren `data_source`, `last_success` und der Binärsensor
`fallback` sind anfangs deaktiviert.

| Event | Auslöser |
| --- | --- |
| `fra_betriebsrichtung_noise_warning_cancelled` | Die Prognose zeigt am angekündigten Beginn Ruhe und keinen späteren Lärmbeginn. Eine Lücke genügt nicht. |
| `fra_betriebsrichtung_noise_rescheduled` | Der angekündigte Beginn verschiebt sich. `old_start`, `new_start` und `shift_minutes` zeigen die Änderung. |
| `fra_betriebsrichtung_data_unavailable` | Beide Quellen fallen nach einem erfolgreichen Abruf aus. Einmal pro Ausfall. |
| `fra_betriebsrichtung_data_restored` | Erstmals liegen wieder brauchbare Daten vor. |
| `fra_betriebsrichtung_quiet_warning` | Bei Fluglärm rückt eine Ruhephase ins Vorwarnfenster. |

Auch ohne Zukunftsprognose bleiben bestätigte Stunden sichtbar. Rückdatierte
Meldungen, die einen neueren Richtungswechsel überschreiben würden, werden
zurückgehalten. Auch eine teilweise Überlappung bleibt geschützt. Bestätigt
eine weitere Abfrage denselben Wechsel innerhalb der letzten beobachteten
Phase, zählt nur die Zeit ab der ersten widersprüchlichen Meldung.
Konflikte erscheinen in der Diagnose unter `data.errors`.

## Fehlersuche

Beide Quellen werden zeitlich sortiert. Doppelte Messpunkte zählen einmal.
Widersprüchliche Werte zur selben Zeit, fehlende oder ungültige Windwerte
und Tendenzen außerhalb von −100 bis 100 führen zu Prognoselücken.
Ein [separater GitHub-Test](../.github/workflows/live-sources.yml) prüft
beide öffentlichen Seiten täglich um 06:17 UTC.

Die Integration ruft alle 30 Minuten die
[Umwelthaus-Prognose](https://www.umwelthaus.org/fluglaerm/anwendungen-service/aktuelle-betriebsrichtung-und-prognose/)
ab. Vorwarnungen und kommende Zeitfenster werden lokal jede Minute geprüft.
Bei fehlenden Angaben kann die
[Ersatzquelle](https://betriebsrichtungsprognose.de/frankfurt-fra/)
Prognosen aus Winddaten ergänzen. Das gilt auch, wenn alle Zeitfenster der
Hauptquelle abgelaufen sind. Komplett abgelaufene Ersatzprognosen entfallen.

Für den Betriebsbeginn erkennt die Integration deutsche und englische
Monatsnamen. Ist der Prognosegraph beschädigt, bleibt die bestätigte Richtung
erhalten. Die Integration prüft die Ersatzquelle und vermerkt den Fehler
unter `data.errors` in der Diagnose.

| Beobachtung | Was du prüfen kannst |
| --- | --- |
| Karte fehlt nach dem Update | Starte Home Assistant neu und lade den Browser mit Strg bzw. Cmd + Umschalt + R neu. |
| Prognose sichtbar, aktuelle Richtung fehlt | Die Ersatzquelle kann keine aktuelle Betriebsrichtung bestätigen. Beide Binärsensoren sind dann nicht verfügbar. |
| Karte und Automation unterscheiden sich | Prüfe die Lärmrichtung und die Entitäten in der Kartenkonfiguration. |
| Vorwarnung fehlt | Prüfe Vorwarnzeit, aktuellen Betrieb und nächsten Beginn. Bei bereits aktivem Fluglärm gibt es keine Vorwarnung. |
| Alle Entitäten sind nicht verfügbar | Starte `fra_betriebsrichtung.refresh` unter **Entwicklerwerkzeuge → Aktionen** und prüfe Protokoll und Integrationsdiagnose. |

Unter `active_warning` zeigt die Diagnose den aktuellen Warnungszustand,
die Revision und bereits berücksichtigte Schwellen. Die [Ereignisreferenz](Ereignisse.md)
erklärt die Felder. Die Diagnose enthält unter `data` unter anderem `last_success`, `fallback_used`
und `errors` der letzten erfolgreichen Aktualisierung. Wenn noch kein Abruf
gelungen ist, kann `data` leer sein.
