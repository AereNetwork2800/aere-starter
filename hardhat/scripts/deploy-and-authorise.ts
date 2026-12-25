import { network } from "hardhat";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { randomBytes } from "node:crypto";

const { ethers } = await network.create();
const [sender] = await ethers.getSigners();
console.log("sender", sender.address, ethers.formatEther(await ethers.provider.getBalance(sender.address)), "coins");

// a fresh post-quantum key; in your project keep the secret key where you keep your other secrets
const keys = ml_dsa44.keygen(randomBytes(32));
const gate = await ethers.deployContract("PqGate", [ethers.hexlify(keys.publicKey)]);
await gate.waitForDeployment();
console.log("PqGate at", await gate.getAddress());

const action = ethers.id("release");
const sign = async () => ml_dsa44.sign(ethers.getBytes(await gate.messageFor(action)), keys.secretKey);

const signature = await sign();
const receipt = await (await gate.authorise(action, ethers.hexlify(signature))).wait();
console.log("authorised in block", receipt?.blockNumber, "- next nonce", (await gate.nonce()).toString());

// what must be refused: the same signature again, and a signature with one bit changed
const refused = async (name: string, s: Uint8Array) => {
  try {
    await gate.authorise.staticCall(action, ethers.hexlify(s));
    console.log("NOT refused:", name);
    process.exitCode = 1;
  } catch (e) {
    const data = (e as { data?: string }).data;
    const why = data ? gate.interface.parseError(data)?.name : undefined;
    console.log("refused:", name, "->", why ?? (e as Error).message.slice(0, 80));
    if (why !== "NotAuthorised") process.exitCode = 1; // refused, but not for the reason we are testing
  }
};
await refused("the same signature a second time", signature);
const damaged = await sign();
damaged[100] ^= 1;
await refused("a signature with one bit changed", damaged);
