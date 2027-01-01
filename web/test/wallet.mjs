// Opens the built page in a headless browser with a stand-in wallet. The wallet starts on Ethereum, does not know Aere, and records each request.
// Nothing is signed: when the page asks for a payment, the stand-in answers with the hash of a testnet payment that exists, so the receipt is real.
import { chromium } from 'playwright';
import { preview } from 'vite';

const RPC = 'https://testnet-rpc.aere.network', BLOCK = 11_774_068;
const rpc = async (method, params) => {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return (await r.json()).result;
};
const known = (await rpc('eth_getBlockByNumber', ['0x' + BLOCK.toString(16), true])).transactions[0];

const server = await preview({ preview: { port: 4173 } });
const browser = await chromium.launch();
const page = await browser.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

await page.addInitScript((tx) => {
  const listeners = {};
  let chain = '0x1', knowsAere = false, connected = false;
  const fail = (code, message) => Object.assign(new Error(message), { code });
  const moveTo = (id) => { chain = id; (listeners.chainChanged ?? []).forEach((f) => f(id)); return null; };
  const wallet = (window.standIn = { requests: [], refuse: false, moveInSilence: (id) => { chain = id; } });
  const answers = {
    eth_requestAccounts: () => { connected = true; return [tx.from]; },
    wallet_requestPermissions: () => { connected = true; return [{ parentCapability: 'eth_accounts', caveats: [{ type: 'restrictReturnedAccounts', value: [tx.from] }] }]; },
    eth_accounts: () => (connected ? [tx.from] : []),
    eth_chainId: () => chain,
    wallet_switchEthereumChain: ([{ chainId }]) => { if (!knowsAere) throw fail(4902, 'Unrecognized chain ID'); return moveTo(chainId); },
    wallet_addEthereumChain: ([{ chainId }]) => { knowsAere = true; return moveTo(chainId); },
    eth_sendTransaction: () => { if (wallet.refuse) throw fail(4001, 'User rejected the request.'); return tx.hash; },
  };
  const provider = {
    on: (name, f) => { (listeners[name] ??= []).push(f); },
    removeListener: (name, f) => { listeners[name] = (listeners[name] ?? []).filter((x) => x !== f); },
    request: async ({ method, params }) => {
      wallet.requests.push({ method, params });
      if (!answers[method]) throw fail(4200, method + ' is not supported');
      return answers[method](params);
    },
  };
  const info = { uuid: '11111111-1111-4111-8111-111111111111', name: 'Test Wallet', icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>', rdns: 'test.wallet' };
  const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info, provider }) }));
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
}, known);

let failed = 0;
const check = (what, ok, seen) => { console.log((ok ? 'ok    ' : 'FAIL  ') + what + (seen === undefined ? '' : ': ' + seen)); if (!ok) failed++; };
const asked = (method) => page.evaluate((m) => window.standIn.requests.filter((r) => r.method === m), method);
const button = (name) => page.getByRole('button', { name });
const alert = page.getByRole('alert');

try {
  await page.goto('http://localhost:4173/');
  await button('Connect Test Wallet').click();
  await button(/^Switch to/).click();
  await page.locator('#balance').filter({ hasText: /\d/ }).waitFor();
  const [offered] = await asked('wallet_addEthereumChain');
  check('the wallet is offered the testnet', offered?.params[0].chainId === '0x6d61' && offered.params[0].rpcUrls[0] === RPC, offered?.params[0].chainName);
  const balance = await page.locator('#balance').innerText();
  check('the balance comes from the public endpoint', /^[\d.]+ tAERE$/.test(balance), balance);

  await page.evaluate(() => { window.standIn.refuse = true; });
  await button(/^Send/).click();
  await alert.waitFor();
  check('a refusal is shown', (await alert.innerText()) === 'User rejected the request.');

  await page.evaluate(() => { window.standIn.refuse = false; window.standIn.moveInSilence('0x1'); });
  const before = (await asked('eth_sendTransaction')).length;
  await button(/^Send/).click();
  await alert.filter({ hasText: 'does not match' }).waitFor();
  check('a wallet that moved to another chain is not asked to pay', (await asked('eth_sendTransaction')).length === before);

  await page.evaluate(() => window.standIn.moveInSilence('0x6d61'));
  await button(/^Send/).click();
  await page.getByText('success in block').waitFor();
  check('the receipt is read', (await page.locator('#status').innerText()) === `success in block ${BLOCK}`);
  const payment = (await asked('eth_sendTransaction')).at(-1).params[0];
  check('the payment is 0.01 to the same account', BigInt(payment.value) === 10n ** 16n && payment.to === payment.from);
  check('no error on the page', pageErrors.length === 0, pageErrors.join('; ') || 'none');
} catch (e) {
  failed++;
  console.log('FAIL  ' + e.message.split('\n')[0], pageErrors, await page.locator('#root').innerHTML());
}
await browser.close();
await server.close();
console.log(failed ? `${failed} failed` : '7 checks passed');
process.exit(failed ? 1 : 0);
