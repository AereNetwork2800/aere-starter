// run.mjs --check     compiles the contract and asks the public testnet, without sending anything, whether it accepts a good key and refuses a bad one
// run.mjs --testnet   the whole path: three owners, a Safe that needs two of them, a payment. Needs AERE_TESTNET_KEY (an account with test coins)
import { readFileSync } from 'node:fs';
import { Contract, ContractFactory, Interface, JsonRpcProvider, Wallet, ZeroAddress, getAddress, keccak256, parseEther } from 'ethers';
import solc from 'solc';
import { SCHEMES, digest, keyDigest, newKey, pack, selector, sign, spoil } from './owner.mjs';

const RPC = 'https://testnet-rpc.aere.network', CHAIN = 28001n;
const SAFE = '0x3E5c63644E683549055b9Be8653de26E0B4CD36E', FACTORY = '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2', HANDLER = '0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4'; // Safe 1.3.0, the addresses it has on every chain
const provider = new JsonRpcProvider(RPC, CHAIN, { staticNetwork: true, cacheTimeout: -1 });

const FILE = 'AereSafePqOwner.sol';
const built = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity',
  sources: { [FILE]: { content: readFileSync(new URL(FILE, import.meta.url), 'utf8') } },
  settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
})));
for (const e of built.errors ?? []) { console.error(e.formattedMessage); if (e.severity === 'error') process.exit(1); }
const { abi, evm } = built.contracts[FILE].AereSafePqOwner, factory = new ContractFactory(abi, evm.bytecode.object);

const keys = Object.keys(SCHEMES).map(newKey);
const creation = async (key, proof) => (await factory.getDeployTransaction(SCHEMES[key.scheme].id, key.publicKey, proof)).data;
const ask = (tx) => provider.call(tx).then(() => 'accepted', (e) => e.reason ?? e.data ?? e.info?.error?.data ?? e.code); // Safe answers with a text (GS0xx), the owner contract with a custom error
const must = (ok, what) => { if (!ok) throw new Error('this did not hold: ' + what); console.log('ok  ' + what); };

async function check() {
  for (const key of keys) {
    const proof = sign(key, keyDigest(key));
    must(await ask({ data: await creation(key, proof) }) === 'accepted', key.scheme + ': a key that signs is accepted as an owner');
    must(String(await ask({ data: await creation(key, spoil(proof)) })).startsWith(selector('KeyDoesNotSign()')), key.scheme + ': a key whose signature does not verify is refused');
  }
  console.log('6 checks passed');
}

async function testnet() {
  const payer = new Wallet(process.env.AERE_TESTNET_KEY ?? (() => { throw new Error('set AERE_TESTNET_KEY; test coins: https://aere.network/testnet'); })(), provider);
  // while the node stores a new block it can answer -32603 to a good transaction: the same signed bytes go again
  const send = async (tx) => {
    const filled = await payer.populateTransaction(tx); delete filled.from;
    const raw = await payer.signTransaction(filled), hash = keccak256(raw);
    for (let i = 0; i < 6; i++) { try { await provider.send('eth_sendRawTransaction', [raw]); break; } catch (e) { if (e?.error?.code !== -32603) throw e; await new Promise((r) => setTimeout(r, 500)); } }
    const receipt = await provider.waitForTransaction(hash, 1, 60_000);
    if (receipt?.status !== 1) throw new Error('failed: ' + hash);
    return receipt;
  };

  const owners = [];
  for (const key of keys) {
    const r = await send({ data: await creation(key, sign(key, keyDigest(key))) });
    owners.push({ key, address: r.contractAddress }); console.log('owner', key.scheme.padEnd(18), r.contractAddress);
  }

  const safeAbi = new Interface([
    'function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)',
    'function nonce() view returns (uint256)',
    'function encodeTransactionData(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,uint256) view returns (bytes)',
    'function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes) payable returns (bool)',
    'event ProxyCreation(address proxy, address singleton)',
  ]);
  const setup = safeAbi.encodeFunctionData('setup', [owners.map((o) => o.address), 2, ZeroAddress, '0x', HANDLER, ZeroAddress, 0, ZeroAddress]);
  const create = new Interface(['function createProxyWithNonce(address,bytes,uint256)']).encodeFunctionData('createProxyWithNonce', [SAFE, setup, Date.now()]);
  const made = await send({ to: FACTORY, data: create });
  const safe = getAddress(made.logs.map((l) => safeAbi.parseLog(l)).find((l) => l?.name === 'ProxyCreation').args.proxy);
  console.log('safe ', '2 of 3'.padEnd(18), safe);
  await send({ to: safe, value: parseEther('0.01') });

  const to = '0x000000000000000000000000000000000000dEaD', value = parseEther('0.005'), rest = ['0x', 0, 0, 0, 0, ZeroAddress, ZeroAddress];
  const account = new Contract(safe, safeAbi, provider), safeTxHash = keccak256(await account.encodeTransactionData(to, value, ...rest, await account.nonce()));
  const signed = (o) => ({ owner: o.address, signature: sign(o.key, digest(CHAIN, o.address, safeTxHash)) });
  const exec = (signatures) => safeAbi.encodeFunctionData('execTransaction', [to, value, ...rest, signatures]);
  const [falcon, mldsa, slhdsa] = owners.map(signed);

  must(String(await ask({ from: payer.address, to: safe, data: exec(pack([mldsa])) })).includes('GS02'), 'one signature is not enough');
  must(String(await ask({ from: payer.address, to: safe, data: exec(pack([mldsa, { ...slhdsa, signature: spoil(slhdsa.signature) }])) })).includes('GS024'), 'one changed bit is refused');
  must(await ask({ from: payer.address, to: safe, data: exec(pack([falcon, mldsa])) }) === 'accepted', 'any two owners are enough');
  const paid = await send({ to: safe, data: exec(pack([mldsa, slhdsa])) });
  must(await provider.getBalance(safe) === parseEther('0.005'), 'paid, with one lattice and one hash-based signature: ' + paid.hash);
}

try { await (process.argv.includes('--testnet') ? testnet() : check()); } catch (e) { console.error('FAILED ' + (e.shortMessage ?? e.message)); process.exitCode = 1; }
provider.destroy();
