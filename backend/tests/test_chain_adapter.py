"""Parsing of the metagraph dict the bittensor SDK returns on a real chain (parallel arrays, raw units)."""
from auditmesh.chain import _neurons_from_graph, _split_emission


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


def test_miner_with_a_permit_is_still_a_miner():
    """Small subnets give every neuron a permit; a miner that earned stake must keep receiving tasks."""
    graph = {"hotkeys": ["hk-miner"], "total_stake": [50_000_000_000], "validator_permit": [True],
             "axons": [{"ip": 2886746576, "port": 8101, "ip_type": 4}]}
    [miner] = _neurons_from_graph(graph)
    assert not miner.is_validator


def test_emission_is_apportioned_by_split_and_incentive():
    [n] = _neurons_from_graph({"hotkeys": ["hk"], "emission": [10_000_000_000], "incentives": [0]})
    n.incentive = [1.0, 0.0]
    _split_emission([n], [39321, 26214])
    assert n.emission == [10.0, 0.0]


def test_validator_waits_for_its_permit():
    from types import SimpleNamespace

    from neurons.validator import wait_for_permit

    states = [False, False, True]
    chain = SimpleNamespace(state=lambda: SimpleNamespace(
        neurons=[SimpleNamespace(hotkey="me", is_validator=states.pop(0))]))
    naps = []
    wait_for_permit(chain, "me", sleep=naps.append)
    assert naps == [5, 5] and not states
