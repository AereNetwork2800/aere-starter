// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title  A Safe owner that signs only with a post-quantum key
/// @notice Add the address of this contract as an owner of any Safe (1.3.0 and later) on Aere. The Safe asks it, through EIP-1271,
///         whether a signature is good; it asks the chain's own verifier. There is no classical key anywhere in this contract, no
///         owner, no upgrade, no state that changes.
/// @dev    Schemes, each checked by a precompile:
///           1  Falcon-512 (NIST round 3)           0x0AE1   signature = nonce(40) || 0x29 || compressed
///           3  ML-DSA-44 (FIPS 204)                0x0AE3   signature = 2420 bytes, external interface, empty context
///           4  SLH-DSA-SHA2-128s (FIPS 205)        0x0AE4   signature = 7856 bytes, external interface, empty context
///         What is signed: `digest(safeTxHash)`, 32 bytes. It binds this chain and this contract, so a signature given here says
///         nothing to another owner contract, another chain, or an account that uses the same key. The Safe's own hash already
///         binds the Safe, its nonce and the transaction.
contract AereSafePqOwner {
    bytes4 internal constant MAGIC_HASH = 0x1626ba7e; // isValidSignature(bytes32,bytes): Safe 1.5.0 and the EIP
    bytes4 internal constant MAGIC_DATA = 0x20c13b0b; // isValidSignature(bytes,bytes): Safe 1.3.0 and 1.4.1
    bytes32 public constant DOMAIN = keccak256("AereSafePqOwner.v1");
    bytes32 public constant DOMAIN_KEY = keccak256("AereSafePqOwner.v1.key");

    uint8 public immutable scheme;
    /// @notice a contract whose code is 0x00 followed by the public key: read with one EXTCODECOPY instead of 28 storage slots
    address public immutable keyStore;

    error BadKey();
    error KeyDoesNotSign();

    /// @param proof a signature by the key over `keyDigest(scheme_, key_)`. A key that cannot sign here, or signs through another
    ///        interface than the chain checks, would lock the Safe that trusts it; it is refused before it exists.
    constructor(uint8 scheme_, bytes memory key_, bytes memory proof) {
        if (
            !(scheme_ == 1 && key_.length == 897 && key_[0] == 0x09) &&
            !(scheme_ == 3 && key_.length == 1312) &&
            !(scheme_ == 4 && key_.length == 32)
        ) revert BadKey();
        if (!_verify(scheme_, key_, keyDigest(scheme_, key_), proof)) revert KeyDoesNotSign();
        bytes memory init = abi.encodePacked(hex"61", uint16(key_.length + 1), hex"80600a3d393df300", key_);
        address store;
        assembly ("memory-safe") {
            store := create(0, add(init, 32), mload(init))
        }
        if (store.code.length != key_.length + 1) revert BadKey();
        scheme = scheme_;
        keyStore = store;
    }

    /// @notice what the key signs to prove, once, that it works here
    function keyDigest(uint8 scheme_, bytes memory key_) public pure returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_KEY, scheme_, keccak256(key_)));
    }

    /// @notice what the key signs for a hash the Safe asks about
    function digest(bytes32 hash) public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN, block.chainid, address(this), hash));
    }

    function publicKey() public view returns (bytes memory key) {
        address store = keyStore;
        uint256 n = store.code.length - 1;
        key = new bytes(n);
        assembly ("memory-safe") {
            extcodecopy(store, add(key, 32), 1, n)
        }
    }

    /// @notice EIP-1271
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        return _verify(scheme, publicKey(), digest(hash), signature) ? MAGIC_HASH : bytes4(0);
    }

    /// @notice the earlier form, which Safe 1.3.0 and 1.4.1 call with the data behind the hash
    function isValidSignature(bytes calldata data, bytes calldata signature) external view returns (bytes4) {
        return _verify(scheme, publicKey(), digest(keccak256(data)), signature) ? MAGIC_DATA : bytes4(0);
    }

    function _verify(uint8 s, bytes memory key, bytes32 message, bytes memory sig) internal view returns (bool) {
        bytes memory input;
        address at;
        if (s == 1) {
            // 40 bytes of nonce, then the header 0x29 and the compressed part, whose length varies
            if (sig.length < 42 || sig.length > 1000 || sig[40] != 0x29) return false;
            uint256 k = key.length;
            uint256 n = sig.length - 40;
            input = new bytes(k + 2 + sig.length + 32);
            // key || length of the part after the nonce || nonce || message || that part
            assembly ("memory-safe") {
                let p := add(input, 32)
                mcopy(p, add(key, 32), k)
                p := add(p, k)
                mstore8(p, shr(8, n))
                mstore8(add(p, 1), and(n, 0xff))
                mcopy(add(p, 2), add(sig, 32), 40)
                mstore(add(p, 42), message)
                mcopy(add(p, 74), add(sig, 72), n)
            }
            at = address(0x0AE1);
        } else {
            if (sig.length != (s == 3 ? 2420 : 7856)) return false;
            // the two zero bytes are the external interface of FIPS 204 and 205 with an empty context: what standard libraries sign
            input = abi.encodePacked(key, sig, hex"0000", message);
            at = s == 3 ? address(0x0AE3) : address(0x0AE4);
        }
        (bool ok, bytes memory out) = at.staticcall(input);
        return ok && out.length == 32 && uint256(bytes32(out)) == 1;
    }
}
