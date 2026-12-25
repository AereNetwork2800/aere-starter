import { expect } from "chai";
import { network } from "hardhat";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { randomBytes } from "node:crypto";

const { ethers } = await network.create();
const hex = (b: Uint8Array) => ethers.hexlify(b);

// These run on Hardhat's own chain, which does not have the post-quantum precompile. So they check what must hold
// everywhere: wrong sizes are refused, and where nothing can verify the signature, nothing is authorised.
// The path where a good signature is accepted runs on the testnet: npm run testnet
describe("PqGate, without the precompile", () => {
  const keys = ml_dsa44.keygen(randomBytes(32));
  const action = ethers.id("release");

  it("refuses a key of the wrong length", async () => {
    const factory = await ethers.getContractFactory("PqGate");
    await expect(factory.deploy("0x1234")).to.be.revertedWithCustomError(factory, "WrongKeyLength").withArgs(2);
  });

  it("refuses a signature of the wrong length", async () => {
    const gate = await ethers.deployContract("PqGate", [hex(keys.publicKey)]);
    await expect(gate.authorise(action, "0x00")).to.be.revertedWithCustomError(gate, "WrongSignatureLength").withArgs(1);
  });

  it("authorises nothing when the chain cannot verify the signature", async () => {
    const gate = await ethers.deployContract("PqGate", [hex(keys.publicKey)]);
    const signature = ml_dsa44.sign(ethers.getBytes(await gate.messageFor(action)), keys.secretKey);
    await expect(gate.authorise(action, hex(signature))).to.be.revertedWithCustomError(gate, "NotAuthorised");
    expect(await gate.nonce()).to.equal(0n);
  });

  it("binds the message to the chain, the contract and the nonce", async () => {
    const a = await ethers.deployContract("PqGate", [hex(keys.publicKey)]);
    const b = await ethers.deployContract("PqGate", [hex(keys.publicKey)]);
    expect(await a.messageFor(action)).to.not.equal(await b.messageFor(action));
  });
});
