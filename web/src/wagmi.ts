import { createConfig, http } from 'wagmi';
import { aere, aereTestnet } from 'viem/chains';

export const config = createConfig({
  chains: [aereTestnet, aere],
  transports: { [aereTestnet.id]: http(), [aere.id]: http() },
});

declare module 'wagmi' {
  interface Register { config: typeof config }
}
