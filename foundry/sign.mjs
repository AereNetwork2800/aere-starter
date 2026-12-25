// node sign.mjs keygen > key.json            a fresh ML-DSA-44 key (FIPS 204)
// node sign.mjs key key.json                 its public key, for the constructor
// node sign.mjs sign key.json 0x<message>    the signature over the bytes that messageFor(action) returned
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

if (!globalThis.crypto) {
  console.error('This needs Node.js 20.19 or newer; you have ' + process.version);
  process.exit(2);
}
const hex = (b) => '0x' + Buffer.from(b).toString('hex');
const bytes = (h) => new Uint8Array(Buffer.from(h.replace(/^0x/, ''), 'hex'));
const [what, file, message] = process.argv.slice(2);
if (what === 'keygen') {
  const k = ml_dsa44.keygen(randomBytes(32));
  console.log(JSON.stringify({ publicKey: hex(k.publicKey), secretKey: hex(k.secretKey) }));
} else if (what === 'key' && file) {
  console.log(JSON.parse(readFileSync(file, 'utf8')).publicKey);
} else if (what === 'sign' && file && message) {
  console.log(hex(ml_dsa44.sign(bytes(message), bytes(JSON.parse(readFileSync(file, 'utf8')).secretKey))));
} else {
  console.error('usage: node sign.mjs keygen | key <file> | sign <file> <0xmessage>');
  process.exitCode = 2;
}
