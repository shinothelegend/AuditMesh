// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Community treasury. Anyone can donate; the owner pays out grants.
contract Treasury {
    address public owner;
    uint256 public totalPaid;

    event Donation(address indexed from, uint256 amount);
    event Payout(address indexed to, uint256 amount);
    event OwnerChanged(address indexed previous, address indexed next);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function donate() external payable {
        emit Donation(msg.sender, msg.value);
    }

    function setOwner(address next) external {
        require(next != address(0), "zero");
        emit OwnerChanged(owner, next);
        owner = next;
    }

    function payout(address payable to, uint256 amount) external onlyOwner {
        require(amount <= address(this).balance, "insufficient");
        totalPaid += amount;
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "send failed");
        emit Payout(to, amount);
    }
}
