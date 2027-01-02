# Ereignisse für FRA Betriebsrichtung

[English](Events.md) · [Zur Anleitung](Deutsch.md)

Öffne **Entwicklerwerkzeuge → Ereignisse** und abonniere einen Namen aus der
Tabelle. In Automationen findest du die Daten unter `trigger.event.data`.
Zeitpunkte enthalten den UTC-Versatz. Vergleiche bei der Zeitumstellung die
Zeitpunkte einschließlich Versatz. `last_update` ist der Anzeigetext der
Quelle und kann fehlen.

## Beobachtungen und Datenquellen

| Ereignis | Auslöser | Felder |
| --- | --- | --- |
| `fra_betriebsrichtung_direction_changed` | Die bestätigte Richtung wechselt. | Richtungsfelder |
| `fra_betriebsrichtung_noise_started` | Die neue Richtung entspricht deiner Lärmrichtung. | Richtungsfelder mit `noise_active` wahr |
| `fra_betriebsrichtung_noise_ended` | Die neue Richtung entspricht der anderen Richtung. | Richtungsfelder mit `noise_active` falsch |
| `fra_betriebsrichtung_source_changed` | Die verwendete Quelle oder Kombination ändert sich. | `old_source`, `new_source`, `fallback_used`, `last_update` |
| `fra_betriebsrichtung_data_unavailable` | Erster vollständiger Ausfall nach erfolgreichem Abruf. | Keine |
| `fra_betriebsrichtung_data_restored` | Erster nutzbarer Abruf danach. Eine Prognose genügt. | `source` |

Die Richtungsfelder sind `old_direction`, `new_direction`, `noise_direction`,
`noise_active`, `source`, `last_update` und `next_slot` (gegebenenfalls null).
Ein Wechsel löst zwei Ereignisse aus. Wähle für eine einzelne Nachricht
entweder den Richtungswechsel oder das passende Lärmereignis.

## Prognose

`fra_betriebsrichtung_forecast_changed` meldet Änderungen der verbleibenden
Prognose. Ein neuer Veröffentlichungszeitpunkt, abgelaufene Intervalle oder
eine Unterteilung derselben Phase lösen das Ereignis allein nicht aus.

- `old_slots`, `new_slots` enthalten die [Originalintervalle](../README.md#entity-attributes).
  Dazu kommen `old_summary_direction`, `new_summary_direction`, `source` und `last_update`.
- `change_type` unterscheidet `added`, `removed`, `timing`, `direction` und `summary`.
  Bei Textänderungen ist `first_changed_slot` null. Bei Lücken können
  `previous_direction` oder `new_direction` null sein.
- `affects_next_noise` zeigt, ob die nächste Lärmphase oder das Ende der
  laufenden betroffen ist. Sind beide Startzeiten bekannt, kommen `old_start`,
  `new_start` und `shift_minutes` hinzu. Positive Werte bedeuten später.

## Warnungen

Jede Nachricht enthält `warning_id`, `revision`, `noise_direction`, `source`
und `last_update`. Die erste Revision ist 1. Jede weitere Nachricht derselben
Warnung erhöht sie um eins.

| Ereignis | Auslöser | Zusätzliche Felder |
| --- | --- | --- |
| `fra_betriebsrichtung_noise_warning` | Während der Ruhe rückt möglicher Lärm ins Warnfenster. Auch Mischbetrieb zählt. | `start`, `current_direction`, `warning_minutes`, `starts_in_minutes`, `next_slot` |
| `fra_betriebsrichtung_quiet_warning` | Bei Lärm rückt eindeutige Ruhe ins Hauptwarnfenster. | `start`, `current_direction`, `warning_minutes`, `starts_in_minutes` |
| `fra_betriebsrichtung_noise_rescheduled` | Der Lärmbeginn verschiebt sich. | `old_start`, `new_start`, `shift_minutes` |
| `fra_betriebsrichtung_quiet_rescheduled` | Der Ruhebeginn verschiebt sich. | `old_start`, `new_start`, `shift_minutes` |
| `fra_betriebsrichtung_noise_warning_cancelled` | Der Lärmbeginn entfällt oder eine frühere Warnung übernimmt. | `old_start`, `new_start` null |
| `fra_betriebsrichtung_quiet_warning_cancelled` | Der Ruhebeginn entfällt oder eine frühere Warnung übernimmt. | `old_start`, `new_start` null |
| `fra_betriebsrichtung_noise_warning_restored` | Der abgesagte Lärmbeginn kehrt rechtzeitig zurück. | `start`, `starts_in_minutes` |
| `fra_betriebsrichtung_quiet_warning_restored` | Der abgesagte Ruhebeginn kehrt rechtzeitig zurück. | `start`, `starts_in_minutes` |

```mermaid
stateDiagram-v2
    [*] --> announced : Warnschwelle erreicht
    announced --> uncertain : bisheriger Beginn unklar
    uncertain --> announced : bestätigt oder verschoben
    uncertain --> cancelled : eindeutiger Gegenbeleg
    announced --> cancelled : eindeutiger Gegenbeleg
    cancelled --> announced : zugehöriger zukünftiger Beginn kehrt zurück
    announced --> awaiting_confirmation : vorgezogener Beginn verstrichen, späterer Termin offen
    uncertain --> awaiting_confirmation : vorgezogener Beginn verstrichen, späterer Termin offen
    awaiting_confirmation --> cancelled : eindeutiger Gegenbeleg ohne passenden Ersatz
    awaiting_confirmation --> announced : neuer Beginn
    awaiting_confirmation --> [*] : Wechsel bestätigt oder Frist abgelaufen
    announced --> [*] : Beginn erreicht
    uncertain --> [*] : Beginn erreicht
    cancelled --> [*] : letzter zugehöriger Beginn erreicht
```

Beispiel für Lärm und Ruhe. Eine Warnung für 14 Uhr rückt auf 13:45 Uhr vor,
wenn die Prognose die Phase von 13:45 bis 13:55 Uhr eindeutig zeigt.
Das gilt auch bei einer Lücke um 14 Uhr. Bleibt die Richtung unverändert
und meldet die Quelle um 13:46 Uhr erneut 14 Uhr, aktualisiert ein
`*_rescheduled` dieselbe Warnung mit höherer Revision. Eine Wiederherstellung
setzt eine ausdrückliche Absage voraus.

Die Vorlagen zeigen in der Zeitzone Europe/Berlin beim Wechsel zur Winterzeit
zuerst **02:30 CEST** und später **02:30 CET**. Ergänze in bestehenden
Automationen bei Bedarf `%Z` im Zeitformat.

Eine Absage für 14 Uhr bleibt bis 14 Uhr gespeichert, auch wenn zwischenzeitlich
14:15 Uhr angekündigt und wieder abgesagt wird. Eine Lücke um 14 Uhr lässt
die Warnung offen. Ohne bestätigte Richtung gibt es keine neue Warnung.
Jede Kombination aus Beginn und Vorlauf löst höchstens eine Warnung aus.

Der Warnsensor zeigt möglichen Lärm im Hauptwarnfenster an. Seine Attribute
`warning_kind` (noise oder quiet), `warning_id`, `warning_revision`,
`warning_start` und `warning_state` beschreiben die aktive Warnung.
Bei ausgeschaltetem Sensor kann daher eine Ruheankündigung vorliegen.

| Attribut des Warnsensors | Bedeutung |
| --- | --- |
| `warning_starts_in_minutes` | Minuten bis zum angekündigten Lärm- oder Ruhebeginn in `warning_start`. Nur bei aktiver Warnung vorhanden. |
| `starts_in_minutes` | Minuten bis zum nächsten prognostizierten Lärmabschnitt in `next_slot`. |

Um 13:25 Uhr verbleiben bei einer unsicheren Warnung für 14 Uhr noch
35 Minuten. Beginnt der nächste prognostizierte Lärmabschnitt um 14:15 Uhr,
zeigt der zweite Wert 50 Minuten an. Eine Prüfung genau zum Beginn wiederholt
keine bereits versandte Warnung derselben Schwelle.

Bei unveränderten Einstellungen bleiben IDs, Revisionen und gemeldete
Schwellen nach einem Neustart erhalten. Der erste Abruf kann eine gespeicherte
Warnung korrigieren. Bereits fällige Schwellen werden nicht nachgemeldet.
Eine neue Lärmrichtung oder Hauptwarnzeit setzt beide Warnarten zurück.
Zusätzliche Vorlaufzeiten betreffen nur Lärm. Das Entfernen der Integration
löscht die gespeicherten Warnungen.

## Warnungszustände und Revisionen

| Zustand | Bedeutung | Sichtbar für Automationen |
| --- | --- | --- |
| Keine aktive Warnung | Noch keine Meldung oder Phase beendet. | Keine Warnungsattribute. Bereits fällige Schwellen bleiben beim ersten Abruf still. |
| `announced` | Eine Warnung wurde gemeldet, verschoben oder wiederhergestellt. | Aktive Warnungsattribute und das jeweilige Ereignis. |
| `uncertain` | Der bisherige Beginn ist unklar. | Beginn und ID bleiben erhalten. Eine Lücke allein löst keine Absage aus. |
| `awaiting_confirmation` | Der vorgezogene Termin ist ohne beobachteten Wechsel verstrichen. | Die ID bleibt bis zum letzten zugehörigen Termin erhalten. Der Countdown steht auf 0. |
| `cancelled` | Ein Gegenbeleg oder die Rückkehr einer anderen Warnung hebt die Meldung auf. | Absageereignis. Dieser Zustand bleibt intern gespeichert und erscheint nicht als aktive Warnung am Sensor. |

Ein vollständiger Ausfall unterbricht die lokalen Prüfungen. Die Rückkehr
von `uncertain` zu `announced` ohne neue Nachricht erhöht die Revision nicht.

Bei 60 Minuten Vorlauf und einer ersten Warnung um 13:20 Uhr ergeben sich
für 14:00 → 14:15 → 14:00 innerhalb der folgenden zwei Minuten zwei
Verschiebungsereignisse und vier Nachrichten. Revision 1 kündigt 14 Uhr an,
Revision 2 verschiebt auf 14:15 Uhr, Revision 3 meldet den neu fälligen
Beginn und Revision 4 verschiebt zurück. Dieselbe Schwelle wird für 14 Uhr
kein zweites Mal gemeldet.

Entfällt 14:15 Uhr nach Revision 3, entfernt Revision 4 die Benachrichtigung.
Kehrt 14 Uhr rechtzeitig zurück, stellt Revision 5 dieselbe ID wieder her,
auch nach einem Neustart. Alle zugehörigen Startzeiten einer abgesagten
Warnung bleiben bis zum letzten Termin gespeichert. Ein unabhängiger Beginn
startet einen neuen Verlauf. Frühere Versionen haben ältere Termine unter
Umständen nicht gespeichert. Diese lassen sich beim Update nicht nachholen.

### Wenn eine Meldung stehen bleibt

Eine angekündigte Phase rückt von 14 Uhr auf 13:45 Uhr vor. Eine weitere
Phase ab 17 Uhr steht schon in der Prognose. Bleibt der Wechsel um 13:45 Uhr
aus, verschiebt der Minutentakt die Warnung nicht auf 17 Uhr.

- Bei einer Lücke oder unveränderter Prognose bleibt die Warnung offen.
  Die Diagnose zeigt unter `active_warning.confirmation_deadline` die
  letzte zugehörige Startzeit, hier 14 Uhr.
- Widerspricht die Prognose dem vorgezogenen Beginn eindeutig und fehlt
  bis zur Frist ein Ersatz, folgt `*_warning_cancelled`. Eine spätere
  eigenständige Phase erhält im Warnfenster eine neue ID.
- Kehrt der ursprüngliche Termin vor der Frist zurück, folgt ohne Absage
  `*_rescheduled`, nach einer Absage `*_warning_restored`.

Prüfe in der Automationsspur die ID und den Absagetrigger. Ein bloßer
Fristablauf löscht keine dauerhafte Benachrichtigung. Bleibt eine erste
Warnung aus, prüfe die bestätigte Richtung und die beim Start bereits
erreichten Schwellen. Ein Tausch von Haupt- und Zusatzwarnzeit setzt beide
Warnarten zurück, auch wenn die Minutenwerte insgesamt gleich bleiben.

Die Diagnose enthält unter `active_warning` die Art, den Zustand, die
Revision, den aktuellen Beginn, die Anzahl anderer bisheriger Startzeiten
(`previous_start_count`) und die bereits berücksichtigten Vorlaufzeiten
für diesen Beginn (`sent_thresholds`, Minuten). Ohne aktive Warnung ist der
Wert null. Die ID und die vollständige Liste früherer Termine bleiben verborgen.

## Parallele Benachrichtigungen

Um 13:46 Uhr wartet die vorgezogene Warnung für 13:45 Uhr noch bis 14 Uhr
auf Bestätigung. Eine weitere Phase beginnt um 13:58 Uhr. Bei 60 Minuten
Vorlauf meldet die Integration die zweite Phase jetzt mit eigener ID und
zwölf Minuten Restzeit. Das gilt für Lärm und Ruhe. Die nächste Warnung
hat am Sensor Vorrang. Die Diagnose zeigt unter `active_warning_count`
die Anzahl und unter `active_warnings` alle offenen Zustände ohne IDs.
`active_warning` bleibt für die vorrangige Warnung erhalten.

Die beiden Automationen unten verwenden `warning_id` als Teil der
Benachrichtigungs-ID. So kann eine Absage die erste Meldung entfernen,
während die zweite bestehen bleibt. Verwende für jede Änderung die ID
aus dem Ereignis. Die Sensor-ID kann bereits zur nächsten Meldung gehören.

## Eine Benachrichtigung je Warnung

Die Automation aktualisiert die Meldung bei einer Verschiebung, entfernt sie
bei Absage und zeigt sie bei Rückkehr unter derselben ID wieder an.

```yaml
alias: "FRA – Lärmwarnung verfolgen"
mode: queued
max: 20
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_noise_warning
  - trigger: event
    event_type: fra_betriebsrichtung_noise_rescheduled
  - trigger: event
    event_type: fra_betriebsrichtung_noise_warning_cancelled
  - trigger: event
    event_type: fra_betriebsrichtung_noise_warning_restored
actions:
  - variables:
      notice: "fra_{{ trigger.event.data.warning_id }}"
  - if:
      - condition: template
        value_template: "{{ trigger.event.event_type.endswith('_cancelled') }}"
    then:
      - action: persistent_notification.dismiss
        data:
          notification_id: "{{ notice }}"
    else:
      - action: persistent_notification.create
        data:
          notification_id: "{{ notice }}"
          title: "FRA · Lärm"
          message: >-
            Fluglärm möglich ab
            {{ as_local(as_datetime(trigger.event.data.new_start | default(trigger.event.data.start))).strftime('%d.%m. %H:%M %Z') }}
            (Revision {{ trigger.event.data.revision }}).
```

## Ruhephase über Absage und Rückkehr verfolgen

Die zweite Automation verfolgt Ruhephasen unabhängig von Lärmwarnungen.
Auch nach mehreren Verschiebungen, einer Absage und einem Neustart erscheint
bei Rückkehr eines früheren Beginns die Meldung mit derselben ID.

```yaml
alias: "FRA – Ruhephase verfolgen"
mode: queued
max: 20
triggers:
  - trigger: event
    event_type: fra_betriebsrichtung_quiet_warning
  - trigger: event
    event_type: fra_betriebsrichtung_quiet_rescheduled
  - trigger: event
    event_type: fra_betriebsrichtung_quiet_warning_cancelled
  - trigger: event
    event_type: fra_betriebsrichtung_quiet_warning_restored
actions:
  - variables:
      notice: "fra_{{ trigger.event.data.warning_id }}"
  - if:
      - condition: template
        value_template: "{{ trigger.event.event_type.endswith('_cancelled') }}"
    then:
      - action: persistent_notification.dismiss
        data:
          notification_id: "{{ notice }}"
    else:
      - action: persistent_notification.create
        data:
          notification_id: "{{ notice }}"
          title: "FRA · Ruhe"
          message: >-
            Ruhe erwartet ab
            {{ as_local(as_datetime(trigger.event.data.new_start | default(trigger.event.data.start))).strftime('%d.%m. %H:%M %Z') }}
            (Revision {{ trigger.event.data.revision }}).
```
