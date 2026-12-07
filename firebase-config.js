// Firebase login settings.
//
// Leave apiKey empty  → the app has NO login screen (anyone with the link can use it).
// Fill these in       → the app shows a lock screen; only accounts you create in the
//                       Firebase console can sign in, and you can remove access later.
//
// Where to find these values: Firebase console → Project settings → General →
// "Your apps" → your web app → "SDK setup and configuration" → Config.
// These values are not secret: they identify your project, they don't grant access.
// See README.md → "Optional: login with Firebase".

export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
};
