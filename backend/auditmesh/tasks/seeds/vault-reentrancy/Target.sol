// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Simple ETH vault. Users deposit and withdraw their own balance.
contract EtherVault {
    mapping(address => uint256) public balances;
    uint256 public totalDeposits;

    event Deposited(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount);

    function deposit() external payable {
        require(msg.value > 0, "zero");
        balances[msg.sender] += msg.value;
        totalDeposits += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function withdraw() external {
        uint256 amount = balances[msg.sender];
        require(amount > 0, "nothing");
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "send failed");
        balances[msg.sender] = 0;
        unchecked { totalDeposits -= amount; }
        emit Withdrawn(msg.sender, amount);
    }
}
