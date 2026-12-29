// Node.js 18+. Check an RPC fallback at a historical block and at the moving finalized tip.
import { pathToFileURL } from 'node:url'
import { setTimeout as pause } from 'node:timers/promises'

const usage = 'Usage: node x1-archive.mjs <candidate URL> <reference URL> <decimal block height>'

function endpoint(value) {
  const url = new URL(value)
  const local = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('Use HTTPS for remote endpoints or HTTP on loopback.')
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Use a plain endpoint without credentials, query parameters or fragments.')
  }
  return url.href
}

async function readJson(url, body) {
  // A closed keep-alive connection can break a read. Retry the transport once.
  for (let attempt = 0; ; attempt++) {
    let response
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      })
    } catch (error) {
      if (attempt || (error.name !== 'TimeoutError' && !error.cause?.code)) throw error
      await pause(500)
      continue
    }
    if (!response.ok) throw new Error('HTTP ' + response.status)
    return response.json()
  }
}

function rpc(url, label) {
  return async (method, params = []) => {
    try {
      const reply = await readJson(url, JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }))
      if (reply?.jsonrpc !== '2.0' || reply.id !== 1) throw new Error('invalid RPC response')
      if (reply.error) throw new Error('RPC error ' + reply.error.code)
      if (reply.result == null) throw new Error('result unavailable')
      return reply.result
    } catch (error) {
      throw new Error(label + ' ' + method + ': ' + (error.cause?.code ?? error.message))
    }
  }
}

function blockHash(value) {
  if (typeof value !== 'string' || !/^0x[0-9a-f]{64}$/i.test(value)) {
    throw new Error('Invalid block hash.')
  }
  return value.toLowerCase()
}

async function checkpoint(call) {
  const hash = blockHash(await call('chain_getFinalizedHead'))
  // A header without a hash defaults to the best block, which may be unfinalized.
  const { number } = await call('chain_getHeader', [hash])
  if (typeof number !== 'string' || !/^0x[0-9a-f]+$/i.test(number) ||
      !Number.isSafeInteger(Number(number))) throw new Error('Invalid block height.')
  return { height: Number(number), hash }
}

async function sample(node, peer) {
  // Take the reference sample first so a moving head does not give us a false lag.
  const target = await checkpoint(peer)
  const local = await checkpoint(node)
  const health = await node('system_health')
  if (typeof health.isSyncing !== 'boolean' || !Number.isSafeInteger(health.peers) || health.peers < 0) {
    throw new Error('Invalid node health response.')
  }
  const commonHeight = Math.min(local.height, target.height)
  const localHash = local.height === commonHeight ? local.hash
    : blockHash(await node('chain_getBlockHash', [commonHeight]))
  const referenceHash = target.height === commonHeight ? target.hash
    : blockHash(await peer('chain_getBlockHash', [commonHeight]))
  if (localHash !== referenceHash) throw new Error('Block hashes disagree at height ' + commonHeight + '.')

  return {
    referenceFinalized: target.height,
    nodeFinalized: local.height,
    blocksBehindSample: Math.max(0, target.height - local.height),
    commonHeight,
    commonHash: localHash,
    peers: health.peers,
    isSyncing: health.isSyncing,
  }
}

function version({ specName, specVersion, transactionVersion }) {
  if (typeof specName !== 'string' || !specName ||
      !Number.isSafeInteger(specVersion) || specVersion < 0 ||
      !Number.isSafeInteger(transactionVersion) || transactionVersion < 0) {
    throw new Error('Invalid runtime version.')
  }
  return { specName, specVersion, transactionVersion }
}

async function historicalState(node, peer, height) {
  const [a, b] = await Promise.all([node('chain_getBlockHash', [height]), peer('chain_getBlockHash', [height])])
  const hash = blockHash(a)
  if (hash !== blockHash(b)) throw new Error('Historical hashes disagree at height ' + height + '.')
  // A node may retain the block hash after it has pruned the state.
  const [x, y] = await Promise.all([node('state_getRuntimeVersion', [hash]), peer('state_getRuntimeVersion', [hash])])
  const runtime = version(x)
  if (JSON.stringify(runtime) !== JSON.stringify(version(y))) {
    throw new Error('Runtime versions disagree at height ' + height + '.')
  }
  return { height, hash, ...runtime }
}

export async function checkArchive(nodeUrl, referenceUrl, height, interval = 10000) {
  if (!Number.isSafeInteger(height) || height < 0) throw new Error('Invalid historical height.')
  const candidate = endpoint(nodeUrl)
  const reference = endpoint(referenceUrl)
  if (candidate === reference) throw new Error('Choose two distinct endpoints.')
  const node = rpc(candidate, 'node')
  const peer = rpc(reference, 'reference')
  const [a, b] = await Promise.all([node('chain_getBlockHash', [0]), peer('chain_getBlockHash', [0])])
  if (blockHash(a) !== blockHash(b)) throw new Error('Different genesis hashes. Check network selection.')

  const first = await sample(node, peer)
  if (height > first.commonHeight) throw new Error('Requested height exceeds the common finalized height.')
  const historical = await historicalState(node, peer, height)
  await pause(interval)
  const last = await sample(node, peer)
  const nodeAdvance = last.nodeFinalized - first.nodeFinalized
  const referenceAdvance = last.referenceFinalized - first.referenceFinalized
  if (nodeAdvance < 0 || referenceAdvance < 0) throw new Error('Finalized height went backwards.')
  if (first.commonHeight === last.commonHeight && first.commonHash !== last.commonHash) {
    throw new Error('Finalized hash changed at height ' + first.commonHeight + '.')
  }
  const reasons = []
  if (!referenceAdvance) reasons.push('reference-stationary')
  if (!nodeAdvance) reasons.push('node-stationary')
  if (last.blocksBehindSample > 0) reasons.push('behind')
  if (last.isSyncing) reasons.push('syncing')
  if (!last.peers) reasons.push('no-peers')
  return {
    status: reasons.length ? 'wait' : 'sample-matched',
    historical, reasons, nodeAdvance, referenceAdvance, ...last,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 5 || !/^\d+$/.test(process.argv[4])) throw new Error(usage)
    const result = await checkArchive(process.argv[2], process.argv[3], Number(process.argv[4]))
    console.log(JSON.stringify(result, null, 2))
    process.exitCode = result.status === 'sample-matched' ? 0 : 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
