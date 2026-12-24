---
description: "使用 viem 和公共以太坊 RPC 读取 XODE 上的 XON 余额、代币供应量和账户地址，无需钱包、私钥或 XON。"
---

# 使用 JavaScript 读取 XODE 数据

本教程使用以太坊 JavaScript 库 [viem](https://viem.sh) 读取 XODE 主网的实时数据。由于只读取数据，您不需要钱包、私钥或任何 XON。

您将编写三个小脚本：

1. 读取某个地址的 XON 余额。
2. 读取某种资产（例如 XAV）的供应量和余额。
3. 查找 Polkadot 账户对应的以太坊地址。

如果想了解以太坊工具如何与 XODE 通信，请先阅读 [EVM 智能合约](/zh/smart-contract/evm-smart-contract)。

## 准备项目

您需要安装 [Node.js](https://nodejs.org) 和 npm。创建一个文件夹并安装两个库：

```bash
mkdir xode-read && cd xode-read
npm init -y
npm install viem @polkadot/api
```

viem 连接以太坊 RPC。`@polkadot/api` 连接 Substrate RPC，用来获取以太坊一侧没有提供的信息。

创建 `xode.mjs`，其他脚本都从这个文件导入连接配置。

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

## 读取 XON 余额

创建 `xon.mjs`：

```js
import { formatEther } from 'viem'
import { client } from './xode.mjs'

const address = process.argv[2]

console.log('chain ID:', await client.getChainId())
console.log('block:   ', await client.getBlockNumber())
console.log('balance: ', formatEther(await client.getBalance({ address })), 'XON')
```

传入任意 `0x…` 地址运行：

```bash
node xon.mjs 0x9621dde636de098b43efb0fa9b61facfe328f99d
```

```text
chain ID: 3417
block:    5937089n
balance:  0 XON
```

您运行时看到的区块号会更大。末尾的 `n` 表示该值是 JavaScript 的 BigInt。

将这个余额与 Polkadot 钱包对比时，请注意两点：

* **小数位数**：XON 在以太坊一侧有 18 位小数，在 XODE 链上有 12 位。这里的值来自以太坊 RPC，因此应使用 `formatEther`。
* **存在性押金（Existential Deposit）**：以太坊一侧的余额不包含账户必须保留的 0.001 XON。可用余额为 5 XON 的账户在这里会显示为 4.999 XON。

## 读取资产

XODE 上的每种资产都有一个由资产 ID 生成的 ERC-20 地址，因此可以像读取普通 ERC-20 代币一样读取它。`name`、`symbol` 和 `decimals` 是例外：预编译合约尚不支持这些函数，调用会失败。因此，本脚本改为从 `Assets` 模块获取代币符号和小数位数。

创建 `asset.mjs`：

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

传入资产 ID 和地址运行。XAV 的资产 ID 是 `1000000004`：

```bash
node asset.mjs 1000000004 0x9621dde636de098b43efb0fa9b61facfe328f99d
```

```text
address: 0x3b9aca0400000000000000000000000001200000
supply:  1000000010.501 XAV
balance: 0 XAV
```

请始终使用该资产自己的小数位数。以下是主网上的部分资产：

| 资产 | 资产 ID | 小数位数 |
| --- | --- | --- |
| XAV | `1000000004` | 12 |
| gXON | `1000000002` | 12 |
| USDT | `1984` | 6 |
| DOT | `100000000` | 10 |

传入不存在的资产 ID 时不会报错，供应量会显示为 `0`，代币符号为空。

## 查找 Polkadot 账户的以太坊地址

Polkadot 账户（SS58 地址）也有一个 `0x…` 地址。本脚本会计算该地址，并检查它是否已注册。

创建 `address.mjs`：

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

传入 SS58 地址运行。下面使用的是公开的测试账户 Alice：

```bash
node address.mjs 5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY
```

```text
Ethereum address: 0x9621DDe636dE098B43Efb0fA9b61fAcFE328F99D
ready to use:     false
free XON:         0
```

`ready to use: false` 表示该账户尚未调用 `revive.mapAccount()`。在调用之前，XODE 无法将 `0x…` 地址对应回原来的 Polkadot 账户：

* **余额看起来为空。** 即使 Polkadot 账户持有 XON 或其他资产，用 `xon.mjs` 和 `asset.mjs` 查询该 `0x…` 地址时也会显示 `0`。
* **不要向这个 `0x…` 地址转账。** 转入的资产会进入另一个后备账户（fallback account），而不是原来的 Polkadot 账户。

`mapAccount()` 是一笔交易。它会冻结 0.200052 XON 作为押金，另外还需支付交易费。调用 `revive.unmapAccount()` 后，押金会退还。

## 故障排查

| 现象 | 原因 | 处理方法 |
| --- | --- | --- |
| `name`、`symbol` 或 `decimals` 失败，并提示“Allocated too much memory”（panic `0x41`） | 资产预编译合约不支持这些函数 | 像 `asset.mjs` 那样从 `Assets` 模块读取 |
| Polkadot 钱包中有余额，这里却显示 `0` | Polkadot 账户尚未注册 | 用 `address.mjs` 检查 |
| 余额比 Polkadot 钱包少 0.001 XON | 不包含存在性押金 | 属于正常现象，无需处理 |
| 数额相差 1,000,000 倍 | 混淆了 12 位和 18 位小数 | 来自以太坊 RPC 的 XON 用 18 位，来自 Substrate RPC 的 XON 用 12 位 |

本页脚本于 2026 年 12 月使用 viem 2.58.15 和 `@polkadot/api` 17.0.2 在 XODE 主网（`spec_version` 16）上运行过。
