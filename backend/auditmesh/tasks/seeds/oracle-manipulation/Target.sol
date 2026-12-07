// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract SimpleToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public totalSupply;

    constructor(uint256 supply) {
        balanceOf[msg.sender] = supply;
        totalSupply = supply;
    }

    function transfer(address to, uint256 v) external returns (bool) {
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
        return true;
    }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transferFrom(address f, address to, uint256 v) external returns (bool) {
        allowance[f][msg.sender] -= v;
        balanceOf[f] -= v;
        balanceOf[to] += v;
        return true;
    }
}

/// @notice Constant-product ETH/token pool.
contract SpotPool {
    SimpleToken public immutable token;
    uint256 public ethReserve;
    uint256 public tokenReserve;

    constructor(SimpleToken t) { token = t; }

    function seed(uint256 tokens) external payable {
        require(ethReserve == 0, "seeded");
        token.transferFrom(msg.sender, address(this), tokens);
        ethReserve = msg.value;
        tokenReserve = tokens;
    }

    function swapEthForToken() external payable returns (uint256 out) {
        out = tokenReserve * msg.value / (ethReserve + msg.value);
        ethReserve += msg.value;
        tokenReserve -= out;
        token.transfer(msg.sender, out);
    }

    function swapTokenForEth(uint256 amountIn) external returns (uint256 out) {
        token.transferFrom(msg.sender, address(this), amountIn);
        out = ethReserve * amountIn / (tokenReserve + amountIn);
        tokenReserve += amountIn;
        ethReserve -= out;
        (bool ok, ) = msg.sender.call{value: out}("");
        require(ok, "send failed");
    }

    /// @return ETH (wei) per 1e18 token units.
    function spotPrice() public view returns (uint256) {
        return ethReserve * 1e18 / tokenReserve;
    }
}

/// @notice Lends ETH against token collateral, valued at the pool price, 75% LTV.
contract SpotLender {
    SimpleToken public immutable token;
    SpotPool public immutable pool;
    mapping(address => uint256) public collateral;
    mapping(address => uint256) public debt;
    uint256 public totalCollateral;
    uint256 public totalDebt;

    constructor(SimpleToken t, SpotPool p) {
        token = t;
        pool = p;
    }

    receive() external payable {}

    function depositCollateral(uint256 amount) external {
        token.transferFrom(msg.sender, address(this), amount);
        collateral[msg.sender] += amount;
        totalCollateral += amount;
    }

    function maxBorrow(address user) public view returns (uint256) {
        return collateral[user] * pool.spotPrice() / 1e18 * 75 / 100;
    }

    function borrow(uint256 amount) external {
        require(debt[msg.sender] + amount <= maxBorrow(msg.sender), "undercollateralised");
        debt[msg.sender] += amount;
        totalDebt += amount;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "send failed");
    }

    function repay() external payable {
        require(msg.value <= debt[msg.sender], "overpay");
        debt[msg.sender] -= msg.value;
        totalDebt -= msg.value;
    }

    function withdrawCollateral(uint256 amount) external {
        collateral[msg.sender] -= amount;
        totalCollateral -= amount;
        require(debt[msg.sender] <= maxBorrow(msg.sender), "would be undercollateralised");
        token.transfer(msg.sender, amount);
    }
}
