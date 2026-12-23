// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// Test-only contract. Store dummy data, never real data.
contract OwnerNote {
    mapping(address => bytes32) private notes; // storage slot 0
    error NotOwner();
    event NoteWritten(address indexed owner, bytes32 note);

    function writeNote(bytes32 note) external {
        notes[msg.sender] = note;
        emit NoteWritten(msg.sender, note);
    }

    function readNote(address owner) external view returns (bytes32) {
        if (msg.sender != owner) revert NotOwner();
        return notes[owner];
    }
}
