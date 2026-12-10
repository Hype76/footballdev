import { poly1305 } from '@noble/ciphers/_poly1305.js'
import { xchacha20, xchacha20poly1305 } from '@noble/ciphers/chacha.js'
import { bytesToUtf8, equalBytes, u64Lengths, utf8ToBytes } from '@noble/ciphers/utils.js'

// Keep the existing XChaCha20-Poly1305 envelope and split large operations on
// cipher block boundaries, letting navigation and network callbacks proceed.
const CHACHA_BLOCK_BYTES = 64
const CHUNK_BYTES = 512 * CHACHA_BLOCK_BYTES
const POLY1305_BLOCK_BYTES = 16
const TAG_BYTES = 16
const EMPTY_AUTH_KEY_BLOCK = new Uint8Array(32)
const POLY1305_PADDING = new Uint8Array(POLY1305_BLOCK_BYTES)

function padMac(mac, length) {
  const remainder = length % POLY1305_BLOCK_BYTES
  if (remainder) mac.update(POLY1305_PADDING.subarray(remainder))
}

async function transformLargeArchive({ aad, bytes, key, nonce, checkAndYield, decrypt }) {
  const length = decrypt ? bytes.length - TAG_BYTES : bytes.length
  const output = new Uint8Array(decrypt ? CHUNK_BYTES : length + TAG_BYTES)
  const authKey = xchacha20(key, nonce, EMPTY_AUTH_KEY_BLOCK)
  const mac = poly1305.create(authKey)
  authKey.fill(0)
  try {
    // RFC 8439 section 2.8. Authenticate all ciphertext before decoding or
    // returning plaintext. Payload counters start at 1, after the MAC key.
    mac.update(aad)
    padMac(mac, aad.length)
    for (let offset = 0; offset < length; offset += CHUNK_BYTES) {
      await checkAndYield()
      const end = Math.min(offset + CHUNK_BYTES, length)
      const input = bytes.subarray(offset, end)
      if (decrypt) {
        mac.update(input)
      } else {
        const chunk = output.subarray(offset, end)
        xchacha20(key, nonce, input, chunk, 1 + offset / CHACHA_BLOCK_BYTES)
        mac.update(chunk)
      }
    }
    padMac(mac, length)
    mac.update(u64Lengths(length, aad.length, true))
    const tag = mac.digest()
    try {
      if (!decrypt) {
        output.set(tag, length)
        return output
      }
      if (!equalBytes(tag, bytes.subarray(length))) throw new Error('invalid tag')
    } finally {
      tag.fill(0)
    }
  } finally {
    mac.destroy()
  }

  const decoder = new TextDecoder()
  const text = []
  for (let offset = 0; offset < length; offset += CHUNK_BYTES) {
    await checkAndYield()
    const end = Math.min(offset + CHUNK_BYTES, length)
    const chunk = output.subarray(0, end - offset)
    try {
      xchacha20(key, nonce, bytes.subarray(offset, end), chunk, 1 + offset / CHACHA_BLOCK_BYTES)
      text.push(decoder.decode(chunk, { stream: end < length }))
    } finally {
      chunk.fill(0)
    }
  }
  return text.join('')
}

export function openCoachArchive({ aad, ciphertext, key, nonce, checkAndYield }) {
  const associatedData = utf8ToBytes(aad)
  if (!checkAndYield || ciphertext.length <= CHUNK_BYTES + TAG_BYTES) {
    return bytesToUtf8(xchacha20poly1305(key, nonce, associatedData).decrypt(ciphertext))
  }
  return transformLargeArchive({ aad: associatedData, bytes: ciphertext, key, nonce, checkAndYield, decrypt: true })
}

export function sealCoachArchive({ aad, key, nonce, plaintext, checkAndYield }) {
  const associatedData = utf8ToBytes(aad)
  const bytes = utf8ToBytes(plaintext)
  if (!checkAndYield || bytes.length <= CHUNK_BYTES) {
    return xchacha20poly1305(key, nonce, associatedData).encrypt(bytes)
  }
  return transformLargeArchive({ aad: associatedData, bytes, key, nonce, checkAndYield, decrypt: false })
}
