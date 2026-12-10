"""Parsing of the metagraph dict the bittensor SDK returns on a real chain (parallel arrays, raw units)."""
from auditmesh.chain import _neurons_from_graph


def test_raw_metagraph_keeps_axons_and_converts_units():
    empty = {"ip": 0, "port": 0, "ip_type": 0}
    graph = {
        "hotkeys": ["hk-val", "hk-miner"],
        "coldkeys": ["ck-val", "ck-miner"],
        "total_stake": [175_000_000_000, 0],
        "emission": [0, 3_500_000_000],
        "incentives": [0, 65535],
        "trust": [],
        "validator_permit": [True, False],
        "axons": [empty, {"ip": (172 << 24) | (23 << 16) | (65 << 8) | 208, "port": 8101, "ip_type": 4}],
    }
    val, miner = _neurons_from_graph(graph)
    assert val.axon is None and val.is_validator and val.stake == 175.0
    assert miner.axon == "172.23.65.208:8101"
    assert miner.incentive == [1.0, 0.0] and miner.emission == [3.5, 0.0] and miner.trust == 0.0
