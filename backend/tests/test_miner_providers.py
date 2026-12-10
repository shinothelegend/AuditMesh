"""The AI miner against a fake OpenAI-compatible server: no network, no key."""
import time
from types import SimpleNamespace

import httpx

from auditmesh import config
from auditmesh.miner import agent

KEYS = ("ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "AM_MINER_PROVIDER", "AM_MINER_MODEL")


def _clear(monkeypatch):
    for k in KEYS:
        monkeypatch.delenv(k, raising=False)


def test_provider_follows_the_key_that_is_set(monkeypatch):
    _clear(monkeypatch)
    assert config.llm_provider() == "anthropic" and config.llm_problems()
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("AM_MINER_MODEL", "claude-opus-5-5")  # left over in an older .env
    assert config.llm_provider() == "gemini" and not config.llm_problems()
    assert config.llm_model("gemini") == "gemini-3.8-flash"
    monkeypatch.setenv("AM_MINER_PROVIDER", "nope")
    assert "AM_MINER_PROVIDER" in config.llm_problems()[0]


def test_gemini_miner_retries_a_busy_api_and_reads_fenced_json(monkeypatch):
    _clear(monkeypatch)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    code = "pragma solidity ^0.8.20; contract Attacker { constructor(address) payable {} function attack() external {} }"
    replies = [httpx.Response(429, headers={"retry-after": "2"}),
               httpx.Response(200, json={"choices": [{"message": {"content": "no json here"}}]}),
               httpx.Response(200, json={"choices": [{"message": {
                   "content": '```json\n{"reasoning": "r", "attacker": "%s"}\n```' % code}}]})]
    sent, naps = [], []

    def post(url, json, headers, timeout):
        sent.append((url, list(json["messages"]), headers))
        return replies.pop(0)

    monkeypatch.setattr(agent.httpx, "post", post)
    monkeypatch.setattr(agent.time, "sleep", naps.append)
    target = SimpleNamespace(name="T", vulnClass="v", invariant="i", source="s", unitTests="u")
    task = SimpleNamespace(phase="red", roundId="r-1", target=target, attackerInterface="rules",
                           deadline=time.time() + 600)
    assert agent.llm_solve(task) == code
    assert naps == [2.0] and not replies
    assert sent[0][0].startswith("https://generativelanguage.googleapis.com/")
    assert sent[0][2] == {"Authorization": "Bearer test-key"}
    assert [m["role"] for m in sent[-1][1]] == ["system", "user", "assistant", "user"]
