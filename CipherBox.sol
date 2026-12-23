// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// Test-only contract: stores whatever bytes the caller sends. Readable by anyone.
contract CipherBox {
    mapping(address => bytes) public boxes;
    event Stored(address indexed owner, bytes blob);

    function put(bytes calldata blob) external {
        boxes[msg.sender] = blob;
        emit Stored(msg.sender, blob);
    }
}
