import json
from urllib.request import Request, urlopen

primary = "https://solochain.xode.net"
archive = "https://x1rpc2.xode.net"


def rpc(url, method, *params):
    payload = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    req = Request(url, json.dumps(payload).encode(), {"Content-Type": "application/json"})
    with urlopen(req, timeout=15) as response:
        reply = json.load(response)
    if "error" in reply:
        raise RuntimeError(reply["error"])
    if reply["result"] is None:
        raise RuntimeError(f"{method}: no result from {url}")
    return reply["result"]


chain = rpc(primary, "system_chain")
head = rpc(primary, "chain_getFinalizedHead")
header = rpc(primary, "chain_getHeader", head)
height = int(header["number"], 16)
print(chain, height, head)
print("Parent:", height - 1, header["parentHash"])

# Compare the same two heights, even if the chain has advanced.
print("Block matches:", rpc(archive, "chain_getBlockHash", height) == head)
print("Parent matches:", rpc(archive, "chain_getBlockHash", height - 1) == header["parentHash"])
