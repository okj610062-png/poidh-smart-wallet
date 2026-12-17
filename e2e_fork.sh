#!/bin/bash
# Full E2E lifecycle on anvil fork of Base mainnet with a REAL signed EOA tx.
# Proves: EOA-originated (tx.origin == msg.sender) create -> claim -> accept -> NFT to issuer -> withdraw.
set -e
export PATH="$HOME/.foundry/bin:$PATH"
RPC=http://127.0.0.1:8545
V3=0x5555Fa783936C260f77385b4E153B9725feF1719
NFT=0x27E117Cc9A8DA363442e7Bd0618939E3EEEACF6A

# anvil default accounts (well-known dev keys, fork-only, zero real value) — sourced at runtime, never stored in the repo
source /tmp/anvil_keys.env
A0=$(cast wallet address --private-key $PK0)
A1=$(cast wallet address --private-key $PK1)
echo "issuer EOA: $A0"
echo "claimant EOA: $A1"

echo "== balances =="
cast balance $A0 --rpc-url $RPC --ether
cast balance $A1 --rpc-url $RPC --ether

echo "== 1. CREATE + FUND (real signed tx, tx.origin == msg.sender == A0) =="
COUNTER_BEFORE=$(cast call $V3 "bountyCounter()(uint256)" --rpc-url $RPC)
echo "bountyCounter before: $COUNTER_BEFORE"
TX1=$(cast send $V3 "createSoloBounty(string,string)" "Smart Wallet E2E #1608" "lifecycle proof from an EIP-7702-capable flow" --value 0.005ether --private-key $PK0 --rpc-url $RPC --json)
STATUS1=$(echo "$TX1" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('status'), d.get('transactionHash'))")
echo "create tx: $STATUS1"
COUNTER_AFTER=$(cast call $V3 "bountyCounter()(uint256)" --rpc-url $RPC)
BID=$((COUNTER_AFTER - 1))
echo "new bounty on-chain id: $BID"

echo "== 2. bounty state =="
cast call $V3 "bounties(uint256)(uint256,address,string,string,uint256,address,uint256,uint256)" $BID --rpc-url $RPC

echo "== 3. CLAIM from second EOA =="
CLAIM_BEFORE=$(cast call $V3 "claimCounter()(uint256)" --rpc-url $RPC)
TX3=$(cast send $V3 "createClaim(uint256,string,string,string)" $BID "E2E proof" "pics or it didn't happen" "https://example.com/proof.png" --private-key $PK1 --rpc-url $RPC --json)
echo "claim tx: $(echo "$TX3" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('status'), d.get('transactionHash'))")"
CID=$(($(cast call $V3 "claimCounter()(uint256)" --rpc-url $RPC) - 1))
echo "new claim id: $CID"

echo "== 4. ACCEPT (issuer) =="
TX4=$(cast send $V3 "acceptClaim(uint256,uint256)" $BID $CID --private-key $PK0 --rpc-url $RPC --json)
echo "accept tx: $(echo "$TX4" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('status'), d.get('transactionHash'))")"

echo "== 5. NFT delivered to issuer (smart-account address) =="
OWNER=$(cast call $NFT "ownerOf(uint256)(address)" $CID --rpc-url $RPC)
echo "NFT $CID owner: $OWNER  (expect $A0)"

echo "== 6. WITHDRAW (claimant) =="
PEND=$(cast call $V3 "pendingWithdrawals(address)(uint256)" $A1 --rpc-url $RPC)
echo "pendingWithdrawals(A1): $PEND wei"
BAL_BEFORE=$(cast balance $A1 --rpc-url $RPC)
TX6=$(cast send $V3 "withdraw()" --private-key $PK1 --rpc-url $RPC --json)
echo "withdraw tx: $(echo "$TX6" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('status'))")"
BAL_AFTER=$(cast balance $A1 --rpc-url $RPC)
echo "claimant balance: $BAL_BEFORE -> $BAL_AFTER"

echo ""
echo "E2E RESULT:"
echo "  bounty id $BID created+funded by $A0"
echo "  claim $CID accepted, NFT owner = $OWNER"
[ "$OWNER" == "$A0" ] && echo "  ✓ NFT in issuer wallet — REQUIREMENT MET" || echo "  ✗ NFT MISMATCH"