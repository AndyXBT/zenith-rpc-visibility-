// Read-only. No wallet needed.
const { provider, guardChain, logger } = require('./common');

(async () => {
  const p = provider();
  const { log, file } = logger('1-status');
  // Check the raw chain ID first, so an unreachable node fails once and clearly.
  log(`eth_chainId => ${await p.send('eth_chainId', [])}`);
  for (const method of ['net_version', 'web3_clientVersion', 'eth_blockNumber', 'eth_gasPrice']) {
    try { log(`${method} => ${JSON.stringify(await p.send(method, []))}`); }
    catch (e) { log(`${method} => ERROR ${e.shortMessage || e.message}`); }
  }
  log(`chain id (decimal): ${await guardChain(p)}`);
  const b = await p.send('eth_getBlockByNumber', ['latest', false]);
  log(`latest block time: ${new Date(Number(b.timestamp) * 1000).toISOString()}`);
  log(`saved: ${file}`);
  p.destroy();
})().catch((e) => { console.error('FAILED:', e.shortMessage || e.message); process.exit(1); });
