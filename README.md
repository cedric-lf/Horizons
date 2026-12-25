# Horizons — spatial travel catalogue (prototype)

A web prototype: floating windows in a living room, each one a portal into a 360° landscape.

## Files
- `index.html` — the whole prototype (three.js and Lucide are loaded from CDNs)
- `assets/` — the 5 panoramas (2:1 equirectangular JPEGs). Replace a file with the same name to change a scene.

## Publish on GitHub Pages
1. Create a new GitHub repository (public).
2. Upload `index.html` and the `assets` folder to the repository root (drag and drop in the web interface works for folders).
3. Go to **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, then Save.
4. After a minute the site is live at `https://<your-username>.github.io/<repository-name>/`.

## Testing the gyroscope
- Open the HTTPS link on your phone (Safari on iPhone, Chrome on Android).
- Tap the round gyroscope button (above the sound button) and choose **Allow** when iOS asks for motion access.
- If you tapped "Don't allow" earlier: fully quit Safari, reopen the page and try again, or clear website data in Settings → Safari.
- The round **+** button at the bottom right unfolds the four tool buttons (headset, camera, gyroscope, sound); they fold away again after a few seconds or when you tap the scene. Tap the gyroscope button again to recenter the view.
- Once the gyroscope is on, the phone's accelerometer detects your steps:
  - look steadily at a card and take **one step** forward: you enter its landscape;
  - inside a landscape, hold your view steady and take **a step**: you leave (works in portrait and landscape).
  Steps only count when the view is steady (not while you are turning the phone).
- Tuning (constants near the top of the motion code in `index.html`): `STEP_T` = step sensitivity (default 2.4, higher = less sensitive); `BACK_T` = how clearly a step must be backwards to leave (default 0.5); if backward and forward steps seem swapped, change `BACK_SIGN` from 1 to -1.
- To calibrate, open the page with `#debug` at the end of the address: the last detected step shows its strength and a forward/backward value (positive = backward).
- Sound starts on the first tap. On iPhone, turn off silent mode.

## Real room and virtual headset (buttons above the gyroscope button)
- **Camera button**: hides the virtual living room and shows your real surroundings through the phone camera (the cards float over it). Needs camera access and HTTPS. Tap again to go back.
- **Glasses button**: virtual headset mode for a Google Cardboard-type viewer. The screen is split in two (one image per eye, with lens correction) and the interface is hidden. Put the phone in landscape in the viewer. Gyroscope is switched on automatically. A tap on the screen (Cardboard button) enters the landscape you are looking at, or leaves the current one; stepping forward/back also works. The small "Exit VR" button at the bottom centre leaves the mode.
- The lens correction is a generic one (constants in `renderVR` / the shader in `index.html`); it can be tuned for a specific viewer.

- The virtual headset mode keeps your background choice: switch on the camera button first to see your real room in each eye, or leave it off to use the virtual living room.
- Leaving a landscape by step is currently triggered by any steady step. To require a clearly *backward* step, set `EXIT_DIR` to `true` in `index.html`, then calibrate with `#debug` (see `BACK_SIGN` / `BACK_T`).

## Light effects
- Each landscape (and the living room) has a sun flare placed on the sun of its panorama.
- Fine dust floats in the sunbeam between you and the sun (0.4 to 6 m away). It is almost invisible until you face the sun, then it lights up; being close to you, it moves against the far landscape when you turn your head (stronger depth in the headset mode).
- Arashiyama has steam rising from the onsen (`steam`: pool left and right edge, water level and steam top in pano pixels).
- Thin smoke rises from the two chimneys of the Dolomites refuge (`chimneys`: one entry per chimney top in pano pixels).
- Birds soar above the Dolomites and gulls glide over the Algarve bay (`birds`: one entry per bird with pano x, pano y, distance, circle radius, size).
- Merzouga has an animated campfire in the middle of the camp (flames, a flickering glow on the sand, rising embers) and a starry sky: stars twinkle where the sky of the panorama is dark (`stars`), and a shooting star crosses it every 6 to 16 s, sometimes two in a row.
- The fireplace of the living room has animated flames (`RF` line: flame centre x, base y and top y in pano pixels).
- Settings are in `index.html`: `sun` (sun position in pano pixels), `fl` (flare size), `dust` (count, colour, wind) and `fire` (fire base and top in pano pixels) in each destination of `D`; the living-room values are on the `ROOM_SUN` line.

## Wizard
- On the first visit, a short wizard floats in the living room: a welcome screen, then **activities** (step 1 of 2) and **landscapes** (step 2 of 2). Step 1 shows the activities as glass bubbles scattered in a loose cloud in front of you: they drift gently, push each other away, grow and come forward when selected (tap), and can be dragged around (the others move out of the way). Step 2 shows the landscape types as small white hologram dioramas (lit volumes and outlines, each part with its own opacity) on a horizontal ring around you, turning slowly; a selected one makes one full turn. Labels always face you. Several choices can be made in each step; “Explore directly” skips it. The Back / Continue buttons stay fixed at the bottom left of the screen, aligned with the + button, and the question of steps 1 and 2 stays fixed at the top (in the headset mode both float in front of you). The panoramas are uploaded to the GPU during the welcome screen so the landscape cards appear smoothly.
- The landscapes are then sorted by match (activities 55 %, landscape types 45 %) and show a match badge (green from 75 %, yellow from 55 %, orange below); they rise and fade in one after the other, the best matches in front of you. The chosen activities are pre-selected in the top bar.
- The wizard runs on every visit (nothing is stored). At the end of the top bar, the funnel button clears the filters (you stay on the cards; it is dimmed when there is nothing to clear) and the ↺ button opens the wizard again.
- Settings in `index.html`: `OPT_ACT` and `OPT_ENV` (key, label, short label, Lucide icon, colour), and `s` (activities) and `e` (landscape types) affinities in each destination of `D`.

## Travel board
- Inside a landscape, “Add to board” (bottom left) carries that landscape's window onto the travel board and takes you out of the landscape straight in front of the board. The board stands in front of the bay window, opposite the cards; there the window becomes a small tilted polaroid (white paper frame, handwritten name, with its parallax). The card stays among the cards.
- A board photo is a twin of the landscape's window. To go in, the real window takes the twin's exact place (an invisible swap), then it is exactly the same transition as with the cards; stepping back from a landscape entered on the board returns you to the board.
- Drag a photo to rearrange the board: it lifts towards you and comes on top, and settles back with a new slight tilt when released. Tap it to enter.
- Inside a landscape that is on the board, the button reads “On your board”: tap it to take the landscape off the board (if you came from the board, you leave through its card).
- The board lives for the session (nothing is stored). Settings in `index.html`: `BD` (board size and position), `SLOTS` (default photo places), `KS` (photo size).

## Headset mode (gaze)
- A small reticle sits in the middle of the view. Look at a card, a polaroid, a wizard bubble, a hologram or a wizard button: a ring fills up in 2 s, then it is selected (entered, ticked or pressed). Inside a landscape, look down at the “Step back” footprints for 2 s to leave. A tap on the screen still selects at once.
- The screen stays awake in the headset mode (Screen Wake Lock, or a tiny silent looping video on older phones); normal sleep comes back when you leave the mode.
- To select the same thing again, look away and back. The dwell time is `GZ.DW` in `index.html`.
