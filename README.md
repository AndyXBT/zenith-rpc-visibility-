# Zenith EVM Testnet: what can a client without keys read?

## Result (one run, 2026-12-23, 12:37 UTC)
Chain ID 936486, client `reth/v2.6.0-73a3a00`. Run from Termux (android/arm64), Node.js v26.15.1.

| ID | Outcome |
|----|---------|
| A, B | reverted with `NotOwner` |
| C, D, E, F | dummy value visible |

A client holding no private key read the value in four ways. The `msg.sender` check did not keep the value confidential on this RPC. This is how public EVM JSON-RPC normally behaves; it is not reported here as a Zenith vulnerability.

- Contract: `0x728eeb7EaF726F7FF8F611FaD54156B6Fb99Ab32`
- Write tx: `0x7ba2e1e166aa49c63b5949303d531174c9aad7b0ce445c9062c9ea544371dac2` (block 7562)

See `results/`.

## Phase 2 (one run, 2026-12-23, 12:44 UTC)
| ID | Probe | Outcome |
|----|-------|---------|
| P1 | `txpool_content` | not allowed on this RPC |
| P2 | `eth_getTransactionByHash` on an unmined transaction | dummy value visible |
| T1-T4 | `debug_traceTransaction`, `trace_transaction`, `debug_getRawTransaction`, `debug_traceCall` | not allowed on this RPC |
| E1, E2 | read data encrypted by the app (AES-256-GCM) | ciphertext visible, plaintext not in response |
| E3, E4 | decrypt with random key / real key | fails / matches |

- P2 used a hash the tester already knew. It does not show that an outsider can discover unmined transactions.
- The transaction was held with a nonce gap, so this is a queued transaction, not an ordinary pending one.
- E1-E4 show an application-side technique, not a Zenith feature. Sender, contract and input length stayed visible.
- Method filtering on this RPC does not hide data that standard methods return (C-F).

## Question
A contract restricts a getter with `msg.sender`. On the public Zenith EVM Testnet RPC, can a client holding no key still read the value?

## Probes (`scripts/3-visibility.js`)
| ID | Method |
|----|--------|
| A, B | `eth_call` with no `from` / an unrelated `from` (controls) |
| C | `eth_call` with `from` set to the owner, unsigned |
| D | `eth_getStorageAt` |
| E | `eth_getTransactionByHash` (calldata) |
| F | `eth_getLogs` (the contract deliberately emits the value) |

A network or RPC failure is reported as `ERROR (inconclusive)`, never as "private".

## Versions
ethers 6.13.4 (pinned), solc 0.8.26 (`evmVersion: paris`, prebuilt in `build/`). Each result file records the Node.js version and platform.

## Steps to reproduce (Termux on Android, or any machine with Node.js)
    pkg install -y nodejs-lts unzip     # Termux only
    npm install
    npm run status                      # read-only
    npm run wallet                      # creates a throwaway test wallet
    # fund the printed address: https://explorer.testnet.zenith.network/faucet
    npm run visibility
    npm run phase2

Outputs are written to `results/`. `test-wallet.json` holds a private key: it is git-ignored; never commit or share it, and never use a real wallet.

Optional rebuild of the contracts: `npm install --no-save solc@0.8.26 && node scripts/compile.js && node scripts/compile-cipherbox.js`

## Limitations
- Small test contracts, dummy values, one run per phase.
- All three files in `results/` are the files written by the scripts on the test device. Long responses are truncated by the script itself.
- Block explorer views were not checked.
- Covers only the public testnet JSON-RPC of Zenith EVM.
- Does not test Daml or Canton-side privacy (no Canton participant), Gateway, private Zenith Stack deployments, or any mainnet.
- Does not show what Zenith validators or the operator can see.
- The "outsider" is a separate connection from the same device and IP address.
- A script cannot prove that a mainnet does not exist.
- Public sources disagree on the chain ID (936485 / 936486); the script records what the node returns.
