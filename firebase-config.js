// ============================================================
//  firebase-config.js
//  Plain variables — NO import, NO export keywords at all
//  Replace YOUR_... values with your actual Firebase config
// ============================================================

// How to get these values:
// 1. Go to https://console.firebase.google.com
// 2. Click your project → Project Settings (gear icon)
// 3. Scroll to "Your apps" → click your web app
// 4. Copy the values from the firebaseConfig object shown

var FIREBASE_API_KEY   = "AIzaSyB6WRU64U6DQuWhFBYD1TirLZ4V9pmp6jU";
var FIREBASE_PROJECT_ID = "clipboard-manager-17801";

// These are built from the two values above — don't change them
var FIRESTORE_URL = "https://firestore.googleapis.com/v1/projects/" + FIREBASE_PROJECT_ID + "/databases/(default)/documents";
var AUTH_URL      = "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=" + FIREBASE_API_KEY;
