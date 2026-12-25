// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PqGate: an action that only one post-quantum key can authorise
/// @notice Holds one ML-DSA-44 public key (FIPS 204). Anyone may submit an action; it runs only if it carries a valid
///         signature of that key over this chain, this contract, the next nonce and the action itself.
/// @dev    A starting point, not audited. The account that sends the transaction still signs in its own way (an ordinary
///         account signs with ECDSA), so nothing here trusts msg.sender.
contract PqGate {
    /// ML-DSA-44 verification, a fixed address on Aere Network (chain 2800 and testnet 28001)
    address private constant ML_DSA_44 = address(0x0AE3);
    uint256 private constant KEY_LENGTH = 1312;
    uint256 private constant SIGNATURE_LENGTH = 2420;

    bytes public publicKey;
    uint256 public nonce;

    event Authorised(uint256 indexed nonce, bytes32 indexed action);

    error WrongKeyLength(uint256 length);
    error WrongSignatureLength(uint256 length);
    error NotAuthorised();

    constructor(bytes memory key) {
        if (key.length != KEY_LENGTH) revert WrongKeyLength(key.length);
        publicKey = key;
    }

    /// @notice The exact bytes the key holder signs for `action`, with the nonce the contract expects next.
    function messageFor(bytes32 action) public view returns (bytes memory) {
        return abi.encode(block.chainid, address(this), nonce, action);
    }

    /// @notice Runs `action` if `signature` is the key holder's signature over messageFor(action).
    function authorise(bytes32 action, bytes calldata signature) external {
        if (signature.length != SIGNATURE_LENGTH) revert WrongSignatureLength(signature.length);
        if (!_valid(messageFor(action), signature)) revert NotAuthorised();
        uint256 used = nonce;
        nonce = used + 1;
        emit Authorised(used, action);
        // your code goes here: release funds, change a setting, record a statement
    }

    /// Libraries sign 0x00 || len(context) || context || message; the context is empty here, hence the two zero bytes.
    /// On a chain without this precompile the call returns no data, and the answer is "not valid".
    function _valid(bytes memory message, bytes calldata signature) private view returns (bool) {
        (bool ok, bytes memory out) = ML_DSA_44.staticcall(abi.encodePacked(publicKey, signature, hex"0000", message));
        return ok && out.length == 32 && abi.decode(out, (uint256)) == 1;
    }
}
