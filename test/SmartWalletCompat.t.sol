// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";
import {ContractCaller} from "./ContractCaller.sol";

interface PoidhV3 {
    function createSoloBounty(string calldata name, string calldata description) external payable returns (uint256);
}

/// @notice Probe: does PoidhV3 on Base mainnet reject a CONTRACT caller (smart wallet)?
contract SmartWalletCompatTest is Test {
    PoidhV3 constant V3 = PoidhV3(0x5555Fa783936C260f77385b4E153B9725feF1719);
    address eoa;

    function setUp() public {
        eoa = makeAddr("issuer");
    }

    function test_ContractCallerCreatesBounty() public {
        ContractCaller c = new ContractCaller();
        vm.deal(address(c), 1 ether);
        vm.deal(eoa, 1 ether);

        bytes memory data = abi.encodeCall(PoidhV3.createSoloBounty, ("probe-bounty", "smart wallet compat probe"));

        vm.prank(eoa);
        (bool ok, bytes memory ret) = address(c).call{value: 0.001 ether}(
            abi.encodeWithSignature("callV3(address,bytes)", address(V3), data)
        );

        console.log("contract call ok:", ok);
        if (!ok) {
            // unwrap the outer revert("v3 call reverted") — instead capture inner revert via try/catch below
            console.log("outer revert data:");
            console.logBytes(ret);
        } else {
            console.log("SUCCESS - contract caller was accepted!");
            console.logBytes(ret);
        }
    }

    /// @dev Same probe but bubbles the inner revert reason up
    function test_BubbleInnerRevert() public {
        ContractCaller c = new ContractCaller();
        vm.deal(address(c), 1 ether);
        vm.deal(eoa, 1 ether);
        bytes memory data = abi.encodeCall(PoidhV3.createSoloBounty, ("probe-bounty", "smart wallet compat probe"));

        vm.expectRevert();
        vm.prank(eoa);
        (bool ok, ) = address(c).call{value: 0.001 ether}(
            abi.encodeWithSignature("callV3(address,bytes)", address(V3), data)
        );
        console.log("ok:", ok);
    }
}