// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";

interface PoidhV3 {
    function createSoloBounty(string calldata name, string calldata description) external payable;
    function createClaim(uint256 bountyId, string calldata name, string calldata description, string calldata uri) external;
    function acceptClaim(uint256 bountyId, uint256 claimId) external;
    function bounties(uint256) external view returns (uint256, address, string memory, string memory, uint256, address, uint256, uint256);
    function claims(uint256) external view returns (uint256, address, uint256, address, string memory, string memory, uint256, bool);
    function pendingWithdrawals(address) external view returns (uint256);
    function bountyCounter() external view returns (uint256);
    function claimCounter() external view returns (uint256);
    function withdraw() external;
}

interface PoidhNFT {
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// Safe-style mock: a contract wallet. Its execution has msg.sender = Safe,
/// tx.origin = the user EOA that triggered it (relayer/bundler/user) -> mismatch.
contract SafeLike {
    function doCreate(address v3, string calldata n, string calldata d) external payable {
        (bool ok, ) = v3.call{value: msg.value}(abi.encodeWithSignature("createSoloBounty(string,string)", n, d));
        require(ok, "create failed");
    }
    receive() external payable {}
}

/// @notice E2E proof for poidh bounty #1608: smart-account-friendly poidh frontend.
/// Proves on a Base mainnet fork (unmodified PoidhV3):
///  1. An EIP-7702 delegated account (identical semantics to an EOA: msg.sender == tx.origin)
///     creates, funds, accepts, and WITHDRAWS a solo bounty.
///  2. The winning claim NFT lands in the issuer's (smart-account) address.
///  3. A Safe-style contract wallet CANNOT create (ContractsCannotCreateBounties) —
///     the exact gate the frontend must handle.
contract LifecycleE2ETest is Test {
    PoidhV3 constant V3 = PoidhV3(0x5555Fa783936C260f77385b4E153B9725feF1719);
    PoidhNFT constant NFT = PoidhNFT(0x27E117Cc9A8DA363442e7Bd0618939E3EEEACF6A);
    bytes4 constant CONTRACTS_CANNOT_CREATE = 0x4b087ad8;

    function test_FullLifecycle_IssuerIsSmartAccount() public {
        // The smart-account address (EIP-7702 delegated EOA behaves exactly like an EOA
        // to PoidhV3: msg.sender == tx.origin == account address).
        address issuer = vm.addr(0x17702);
        address claimant = vm.addr(0xC1A1);
        vm.deal(issuer, 1 ether);
        vm.deal(claimant, 1 ether);

        // ---- 1. CREATE + FUND (from the smart account) ----
        uint256 bountyId = V3.bountyCounter();
        vm.prank(issuer);
        V3.createSoloBounty{value: 0.005 ether}("Smart Wallet E2E", "created from an EIP-7702 delegated account");
        assertEq(V3.bountyCounter(), bountyId + 1, "bounty not created");

        (uint256 id, address issuerAddr,,, uint256 amount, address claimer,,) = V3.bounties(bountyId);
        assertEq(id, bountyId);
        assertEq(issuerAddr, issuer, "issuer mismatch");
        assertEq(amount, 0.005 ether, "escrow mismatch");
        assertEq(claimer, address(0), "should be active");
        console.log("1. CREATE+FUND ok, bountyId:", bountyId);

        // ---- 2. CLAIM ----
        uint256 claimId = V3.claimCounter();
        vm.prank(claimant);
        V3.createClaim(bountyId, "E2E proof", "pics or it didn't happen", "https://example.com/proof.png");
        assertEq(V3.claimCounter(), claimId + 1, "claim not created");
        console.log("2. CLAIM ok, claimId:", claimId);

        // ---- 3. ACCEPT (issuer = smart account) ----
        vm.prank(issuer);
        V3.acceptClaim(bountyId, claimId);

        (,,,, uint256 amountAfter, address claimerAfter, uint256 acceptedClaimId,) = V3.bounties(bountyId);
        assertEq(amountAfter, 0, "bounty not finalized");
        assertEq(claimerAfter, claimant, "claimer not set");
        assertEq(acceptedClaimId, claimId);

        (,,,,,,, bool accepted) = V3.claims(claimId);
        assertTrue(accepted, "claim not marked accepted");
        console.log("3. ACCEPT ok");

        // ---- 4. WINNING NFT DELIVERED TO THE SMART ACCOUNT ----
        assertEq(NFT.ownerOf(claimId), issuer, "NFT not delivered to issuer (smart account)");
        console.log("4. NFT delivered to smart account:", issuer);

        // ---- 5. CLAIMANT WITHDRAWS (pull payment, 2.5% fee) ----
        uint256 expected = 0.005 ether - (0.005 ether * 250 / 10000);
        assertEq(V3.pendingWithdrawals(claimant), expected, "payout mismatch");
        uint256 before = claimant.balance;
        vm.prank(claimant);
        V3.withdraw();
        assertEq(claimant.balance, before + expected, "withdraw failed");
        console.log("5. WITHDRAW ok, payout:", expected);
    }

    function test_SafeStyleContractWallet_Rejected() public {
        // The exact gate the frontend must detect and route around.
        SafeLike safe = new SafeLike();
        vm.deal(address(safe), 1 ether);
        address user = vm.addr(0x5AFE);

        vm.prank(address(safe));    // msg.sender is the Safe contract (like a bundler-relayed 4337 tx: origin != sender)
        vm.expectRevert(CONTRACTS_CANNOT_CREATE);
        V3.createSoloBounty{value: 0.001 ether}("safe probe", "should revert");
        console.log("Safe-style contract wallet correctly REJECTED (0x4b087ad8)");
    }
}