import { type BaseError, formatEther, parseEther } from 'viem';
import { aereTestnet as chain } from 'viem/chains';
import {
  useBalance, useConnect, useConnection, useConnectors,
  useSendTransaction, useSwitchChain, useWaitForTransactionReceipt,
} from 'wagmi';

export function Wallet() {
  const { address, chainId } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const switchChain = useSwitchChain();
  const balance = useBalance({ address, chainId: chain.id });
  const send = useSendTransaction();
  const receipt = useWaitForTransactionReceipt({ hash: send.data, chainId: chain.id });

  const failed = (connect.error ?? switchChain.error ?? send.error) as BaseError | null;
  const alert = failed && <p role="alert">{failed.shortMessage ?? failed.message}</p>;

  if (!address)
    return (
      <>
        {connectors.map((connector) => (
          <button key={connector.uid} onClick={() => connect.mutate({ connector })}>
            Connect {connector.name}
          </button>
        ))}
        {alert}
      </>
    );

  if (chainId !== chain.id)
    return (
      <>
        <button onClick={() => switchChain.mutate({ chainId: chain.id })}>
          Switch to {chain.name}
        </button>
        {alert}
      </>
    );

  const pay = () =>
    send.mutate({ to: address, value: parseEther('0.01'), chainId: chain.id });

  return (
    <>
      <p id="address">{address}</p>
      <p id="balance">
        {balance.data
          ? `${formatEther(balance.data.value)} ${balance.data.symbol}`
          : 'reading'}
      </p>
      <button onClick={pay}>Send 0.01 to myself</button>
      {send.data && (
        <p id="status">
          {receipt.data
            ? `${receipt.data.status} in block ${receipt.data.blockNumber}`
            : 'waiting for the block'}
        </p>
      )}
      {alert}
    </>
  );
}
