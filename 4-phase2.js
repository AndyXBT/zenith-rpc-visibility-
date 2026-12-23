// Phase 2: (1) txpool visibility, (2) debug/trace methods, (3) app-layer encryption comparison.
const crypto = require('crypto');
const { ethers, fs, path, ROOT, provider, guardChain, logger } = require('./common');
const note = require('../build/OwnerNote.json');
const box = require('../build/CipherBox.json');

const rand = () => ethers.encodeBytes32String('DUMMY-' + crypto.randomBytes(8).toString('hex'));
const short = (s) => (s.length > 600 ? `${s.slice(0, 600)}... [${s.length} chars, truncated here]` : s);

(async () => {
  const writer = provider();
  const { log, file } = logger('4-phase2');
  log(`chain id: ${await guardChain(writer)}`);
  const saved = JSON.parse(fs.readFileSync(path.join(ROOT, 'test-wallet.json'), 'utf8'));
  const owner = new ethers.Wallet(saved.privateKey, writer);
  const outsider = provider(); // separate connection, no key
  const results = [];
  const record = (id, outcome, label) => { results.push({ id, outcome, label }); log(`\n[${id}] ${label}\n  outcome: ${outcome}`); };

  // Call an RPC method as the outsider and keep "method missing" apart from other failures.
  async function ask(method, params) {
    try {
      const res = await outsider.send(method, params);
      return { ok: true, res, text: JSON.stringify(res) ?? 'null' };
    } catch (e) {
      const code = e.info?.error?.code ?? e.error?.code;
      const message = e.info?.error?.message ?? e.error?.message ?? e.shortMessage ?? e.message;
      return { ok: false, missing: code === -32601 || /does not exist|not available|method not found/i.test(message), text: `code ${code}: ${message}` };
    }
  }
  const classify = (r, needle) => {
    if (!r.ok) return r.missing ? 'METHOD NOT AVAILABLE' : 'ERROR (inconclusive)';
    return r.text.toLowerCase().includes(needle.toLowerCase()) ? 'VALUE VISIBLE' : 'VALUE NOT IN RESPONSE';
  };

  log('\n=== setup ===');
  const c = await new ethers.ContractFactory(note.abi, note.bytecode, owner).deploy();
  await c.deploymentTransaction().wait(1, 120000);
  const target = await c.getAddress();
  log(`OwnerNote: ${target}`);

  log('\n=== 1. transaction held in the txpool (nonce gap, so it cannot be mined yet) ===');
  const secret = rand();
  const needle = secret.slice(2);
  const nonce = await writer.send('eth_getTransactionCount', [owner.address, 'pending']).then(Number);
  const fee = await writer.getFeeData();
  const fees = { maxFeePerGas: fee.maxFeePerGas * 2n, maxPriorityFeePerGas: fee.maxPriorityFeePerGas };
  const held = await c.writeNote.populateTransaction(secret);
  const heldRaw = await owner.signTransaction(await owner.populateTransaction({ ...held, ...fees, nonce: nonce + 1, gasLimit: 120000n }));
  const heldHash = ethers.Transaction.from(heldRaw).hash;
  log(`dummy value: ${secret}\nheld tx: ${heldHash} (nonce ${nonce + 1}, current nonce ${nonce})`);
  await writer.send('eth_sendRawTransaction', [heldRaw]);
  try {
    for (const [id, method, params] of [
      ['P1', 'txpool_content', []],
      ['P2', 'eth_getTransactionByHash', [heldHash]],
    ]) {
      const r = await ask(method, params);
      record(id, classify(r, needle), `${method} while unmined`);
      // Print only our own entry: a full txpool can hold other users' transactions.
      const own = r.ok && r.res ? (method === 'txpool_content' ? r.res.queued?.[ethers.getAddress(owner.address)] ?? r.res.queued?.[owner.address.toLowerCase()] ?? null : r.res) : null;
      log(`  response: ${r.ok ? short(JSON.stringify(own)) : r.text}`);
    }
    const rc = await ask('eth_getTransactionReceipt', [heldHash]);
    log(`\nreceipt at this moment (null = still unmined): ${rc.text}`);
  } finally {
    // Fill the gap so the held transaction can be mined and nothing is left stuck.
    const filler = await owner.sendTransaction({ to: owner.address, value: 0n, nonce, ...fees });
    log(`gap filler tx: ${filler.hash}`);
  }
  const mined = await writer.waitForTransaction(heldHash, 1, 120000);
  log(`held tx mined in block ${mined.blockNumber}, status ${mined.status}`);

  log('\n=== 2. debug / trace methods ===');
  const iface = new ethers.Interface(note.abi);
  const readAsOwner = { from: owner.address, to: target, data: iface.encodeFunctionData('readNote', [owner.address]) };
  for (const [id, method, params] of [
    ['T1', 'debug_traceTransaction', [heldHash, { tracer: 'callTracer' }]],
    ['T2', 'trace_transaction', [heldHash]],
    ['T3', 'debug_getRawTransaction', [heldHash]],
    ['T4', 'debug_traceCall', [readAsOwner, 'latest', { tracer: 'callTracer' }]],
  ]) {
    const r = await ask(method, params);
    record(id, classify(r, needle), method);
    log(`  response: ${short(r.text)}`);
  }

  log('\n=== 3. comparison: AES-256-GCM applied by the application before sending ===');
  const key = crypto.randomBytes(32); // kept in memory only, never sent or printed
  const iv = crypto.randomBytes(12);
  const plain = Buffer.from('DUMMY-PLAINTEXT-' + crypto.randomBytes(8).toString('hex'));
  const enc = crypto.createCipheriv('aes-256-gcm', key, iv);
  const blob = Buffer.concat([iv, enc.update(plain), enc.final(), enc.getAuthTag()]);
  const b = await new ethers.ContractFactory(box.abi, box.bytecode, owner).deploy();
  await b.deploymentTransaction().wait(1, 120000);
  const boxAddr = await b.getAddress();
  const tx = await b.put(blob);
  await tx.wait(1, 120000);
  log(`CipherBox: ${boxAddr}\nput tx: ${tx.hash}\nplaintext (dummy): ${plain.toString('hex')}\nblob sent: ${blob.toString('hex')}`);

  const bi = new ethers.Interface(box.abi);
  const got = await ask('eth_call', [{ to: boxAddr, data: bi.encodeFunctionData('boxes', [owner.address]) }, 'latest']);
  const tr = await ask('eth_getTransactionByHash', [tx.hash]);
  for (const [id, r, label] of [['E1', got, 'getter read'], ['E2', tr, 'transaction calldata']]) {
    record(id, classify(r, blob.toString('hex')).replace('VALUE', 'CIPHERTEXT'), `${label}: ciphertext`);
    log(`  plaintext in response: ${r.text.includes(plain.toString('hex'))}`);
  }
  if (tr.ok) log(`  also visible: from ${tr.res.from}, to ${tr.res.to}, input ${(tr.res.input.length - 2) / 2} bytes`);

  const open = (data, k) => {
    const d = crypto.createDecipheriv('aes-256-gcm', k, data.subarray(0, 12));
    d.setAuthTag(data.subarray(data.length - 16));
    return Buffer.concat([d.update(data.subarray(12, data.length - 16)), d.final()]);
  };
  if (got.ok) {
    const fetched = Buffer.from(bi.decodeFunctionResult('boxes', got.res)[0].slice(2), 'hex');
    let wrong;
    try { open(fetched, crypto.randomBytes(32)); wrong = 'DECRYPTED'; } catch { wrong = 'DECRYPTION FAILED'; }
    record('E3', wrong, 'decrypt fetched blob with a random key');
    record('E4', open(fetched, key).equals(plain) ? 'DECRYPTED, matches' : 'MISMATCH', 'decrypt fetched blob with the real key');
  }

  log('\nSUMMARY');
  for (const r of results) log(`  ${r.id}  ${r.outcome.padEnd(24)} ${r.label}`);
  log(`saved: ${file}`);
  writer.destroy(); outsider.destroy();
})().catch((e) => { console.error('FAILED:', e.shortMessage || e.message); process.exit(1); });
