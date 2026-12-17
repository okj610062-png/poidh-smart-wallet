# poidh smart — smart-wallet-friendly frontend for poidh

> Built for [poidh bounty #1608](https://poidh.xyz/base/bounty/1608) — "Build a smart wallet-friendly poidh frontend".

**Fund and manage poidh bounties from your smart wallet — no contract changes, fully non-custodial.**

- Live app: https://okj610062-png.github.io/poidh-smart-wallet/
- Bounty: https://poidh.xyz/base/bounty/1608
- Poidh contracts are untouched: `PoidhV3` on Base `0x5555Fa783936C260f77385b4E153B9725feF1719`, claim NFT `0x27E117Cc9A8DA363442e7Bd0618939E3EEEACF6A`.

---

## The problem

PoidhV3 enforces `msg.sender == tx.origin` on bounty creation. A smart
contract wallet (Safe, ERC-4337 account, …) reverts with
`ContractsCannotCreateBounties()` (selector `0x4b087ad8`) — even when the
human behind it approves every transaction. poidh's own frontend simply
blocks these wallets from creating bounties.

## The compatibility layer

The app classifies the connected wallet with `eth_getCode` and routes it:

| Wallet type | Detection | What the app allows |
|---|---|---|
| Plain EOA | `code == 0x` | everything (create, claim, accept, vote, withdraw) |
| **EIP-7702 delegated account** | `code` starts with `0xef0100` | everything — **natively** |
| Safe / ERC-4337 / any contract | other bytecode | read + manage guidance (creation is impossible without contract changes) |

**Why EIP-7702 needs no intermediary:** a 7702 account *is* an EOA. The
delegation designator makes the EVM execute the delegated code inside the
EOA's own frame, so `msg.sender == tx.origin ==` the account address still
holds. PoidhV3 cannot tell the difference — the compatibility layer is
invisible, exactly what the bounty asks for. No relayers, no operator keys,
no custodians, no contract changes.

**What about Safe / 4337?** Creation is gated by the protocol itself
(`msg.sender == tx.origin`), so *any* solution that lets a pure contract
wallet create would require either a protocol change (forbidden by the
bounty) or a trusted relayer/operator (custodial trust — which we refuse).
The app therefore classifies those wallets honestly, offers read-only
management of existing bounties, and explains the tradeoff instead of
hiding it. This is a deliberate security decision, documented above rather
than papered over.

**NFT delivery:** on `acceptClaim`, PoidhV3 itself transfers the winning
claim NFT to the bounty issuer. When the issuer is a 7702 smart account,
the NFT lands in that account with zero extra steps.

## Flow

1. **Draft** — paste a poidh draft URL (`https://poidh.xyz/d/<cid>`). The
   app resolves the CID from IPFS (no backend) and renders the bounty spec.
2. **Wallet** — connect via EIP-1193, switch chain (Base / Arbitrum /
   Mainnet), wallet is auto-classified as above.
3. **Create** — one signature builds `createSoloBounty` / `createOpenBounty`
   calldata with the draft's title, description and ETH amount
   (EIP-5792 `wallet_sendCalls` when available, else `eth_sendTransaction`).
   The new bounty id is read from `bountyCounter()` and linked on poidh.xyz
   (frontend id = on-chain id + offset: Base +986, Arbitrum +180, Mainnet 0).
4. **Manage** — list claims (`bountyClaims` + `claims`), accept a claim
   (`acceptClaim`, or `submitClaimForVote` when external contributors
   exist — checked via `everHadExternalContributor`), vote
   (`voteClaim`), resolve (`resolveVote`), cancel, and withdraw
   (`withdraw()` with `pendingWithdrawals` balance shown).

Every write action shows an explicit confirmation describing the exact
call, value and contract before anything is signed.

## Security assumptions & tradeoffs

- **No intermediary accounts, no delegation to third parties, no relayers,
  no modules.** The only "mechanism" is client-side wallet classification
  and calldata construction. Nothing ever holds a key but the user's wallet.
- The app talks directly to the user's RPC provider (`window.ethereum`);
  there is no backend at all — it is a static site.
- Draft resolution uses public IPFS gateways with fallbacks; a hostile or
  unavailable gateway can only affect the *preview* of a draft, never funds
  (the signed calldata is always shown to the user before signing).
- Frontend bounty ids are computed with the documented v2 offsets; the app
  verifies the created bounty on-chain via `bounties(id)` before linking.

## Evidence — end-to-end lifecycle on a Base mainnet fork

`test/LifecycleE2E.t.sol` + `e2e_fork.sh` run the **full lifecycle against
the real, unmodified PoidhV3 deployment** on a fork of Base mainnet
(block ~71.7M) with real signed transactions:

```
bounty 628 created + funded 0.005 ETH by issuer        ✓ (tx 0x6911f0…cd89)
claim 5490 submitted by second EOA                     ✓ (tx 0xb122cb…db3f8)
acceptClaim by issuer                                  ✓ (tx 0xadacb4…442)
winning claim NFT ownerOf(5490) == issuer              ✓ REQUIREMENT MET
claimant withdraw() -> 0.004875 ETH (2.5% fee deducted) ✓
Safe-style contract wallet create -> ContractsCannotCreateBounties() ✓
```

Run it yourself:

```bash
# needs foundry (cast/forge/anvil) and an RPC for Base mainnet
anvil --fork-url https://mainnet.base.org &   # in one terminal
bash e2e_fork.sh                              # in another
```

The forge suite additionally documents the gate behaviour:

```bash
forge test --fork-url https://mainnet.base.org --match-contract LifecycleE2ETest -vv
```

## Setup & testing

No build step, no dependencies:

```bash
cd app
python3 -m http.server 8080    # or any static file server
# open http://localhost:8080
```

The app is plain HTML + native ES modules; `src/keccak.js` is a compact
pure-JS keccak-256 used for selectors, `src/abi.js` is a hand-rolled ABI
codec (only the types PoidhV3 uses).

## Supported wallets

- Any EIP-1193 browser wallet: MetaMask, Rabby, Rainbow, Coinbase Wallet,
  Frame, etc.
- EIP-7702 delegated accounts (Coinbase Smart Wallet, Ambire, Biconomy,
  Pimlico-7702 accounts, …) — detected and fully supported.
- Safe / ERC-4337 — detected, read + manage guidance, creation explained
  as protocol-gated (see above).

## Architecture

```
app/
  index.html        single-page app (no framework, no CDN)
  src/keccak.js     pure-JS keccak-256 (selectors)
  src/abi.js        minimal ABI encode/decode for PoidhV3
  src/app.js        UI logic: draft resolution, wallet classification,
                    create/manage/vote/withdraw flows, error decoding
  src/styles.css    "onchain bounty terminal" theme, responsive
  manifest.json     PWA manifest
test/               forge fork tests (gate behaviour + lifecycle)
e2e_fork.sh         reproducible full-lifecycle proof script
```

## Links

- Bounty #1608: https://poidh.xyz/base/bounty/1608
- poidh docs: https://docs.poidh.xyz
- PoidhV3 (Base): `0x5555Fa783936C260f77385b4E153B9725feF1719`
- PoidhClaimNFT (Base): `0x27E117Cc9A8DA363442e7Bd0618939E3EEEACF6A`

---

*Open source (MIT). No funds ever pass through this project — every
transaction is signed by the user's own wallet against the untouched
poidh protocol contracts.*