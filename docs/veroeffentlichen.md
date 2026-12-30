# Veröffentlichung als GitHub Pages

Die App liegt im Repository `spieletafel/triominos`. Die Webseite ist unter GitHub Pages erreichbar, aus dem Hauptzweig `main`.

## Adresse

<https://spieletafel.github.io/triominos/>

Die Pfade in der App sind relativ. Deshalb funktioniert die App auch unter dem Unterpfad `/triominos/`, ohne Änderung an den Dateien.

## Einrichtung (einmalig)

1. Im Repository unter **Settings → Pages** als Quelle **Deploy from a branch** wählen.
2. Branch `main`, Ordner `/ (root)`.
3. Speichern. Nach kurzer Zeit ist die Seite unter der Adresse oben erreichbar.

Mit der GitHub-CLI geht das auch:

```bash
gh api -X POST repos/spieletafel/triominos/pages -f 'source[branch]=main' -f 'source[path]=/'
```

## Aktualisieren

Jeder Push auf `main` aktualisiert die Seite. Vor dem Push prüfen:

```bash
npm test
```

Auf den Geräten, die die App installiert haben, zeigt der Service Worker zuerst die Netzversion. Bei größeren Änderungen an `sw.js` den Cache-Namen erhöhen (siehe [architektur.md](architektur.md)).

## Hinweise

- GitHub Pages braucht HTTPS. Der Service Worker und die Installation funktionieren nur darüber.
- Die Seite ist öffentlich, sobald das Repository öffentlich ist. Die Spieldaten liegen nur im Browser, es werden keine Daten an einen Server geschickt.
