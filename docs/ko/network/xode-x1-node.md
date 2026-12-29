# XODE X1 노드

이 단계는 자체 검증자를 가진 독립형 Substrate 체인인 XODE X1의 노드를 실행합니다. [XODE 노드](/ko/network/xode-node)와 달리 Polkadot 릴레이 체인에 연결되지 않습니다.

| 속성 | 값 |
|------|-----|
| 체인 | Xode (`xode`) |
| 토큰 | XON, 소수점 12자리 |
| SS58 접두사 | 280 |
| 블록 시간 | 1초 |
| EVM 체인 ID | 34170 |

노드 바이너리와 체인 스펙은 [xode-solochain-release 릴리스 페이지](https://github.com/D2-Xode/xode-solochain-release/releases)에 게시됩니다. 아래 명령은 v0.1.1을 다운로드합니다. 더 새로운 릴리스를 사용하려면 `v0.1.1`을 해당 태그로 바꾸세요.

## 공개 RPC 엔드포인트

XODE X1을 사용하기 위해 직접 노드를 운영할 필요는 없습니다. 아래 공개 엔드포인트는 같은 호스트에서 WebSocket(`wss://`)과 HTTPS JSON-RPC를 모두 지원합니다. 가까운 곳을 고르세요. 세 곳 모두 같은 체인을 제공합니다.

| 엔드포인트 | 운영사 | 위치 | 비고 |
|----------|--------|------|------|
| `wss://solochain.xode.net` | XODE | 서울 | 기본 |
| `wss://x1rpc.xode.net` | RockSon | 프랑크푸르트 | 아카이브 노드, 전체 이력 |
| `wss://x1rpc2.xode.net` | RockSon | 도쿄 | 아카이브 노드, 전체 이력 |

Polkadot-JS Apps에서 바로 열기: [solochain.xode.net](https://polkadot.js.org/apps/?rpc=wss%3A%2F%2Fsolochain.xode.net#/explorer) · [x1rpc.xode.net](https://polkadot.js.org/apps/?rpc=wss%3A%2F%2Fx1rpc.xode.net#/explorer) · [x1rpc2.xode.net](https://polkadot.js.org/apps/?rpc=wss%3A%2F%2Fx1rpc2.xode.net#/explorer)

### 예비 RPC에서 과거 상태 조회하기

인덱서가 100000번 블록부터 작업을 재개해야 한다고 가정해 보겠습니다. 예비 노드가 이 블록의 해시를 반환하더라도 당시 상태를 이미 삭제했다면 해당 시점의 런타임 버전을 조회하지 못할 수 있습니다.

<a href="/x1-archive.mjs" download>x1-archive.mjs</a>를 저장하고 내용을 확인한 뒤 Node.js 18 이상에서 다음 읽기 전용 예제를 실행하세요. 인수는 예비 노드, 신뢰할 수 있는 기준 노드, 앱에 필요한 블록 높이(10진수) 순서입니다.

```bash
node x1-archive.mjs https://x1rpc2.xode.net https://x1rpc.xode.net 100000
```

스크립트는 제네시스 블록의 해시와 지정한 높이의 블록 해시를 대조합니다. 두 노드에서 같은 해시로 `state_getRuntimeVersion`을 호출해 `specName`, `specVersion`, `transactionVersion`을 비교합니다. 또한 10초 이상의 간격을 두고 두 번 측정해 양쪽 모두에서 확정된 블록 높이가 증가했는지 확인합니다. 높이가 다르면 더 낮은 높이에서 해시를 비교합니다.

| 종료 코드 | 확인 사항 |
| --- | --- |
| 0 · `sample-matched` | 조회한 과거 데이터가 일치합니다. 예비 노드는 피어에 연결되어 있고 동기화 중이 아니라고 보고하며, 측정 당시 기준 노드의 확정 높이에 도달했습니다. |
| 1 · `wait` | `reasons`를 확인하세요. 한쪽이라도 높이가 증가하지 않으면 잠시 후 다시 시도하거나 기준 노드를 바꾸세요. |
| 2 · 오류 | 오류에 표시된 메서드와 엔드포인트를 확인하세요. 해시를 얻었지만 런타임 조회에 실패했다면 상태 보존 범위와 RPC 권한을 점검하세요. 네트워크나 해시가 다르면 전환 전에 원인을 조사하세요. |

예제의 두 노드는 같은 사업자가 운영합니다. 결과는 조회한 데이터에만 해당합니다. 전환 전에 앱에서 실제로 사용하는 과거 데이터 조회도 테스트하세요.

## 호스트에서 XODE X1 노드 직접 실행하기

최소 AWS 인스턴스 유형: t2.medium

* vCPU: 2
* RAM: 4.0GB
* 스토리지: 500GB
* 운영체제: Ubuntu 22.04 이상, x86-64

STEP 1: xode-solochain-node 바이너리 다운로드

```bash
curl -L "https://github.com/D2-Xode/xode-solochain-release/releases/download/v0.1.1/xode-solochain-node" -o xode-solochain-node
```

STEP 2: 체인 스펙 다운로드

```bash
curl -L "https://github.com/D2-Xode/xode-solochain-release/releases/download/v0.1.1/xode-mainnet-raw.json" -o xode-mainnet-raw.json
```

STEP 3: 바이너리를 실행 가능하게 만들고 실행되는지 확인

```bash
chmod +x xode-solochain-node
./xode-solochain-node --version
```

STEP 4: 베이스 경로 디렉터리 만들기

```bash
mkdir data
```

STEP 5: 셸 스크립트 만들기:

```bash
nano launch-node.sh
```

```bash
#!/bin/bash
BASE_DIR=/home/ubuntu

$BASE_DIR/xode-solochain-node \
--chain $BASE_DIR/xode-mainnet-raw.json \
--base-path $BASE_DIR/data \
--rpc-port 9944 \
--telemetry-url "wss://telemetry.polkadot.io/submit/ 0" \
--name "xode-x1-node-name"
```

파일을 `/home/ubuntu`가 아닌 다른 곳에 다운로드했다면 `BASE_DIR`을 바꾸고, `--name`에는 텔레메트리에 표시될 노드 이름을 입력하세요.

STEP 6: launch-node.sh를 실행 가능하게 만들기

```bash
chmod +x launch-node.sh
```

STEP 7: 실행되는지 테스트

```bash
./launch-node.sh
```

로그에 노드가 블록을 가져오는 모습이 보여야 합니다. 다음 단계로 넘어가기 전에 `Ctrl+C`로 중지하세요.

STEP 8: 서비스 만들기:

```bash
sudo nano /etc/systemd/system/xode-solochain.service
```

```ini
[Unit]
Description=Xode X1 Node
[Service]
ExecStart=/home/ubuntu/launch-node.sh
Restart=always
RestartSec=120
[Install]
WantedBy=multi-user.target
```

STEP 9: 서비스 활성화

```bash
sudo systemctl enable xode-solochain.service
```

STEP 10: 서비스 시작

```bash
sudo systemctl start xode-solochain.service
```

STEP 11: 30초 기다린 후 서비스가 실행 중인지 확인

```bash
journalctl -f -u xode-solochain
```

## XODE X1 검증자 실행하기

검증자는 블록을 생성하고 최종 확정합니다. 위의 노드와 비교해 고정된 노드 키, `--validator` 플래그, 그리고 온체인에 등록한 세션 키 세 가지가 추가됩니다. 매 세션(1시간)마다 본드와 위임된 스테이크의 합이 가장 높은 후보들이 검증자가 됩니다.

본드할 최소 100 XON과 수수료용 XON을 보유한 계정이 필요합니다. 아래 단계는 노드와 같은 최소 사양을 갖춘 머신에서 검증자를 처음부터 설정합니다.

STEP 1: xode-solochain-node 바이너리 다운로드

```bash
curl -L "https://github.com/D2-Xode/xode-solochain-release/releases/download/v0.1.1/xode-solochain-node" -o xode-solochain-node
```

STEP 2: 체인 스펙 다운로드

```bash
curl -L "https://github.com/D2-Xode/xode-solochain-release/releases/download/v0.1.1/xode-mainnet-raw.json" -o xode-mainnet-raw.json
```

STEP 3: 바이너리를 실행 가능하게 만들기

```bash
chmod +x xode-solochain-node
```

STEP 4: Polkadot 바이너리 다운로드

`polkadot` 바이너리는 노드 키를 생성하는 데에만 사용합니다.

```bash
curl -L "https://github.com/paritytech/polkadot-sdk/releases/download/polkadot-stable2512-2/polkadot" -o polkadot
chmod +x polkadot
```

STEP 5: 노드 키 생성

```bash
./polkadot key generate-node-key --file /home/ubuntu/node-key
```

이 파일에는 노드의 네트워크 개인 키가 들어 있습니다. 명령은 다른 노드가 내 노드를 찾을 때 쓰는 피어 ID를 출력합니다. 피어 ID를 기록해 두고, 파일은 비공개로 보관하며 잃어버리지 마세요. 노드는 시작할 때마다 같은 키가 필요합니다.

STEP 6: 실행 스크립트 만들기:

```bash
nano launch-node.sh
```

```bash
#!/bin/bash
BASE_DIR=/home/ubuntu

$BASE_DIR/xode-solochain-node \
--chain $BASE_DIR/xode-mainnet-raw.json \
--base-path $BASE_DIR/data \
--rpc-port 9944 \
--validator \
--node-key $(cat $BASE_DIR/node-key) \
--telemetry-url "wss://telemetry.polkadot.io/submit/ 0" \
--name "xode-x1-validator-name"
```

파일을 `/home/ubuntu`가 아닌 다른 곳에 다운로드했다면 `BASE_DIR`을 바꾸고, `--name`에는 검증자 이름을 입력하세요. 검증자에는 `--rpc-external`을 추가하지 마세요. RPC는 해당 머신에서만 접근할 수 있어야 합니다.

STEP 7: launch-node.sh를 실행 가능하게 만들기

```bash
chmod +x launch-node.sh
```

STEP 8: 서비스 만들기:

```bash
sudo nano /etc/systemd/system/xode-solochain.service
```

```ini
[Unit]
Description=Xode X1 Validator
[Service]
ExecStart=/home/ubuntu/launch-node.sh
Restart=always
RestartSec=120
[Install]
WantedBy=multi-user.target
```

STEP 9: 서비스 활성화

```bash
sudo systemctl enable xode-solochain.service
```

STEP 10: 서비스 시작

```bash
sudo systemctl start xode-solochain.service
```

STEP 11: 30초 기다린 후 서비스가 실행 중인지 확인

```bash
journalctl -f -u xode-solochain
```

다음 단계로 넘어가기 전에 노드 동기화가 끝날 때까지 기다리세요.

STEP 12: 세션 키 생성

검증자 머신에서 실행하세요:

```bash
curl -H "Content-Type: application/json" \
  -d '{"id":1, "jsonrpc":"2.0", "method":"author_rotateKeys", "params":[]}' \
  http://localhost:9944
```

응답의 `result`가 세션 키이며, `0x`로 시작하는 긴 16진수 문자열입니다. 대응하는 개인 키는 노드의 베이스 경로에 저장됩니다.

STEP 13: 세션 키를 온체인에 등록

[XODE X1에 연결된 Polkadot-JS Apps](https://polkadot.js.org/apps/?rpc=wss%3A%2F%2Fsolochain.xode.net#/explorer)를 여세요(RPC 엔드포인트 `wss://solochain.xode.net`, 또는 위 [공개 RPC 엔드포인트](#공개-rpc-엔드포인트) 표의 아무 주소).

**Developer → Extrinsics**로 이동해 검증자 계정으로 다음을 제출하세요:

* `session.setKeys`: `keys`에는 STEP 12의 16진수 문자열을, `proof`에는 `0x`를 입력

STEP 14: 후보 등록 및 본드

같은 계정으로 다음을 제출하세요:

1. `xodeStaking.registerCandidate`
2. `xodeStaking.bondCandidate`: `newBond`는 최소 100 XON. 최소 단위로 입력하므로 100 XON은 `100000000000000`입니다(소수점 12자리).

다음 세션이 시작될 때 계정이 검증자 집합에 들어갈 수 있습니다. 검증자가 되면 노드 로그에 직접 생성한 블록을 준비하고 가져오는 내용이 표시됩니다.

## 포트

| 포트 | 용도 |
|------|------|
| 30333 | p2p. 다른 노드가 접속할 수 있도록 열어 두세요. |
| 9944 | Substrate JSON-RPC (HTTP 및 WebSocket) |
| 9615 | Prometheus 메트릭 |

RPC는 기본적으로 localhost에서만 수신합니다. 다른 머신에서 접속하려면 스크립트에 `--rpc-external`과 `--rpc-cors all`을 추가하고, 이 경우 방화벽이나 프록시 뒤에 두세요.

노드가 실행되면 [Polkadot-JS Apps](https://polkadot.js.org/apps/#/explorer?rpc=ws://localhost:9944)로 연결할 수 있습니다.
