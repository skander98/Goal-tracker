// Goal Tracker — optional login (Firebase Authentication, email + password)
//
// Only the login uses Firebase. Tasks and goals never leave the phone.
// Rules (from the feature spec):
//  - No sign-up screen: you create each account in the Firebase console.
//  - On every open (and every 3 hours) while online, the app re-checks the account
//    with a forced token refresh. Disabled/deleted account → signed out → lock screen.
//  - Offline: the app keeps working for up to 7 days after the last successful check.
//  - The lock screen never deletes local data.

import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/12.10.0';   // keep in sync with sw.js
const LAST_CHECK = 'goal-tracker-last-auth-check';
const GRACE_MS = 7 * 24 * 3600 * 1000;    // offline grace period
const RECHECK_MS = 3 * 3600 * 1000;       // re-check while the app stays open
const REMOVED = ['auth/user-disabled', 'auth/user-not-found', 'auth/user-token-expired', 'auth/invalid-user-token'];

const lockEl = document.getElementById('lock');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let fb = null;       // { auth, signIn, signOut, ... } once the SDK is loaded
let busy = false;

function lastCheck() { return +localStorage.getItem(LAST_CHECK) || 0; }
function withinGrace() { return Date.now() - lastCheck() < GRACE_MS; }

function unlock() { lockEl.hidden = true; lockEl.innerHTML = ''; }

function showLock(reason, error = '') {
  const texts = {
    loading: 'Checking your account…',
    signin: 'Sign in with the email and password you were given.',
    removed: 'Your access to this app has been removed. Your data is still on this phone.',
    offline: "It's been more than 7 days since your account was checked. Connect to the internet to continue — your data is safe.",
  };
  const form = reason === 'signin' || reason === 'removed';
  lockEl.innerHTML = `<div class="box">
    <h2 class="display">Goal Tracker</h2>
    <p>${esc(texts[reason])}</p>
    ${error ? `<div class="err" role="alert">${esc(error)}</div>` : ''}
    ${form ? `<form id="signin">
      <input id="email" type="email" autocomplete="username" placeholder="Email" required aria-label="Email">
      <input id="pw" type="password" autocomplete="current-password" placeholder="Password" required aria-label="Password">
      <button class="btn">Sign in</button></form>` : ''}
    ${reason === 'offline' ? '<button class="btn" id="retry">Try again</button>' : ''}
  </div>`;
  lockEl.hidden = false;
  document.getElementById('signin')?.addEventListener('submit', onSignIn);
  document.getElementById('retry')?.addEventListener('click', () => location.reload());
}

async function onSignIn(e) {
  e.preventDefault();
  if (busy) return;
  if (!fb) { showLock('signin', 'You need an internet connection to sign in.'); return; }
  busy = true;
  const email = document.getElementById('email').value.trim();
  const pw = document.getElementById('pw').value;
  try {
    await fb.signIn(email, pw);          // onAuthStateChanged takes it from here
  } catch (err) {
    const msg = {
      'auth/invalid-credential': 'Wrong email or password.',
      'auth/invalid-login-credentials': 'Wrong email or password.',
      'auth/wrong-password': 'Wrong email or password.',
      'auth/user-not-found': 'Wrong email or password.',
      'auth/user-disabled': 'This account has been disabled.',
      'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
      'auth/network-request-failed': 'No internet connection.',
    }[err.code] || 'Sign-in failed. Please try again.';
    showLock('signin', msg);
  } finally { busy = false; }
}

// Ask Firebase whether the account still exists and is enabled.
async function verify(user) {
  if (!navigator.onLine) { withinGrace() ? unlock() : showLock('offline'); return; }
  try {
    await user.getIdToken(true);
    localStorage.setItem(LAST_CHECK, String(Date.now()));
    unlock();
  } catch (err) {
    if (REMOVED.includes(err.code)) {
      localStorage.removeItem(LAST_CHECK);
      await fb.signOut().catch(() => {});
      showLock('removed');
    } else {
      // Network hiccup or server problem: fall back to the grace period.
      withinGrace() ? unlock() : showLock('offline');
    }
  }
}

export async function startAuth() {
  if (!firebaseConfig.apiKey) return { enabled: false, signOut: null };   // login turned off

  showLock('loading');
  try {
    const [{ initializeApp }, A] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
    ]);
    const app = initializeApp(firebaseConfig);
    const auth = A.getAuth(app);
    fb = {
      signIn: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
      signOut: () => A.signOut(auth),
    };
    A.onAuthStateChanged(auth, user => { user ? verify(user) : showLock('signin'); });

    const recheck = () => { if (auth.currentUser && Date.now() - lastCheck() > RECHECK_MS) verify(auth.currentUser); };
    setInterval(recheck, 15 * 60 * 1000);
    window.addEventListener('online', () => auth.currentUser && verify(auth.currentUser));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });

    return {
      enabled: true,
      signOut: async () => { localStorage.removeItem(LAST_CHECK); await fb.signOut(); },
    };
  } catch (err) {
    // The Firebase code couldn't load (offline before it was ever cached).
    console.warn('Firebase not available', err);
    if (lastCheck() && withinGrace()) unlock(); else showLock(lastCheck() ? 'offline' : 'signin', lastCheck() ? '' : 'Connect to the internet to sign in the first time.');
    return { enabled: true, signOut: null };
  }
}
