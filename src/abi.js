/** Minimal hand-rolled ABI codec for the PoidhV3 calls used by this app. */

import { keccak256 } from './keccak.js';

const WORD = 32;
const HEX = '0123456789abcdef';

function toHex(bytes) {
  return '0x' + Array.from(bytes, (b) => HEX[b >> 4] + HEX[b & 15]).join('');
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || !hex.startsWith('0x')) return new Uint8Array();
  const clean = hex.slice(2);
  const bytes = new Uint8Array(clean.length >> 1);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function concatBytes(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

function word(value) {
  const hex = BigInt(value).toString(16).padStart(WORD * 2, '0');
  if (hex.length > WORD * 2) throw new Error('ABI value does not fit in a 32-byte word');
  return toHex(hexToBytes('0x' + hex));
}

function padRightBytes32(text) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > WORD) throw new Error('value exceeds 32 bytes');
  return toHex(concatBytes(bytes, new Uint8Array(WORD - bytes.length)));
}

function selectorOf(signature) {
  return keccak256(signature).slice(0, 10);
}

function encodeArguments(types, values) {
  const heads = [];
  const tails = [];
  let dynamicHeads = 0;

  types.forEach((type, index) => {
    const value = values[index];
    if (type === 'string' || type === 'bytes') {
      heads.push(null);
      dynamicHeads++;
      const data = type === 'string' ? new TextEncoder().encode(value) : hexToBytes(value);
      const length = word(data.length).slice(2);
      const chunks = [];
      for (let i = 0; i < data.length; i += WORD) {
        const chunk = data.slice(i, i + WORD);
        chunks.push(toHex(concatBytes(chunk, new Uint8Array(WORD - chunk.length))).slice(2));
      }
      if (!data.length) chunks.push('0'.repeat(WORD * 2));
      tails.push(length + chunks.join(''));
    } else if (type === 'bool') {
      heads.push(word(value ? 1 : 0));
    } else if (type === 'address') {
      const hex = String(value).toLowerCase().replace(/^0x/, '');
      if (hex.length !== 40) throw new Error('Invalid address');
      heads.push('0'.repeat(24) + hex);
    } else if (/^(u?int(8|16|32|64|128|256)?)$/.test(type)) {
      heads.push(word(value));
    } else {
      throw new Error('Unsupported ABI type: ' + type);
    }
  });

  let tailOffset = types.length * WORD;
  let dynamicIndex = 0;
  for (let index = 0; index < types.length; index++) {
    if (heads[index] === null) {
      heads[index] = word(tailOffset);
      tailOffset += tails[dynamicIndex].length / 2;
      dynamicIndex++;
    }
  }

  const payload = (heads.map((head) => head.startsWith('0x') ? head.slice(2) : head).join('')) + tails.join('');
  return '0x' + payload;
}

function encodeFunction(signature, args) {
  if (!signature.endsWith(')')) throw new Error('signature must look like name(type,type)');
  const name = signature.slice(0, signature.indexOf('('));
  const types = signature.slice(signature.indexOf('(') + 1, -1) === ''
    ? []
    : signature.slice(signature.indexOf('(') + 1, -1).split(',');
  return selectorOf(signature) + encodeArguments(types, args).slice(2);
}

function decodeUint256(data, offset) {
  const bytes = hexToBytes(data).slice(offset, offset + WORD);
  if (bytes.length !== WORD) return 0n;
  let result = 0n;
  for (const byte of bytes) result = (result << 8n) | BigInt(byte);
  return result;
}

function decodeAddress(data, offset) {
  const bytes = hexToBytes(data).slice(offset + 12, offset + WORD);
  if (bytes.length !== 20) return '0x0000000000000000000000000000000000000000';
  return toHex(bytes);
}

function decodeString(data, offset) {
  const dataOffset = Number(decodeUint256(data, offset));
  const length = Number(decodeUint256(data, dataOffset));
  const start = dataOffset + WORD;
  const end = start + length;
  const bytes = hexToBytes(data).slice(start, end);
  return new TextDecoder().decode(bytes);
}

function decodeBool(data, offset) {
  return decodeUint256(data, offset) !== 0n;
}

const decoders = {
  uint256: (data, offset) => decodeUint256(data, offset),
  address: (data, offset) => decodeAddress(data, offset),
  string: (data, offset) => decodeString(data, offset),
  bool: (data, offset) => decodeBool(data, offset),
};

function decodeTuple(data, types) {
  const values = [];
  types.forEach((type, index) => {
    const decoder = decoders[type];
    if (!decoder) throw new Error('Unsupported decode type: ' + type);
    values.push(decoder(data, index * WORD));
  });
  return values;
}

export { encodeFunction, encodeArguments, selectorOf, decodeUint256, decodeAddress, decodeString, decodeBool, decodeTuple, padRightBytes32 };
