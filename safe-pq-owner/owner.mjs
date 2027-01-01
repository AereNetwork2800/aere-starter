// owner.mjs: the three schemes, what an owner contract asks its key to sign, and how a Safe wants the signatures packed
import { randomBytes } from 'node:crypto';
import { AbiCoder, concat, dataSlice, getBytes, hexlify, id, keccak256, toBeHex, zeroPadValue } from 'ethers';
import { falcon512 } from '@noble/post-quantum/falcon.js';
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s } from '@noble/post-quantum/slh-dsa.js';

const abi = AbiCoder.defaultAbiCoder();
export const SCHEMES = {
  'falcon-512': { id: 1, lib: falcon512, seed: 48 },
  'ml-dsa-44': { id: 3, lib: ml_dsa44, seed: 32 },
  'slh-dsa-sha2-128s': { id: 4, lib: slh_dsa_sha2_128s, seed: 48 },
};

export function newKey(name) {
  const { lib, seed } = SCHEMES[name], k = lib.keygen(randomBytes(seed));
  return { scheme: name, publicKey: hexlify(k.publicKey), secretKey: hexlify(k.secretKey) };
}

export function sign(key, message) {
  const s = SCHEMES[key.scheme].lib.sign(getBytes(message), getBytes(key.secretKey));
  // the library returns 0x39 || nonce(40) || compressed; the chain wants the nonce first and the header 0x29 in front of the compressed part
  return key.scheme === 'falcon-512' ? concat([s.slice(1, 41), '0x29', s.slice(41)]) : hexlify(s);
}

// signed once, before the owner exists: proves that this key signs in the form the chain checks
export const keyDigest = (key) => keccak256(abi.encode(['bytes32', 'uint8', 'bytes32'], [id('AereSafePqOwner.v1.key'), SCHEMES[key.scheme].id, keccak256(key.publicKey)]));

// signed for every Safe transaction: bound to the chain and to this owner contract
export const digest = (chainId, owner, safeTxHash) => keccak256(abi.encode(['bytes32', 'uint256', 'address', 'bytes32'], [id('AereSafePqOwner.v1'), chainId, owner, safeTxHash]));

// Safe's layout for contract owners: 65 bytes each (owner, where its signature starts, 0), sorted by address, then the signatures
export function pack(parts) {
  const sorted = [...parts].sort((a, b) => (BigInt(a.owner) < BigInt(b.owner) ? -1 : 1));
  let head = '0x', tail = '0x', at = 65 * sorted.length;
  for (const { owner, signature } of sorted) {
    const len = (signature.length - 2) / 2;
    head = concat([head, zeroPadValue(owner, 32), toBeHex(at, 32), '0x00']);
    tail = concat([tail, toBeHex(len, 32), signature]);
    at += 32 + len;
  }
  return concat([head, tail]);
}

export function spoil(signature) { const b = getBytes(signature); b[60] ^= 1; return hexlify(b); }
export const selector = (error) => dataSlice(id(error), 0, 4);
