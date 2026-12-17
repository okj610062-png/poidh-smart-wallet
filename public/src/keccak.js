/** Minimal Keccak-256 (the hash used by Ethereum) in pure JavaScript. */

const MASK64 = 0xffffffffffffffffn;
const KECCAK_RATE = 136;

const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

const ROTATION = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];

const rotl64 = (value, shift) => ((value << BigInt(shift)) | (value >> (64n - BigInt(shift)))) & MASK64;

function keccakF1600(state) {
  for (let round = 0; round < 24; round++) {
    // Theta
    const c = new Array(5);
    for (let x = 0; x < 5; x++) {
      c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      const d = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1);
      for (let y = 0; y < 5; y++) state[x + 5 * y] ^= d;
    }

    // Rho and pi
    const b = new Array(25).fill(0n);
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const target = y + 5 * ((2 * x + 3 * y) % 5);
        b[target] = rotl64(state[x + 5 * y], ROTATION[x][y]);
      }
    }

    // Chi
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        state[x + 5 * y] = b[x + 5 * y] ^ ((~b[(x + 1) % 5 + 5 * y] & b[(x + 2) % 5 + 5 * y]) & MASK64);
      }
    }

    // Iota
    state[0] ^= RC[round];
  }
}

function keccak256(input) {
  const bytes = typeof input === 'string'
    ? new TextEncoder().encode(input)
    : Uint8Array.from(input);

  const state = new Array(25).fill(0n);
  const padded = new Uint8Array(Math.ceil((bytes.length + 1) / KECCAK_RATE) * KECCAK_RATE);
  padded.set(bytes);
  padded[bytes.length] = 0x01;
  padded[padded.length - 1] |= 0x80;

  for (let offset = 0; offset < padded.length; offset += KECCAK_RATE) {
    for (let i = 0; i < KECCAK_RATE / 8; i++) {
      let lane = 0n;
      const start = offset + i * 8;
      for (let b = 7; b >= 0; b--) lane = (lane << 8n) | BigInt(padded[start + b]);
      state[i] ^= lane;
    }
    keccakF1600(state);
  }

  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    let lane = state[i];
    for (let b = 0; b < 8; b++) {
      out[i * 8 + b] = Number(lane & 0xffn);
      lane >>= 8n;
    }
  }
  return '0x' + Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
}

export { keccak256 };
