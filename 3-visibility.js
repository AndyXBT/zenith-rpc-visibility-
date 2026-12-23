// Deploys OwnerNote, writes a dummy value, then tries to read it with a client that holds no key.
const { ethers, fs, path, ROOT, provider, guardChain, logger } = require('./common');
const artifact = require('../build/OwnerNote.json');

(async () => {
  const writer = provider();
  const { log, file } = logger('3-visibility');
  log(`chain id: ${await guardChain(writer)}`);

  const saved = JSON.parse(fs.readFileSync(path.join(ROOT, 'test-wallet.json'), 'utf8'));
  const owner = new ethers.Wallet(saved.privateKey, writer);
  const note = ethers.encodeBytes32String('DUMMY-' + ethers.hexlify(ethers.randomBytes(8)).slice(2));
  log(`owner: ${owner.address}`);
  log(`dummy value: ${note}`);

  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, owner);
  const contract = await factory.deploy();
  log(`deploy tx: ${contract.deploymentTransaction().hash}`);
  await contract.deploymentTransaction().wait(1, 120000);
  const address = await contract.getAddress();
  log(`contract: ${address}`);
  const tx = await contract.writeNote(note);
  log(`write tx: ${tx.hash}`);
  const receipt = await tx.wait(1, 120000);
  log(`write block: ${receipt.blockNumber} | status: ${receipt.status}`);

  // The outsider: a separate connection with no private key and no credentials.
  const outsider = provider();
  const iface = new ethers.Interface(artifact.abi);
  const callData = iface.encodeFunctionData('readNote', [owner.address]);
  const results = [];

  async function probe(id, label, fn) {
    let outcome, detail;
    try {
      detail = String(await fn());
      outcome = detail.toLowerCase().includes(note.slice(2).toLowerCase()) ? 'VALUE VISIBLE' : 'VALUE NOT IN RESPONSE';
    } catch (e) {
      const data = e.info?.error?.data?.data || e.info?.error?.data || e.data;
      const isNotOwner = typeof data === 'string' && data.startsWith(iface.getError('NotOwner').selector);
      outcome = isNotOwner ? 'REVERTED NotOwner' : 'ERROR (inconclusive)';
      detail = e.info?.error?.message || e.shortMessage || e.message;
    }
    results.push({ id, label, outcome });
    log(`\n[${id}] ${label}\n  outcome: ${outcome}\n  response: ${detail}`);
  }

  await probe('A', 'eth_call getter, no "from" (control)',
    () => outsider.send('eth_call', [{ to: address, data: callData }, 'latest']));
  await probe('B', 'eth_call getter, "from" = unrelated address (control)',
    () => outsider.send('eth_call', [{ from: ethers.Wallet.createRandom().address, to: address, data: callData }, 'latest']));
  await probe('C', 'eth_call getter, "from" = owner address, unsigned',
    () => outsider.send('eth_call', [{ from: owner.address, to: address, data: callData }, 'latest']));
  const slot = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], [owner.address, 0]));
  await probe('D', 'eth_getStorageAt on the mapping slot',
    () => outsider.send('eth_getStorageAt', [address, slot, 'latest']));
  await probe('E', 'eth_getTransactionByHash, calldata of the write',
    async () => (await outsider.send('eth_getTransactionByHash', [tx.hash])).input);
  await probe('F', 'eth_getLogs, event emitted by the write',
    async () => JSON.stringify(await outsider.send('eth_getLogs', [{ address,
      fromBlock: ethers.toQuantity(receipt.blockNumber), toBlock: ethers.toQuantity(receipt.blockNumber) }])));

  log('\nSUMMARY');
  for (const r of results) log(`  ${r.id}  ${r.outcome.padEnd(22)} ${r.label}`);
  log(`saved: ${file}`);
  writer.destroy(); outsider.destroy();
})().catch((e) => { console.error('FAILED:', e.shortMessage || e.message); process.exit(1); });
