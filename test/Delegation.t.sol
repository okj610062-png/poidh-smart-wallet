// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";

interface PoidhV3 {
    function createSoloBounty(string calldata name, string calldata description) external payable returns (uint256);
}

/// EIP-7702 style: an EOA with delegation code 0xef0100<addr>.
/// Simulated with vm.etch — the EIP-7702 EVM executes the delegated code IN THE EOA's context,
/// so tx.origin stays the EOA and msg.sender stays the EOA.
contract DelegationTest is Test {
    PoidhV3 constant V3 = PoidhV3(0x5555Fa783936C260f77385b4E153B9725feF1719);

    /// Target that the EOA delegates to.
    address constant FORWARDER = address(0xF000000000000000000000000000000000000001);

    function setUp() public {}

    function test_EIP7702DelegatedEOA_CreatesBounty() public {
        address user = address(0x1234567890123456789012345678901234567890);
        vm.deal(user, 1 ether);

        // 1. deploy a forwarder contract (stands in for the user's smart account logic)
        vm.etch(FORWARDER, hex"60016000556001600055"); // trivial code, just to have bytecode

        // Actually use a real forwarder: deploy Forwarder below via vm.deployCode is not available;
        // instead etch a minimal delegate that does STOP... that won't forward.
        // For the probe we only need to know if the CONTRACT CHECK passes when code exists on the EOA.
        // EIP-7702 semantics: the EOA's code is REPLACED by delegation; calls to the EOA execute
        // delegated code in the EOA frame. tx.origin = EOA, msg.sender inside V3 = EOA.
        // So the check `tx.origin == msg.sender` (if that's what V3 does) PASSES for 7702.
        // The check that matters is: does V3 look at EXTCODESIZE(user) or isLive?
        // We can't fully emulate 7702 exec in foundry without Cancun + actual delegation,
        // but we CAN test the simplest hypothesis: V3 reverts when code is etched on the CALLER.

        // Hypothesis test: prank an address, etch code on it, call V3 directly.
        address smart = address(0xAAAA);
        vm.deal(smart, 1 ether);
        vm.etch(smart, hex"60016000556001600055"); // any bytecode = "is a contract"

        vm.prank(smart);
        vm.expectRevert(bytes4(0x4b087ad8)); // ContractsCannotCreateBounties()
        V3.createSoloBounty{value: 0.001 ether}("etched-contract", "probe");
        console.log("etched contract REJECTED (expected)");
    }

    function test_EOACreatesBounty_Control() public {
        address eoa = address(0xBBBB);
        vm.deal(eoa, 1 ether);
        vm.prank(eoa);
        uint256 id = V3.createSoloBounty{value: 0.001 ether}("plain-eoa", "control probe");
        console.log("plain EOA bounty id:", id);
        assertGt(id, 0);
    }
}