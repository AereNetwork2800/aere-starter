# Aere starter

Five small projects to copy from. Each one runs as it is on the public testnet of Aere Network (chain 28001), where the coins have no value.

| Folder | What you get |
|---|---|
| `hardhat/` | Hardhat 3, TypeScript: a contract that acts only on a post-quantum signature, its tests, and a script that deploys it and uses it |
| `foundry/` | The same contract with Foundry, and a small signer in Node.js |
| `pq-account/` | An account whose only key is post-quantum, and a payment made with it |
| `web/` | A React page with a wallet button: it connects a wallet, adds the network to it, shows the balance and sends a payment |
| `safe-pq-owner/` | A Safe (an account that needs several signatures) whose owners sign with post-quantum keys, and a payment from it |

The contract is `PqGate`. It holds one ML-DSA-44 public key (FIPS 204). Anyone may submit an action; it runs only if it carries a valid signature
of that key over this chain, this contract, the next nonce and the action itself. Replace the last line of `authorise` with your own code.

## Hardhat

Node.js 22.10 or newer.

```
cd hardhat
npm install
npm test
npx hardhat keystore set AERE_TESTNET_KEY     # or: export AERE_TESTNET_KEY=0x...
npm run testnet
```

Test coins: [aere.network/testnet](https://aere.network/testnet), one request a day.

## Foundry

[Foundry](https://getfoundry.sh) and Node.js 20.19 or newer.

```
cd foundry
npm install
forge test                          # the last line must say "3 tests passed": forge exits 0 even when no test ran
node sign.mjs keygen > key.json

forge create src/PqGate.sol:PqGate --rpc-url aere_testnet --private-key $PRIVATE_KEY --broadcast \
  --constructor-args "$(node sign.mjs key key.json)"

GATE=0x...                          # the address printed after "Deployed to"
ACTION=$(cast keccak release)
MESSAGE=$(cast call $GATE "messageFor(bytes32)(bytes)" $ACTION --rpc-url aere_testnet)
cast send $GATE "authorise(bytes32,bytes)" $ACTION "$(node sign.mjs sign key.json $MESSAGE)" \
  --rpc-url aere_testnet --private-key $PRIVATE_KEY
```

Send the same signature again and the contract answers `NotAuthorised()`.

## Web page

Node.js 22.12 or newer, and a browser with a wallet.

```
cd web
npm install
npm run dev
```

The network comes from [viem](https://viem.sh), which has carried `aere` and `aereTestnet` since version 2.58.19. `npm test` builds the page and
opens it in a headless browser with a stand-in wallet; the last line should be `7 checks passed` (once, before the first test:
`npx playwright install chromium`). Step by step: [Add a wallet button](https://aere.network/docs/build/wallet-button).

## Two things to know

- The tests run on the local chain of each tool, which does not have the post-quantum precompile. They check that nothing is authorised when
  nothing can verify the signature. A good signature is accepted on the testnet, and on mainnet (chain 2800), where the same address answers.
- The account that sends the transaction still signs in its own way: an ordinary account signs with ECDSA. That is why `PqGate` never trusts the
  sender. To protect the account itself, see `pq-account/`.

This is a starting point and has not been audited. Documentation: [aere.network/docs](https://aere.network/docs/).

MIT licence.
