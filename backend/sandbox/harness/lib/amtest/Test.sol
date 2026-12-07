// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// Minimal validator-owned test base (subset of forge-std), vendored so the
/// sandbox needs no network and the harness surface stays small and pinned.
interface Vm {
    function deal(address who, uint256 newBalance) external;
    function prank(address sender) external;
    function startPrank(address sender) external;
    function stopPrank() external;
    function expectRevert() external;
    function label(address account, string calldata newLabel) external;
    function addr(uint256 privateKey) external pure returns (address);
}

abstract contract Test {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    event log(string);
    event log_named_uint(string key, uint256 val);
    event log_named_address(string key, address val);

    function makeAddr(string memory name) internal returns (address a) {
        a = vm.addr(uint256(keccak256(bytes(name))));
        vm.label(a, name);
    }

    function assertTrue(bool c, string memory err) internal pure { require(c, err); }
    function assertFalse(bool c, string memory err) internal pure { require(!c, err); }
    function assertEq(uint256 a, uint256 b, string memory err) internal pure { require(a == b, err); }
    function assertEq(address a, address b, string memory err) internal pure { require(a == b, err); }
    function assertGe(uint256 a, uint256 b, string memory err) internal pure { require(a >= b, err); }
}
