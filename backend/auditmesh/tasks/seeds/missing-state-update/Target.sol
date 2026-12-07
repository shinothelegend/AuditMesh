// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Airdrop vault: the owner allocates ETH to addresses, anyone can trigger a claim for an address.
contract AirdropVault {
    address public owner;
    mapping(address => uint256) public allocation;
    mapping(address => bool) public claimed;
    uint256 public totalAllocated;

    event Allocated(address indexed user, uint256 amount);
    event Claimed(address indexed user, uint256 amount);

    constructor() payable {
        owner = msg.sender;
    }

    receive() external payable {}

    function allocate(address user, uint256 amount) external {
        require(msg.sender == owner, "not owner");
        require(!claimed[user], "already claimed");
        totalAllocated = totalAllocated - allocation[user] + amount;
        allocation[user] = amount;
        emit Allocated(user, amount);
    }

    /// Pays `user` their allocation. Callable by anyone so relayers can claim for users.
    function claim(address user) external {
        require(!claimed[user], "already claimed");
        uint256 amount = allocation[user];
        require(amount > 0, "nothing to claim");
        (bool ok, ) = user.call{value: amount}("");
        require(ok, "send failed");
        emit Claimed(user, amount);
    }
}
