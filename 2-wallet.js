// Creates a throwaway TEST wallet (once) and shows its balance.
const { ethers, fs, path, ROOT, provider, guardChain } = require('./common');
const FILE = path.join(ROOT, 'test-wallet.json');

(async () => {
  if (!fs.existsSync(FILE)) {
    const w = ethers.Wallet.createRandom();
    fs.writeFileSync(FILE, JSON.stringify({ address: w.address, privateKey: w.privateKey }), { mode: 0o600 });
  }
  const { address } = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  console.log('Test wallet address (safe to share):', address);
  const p = provider();
  await guardChain(p);
  console.log('Balance (ZTH):', ethers.formatEther(await p.getBalance(address)));
  p.destroy();
})().catch((e) => { console.error('FAILED:', e.shortMessage || e.message); process.exit(1); });
