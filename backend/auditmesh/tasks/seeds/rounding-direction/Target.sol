// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Yield vault: ETH in, shares out. Share price grows as yield is added.
contract YieldVault {
    mapping(address => uint256) public shares;
    uint256 public totalShares;

    event Deposited(address indexed user, uint256 assets, uint256 shares);
    event Withdrawn(address indexed user, uint256 assets, uint256 shares);

    receive() external payable {}

    function totalAssets() public view returns (uint256) {
        return address(this).balance;
    }

    function deposit() external payable returns (uint256 minted) {
        require(msg.value > 0, "zero");
        uint256 before = totalAssets() - msg.value;
        minted = totalShares == 0 ? msg.value : msg.value * totalShares / before;
        require(minted > 0, "too small");
        shares[msg.sender] += minted;
        totalShares += minted;
        emit Deposited(msg.sender, msg.value, minted);
    }

    /// Burn `amount` shares for their ETH value (rounded down, in the vault's favour).
    function redeem(uint256 amount) external returns (uint256 assets) {
        assets = amount * totalAssets() / totalShares;
        shares[msg.sender] -= amount;
        totalShares -= amount;
        (bool ok, ) = msg.sender.call{value: assets}("");
        require(ok, "send failed");
        emit Withdrawn(msg.sender, assets, amount);
    }

    /// Withdraw exactly `assets` wei, burning the shares they are worth.
    function withdraw(uint256 assets) external returns (uint256 burned) {
        burned = assets * totalShares / totalAssets();
        shares[msg.sender] -= burned;
        totalShares -= burned;
        (bool ok, ) = msg.sender.call{value: assets}("");
        require(ok, "send failed");
        emit Withdrawn(msg.sender, assets, burned);
    }
}
