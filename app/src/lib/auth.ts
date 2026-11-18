// Email/password and Google sign-in. The screens are ours; this is only the Firebase calls.
import { createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithCustomToken, signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, signOut as fbSignOut } from 'firebase/auth'
import { auth, usingEmulator } from './firebase'

export async function signUpEmail(email: string, password: string) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
  return cred.user
}
export async function signInEmail(email: string, password: string) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
  return cred.user
}
export async function resetPassword(email: string) {
  await sendPasswordResetEmail(auth, email.trim())
}
export async function sendVerify() {
  if (auth.currentUser) await sendEmailVerification(auth.currentUser)
}
export async function signInGoogle() {
  if (usingEmulator) {
    const n = Math.random().toString(36).slice(2, 8)
    const res = await fetch('/api/dev/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `google.${n}@example.com`, name: 'Google User' }) })
    const data = await res.json() as { token?: string; error?: string }
    if (!res.ok || !data.token) throw new Error(data.error || 'Google sign-in failed')
    const cred = await signInWithCustomToken(auth, data.token)
    return cred.user
  }
  const cred = await signInWithPopup(auth, new GoogleAuthProvider())
  return cred.user
}
export async function firebaseSignOut() { await fbSignOut(auth) }
