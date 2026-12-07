// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Sells event tickets at a fixed price and refunds unused ones.
contract TicketBooth {
    uint256 public constant PRICE = 1 ether;
    mapping(address => uint256) public tickets;
    uint256 public ticketsSold;

    event Bought(address indexed buyer, uint256 count);
    event Refunded(address indexed buyer, uint256 count);

    function buy(uint256 count) external payable {
        for (uint256 i = 0; i < count; i++) {
            require(msg.value >= PRICE, "underpaid");
            tickets[msg.sender] += 1;
            ticketsSold += 1;
        }
        emit Bought(msg.sender, count);
    }

    function refund(uint256 count) external {
        require(tickets[msg.sender] >= count, "not enough tickets");
        tickets[msg.sender] -= count;
        ticketsSold -= count;
        (bool ok, ) = msg.sender.call{value: count * PRICE}("");
        require(ok, "send failed");
        emit Refunded(msg.sender, count);
    }
}
