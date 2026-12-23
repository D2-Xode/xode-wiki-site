---
description: "Read XON balances, token supplies and account addresses from XODE with viem and the public Ethereum RPC. No wallet, private key or XON needed."
---

# Read XODE with JavaScript

This tutorial reads live data from XODE mainnet with [viem](https://viem.sh), a JavaScript library for Ethereum. It only reads, so you don't need a wallet, a private key or any XON.

You will write three small scripts:

1. Read the XON balance of an address.
2. Read the supply and balance of an asset, such as XAV.
3. Find the Ethereum address of a Polkadot account.

Read [EVM Smart Contract](/smart-contract/evm-smart-contract) first if you want to know how Ethereum tools talk to XODE.

## Set up the project

You need [Node.js](https://nodejs.org) and npm. Create a folder and install the two libraries:

```bash
mkdir xode-read && cd xode-read
npm init -y
npm install viem @polkadot/api
```

viem talks to the Ethereum RPC. `@polkadot/api` talks to the Substrate RPC, which has some details that the Ethereum side doesn't.

Create `xode.mjs`. The other scripts import the connection from it.

```js
import { createPublicClient, defineChain, http, toHex } from 'viem'

export const xode = defineChain({
  id: 3417,
  name: 'Xode',
  nativeCurrency: { name: 'XON', symbol: 'XON', decimals: 18 },
  rpcUrls: { default: { http: ['https://eth-rpc.xode.net'] } },
})

export const client = createPublicClient({ chain: xode, transport: http() })

// Asset ID -> ERC-20 address: 8 hex digits, 24 zeros, then 01200000.
export const assetAddress = (id) =>
  `${toHex(id, { size: 4 })}${'0'.repeat(24)}01200000`
```

## Read a XON balance

Create `xon.mjs`:

```js
import { formatEther } from 'viem'
import { client } from './xode.mjs'

const address = process.argv[2]

console.log('chain ID:', await client.getChainId())
console.log('block:   ', await client.getBlockNumber())
console.log('balance: ', formatEther(await client.getBalance({ address })), 'XON')
```

Run it with any `0x…` address:

```bash
node xon.mjs 0x9621dde636de098b43efb0fa9b61facfe328f99d
```

```text
chain ID: 3417
block:    5937089n
balance:  0 XON
```

The block number will be higher when you run it. The `n` means that the value is a JavaScript BigInt.

Two details matter when you compare this balance with a Polkadot wallet:

* **Decimals.** XON has 18 decimals on the Ethereum side and 12 on XODE itself. `formatEther` is right here because the value comes from the Ethereum RPC.
* **Existential deposit.** The Ethereum balance leaves out the 0.001 XON that an account must keep to exist. An account with 5 XON free shows 4.999 XON here.

## Read an asset

Every asset on XODE has an ERC-20 address made from its asset ID, so you can read it like any ERC-20 token. The exception is `name`, `symbol` and `decimals`: the precompile doesn't support them yet, and calling them fails. This script gets the symbol and decimals from the `Assets` module instead.

Create `asset.mjs`:

```js
import { ApiPromise, WsProvider } from '@polkadot/api'
import { erc20Abi, formatUnits } from 'viem'
import { assetAddress, client } from './xode.mjs'

const id = Number(process.argv[2])
const holder = process.argv[3]

// Symbol and decimals come from the Assets module, over Substrate RPC.
const api = await ApiPromise.create({
  provider: new WsProvider('wss://polkadot-rpcnode.xode.net'),
  noInitWarn: true,
})
const metadata = await api.query.assets.metadata(id)
const symbol = metadata.symbol.toUtf8()
const decimals = metadata.decimals.toNumber()
await api.disconnect()

// Amounts come from the asset's ERC-20 address, over Ethereum RPC.
const token = { address: assetAddress(id), abi: erc20Abi }
const supply = await client.readContract({ ...token, functionName: 'totalSupply' })
const balance = await client.readContract({
  ...token,
  functionName: 'balanceOf',
  args: [holder],
})

console.log('address:', token.address)
console.log('supply: ', formatUnits(supply, decimals), symbol)
console.log('balance:', formatUnits(balance, decimals), symbol)
```

Run it with an asset ID and an address. XAV is `1000000004`:

```bash
node asset.mjs 1000000004 0x9621dde636de098b43efb0fa9b61facfe328f99d
```

```text
address: 0x3b9aca0400000000000000000000000001200000
supply:  1000000010.501 XAV
balance: 0 XAV
```

Always use the asset's own decimals. These are some of the assets on mainnet:

| Asset | Asset ID | Decimals |
| --- | --- | --- |
| XAV | `1000000004` | 12 |
| gXON | `1000000002` | 12 |
| USDT | `1984` | 6 |
| DOT | `100000000` | 10 |

An asset ID that doesn't exist gives no error. The supply is `0` and the symbol is empty.

## Find the Ethereum address of a Polkadot account

A Polkadot account (an SS58 address) also has a `0x…` address. This script works it out and checks whether it is registered.

Create `address.mjs`:

```js
import { ApiPromise, WsProvider } from '@polkadot/api'
import { formatUnits, getAddress, keccak256, slice } from 'viem'

const ss58 = process.argv[2]

const api = await ApiPromise.create({
  provider: new WsProvider('wss://polkadot-rpcnode.xode.net'),
  noInitWarn: true,
})
const accountId = api.createType('AccountId', ss58).toHex()

// Accounts that began as an Ethereum address are that address plus twelve 0xee bytes.
// Every other account uses the last 20 bytes of the hash of its public key.
const fromEthereum = accountId.endsWith('ee'.repeat(12))
const address = getAddress(
  fromEthereum ? slice(accountId, 0, 20) : slice(keccak256(accountId), 12),
)
const mapping = await api.query.revive.originalAccount(address)
const { data } = await api.query.system.account(accountId)

console.log('Ethereum address:', address)
console.log('ready to use:    ', fromEthereum || mapping.isSome)
console.log('free XON:        ', formatUnits(data.free.toBigInt(), 12))
await api.disconnect()
```

Run it with an SS58 address. This one is Alice, a public test account:

```bash
node address.mjs 5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY
```

```text
Ethereum address: 0x9621DDe636dE098B43Efb0fA9b61fAcFE328F99D
ready to use:     false
free XON:         0
```

`ready to use: false` means that the account hasn't called `revive.mapAccount()`. Until it does, XODE can't link the `0x…` address back to the Polkadot account:

* **Balances look empty.** `xon.mjs` and `asset.mjs` show `0` for the `0x…` address, even if the Polkadot account holds XON or assets.
* **Don't send anything to the `0x…` address.** It would go to a separate fallback account, not to the Polkadot account.

`mapAccount()` is a transaction. It holds a deposit of 0.200052 XON, which `revive.unmapAccount()` returns, and there is also a transaction fee.

## Troubleshooting

| What you see | Cause | What to do |
| --- | --- | --- |
| `name`, `symbol` or `decimals` fails with "Allocated too much memory" (panic `0x41`) | The asset precompile doesn't support these functions | Read them from the `Assets` module, as in `asset.mjs` |
| The balance is `0`, but a Polkadot wallet shows funds | The Polkadot account isn't registered | Check it with `address.mjs` |
| The balance is 0.001 XON lower than in a Polkadot wallet | The existential deposit is left out | Nothing, this is expected |
| The amount is wrong by a factor of 1,000,000 | 12 and 18 decimals were mixed up | Use 18 for XON from the Ethereum RPC, and 12 for XON from the Substrate RPC |

The scripts on this page were run on XODE mainnet (`spec_version` 16) in December 2026 with viem 2.58.15 and `@polkadot/api` 17.0.2.
