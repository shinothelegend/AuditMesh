// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Smart wallet meant to sit behind a proxy, so it is set up with initialize() instead of a constructor.
contract SmartWallet {
    address public owner;
    uint256 public sendLimit;
    bool public initialized;

    event Initialized(address indexed owner, uint256 sendLimit);
    event Sent(address indexed to, uint256 amount);

    function initialize(address newOwner, uint256 newLimit) external {
        require(newOwner != address(0), "zero owner");
        owner = newOwner;
        sendLimit = newLimit;
        initialized = true;
        emit Initialized(newOwner, newLimit);
    }

    receive() external payable {}

    function sendFunds(address payable to, uint256 amount) external {
        require(msg.sender == owner, "not owner");
        require(amount <= sendLimit, "over limit");
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "send failed");
        emit Sent(to, amount);
    }
}
