// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PqGate} from "../src/PqGate.sol";

/// Runs on Foundry's own chain, which does not have the post-quantum precompile. So it checks what must hold everywhere:
/// wrong sizes are refused, and where nothing can verify the signature, nothing is authorised.
contract PqGateTest {
    bytes private key = new bytes(1312);

    function testRefusesAKeyOfTheWrongLength() public {
        try new PqGate(hex"1234") {
            revert("accepted a key of 2 bytes");
        } catch (bytes memory why) {
            // forge-lint: disable-next-line(unsafe-typecast)
            require(bytes4(why) == PqGate.WrongKeyLength.selector, "another reason");
        }
    }

    function testRefusesASignatureOfTheWrongLength() public {
        PqGate gate = new PqGate(key);
        try gate.authorise(bytes32(uint256(1)), hex"00") {
            revert("accepted a signature of 1 byte");
        } catch (bytes memory why) {
            // forge-lint: disable-next-line(unsafe-typecast)
            require(bytes4(why) == PqGate.WrongSignatureLength.selector, "another reason");
        }
    }

    function testAuthorisesNothingWhenTheChainCannotVerify() public {
        PqGate gate = new PqGate(key);
        try gate.authorise(bytes32(uint256(1)), new bytes(2420)) {
            revert("authorised without a verifier");
        } catch (bytes memory why) {
            // forge-lint: disable-next-line(unsafe-typecast)
            require(bytes4(why) == PqGate.NotAuthorised.selector, "another reason");
        }
        require(gate.nonce() == 0, "the nonce moved");
    }
}
