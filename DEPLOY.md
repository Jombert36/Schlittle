# Schlittle veröffentlichen

Wie bei Aufwindle: Die Seite geht **automatisch** live, sobald neuer Code auf GitHub (`main`) landet.
Das erledigt eine GitHub Action (`.github/workflows/deploy.yml`). Einmalig braucht es ein Firebase-Projekt
und einen Schlüssel dafür. Alles nur Klicken, nichts installieren.

## 1. Firebase-Projekt anlegen
1. https://console.firebase.google.com → **Projekt hinzufügen** → Name `schlittle`.
   Wichtig: Die **Projekt-ID** darunter merken. Ist `schlittle` schon vergeben, schlägt Firebase z. B. `schlittle-1a2b3` vor.
   Dann muss die ID in `.firebaserc`, `.env` und den zwei Dateien unter `.github/workflows/` angepasst werden (sag Claude Bescheid).
2. Google Analytics: aus. → **Projekt erstellen**.

## 2. Datenbank und Anmeldung
1. Links **Build → Firestore Database → Datenbank erstellen** → Standort **europe-west3 (Frankfurt)** → **Produktionsmodus** → Erstellen.
2. Links **Build → Authentication → Jetzt starten → Anonym** → aktivieren → Speichern.

## 3. Web-App-Schlüssel (öffentlich, kein Geheimnis)
1. Zahnrad → **Projekteinstellungen** → unten **Deine Apps** → Symbol `</>` → Name `schlittle` → **App registrieren**.
2. Die Werte `apiKey`, `authDomain`, `projectId`, `appId` an Claude schicken. Claude trägt sie in `.env` ein.
   (Die sind öffentlich, geschützt wird über `firestore.rules`.)

## 4. Deploy-Schlüssel für GitHub (geheim!)
1. https://console.cloud.google.com/iam-admin/serviceaccounts?project=schlittle (ID ggf. anpassen)
2. **+ Dienstkonto erstellen** → Name `github-deploy` → **Erstellen und fortfahren** →
   Rolle **Basic → Bearbeiter** → **Weiter** → **Fertig**.
3. `github-deploy@…` anklicken → Reiter **Schlüssel** → **Schlüssel hinzufügen → Neuen Schlüssel erstellen → JSON**.
   Die heruntergeladene Datei **nicht weitergeben**, auch nicht an Claude.
4. https://github.com/Jombert36/Schlittle/settings/secrets/actions/new
   Name: `FIREBASE_SERVICE_ACCOUNT`, Secret: Inhalt der `.json`-Datei komplett einfügen → **Add secret**. Datei danach löschen.

## 5. Erster Deploy
1. https://github.com/Jombert36/Schlittle/actions/workflows/deploy.yml → **Run workflow**. Nach ca. 2 Minuten grün.
2. Firebase Console → **Authentication → Einstellungen → Autorisierte Domains → Domain hinzufügen** → `schlittle.web.app`.

Fertig: **https://schlittle.web.app**

Nach dem ersten Deploy baut Firebase den Ranglisten-Index auf. Ein paar Minuten kann die Rangliste leer bleiben.

## Einträge löschen
Pfad in `admin/delete.txt` eintragen (z. B. `results/2026-W52_n:testle`) und pushen. Die Action löscht ihn.
