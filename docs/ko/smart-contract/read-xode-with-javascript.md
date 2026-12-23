---
description: "viem과 공개 이더리움 RPC로 XODE의 XON 잔액, 토큰 공급량, 계정 주소를 읽습니다. 지갑, 개인 키, XON이 필요하지 않습니다."
---

# JavaScript로 XODE 데이터 읽기

이 튜토리얼에서는 이더리움용 JavaScript 라이브러리인 [viem](https://viem.sh)으로 XODE 메인넷의 실시간 데이터를 읽습니다. 읽기만 하므로 지갑이나 개인 키, XON이 필요하지 않습니다.

다음과 같은 짧은 스크립트 세 개를 작성합니다.

1. 주소의 XON 잔액 읽기
2. XAV 같은 자산의 공급량과 잔액 읽기
3. Polkadot 계정의 이더리움 주소 찾기

이더리움 도구가 XODE와 통신하는 방식이 궁금하다면 먼저 [EVM 스마트 컨트랙트](/ko/smart-contract/evm-smart-contract)를 읽어 보세요.

## 프로젝트 준비

[Node.js](https://nodejs.org)와 npm이 필요합니다. 폴더를 만들고 라이브러리 두 개를 설치합니다.

```bash
mkdir xode-read && cd xode-read
npm init -y
npm install viem @polkadot/api
```

viem은 이더리움 RPC와 통신합니다. `@polkadot/api`는 Substrate RPC와 통신하며, 이더리움 쪽에서 얻을 수 없는 정보를 가져옵니다.

`xode.mjs`를 만듭니다. 다른 스크립트는 이 파일에서 연결 설정을 가져옵니다.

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

## XON 잔액 읽기

`xon.mjs`를 만듭니다.

```js
import { formatEther } from 'viem'
import { client } from './xode.mjs'

const address = process.argv[2]

console.log('chain ID:', await client.getChainId())
console.log('block:   ', await client.getBlockNumber())
console.log('balance: ', formatEther(await client.getBalance({ address })), 'XON')
```

원하는 `0x…` 주소를 넣어 실행합니다.

```bash
node xon.mjs 0x9621dde636de098b43efb0fa9b61facfe328f99d
```

```text
chain ID: 3417
block:    5937089n
balance:  0 XON
```

실제로 실행하면 블록 번호가 이보다 클 것입니다. 끝의 `n`은 값이 JavaScript BigInt라는 뜻입니다.

이 잔액을 Polkadot 지갑과 비교할 때는 두 가지를 기억하세요.

* **소수 자릿수**: XON은 이더리움 쪽에서는 18자리, XODE 자체에서는 12자리입니다. 여기서는 이더리움 RPC에서 받은 값이므로 `formatEther`를 쓰는 것이 맞습니다.
* **최소 유지 잔액(Existential Deposit)**: 이더리움 쪽 잔액에는 계정을 유지하기 위해 남겨 두어야 하는 0.001 XON이 포함되지 않습니다. 가용 잔액이 5 XON인 계정은 여기서 4.999 XON으로 표시됩니다.

## 자산 읽기

XODE의 모든 자산에는 자산 ID로 만든 ERC-20 주소가 있어 일반 ERC-20 토큰처럼 읽을 수 있습니다. 단, `name`, `symbol`, `decimals`는 예외입니다. 프리컴파일이 아직 지원하지 않아 호출하면 실패합니다. 그래서 이 스크립트는 심볼과 소수 자릿수를 `Assets` 모듈에서 가져옵니다.

`asset.mjs`를 만듭니다.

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

자산 ID와 주소를 넣어 실행합니다. XAV의 자산 ID는 `1000000004`입니다.

```bash
node asset.mjs 1000000004 0x9621dde636de098b43efb0fa9b61facfe328f99d
```

```text
address: 0x3b9aca0400000000000000000000000001200000
supply:  1000000010.501 XAV
balance: 0 XAV
```

항상 해당 자산의 소수 자릿수를 사용하세요. 메인넷의 주요 자산은 다음과 같습니다.

| 자산 | 자산 ID | 소수 자릿수 |
| --- | --- | --- |
| XAV | `1000000004` | 12 |
| gXON | `1000000002` | 12 |
| USDT | `1984` | 6 |
| DOT | `100000000` | 10 |

존재하지 않는 자산 ID를 넣어도 오류가 발생하지 않습니다. 공급량은 `0`, 심볼은 빈 값으로 표시됩니다.

## Polkadot 계정의 이더리움 주소 찾기

Polkadot 계정(SS58 주소)에도 `0x…` 주소가 있습니다. 이 스크립트는 그 주소를 계산하고 등록 여부를 확인합니다.

`address.mjs`를 만듭니다.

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

SS58 주소를 넣어 실행합니다. 아래는 공개 테스트 계정인 Alice의 주소입니다.

```bash
node address.mjs 5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY
```

```text
Ethereum address: 0x9621DDe636dE098B43Efb0fA9b61fAcFE328F99D
ready to use:     false
free XON:         0
```

`ready to use: false`는 이 계정이 아직 `revive.mapAccount()`를 호출하지 않았다는 뜻입니다. 호출하기 전까지 XODE는 `0x…` 주소를 원래 Polkadot 계정과 연결할 수 없습니다.

* **잔액이 없는 것처럼 보입니다.** Polkadot 계정에 XON이나 자산이 있어도 `0x…` 주소를 `xon.mjs`나 `asset.mjs`로 조회하면 `0`이 표시됩니다.
* **이 `0x…` 주소로 아무것도 보내지 마세요.** 보낸 자산은 Polkadot 계정이 아니라 별도의 대체 계정(fallback account)으로 들어갑니다.

`mapAccount()`는 트랜잭션입니다. 0.200052 XON이 예치금(deposit)으로 보류되고 트랜잭션 수수료가 별도로 듭니다. 예치금은 `revive.unmapAccount()`를 호출하면 반환됩니다.

## 문제 해결

| 증상 | 원인 | 해결 방법 |
| --- | --- | --- |
| `name`, `symbol`, `decimals`가 "Allocated too much memory"(panic `0x41`)로 실패함 | 자산 프리컴파일이 이 함수들을 지원하지 않음 | `asset.mjs`처럼 `Assets` 모듈에서 읽기 |
| Polkadot 지갑에는 잔액이 있는데 `0`으로 표시됨 | Polkadot 계정이 등록되지 않음 | `address.mjs`로 확인 |
| Polkadot 지갑보다 0.001 XON 적음 | Existential Deposit이 제외됨 | 정상 동작이므로 조치 불필요 |
| 수량이 1,000,000배 차이 남 | 12자리와 18자리를 혼동함 | XON은 이더리움 RPC 값이면 18자리, Substrate RPC 값이면 12자리 사용 |

이 페이지의 스크립트는 2026년 12월에 viem 2.58.15와 `@polkadot/api` 17.0.2로 XODE 메인넷(`spec_version` 16)에서 실행했습니다.
