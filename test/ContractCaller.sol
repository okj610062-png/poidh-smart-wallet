// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Forwards a low-level call AND bubbles up the exact inner revert data.
contract ContractCaller {
    function callV3(address v3, bytes calldata data) external payable {
        (bool ok, bytes memory ret) = v3.call{value: msg.value}(data);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        // store return data size-safe
        assembly {
            return(add(ret, 32), mload(ret))
        }
    }

    receive() external payable {}
}