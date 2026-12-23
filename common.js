const fs = require('fs'), path = require('path');
const { ethers } = require('ethers');

const ROOT = path.join(__dirname, '..');
const RPC = process.env.RPC_URL || 'https://rpc.testnet.zenith.network/';
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(RPC);
// Two different testnet chain IDs appear in public sources; accept both, record what the node says.
const KNOWN_IDS = [936485n, 936486n];

function provider() {
  // No batching and no caching: every read is its own request to the node.
  return new ethers.JsonRpcProvider(RPC, undefined, { batchMaxCount: 1, cacheTimeout: -1 });
}

async function guardChain(p) {
  const id = BigInt(await p.send('eth_chainId', []));
  if (!LOCAL && !KNOWN_IDS.includes(id)) throw new Error(`Unexpected chain ID ${id}; stopping.`);
  return id;
}

function logger(name) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync(path.join(ROOT, 'results'), { recursive: true });
  const file = path.join(ROOT, 'results', `${LOCAL ? 'LOCAL-' : ''}${name}-${stamp}.txt`);
  const log = (...a) => {
    const line = a.join(' ');
    console.log(line);
    fs.appendFileSync(file, line + '\n');
  };
  log(`# ${name} | ${new Date().toISOString()}`);
  log(`# rpc: ${RPC}${LOCAL ? '  (LOCAL REHEARSAL, not testnet evidence)' : ''}`);
  log(`# node ${process.version} | ethers ${ethers.version} | ${process.platform}/${process.arch}`);
  return { log, file };
}

module.exports = { ethers, fs, path, ROOT, RPC, LOCAL, provider, guardChain, logger };
