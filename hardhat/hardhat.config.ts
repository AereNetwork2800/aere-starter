import { configVariable, defineConfig } from "hardhat/config";
import toolbox from "@nomicfoundation/hardhat-toolbox-mocha-ethers";

export default defineConfig({
  plugins: [toolbox],
  solidity: "0.8.28",
  networks: {
    // chain 28001: its coin has no value. Test coins: https://aere.network/testnet
    aereTestnet: {
      type: "http",
      chainType: "l1",
      chainId: 28001,
      url: "https://testnet-rpc.aere.network",
      accounts: [configVariable("AERE_TESTNET_KEY")],
    },
    // chain 2800: the coins are real
    aere: {
      type: "http",
      chainType: "l1",
      chainId: 2800,
      url: "https://rpc.aere.network",
      accounts: [configVariable("AERE_KEY")],
    },
  },
});
