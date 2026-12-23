// Optional: rebuild build/OwnerNote.json. Needs: npm install --no-save solc@0.8.26
const fs = require('fs'), path = require('path'), solc = require('solc');
const root = path.join(__dirname, '..');
const input = {
  language: 'Solidity',
  sources: { 'OwnerNote.sol': { content: fs.readFileSync(path.join(root, 'contracts/OwnerNote.sol'), 'utf8') } },
  settings: { evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
if ((out.errors || []).some((e) => e.severity === 'error')) { console.error(out.errors); process.exit(1); }
const c = out.contracts['OwnerNote.sol'].OwnerNote;
fs.writeFileSync(path.join(root, 'build/OwnerNote.json'),
  JSON.stringify({ compiler: solc.version(), evmVersion: 'paris', abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }, null, 2) + '\n');
console.log('built with', solc.version());
