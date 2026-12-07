// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Old-style token: returns false instead of reverting on failure.
contract LegacyToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor(uint256 supply) {
        balanceOf[msg.sender] = supply;
    }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transfer(address to, uint256 v) external returns (bool) {
        if (balanceOf[msg.sender] < v) return false;
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
        return true;
    }

    function transferFrom(address f, address to, uint256 v) external returns (bool) {
        if (balanceOf[f] < v || allowance[f][msg.sender] < v) return false;
        allowance[f][msg.sender] -= v;
        balanceOf[f] -= v;
        balanceOf[to] += v;
        return true;
    }
}

/// @notice Holds LegacyToken for users.
contract TokenEscrow {
    LegacyToken public immutable token;
    mapping(address => uint256) public credits;

    constructor(LegacyToken t) {
        token = t;
    }

    function depositTokens(uint256 amount) external {
        token.transferFrom(msg.sender, address(this), amount);
        credits[msg.sender] += amount;
    }

    function withdrawTokens(uint256 amount) external {
        require(credits[msg.sender] >= amount, "insufficient");
        credits[msg.sender] -= amount;
        token.transfer(msg.sender, amount);
    }
}
