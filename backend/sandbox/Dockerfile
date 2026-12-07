# Pinned scoring sandbox: Foundry + solc, no network at run time.
#   docker build -t auditmesh/sandbox:latest sandbox/
#   AM_SANDBOX=docker on the validator
FROM debian:bookworm-slim
ARG FOUNDRY_VERSION=v1.5.1
ARG SOLC_VERSION=0.8.28
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/* \
 && curl -sSL "https://github.com/foundry-rs/foundry/releases/download/${FOUNDRY_VERSION}/foundry_${FOUNDRY_VERSION}_linux_amd64.tar.gz" \
    | tar xz -C /usr/local/bin forge anvil cast \
 && curl -sSL -o /usr/local/bin/solc "https://github.com/ethereum/solidity/releases/download/v${SOLC_VERSION}/solc-static-linux" \
 && chmod +x /usr/local/bin/solc \
 && useradd -u 1000 -m runner
USER 1000
WORKDIR /work
