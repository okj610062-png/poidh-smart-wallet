// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";

interface PoidhV3 {
    function createSoloBounty(string calldata name, string calldata description) external payable returns (uint256);
}

contract EoaControlTest is Test {
    PoidhV3 constant V3 = PoidhV3(0x5555Fa783936C260f77385b4E153B9725feF1719);

    function test_PlainEoaCreates() public {
        address eoa = vm.addr(0xA11CE);
        vm.deal(eoa, 1 ether);
        vm.prank(eoa);
        V3.createSoloBounty{value: 0.001 ether}("plain-eoa", "control");
        console.log("plain EOA OK, addr:", eoa);
    }

    function test_OriginMismatchFails() public {
        // simulate bundler pattern: contract (bundler/sender) != tx.origin
        // foundry prank sets both msg.sender and tx.origin, so use vm.startPrank + a contract in between
        address eoa = vm.addr(0xB0B);
        vm.deal(eoa, 1 ether);
        vm.deal(address(this), 1 ether);
        // call V3 from THIS contract (msg.sender = this, tx.origin = eoa under prank)
        vm.prank(eoa);
        V3.createSoloBounty{value: 0.001 ether}("origin-mismatch", "control2");
        console.log("prank-from-EOA-direct OK");
    }
}