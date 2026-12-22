import { lengthOf } from './format.js'

const key = 'desk.v1'
const encoder = new TextEncoder()
const random = n => crypto.getRandomValues(new Uint8Array(n))

async function derive(passphrase, salt) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({
    name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 310000
  }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export function vault(storage = localStorage) {
  let failures = 0
  return {
    read: () => JSON.parse(storage.getItem(key)),
    clear() {
      storage.removeItem(key)
      failures = 0
    },
    get offerReset() { return failures >= 5 },
    async save(repo, token, passphrase) {
      let record
      if (passphrase) {
        if (lengthOf(passphrase) < 6) throw new Error('口令至少需要六个字符')
        const salt = random(16)
        const iv = random(12)
        const cipher = await crypto.subtle.encrypt({
          name: 'AES-GCM', iv, additionalData: encoder.encode(repo)
        }, await derive(passphrase, salt), encoder.encode(token))
        record = { repo, salt: [...salt], iv: [...iv], cipher: [...new Uint8Array(cipher)] }
      } else {
        record = { repo, token }
      }
      storage.setItem(key, JSON.stringify(record))
      failures = 0
    },
    async unlock(record, passphrase) {
      try {
        const bytes = await crypto.subtle.decrypt({
          name: 'AES-GCM', iv: new Uint8Array(record.iv), additionalData: encoder.encode(record.repo)
        }, await derive(passphrase, new Uint8Array(record.salt)), new Uint8Array(record.cipher))
        failures = 0
        return new TextDecoder().decode(bytes)
      } catch {
        failures++
        throw new Error('口令不正确，请重试')
      }
    }
  }
}
