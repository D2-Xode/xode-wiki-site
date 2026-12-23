---
description: "viem と公開 Ethereum RPC を使って、XODE の XON 残高、トークン供給量、アカウントのアドレスを読み取ります。ウォレットも秘密鍵も XON も不要です。"
---

# JavaScript で XODE のデータを読み取る

このチュートリアルでは、Ethereum 向けの JavaScript ライブラリ [viem](https://viem.sh) を使って、XODE メインネットの最新データを読み取ります。読み取り専用なので、ウォレットも秘密鍵も XON も必要ありません。

作成するのは、次の 3 つの短いスクリプトです。

1. アドレスの XON 残高を読み取る
2. XAV などのアセットの供給量と残高を読み取る
3. Polkadot アカウントに対応する Ethereum アドレスを調べる

Ethereum のツールが XODE と通信する仕組みについては、先に [EVM スマートコントラクト](/ja/smart-contract/evm-smart-contract)をご覧ください。

## プロジェクトを準備する

[Node.js](https://nodejs.org) と npm が必要です。フォルダーを作成し、2 つのライブラリをインストールします。

```bash
mkdir xode-read && cd xode-read
npm init -y
npm install viem @polkadot/api
```

viem は Ethereum RPC に接続します。`@polkadot/api` は Substrate RPC に接続し、Ethereum 側からは取得できない情報を補います。

`xode.mjs` を作成します。接続設定をこのファイルにまとめ、ほかのスクリプトから読み込みます。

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

## XON の残高を読み取る

`xon.mjs` を作成します。

```js
import { formatEther } from 'viem'
import { client } from './xode.mjs'

const address = process.argv[2]

console.log('chain ID:', await client.getChainId())
console.log('block:   ', await client.getBlockNumber())
console.log('balance: ', formatEther(await client.getBalance({ address })), 'XON')
```

調べたい `0x…` アドレスを指定して実行します。

```bash
node xon.mjs 0x9621dde636de098b43efb0fa9b61facfe328f99d
```

```text
chain ID: 3417
block:    5937089n
balance:  0 XON
```

ブロック番号は、実行した時点ではこれより大きくなっています。末尾の `n` は、値が JavaScript の BigInt であることを示します。

この残高を Polkadot 系ウォレットの表示と比べるときは、次の 2 点に注意してください。

* **小数点以下の桁数**：XON は Ethereum 側では 18 桁、XODE 上では 12 桁です。ここで扱うのは Ethereum RPC から取得した値なので、`formatEther` で正しく変換できます。
* **存在維持に必要な残高（Existential Deposit）**：Ethereum 側の残高には、アカウントを維持するために残しておく 0.001 XON が含まれません。たとえば、フリー残高が 5 XON のアカウントは 4.999 XON と表示されます。

## アセットを読み取る

XODE のアセットには、アセット ID から決まる ERC-20 アドレスがあり、通常の ERC-20 トークンと同じように読み取れます。ただし、`name`、`symbol`、`decimals` は例外です。プリコンパイルがまだ対応していないため、呼び出すと失敗します。そこで、このスクリプトではシンボルと桁数を `Assets` モジュールから取得します。

`asset.mjs` を作成します。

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

アセット ID とアドレスを指定して実行します。XAV のアセット ID は `1000000004` です。

```bash
node asset.mjs 1000000004 0x9621dde636de098b43efb0fa9b61facfe328f99d
```

```text
address: 0x3b9aca0400000000000000000000000001200000
supply:  1000000010.501 XAV
balance: 0 XAV
```

数量の変換には、必ずそのアセットの桁数を使ってください。メインネットの主なアセットは次のとおりです。

| アセット | アセット ID | 小数点以下の桁数 |
| --- | --- | --- |
| XAV | `1000000004` | 12 |
| gXON | `1000000002` | 12 |
| USDT | `1984` | 6 |
| DOT | `100000000` | 10 |

存在しないアセット ID を指定してもエラーにはなりません。供給量が `0`、シンボルが空で表示されます。

## Polkadot アカウントの Ethereum アドレスを調べる

Polkadot アカウント（SS58 アドレス）にも、対応する `0x…` アドレスがあります。このスクリプトは、そのアドレスを計算し、登録済みかどうかを確認します。

`address.mjs` を作成します。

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

SS58 アドレスを指定して実行します。次の例は、公開されているテスト用アカウント Alice のものです。

```bash
node address.mjs 5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY
```

```text
Ethereum address: 0x9621DDe636dE098B43Efb0fA9b61fAcFE328F99D
ready to use:     false
free XON:         0
```

`ready to use: false` は、このアカウントがまだ `revive.mapAccount()` を呼び出していないことを示します。登録するまで、XODE は `0x…` アドレスから元の Polkadot アカウントを特定できません。そのため、次の点に注意が必要です。

* **残高がないように見えます。** Polkadot アカウントが XON やアセットを保有していても、`0x…` アドレスを `xon.mjs` や `asset.mjs` で調べると `0` と表示されます。
* **この `0x…` アドレスには何も送らないでください。** 送ったものは元の Polkadot アカウントではなく、別の代替アカウント（fallback account）に入ります。

`mapAccount()` はトランザクションです。0.200052 XON がデポジットとして保留され、これとは別にトランザクション手数料がかかります。デポジットは `revive.unmapAccount()` を呼び出すと返却されます。

## トラブルシューティング

| 症状 | 原因 | 対処 |
| --- | --- | --- |
| `name`、`symbol`、`decimals` が「Allocated too much memory」（panic `0x41`）で失敗する | アセットのプリコンパイルがこれらの関数に対応していない | `asset.mjs` のように `Assets` モジュールから取得する |
| Polkadot 系ウォレットには残高があるのに `0` と表示される | Polkadot アカウントが登録されていない | `address.mjs` で確認する |
| Polkadot 系ウォレットより 0.001 XON 少ない | Existential Deposit が含まれていない | 正常な動作なので、対処は不要 |
| 数量が 100 万倍ずれている | 12 桁と 18 桁を取り違えている | XON は、Ethereum RPC の値なら 18 桁、Substrate RPC の値なら 12 桁で変換する |

このページのスクリプトは、2026 年 12 月に viem 2.58.15 と `@polkadot/api` 17.0.2 を使い、XODE メインネット（`spec_version` 16）で動作を確認しています。
