# Goal Tracker

A small app for daily tasks, goals and stats that you install on your iPhone from Safari. It works offline, and all your data stays on your phone.

It's a **Progressive Web App (PWA)**: plain HTML, CSS and JavaScript. There's no framework, no build step and no server code.

## Features

- **Day view:** today's tasks, tick them off, add one in a second, browse days with ‹ ›
- **Tasks:** one-off, daily, or weekly on chosen weekdays; optional time; link to a goal; skip a repeating task for one day
- **Progress card:** live % for the day, with a message that changes as you go (see [Messages](#messages))
- **☰ menu:** Today, Calendar, Goals, Stats, Manage
- **Calendar:** month view (Monday first), coloured by each day's result; tap a day to see it or plan tasks
- **Goals:** a target and a period (e.g. *Run 12 times, Dec 1–31*); linked task ticks count automatically, plus +1/−1 by hand
- **Stats:** this week (Mon–Sun), streak of 100% days, empty days, 30-day rate per repeating task
- **Backup:** export/import your data as a file
- **Optional login** with Firebase: you create accounts for people and can remove their access later

## Project structure

```
goal-tracker/
├── index.html           page skeleton + iPhone app settings
├── style.css            all styling
├── app.js               the app: data, logic, screens
├── auth.js              optional Firebase login (lock screen)
├── firebase-config.js   your Firebase keys (empty = no login)
├── manifest.json        app name, icon, full-screen mode
├── sw.js                service worker: offline cache + updates
├── icons/               home-screen icons
└── images/picture.svg   the picture shown at 76–99%
```

`app.js` has three layers: **data** (the `S` state object, `load()`/`save()`), **logic** (pure functions such as `occurs()`, `dayStat()`, `message()`, `goalProgress()`) and **UI** (`view…()` render functions and the click/submit handlers). Every interaction runs: tap → change `S` → `save()` → `render()`.

---

## 1. Run it on your Mac

1. Open the `goal-tracker` folder in **VS Code**.
2. Install the **Live Server** extension (by Ritwick Dey).
3. Click **Go Live** in the status bar. The app opens in your browser.
4. To see it at phone size in Safari: **Settings → Advanced → Show features for web developers**, then **Develop → Enter Responsive Design Mode**.

> Opening `index.html` by double-clicking it won't work. The app uses JavaScript modules and a service worker, which need a server like Live Server.

**Test on your iPhone over Wi-Fi:** with the Mac and iPhone on the same network, open `http://<your-mac-ip>:5500` in Safari on the iPhone. You can find the IP under System Settings → Wi-Fi → Details. Everything works except offline mode and installing, which need `https` (step 3).

## 2. Make it yours

### Messages
At the top of `app.js`, edit the `MESSAGES` object. The rules are checked **from top to bottom, and the first match wins**:

| # | Condition | Default message |
|---|---|---|
| 1 | No tasks that day | No tasks today |
| 2 | 100% two days or more in a row | Consistency is the key, Proud of you |
| 3 | 100% | You are a legend |
| 4 | 76–99% | *the picture* |
| 5 | 51–75% | Almost thereee, you can do it |
| 6 | 26–50% | well done, don't be hard on yourself |
| 7 | 0–25% and late | Smile, it's still a good day. Let's call it a Free Spirit Day |
| 8 | Nothing ticked, yesterday was 100% | Morning Champion! |
| 9 | Nothing ticked | New day, N tasks waiting. Let's go! |
| 10 | 1–25%, not late | Good start, N tasks to go |

**Late** means more than half of today's timed tasks are past their time and not ticked. If no task has a time, late starts at **20:00** (`LATE_FALLBACK` in `app.js`). Past days count as late, and future days show "N tasks planned".

### Picture
Put your image in `images/`, e.g. `images/picture.jpg`. Then:
1. In `app.js`, set `const PICTURE = './images/picture.jpg';`
2. In `sw.js`, change `'./images/picture.svg'` to `'./images/picture.jpg'` in `APP_FILES`

Keep the image under about 500 KB, e.g. 1200 px wide.

### Icon
Replace the PNGs in `icons/` with your own, keeping the same names and sizes: 180, 192 and 512 px. The `apple-touch-icon.png` should have **no** rounded corners or transparency, because iOS rounds it for you.

## 3. Put it online with GitHub Pages (free)

1. Create a free account on [github.com](https://github.com) if you don't have one.
2. Create a new repository, e.g. `goal-tracker`. Public is required for free GitHub Pages on a personal account.
3. Push this folder to it. In Terminal, inside the `goal-tracker` folder:
   ```bash
   git remote add origin https://github.com/<your-username>/goal-tracker.git
   git branch -M main
   git push -u origin main
   ```
   The folder is already a git repository with one commit.
4. On GitHub, open the repo → **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
5. After a minute or two, the app is live at `https://<your-username>.github.io/goal-tracker/`.

> Only the app's code is public. Everyone's tasks and goals stay on their own phone.

## 4. Install it on your iPhone

1. Open `https://<your-username>.github.io/goal-tracker/` in **Safari**.
2. Tap **Share** (the square with the arrow) → **Add to Home Screen** → **Add**.
3. Open it from the new icon. It runs full-screen, like an app, and works offline from now on.

To share it, send people the same link; they install it the same way. Each person has their own separate data.

## 5. Updating the app

1. Change your files.
2. In `sw.js`, **increase `VERSION`**, e.g. `'v1'` → `'v2'`. Without this step, phones keep showing the old cached version.
3. Commit and push:
   ```bash
   git add -A && git commit -m "Describe the change" && git push
   ```
4. On the phone, open the app while online, close it, and open it again. The new version loads.

**Never rename or remove fields in the saved data** (`tasks`, `goals`, `completions`, …) without a migration, or people could lose their data. Adding new fields is safe.

## 6. Optional: login with Firebase

With `firebase-config.js` left empty, anyone with the link can use the app. If you fill it in, the app shows a sign-in screen. Only accounts **you** create can get in, and you can remove someone's access later. Only the login uses Firebase; tasks and goals still stay on each phone. Firebase Authentication with email and password is free on the Spark plan.

1. Go to [console.firebase.google.com](https://console.firebase.google.com) → **Create a project**. You can turn Google Analytics off.
2. **Add a web app**: on the project overview, click the `</>` icon and give it a name. Hosting isn't needed. Copy the `firebaseConfig` values (`apiKey`, `authDomain`, `projectId`, `appId`) into `firebase-config.js`.
3. **Turn on email login:** Authentication → **Sign-in method** → **Email/Password** → Enable → Save.
4. **Allow your website:** Authentication → **Settings → Authorized domains** → **Add domain** → `<your-username>.github.io`. `localhost` is already there, for testing with Live Server.
5. **Stop people from creating their own accounts:** Authentication → **Settings → User actions** → untick **Enable create (sign-up)**, if your console shows this option. The app has no sign-up screen either way.
6. **Create an account for each person:** Authentication → **Users → Add user**, with an email and password. Send them the link and their credentials.
7. **Remove someone's access:** Users → ⋮ next to their name → **Disable account** (or Delete). The next time their app is online, it signs them out.
8. Bump `VERSION` in `sw.js`, commit and push.

How the check works:
- The app re-checks the account each time it opens, and every 3 hours while it stays open, whenever it's online.
- Offline, the app keeps working for **7 days** after the last successful check, then asks to go online. Change `GRACE_MS` in `auth.js` to adjust this.
- The lock screen **never deletes** anyone's data.
- The `apiKey` is not a secret; it only identifies your Firebase project.
- The check runs in the app itself, so a technically skilled person could get around it. That's fine for a small personal app, but don't rely on it to protect anything sensitive.

## Good to know

- **Back up now and then:** ☰ → Manage → **Export backup** → Save to Files. Deleting the home-screen icon deletes the app's data.
- **No notifications:** an iPhone web app can't schedule reminders while it's closed. The progress card and the "N left · next" line remind you whenever you open it.
- **Dark mode** follows the phone's setting automatically. iOS 16 or later is recommended.
- **Dates** are stored as local `YYYY-MM-DD` strings, so ticks never land on the wrong day around midnight.
