# An account whose only key is post-quantum

    curl -O https://aere.network/tools/pqtx.mjs -O https://aere.network/tools/package.json && npm install
    node pqtx.mjs keygen --alg 2 > key.json          # ML-DSA-65; key.json is the account, keep it private
    node -p "JSON.parse(require('fs').readFileSync('key.json','utf8')).address"

Send it test coins from https://aere.network/testnet, then make a payment signed only with that key:

    node pqtx.mjs send --key-file key.json --chain 28001 --nonce 0 \
      --to 0x000000000000000000000000000000000000dEaD --value 1000000000000000 \
      --rpc https://testnet-rpc.aere.network

Add `--corrupt-signature` and the node refuses it: "Invalid signature". The transaction type is `0x50`, specified in AIP-20.
