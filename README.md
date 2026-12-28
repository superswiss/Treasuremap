# Hidden Trails

A phone-friendly static treasure hunt game with two adventures: **Operation STEVE: Agents of Howell Sneak** and **Captain Barnacle Beard’s Lost Treasure**. The demos are playable now. Real-world play stays locked until its route and answers are configured.

## Run on this computer

In PowerShell, open this project folder and run:

```powershell
node tools/serve.mjs
```

Open **http://localhost:4173**. Keep PowerShell open; Ctrl+C stops the server. Install a supported Node.js LTS release if `node` is unavailable. `npm start` is equivalent when npm is available. Do not double-click index.html.

The server rebuilds `dist/` at startup. After changing source files, stop and restart it. It binds only to this computer. For phone GPS, camera, and microphone testing, deploy to HTTPS; a plain HTTP Wi-Fi address is insufficient. If port 4173 is already in use by this server, use its existing browser address.

## Try the game

1. Start the **Operation STEVE** demo. Reply to STEVE’s location riddle using the demo answer in the chat.
2. Choose **Simulate arrival**, then tap the check-in button when it appears. In the Heat Scanner, **Simulate marker scan** opens a 3D preview you can drag to tilt. Tap **Cool chip** to see the hologram change. To try live AR in the demo, choose **Start camera** and scan the current stop’s QR code.
3. Follow the route from the SNAVE briefing to Nosy T, Lake Mystery, and GATOR. The Journal receives shutdown passphrase fragments from Nosy T, the timed pool sensor sweep, and the Pool Control Cell. Follow the Journal alerts to read them in order, or use CipherWave during the override. Shut STEVE down before heading to The Enzone for the prize.
4. Use **Journal** for discoveries, notes, and local photos. Use **Field kit → Export / restore progress** to move your save to another device. Download photos separately.

## Configure a real hunt

Fill in [SETUP-CHECKLIST.md](docs/SETUP-CHECKLIST.md), or send those details in chat. The summaries did not include the original pirate coordinates, questions, answers, or React CipherWave source. Pirate demo questions are placeholders; the audio implementation is new.

Open **Organizer access** at the bottom of the app. The initial PIN is **1980**. Choose **Setup & readiness** to see missing information and edit the settings JSON. Save on this device to test locally.

To configure all players:

1. Download the settings from Setup.
2. Replace **content/hunt-settings.json** in this project with that download.
3. Rebuild and deploy. Browser-only settings do not change hosted files.
4. On a device with an old local override, choose **Use deployed settings** in Setup.

Set each location to its approved coordinates, for example { "lat": 28.12345, "lng": -81.12345 }, or leave it null while drafting. Howell needs a riddle and accepted answer for each mission, the missing tool names, and the final prize instructions. The pirate hunt needs five questions, 2–6 choices per question, and matching answers.

## Deploy to GitHub Pages

Choose either route below. This project has not been published by this work.

### Option A: upload the finished game

1. Run `node tools/build.mjs`. The generated **dist/** directory is the complete website, including STEVE’s existing WAV recordings.
2. Create a GitHub repository, for example `hidden-trails`. GitHub Free supports Pages for public repositories.
3. Upload the **contents of dist/** to the root of the repository’s `main` branch. `index.html` must be at the repository root, not inside another dist folder. Keep the audio, content, lib, and adventures folder structure.
4. Open **Settings → Pages → Build and deployment**. Select **Deploy from a branch**, then **main** and **/(root)**. Save.
5. Wait for deployment and open the HTTPS address GitHub provides, usually `https://YOUR-USERNAME.github.io/hidden-trails/`.
6. For updates, rebuild and replace the deployed files. Remove old deployed files if you intentionally delete them.

### Option B: automatic deployment from source

1. Add the game source to a repository whose default branch is `main`: index.html, setup.html, package.json, .gitignore, .github/workflows/pages.yml, src/, adventures/, lib/, assets/, content/, audio/, tools/, and tests/. Documentation is optional.
2. Review the files before uploading. The unrelated PDF in this workspace is not game content. Avoid a blanket `git add .` without reviewing what it includes.
3. In **Settings → Pages → Build and deployment → Source**, choose **GitHub Actions**.
4. Open **Actions → Publish Hidden Trails → Run workflow**, or push another commit to main.
5. The supplied workflow tests the game, builds dist/, and publishes only that directory. Its deployment summary links to the site. If your branch has another name, update the workflow’s branches setting.

Official instructions: [Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Before inviting players

- Complete the readiness list in guided setup. The [running checklist](docs/SETUP-CHECKLIST.md) also tracks physical props and placement.
- Test check-in, the two chimes, and the pool sweep outdoors on the actual phone. The default Howell check-in radius is about 10 yards.
- Print the [ready-to-use QR labels for Nosy T, Lake Mystery, and GATOR](assets/quantum-chip-qr-sheet.svg). For the other stops, open **Organizer access → Printable marker links** on the deployed site. Mount the labels on their matching chips and include the plain marker codes.
- Scan the chips with the in-app Heat Scanner. Position the pool props and sensors along approved paths away from water and equipment.

## Features and limits

- Two themed adventures, local saves, map, hints, spoken narration, GPS arrival questions, QR/NFC links, timed three-node capture, audio cipher, and a journal.
- STEVE reads configured clues using the device voice. Original Howell recordings play from their matching transmissions in chat. The pirate adventure uses its recorded narration.
- Leaflet/OpenStreetMap shows red checkpoint pins that turn blue on completion, gray numbered sensor pins, player location, accuracy circles, and live yard distances. Howell plays one chime when check-in opens and another when the player confirms arrival.
- GPS checks require a fix less than 20 seconds old, reported accuracy within the configured radius, and a position within that radius. Inaccurate GPS may require an organizer override.
- CipherWave uses audible dual tones, an opening synchronization tone, repeated characters, and a checksum. This is a game cipher, not encryption or hidden-in-music steganography. Its new v1 framing is not compatible with the older unframed proof of concept.
- Microphone recording is capped at 60 seconds. Speaker-to-phone performance requires physical testing. Upload a WAV when reception fails. Very long encoded messages can exceed the recording cap.
- The Heat Scanner reads QR codes locally using the bundled jsQR decoder. The 3D hologram follows the matching QR label as it moves or tilts and clears from view when the camera loses the marker. Printed codes and QR links also let players complete a scan after check-in when camera tracking is unavailable.
- Old Howell saves carry over completed stops through Lake Mystery and journal notes. Saves beyond Lake Mystery resume at GATOR so the revised pool challenge can be played in order.
- Progress, notes, and Journal read status use localStorage. Photos use IndexedDB. A 10-character code transfers gameplay progress, and a full backup also carries text notes and Journal read status. Save photos separately.
- The organizer PIN and puzzle answers are visible in client files. The PIN is a convenience control, not a security boundary. Static route coordinates are public to anyone who downloads the app.
- This is online-first: no service worker or guaranteed offline play. Fonts load from Google Fonts, Leaflet from unpkg, and map tiles from OpenStreetMap. These services and the host receive normal network requests; tile requests reveal the viewed map area. The app does not upload GPS fixes, recordings, photos, notes, or progress and has no analytics backend.
- Photos are journal memories, not stage triggers. Separate phones play independently; there is no synchronized multiplayer backend.

## Existing material and source layout

The [supporting assets](supporting-assets/README.md) include the 3D-print files and setup instructions for the agent badges and pool control box.

- `adventures/hunts.js`: live stage sequence and story integration.
- `content/hunt-settings.json`: real locations, riddles, answers, rewards, timer, radii, PIN.
- `content/steve-transmissions.json`: original Howell story and recording references, used by the current chat and Journal.
- `audio/steve/` and `audio/pirate/` contain the recorded briefings included in deployment.
- `content/steve-transmission-scripts.md`, `content/help-and-safety.md`, and `prototype/steveSpeech.ts` are supporting drafts. Read aloud falls back to the device voice if a recording cannot play.
- `lib/`: progress/GPS validation, audio codec, photo storage.
- `tools/build.mjs`: deployable-file allowlist; unrelated workspace files are excluded.

To regenerate the original Windows speech recordings, optionally run:

```powershell
.\tools\generate-steve-audio.ps1
```

Rebuild after regenerating. Generation is unnecessary for the supplied WAVs.

## Checks

```powershell
node --test tests/core.test.mjs
node tools/build.mjs
```

`npm test` and `npm run build` are equivalents. Optional end-to-end checks are in tests/browser.mjs. They require Playwright and a browser with the local server running. Use `node tests/browser.mjs`; optionally set BROWSER_CHANNEL to msedge or chrome and PLAYWRIGHT_MODULE to an installed Playwright package path. Browser tests emulate location and do not substitute for an outdoor phone test.

## Guided setup with a clickable map

Open setup.html on the hosted site, or Organizer access → Setup & readiness → Open guided setup. Select a checkpoint, click the map, or drag its selected pin. Answer the form questions and choose Download configuration. Attach the resulting hunt-settings.json file in chat for integration. Incomplete drafts can be downloaded too. Drafts save automatically in this browser; Use in this browser applies the setup locally. Import configuration lets you reopen a downloaded plan. Publishing still requires replacing content/hunt-settings.json and deploying.

