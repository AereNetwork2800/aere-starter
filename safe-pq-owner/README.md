# A Safe whose owners sign with post-quantum keys

An owner of a [Safe](https://safe.global) can be a contract that decides what a good signature is (EIP-1271). `AereSafePqOwner.sol` is such an
owner: it holds one key (Falcon-512, ML-DSA-44 or SLH-DSA-SHA2-128s) and asks the chain to verify the signature. The Safe itself is version
1.3.0, unchanged.

```
npm install
npm test                                  # asks the public testnet, sends nothing, needs no account
export AERE_TESTNET_KEY=0x...             # an account with test coins: https://aere.network/testnet
npm run testnet                           # three owners, a Safe that needs two of them, a payment
```

`npm test` ends with `6 checks passed`: for each scheme, a key that signs is accepted as an owner and a key whose signature does not verify is
refused.

Three choices worth copying:

- **The key signs once before it becomes an owner.** A key that signs in a slightly different format would be accepted and would fail later,
  when the funds have to move. The constructor refuses it.
- **The signature is bound to the chain and to the owner contract**, so the same key can be used in two places.
- **Both forms of EIP-1271** are answered: Safe 1.3.0 and 1.4.1 call one, 1.5.0 calls the other. Tried here with 1.3.0.

One Safe, three pairs of owners, on the public testnet on January 1, 2027. The account that executes signs with ML-DSA too, so no step uses
ECDSA:

| Owners that signed | Signatures | Gas | Transaction |
|---|---|---|---|
| Falcon-512 + ML-DSA-44 | 3,270 bytes | 439,387 | [0x27edd304...](https://aere.network/testnet-explorer/tx/0x27edd304d9fef61b54784b1e72e210dc5cb7d757e354ccf768ccc4f4c75a4e6d) |
| Falcon-512 + SLH-DSA-SHA2-128s | 8,700 bytes | 913,667 | [0x999c5fc1...](https://aere.network/testnet-explorer/tx/0x999c5fc1e3aced564b9c7a38f9ebbf80a753220ff93f99ac2efc23d1109c57dc) |
| ML-DSA-44 + SLH-DSA-SHA2-128s | 10,470 bytes | 963,864 | [0xce13a0b1...](https://aere.network/testnet-explorer/tx/0xce13a0b1ad0061831740995c89d8cff5f43a3140ba598b163d2c7bb527353685) |

Two things to keep in mind. Here two of the three schemes rest on lattices, so a break of lattice signatures would be enough to open this
Safe: choose owners so that no single family reaches the threshold. And a Safe with a module is as strong as the module, whatever its owners
sign with.

A demonstration, not audited. Keep no value in it.
