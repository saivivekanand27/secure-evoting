// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

contract EVoteLedger is Ownable, AccessControl {
    uint256 public constant MAX_BATCH_SIZE = 50;
    uint256 public constant CIPHERTEXT_LENGTH = 384;
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");
    bytes32 public constant AUDITOR_ROLE = keccak256("AUDITOR_ROLE");
    mapping(bytes32 electionId => bool) public electionRegistered;
    mapping(bytes32 electionId => bool) public electionFinalized;

    mapping(bytes32 electionId => bool closed) public electionClosed;
    mapping(bytes32 electionId => uint256 count) public expectedBallots;
    mapping(bytes32 electionId => uint256 count) public ballotsRecorded;
    mapping(bytes32 electionId => bytes32 head) public chainHead;
    mapping(bytes32 electionId => bytes32 hash) public tallyHash;
    mapping(bytes32 electionId => mapping(bytes32 nullifier => bool used)) public nullifierUsed;

    event ElectionClosed(bytes32 indexed electionId, uint256 expectedBallots);
    event ElectionFinalized(bytes32 indexed electionId, bytes32 ballotSetHash, bytes32 chainHead);
    event BallotRecorded(
        bytes32 indexed electionId,
        uint256 index,
        bytes32 ballotHash,
        bytes32 nullifier,
        bytes ciphertext,
        bytes32 chainHead
    );
    event TallyAnchored(bytes32 indexed electionId, bytes32 ballotSetHash, bytes32 chainHead);

    constructor() Ownable(msg.sender) {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(RELAYER_ROLE, msg.sender);
        _grantRole(AUDITOR_ROLE, msg.sender);
    }

    function registerElection(bytes32 electionId) external onlyRole(RELAYER_ROLE) {
        require(electionId != bytes32(0), "invalid election id");
        require(!electionRegistered[electionId], "election already registered");
        require(!electionClosed[electionId] && !electionFinalized[electionId], "election already started");
        electionRegistered[electionId] = true;
        emit ElectionRegistered(electionId);
    }

    event ElectionRegistered(bytes32 indexed electionId);

    function reRegisterElection(bytes32 electionId) external onlyRole(RELAYER_ROLE) {
        require(electionRegistered[electionId], "election not registered");
        require(!electionClosed[electionId] && !electionFinalized[electionId] && ballotsRecorded[electionId] == 0, "reregistration locked");
    }

    function closeElection(bytes32 electionId, uint256 expectedBallotCount) external onlyRole(RELAYER_ROLE) {
        require(electionId != bytes32(0), "invalid election id");
        require(electionRegistered[electionId], "election not registered");
        require(!electionFinalized[electionId], "election finalized");

        if (electionClosed[electionId]) {
            require(expectedBallots[electionId] == expectedBallotCount, "ballot count changed");
            return;
        }

        electionClosed[electionId] = true;
        expectedBallots[electionId] = expectedBallotCount;
        emit ElectionClosed(electionId, expectedBallotCount);
    }

    function recordBallots(
        bytes32 electionId,
        uint256[] calldata indexes,
        bytes32[] calldata ballotHashes,
        bytes32[] calldata nullifiers,
        bytes[] calldata ciphertexts
    ) external onlyRole(RELAYER_ROLE) {
        require(electionRegistered[electionId], "election not registered");
        require(!electionFinalized[electionId], "election finalized");
        uint256 batchSize = indexes.length;
        require(batchSize > 0 && batchSize <= MAX_BATCH_SIZE, "invalid batch size");
        require(
            ballotHashes.length == batchSize &&
                nullifiers.length == batchSize &&
                ciphertexts.length == batchSize,
            "array length mismatch"
        );

        for (uint256 i = 0; i < batchSize; i++) {
            _recordBallot(
                electionId,
                indexes[i],
                ballotHashes[i],
                nullifiers[i],
                ciphertexts[i]
            );
        }
    }

    function _recordBallot(
        bytes32 electionId,
        uint256 index,
        bytes32 ballotHash,
        bytes32 nullifier,
        bytes calldata ciphertext
    ) private {
        require(index == ballotsRecorded[electionId], "ballot index is not sequential");
        if (electionClosed[electionId]) {
            require(index < expectedBallots[electionId], "too many ballots");
        }
        require(nullifier != bytes32(0), "invalid nullifier");
        require(!nullifierUsed[electionId][nullifier], "nullifier already used");
        require(ciphertext.length == CIPHERTEXT_LENGTH, "invalid ciphertext length");
        require(sha256(ciphertext) == ballotHash, "ciphertext hash mismatch");

        nullifierUsed[electionId][nullifier] = true;
        bytes32 nextHead = keccak256(
            abi.encodePacked(
                chainHead[electionId],
                electionId,
                index,
                ballotHash,
                nullifier,
                keccak256(ciphertext)
            )
        );
        chainHead[electionId] = nextHead;
        ballotsRecorded[electionId] = index + 1;

        emit BallotRecorded(electionId, index, ballotHash, nullifier, ciphertext, nextHead);
    }

    function anchorTally(bytes32 electionId, bytes32 ballotSetHash) external onlyRole(RELAYER_ROLE) {
        require(electionClosed[electionId], "election is not closed");
        require(ballotsRecorded[electionId] == expectedBallots[electionId], "ballots are incomplete");
        require(ballotSetHash != bytes32(0), "invalid ballot set hash");
        require(!electionFinalized[electionId], "election finalized");

        bytes32 existingHash = tallyHash[electionId];
        if (existingHash != bytes32(0)) {
            require(existingHash == ballotSetHash, "tally hash changed");
            return;
        }

        tallyHash[electionId] = ballotSetHash;
        electionFinalized[electionId] = true;
        emit TallyAnchored(electionId, ballotSetHash, chainHead[electionId]);
        emit ElectionFinalized(electionId, ballotSetHash, chainHead[electionId]);
    }
}
