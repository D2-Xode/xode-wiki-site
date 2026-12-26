# Read a finalized X1 block with Python

You can follow a block back to its parent in five read-only requests. One [public X1 node](/network/xode-x1-node) supplies the header. A second node looks up both blocks by height so you can compare the hashes. All you need is Python 3.8 or later with internet access. No wallet, XON or local node is required.

## Run the example

Save the code as `read_x1.py` and run `python3 read_x1.py` (on Windows, `py -3 read_x1.py`). The script uses only the Python standard library.

<<< @/snippets/read_x1.py

## Read the output

Here's one run with the hashes shortened. The block numbers and hashes will change.

```text
X1 5624237 0x90c0fdfc...6f7972a7
Parent: 5624236 0x33c14614...9ef99572
Block matches: True
Parent matches: True
```

1. `system_chain` reports `X1`. `chain_getFinalizedHead` returns the hash of the most recent block the node considers finalized.
2. `chain_getHeader` takes that exact hash. Omitting it asks for the best block, which can be ahead of the finalized block. The header stores its height in hexadecimal, so the script converts it to decimal with `int(..., 16)`.
3. `parentHash` points one block back. On the second node, `chain_getBlockHash` at heights `5624237` and `5624236` reproduced both hashes in this example.

## Why compare heights?

Two healthy nodes can report different latest blocks a second apart. Using fixed heights keeps the comparison meaningful as the chain moves forward. Agreement only shows what the two nodes reported. It does not independently prove finality.

If the second node times out or returns `no result`, give it a moment to catch up or switch `archive` to `https://x1rpc.xode.net`. If a comparison is `False`, check that both endpoints serve X1 and repeat the lookup at the original height before relying on the result.
