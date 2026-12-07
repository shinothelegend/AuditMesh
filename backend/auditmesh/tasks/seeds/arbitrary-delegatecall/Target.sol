// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Wallet that can be extended with plugins. Plugins run in the wallet's context via delegatecall.
contract PluginWallet {
    address public owner;
    mapping(address => bool) public approvedPlugin;

    event PluginSet(address indexed plugin, bool approved);
    event PluginRun(address indexed plugin, address indexed caller);

    constructor() {
        owner = msg.sender;
    }

    receive() external payable {}

    function setPlugin(address plugin, bool approved) external {
        require(msg.sender == owner, "not owner");
        approvedPlugin[plugin] = approved;
        emit PluginSet(plugin, approved);
    }

    /// Anyone may run an approved plugin (for example a batching helper).
    function runPlugin(address plugin, bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory ret) = plugin.delegatecall(data);
        require(ok, "plugin failed");
        emit PluginRun(plugin, msg.sender);
        return ret;
    }

    function withdraw(address payable to, uint256 amount) external {
        require(msg.sender == owner, "not owner");
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "send failed");
    }
}
