import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkArchive } from '../docs/public/x1-archive.mjs'

const node = 'http://127.0.0.1:9944/'
const peer = 'https://reference.example/'
const hash = n => '0x' + n.toString(16).padStart(64, '0')
const runtime = { specName: 'fixture', specVersion: 5, transactionVersion: 2 }
const check = (height = 10) => checkArchive(node, peer, height, 0)

// Model two JSON-RPC servers. Reject unexpected methods and unpinned header reads.
function simulate(t, { height = 101, target = 100, peers = 3, syncing = false,
  nodeStep = 1, peerStep = 1, intercept } = {}) {
  const calls = []
  let round = 0
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    const { method, params, id } = JSON.parse(request.body)
    const local = url === node
    if (!local && method === 'chain_getFinalizedHead') round++
    const tip = local ? height + (round - 1) * nodeStep : target + (round - 1) * peerStep
    calls.push({ url, method, params })
    const override = intercept?.(url, method, params)
    if (override) return override
    let result
    switch (method) {
      case 'chain_getBlockHash':
        assert.ok(Number.isInteger(params[0]) && params[0] <= tip)
        result = hash(params[0])
        break
      case 'chain_getFinalizedHead':
        result = hash(tip)
        break
      case 'chain_getHeader':
        assert.deepEqual(params, [hash(tip)])
        result = { number: '0x' + tip.toString(16) }
        break
      case 'system_health':
        assert.ok(local)
        result = { peers, isSyncing: syncing }
        break
      case 'state_getRuntimeVersion':
        assert.deepEqual(params, [hash(10)])
        result = runtime
        break
      default:
        assert.fail('Unexpected RPC method ' + method)
    }
    return Response.json({ jsonrpc: '2.0', id, result })
  })
  return calls
}

test('ahead: compare the reference checkpoint against the node at the same height', async t => {
  const calls = simulate(t)
  assert.deepEqual(await check(), {
    status: 'sample-matched', referenceFinalized: 101, nodeFinalized: 102,
    historical: { height: 10, hash: hash(10), ...runtime },
    reasons: [], nodeAdvance: 1, referenceAdvance: 1,
    blocksBehindSample: 0, commonHeight: 101, commonHash: hash(101), peers: 3, isSyncing: false,
  })
  assert.deepEqual(calls.at(-1), { url: node, method: 'chain_getBlockHash', params: [101] })
})

test('behind: query the reference at the node height and report the gap', async t => {
  const calls = simulate(t, { height: 80 })
  const result = await check()
  assert.equal(result.status, 'wait')
  assert.equal(result.blocksBehindSample, 20)
  assert.deepEqual(calls.at(-1), { url: peer, method: 'chain_getBlockHash', params: [81] })
})

test('equal heights use the two observed finalized hashes', async t => {
  const calls = simulate(t, { height: 100 })
  assert.equal((await check()).status, 'sample-matched')
  assert.equal(calls.filter(c => c.method === 'chain_getBlockHash').length, 4)
})

for (const [name, options] of [
  ['no-peers', { peers: 0 }], ['syncing', { syncing: true }],
  ['node-stationary', { nodeStep: 0 }], ['reference-stationary', { peerStep: 0 }],
]) {
  test(name + ' never reports a reached checkpoint', async t => {
    simulate(t, options)
    const result = await check()
    assert.equal(result.status, 'wait')
    assert.deepEqual(result.reasons, [name])
  })
}

for (const [name, method, reply, reason] of [
  ['wrong network', 'chain_getBlockHash', { result: hash(7) }, /genesis/],
  ['different history', 'chain_getFinalizedHead', { result: hash(999) }, /hashes disagree/],
  ['bad height', 'chain_getHeader', { result: { number: '0x123junk' } }, /height/],
  ['missing header', 'chain_getHeader', { result: null }, /unavailable/],
  ['invalid hash', 'chain_getFinalizedHead', { result: '0x40' }, /block hash/],
  ['invalid health', 'system_health', { result: { peers: 2 } }, /health/],
  ['pruned state', 'state_getRuntimeVersion', { error: { code: -32000 } }, /node state_getRuntimeVersion/],
  ['version mismatch', 'state_getRuntimeVersion', { result: { ...runtime, specVersion: 6 } }, /versions disagree/],
  ['partial version', 'state_getRuntimeVersion', { result: { specName: 'fixture' } }, /Invalid runtime/],
  ['wrong id', 'chain_getHeader', { id: 2, result: { number: '0x33' } }, /RPC response/],
  ['RPC error', 'system_health', { error: { code: -32601 } }, /system_health: RPC error -32601/],
]) {
  test(name, async t => {
    simulate(t, {
      height: 100,
      intercept(url, name) {
        if (url !== node) return
        if (name === method) return Response.json({ jsonrpc: '2.0', id: 1, ...reply })
        if (method === 'chain_getFinalizedHead' && name === 'chain_getHeader') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: { number: '0x64' } })
        }
      },
    })
    await assert.rejects(check(), reason)
  })
}

test('unavailable history on the taller node is inconclusive', async t => {
  simulate(t, { intercept(url, name, params) {
    if (url === node && name === 'chain_getBlockHash' && params[0] > 0) {
      return Response.json({ jsonrpc: '2.0', id: 1, result: null })
    }
  } })
  await assert.rejects(check(), /node chain_getBlockHash: result unavailable/)
})

test('different historical hashes stop the probe before runtime reads', async t => {
  const calls = simulate(t, { intercept(url, method, params) {
    if (url === peer && method === 'chain_getBlockHash' && params[0] === 10) {
      return Response.json({ jsonrpc: '2.0', id: 1, result: hash(8) })
    }
  } })
  await assert.rejects(check(), /Historical hashes disagree/)
  assert.ok(calls.every(c => c.method !== 'state_getRuntimeVersion'))
})

test('do not read state for heights above the common finalized tip', async t => {
  simulate(t)
  await assert.rejects(check(101), /exceeds/)
})

test('regressing finality is inconclusive', async t => {
  simulate(t, { peerStep: -1 })
  await assert.rejects(check(), /backwards/)
})

test('reject identical, credential-bearing and insecure remote URLs before sending requests', async t => {
  const calls = simulate(t)
  await assert.rejects(checkArchive(node, node.slice(0, -1), 10), /distinct/)
  await assert.rejects(checkArchive(node, 'https://user:pass@example.org', 10), /credentials/)
  await assert.rejects(checkArchive(node, 'http://example.org', 10), /HTTPS/)
  await assert.rejects(check(-1), /historical height/)
  assert.equal(calls.length, 0)
})
