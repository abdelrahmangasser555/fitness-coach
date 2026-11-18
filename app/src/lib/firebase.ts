// Firebase web app. Config comes from Vite env (VITE_FIREBASE_*).
// `vite --mode emulator` talks to the local Auth and Firestore emulators.
// storageBucket is part of the public web config; photos go to S3, not Firebase Storage.
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth'
import { initializeFirestore, getFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager, type Firestore } from 'firebase/firestore'

const env = import.meta.env
// Public web config for shining-sol-392312. Vercel env (VITE_FIREBASE_*) wins when set.
// Emulator mode stays on the demo project so local tests never touch production.
const LIVE = {
  apiKey: 'AIzaSyBx1J4-mo7bl3OQg9WgL6E4YuLfdLxf_pE',
  authDomain: 'shining-sol-392312.firebaseapp.com',
  projectId: 'shining-sol-392312',
  storageBucket: 'shining-sol-392312.firebasestorage.app',
  messagingSenderId: '424777454577',
  appId: '1:424777454577:web:119f6d2f5022f835682a50',
}
const DEMO = {
  apiKey: 'demo-api-key',
  authDomain: 'demo-fitness-coach.firebaseapp.com',
  projectId: 'demo-fitness-coach',
  storageBucket: 'demo-fitness-coach.appspot.com',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:demo',
}
const base = env.MODE === 'emulator' ? DEMO : LIVE
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || base.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || base.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || base.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || base.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || base.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || base.appId,
}

const g = globalThis as unknown as { __fcApp?: FirebaseApp; __fcDb?: Firestore; __fcAuth?: Auth; __fcEmu?: boolean }

export const app: FirebaseApp = g.__fcApp ?? (getApps().length ? getApp() : initializeApp(firebaseConfig))
g.__fcApp = app

function initDb() {
  if (g.__fcDb) return g.__fcDb
  try {
    return initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  } catch {
    return getFirestore(app)
  }
}

export const db = initDb()
g.__fcDb = db
export const auth = g.__fcAuth ?? getAuth(app)
g.__fcAuth = auth

const emulator = env.VITE_FIREBASE_AUTH_EMULATOR || (env.MODE === 'emulator' ? '127.0.0.1:9099' : '')
if (emulator && !g.__fcEmu) {
  g.__fcEmu = true
  connectAuthEmulator(auth, `http://${emulator}`, { disableWarnings: true })
  const [fh, fp] = String(env.VITE_FIREBASE_FIRESTORE_EMULATOR || '127.0.0.1:8080').split(':')
  connectFirestoreEmulator(db, fh, Number(fp))
}

export const usingEmulator = !!emulator
export const vapidKey = env.VITE_FIREBASE_VAPID_KEY || ''

export async function idToken() {
  const u = auth.currentUser
  if (!u) throw new Error('Sign in first')
  return u.getIdToken()
}
