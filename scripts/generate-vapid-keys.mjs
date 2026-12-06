// Generates the key pair for Web Push notifications (run once):
//   node scripts/generate-vapid-keys.mjs
// Put both values in .env and in Vercel. The public key is not secret; the private one is.
import webPush from 'web-push'

const { publicKey, privateKey } = webPush.generateVAPIDKeys()
console.log(`VITE_WEB_PUSH_PUBLIC_KEY=${publicKey}`)
console.log(`WEB_PUSH_PRIVATE_KEY=${privateKey}`)
