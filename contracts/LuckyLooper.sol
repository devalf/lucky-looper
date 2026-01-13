// SPDX-License-Identifier: MIT
pragma solidity ^0.8.33;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";

/**
 * @title LuckyLooper
 * @author Alex
 * @notice Simple lottery contract. V1 uses basic randomness (NOT PRODUCTION SAFE).
 */
contract LuckyLooper is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    ReentrancyGuardUpgradeable
{
    enum RoundState { ACTIVE, COMPLETED, CANCELLED }

    // Constants (inlined by compiler, no storage cost)
    uint64 public constant MAX_TICKET_PRICE = 0.5 ether;
    uint32 public constant UNCLAIMED_TIMEOUT = 30 days;
    uint8 public constant MAX_FEE_PERCENT = 20;

    // Slot 0: Config (64 + 32 + 8 + 8 = 112 bits) - packed in one slot
    uint64 public ticketPrice;
    uint32 public drawInterval;
    uint8 public minParticipants;
    uint8 public ownerFeePercent;

    // Slot 1: Round state (16 + 40 + 64 + 8 = 128 bits) - packed in one slot
    uint16 public currentRoundId;
    uint40 public roundStartTime;
    uint64 public prizePool;
    RoundState public roundState; // 8 bits

    // Slot 2: address (160 bits)
    address public roundWinner;

    // Slot 3: Balances
    uint64 public ownerFees;

    // Dynamic - per round data (gas efficient: no delete needed)
    // Historical data is preserved per round ID, avoiding expensive cleanup operations.
    // This approach trades storage growth for computational efficiency, as reading
    // historical round data is cheaper than deleting large arrays on state transitions.
    // NOTE: While individually cheaper per transaction, this pattern is inefficient for
    // blockchain infrastructure—data accumulates indefinitely
    mapping(uint16 => address[]) internal _participants;
    mapping(uint16 => mapping(address => bool)) internal _hasParticipated;

    // Pending balances
    mapping(address => uint64) public pendingPrize;
    mapping(address => uint64) public pendingRefund;

    // Prize claim tracking
    mapping(uint16 => uint40) public prizeClaimDeadline;

    // Events
    event RoundStarted(uint256 indexed roundId);
    event TicketBought(uint256 indexed roundId, address indexed participant);
    event WinnerSelected(uint256 indexed roundId, address indexed winner, uint256 prize);
    event PrizeClaimed(address indexed winner, uint256 amount);
    event RefundClaimed(address indexed participant, uint256 amount);
    event RoundCancelled(uint256 indexed roundId);
    event FeesWithdrawn(address indexed owner, uint256 amount);

    // Errors
    error InvalidConfig();
    error RoundNotActive();
    error AlreadyParticipated();
    error WrongTicketPrice();
    error DrawNotReady();
    error NotEnoughParticipants();
    error NothingToClaim();
    error TransferFailed();
    error TooEarlyToClaim();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        uint64 _ticketPrice,
        uint32 _drawInterval,
        uint8 _minParticipants,
        uint8 _ownerFeePercent
    ) external initializer {
        __Ownable_init(msg.sender);
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();

        if (_ticketPrice == 0 || _ticketPrice > MAX_TICKET_PRICE) revert InvalidConfig();
        if (_minParticipants == 0) revert InvalidConfig();
        if (_ownerFeePercent > MAX_FEE_PERCENT) revert InvalidConfig();

        ticketPrice = _ticketPrice;
        drawInterval = _drawInterval;
        minParticipants = _minParticipants;
        ownerFeePercent = _ownerFeePercent;

        _startNewRound();
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}

    // ============ Main Functions ============

    function buyTicket() external payable nonReentrant {
        if (roundState != RoundState.ACTIVE) revert RoundNotActive();
        if (msg.value != ticketPrice) revert WrongTicketPrice();
        if (_hasParticipated[currentRoundId][msg.sender]) revert AlreadyParticipated();

        uint64 fee = (ticketPrice * ownerFeePercent) / 100;
        ownerFees += fee;
        prizePool += ticketPrice - fee;

        _participants[currentRoundId].push(msg.sender);
        _hasParticipated[currentRoundId][msg.sender] = true;

        emit TicketBought(currentRoundId, msg.sender);
    }

    function draw() external nonReentrant {
        if (roundState != RoundState.ACTIVE) revert RoundNotActive();
        if (block.timestamp < roundStartTime + drawInterval) revert DrawNotReady();

        uint256 participantCount = _participants[currentRoundId].length;
        if (participantCount < minParticipants) revert NotEnoughParticipants();

        // Simple random (NOT SECURE - testnet only)
        uint256 idx = uint256(keccak256(abi.encodePacked(
            block.prevrandao, block.timestamp, participantCount
        ))) % participantCount;

        address winner = _participants[currentRoundId][idx];
        uint64 prize = prizePool;

        roundWinner = winner;
        roundState = RoundState.COMPLETED;
        pendingPrize[winner] += prize;
        prizeClaimDeadline[currentRoundId] = uint40(block.timestamp + UNCLAIMED_TIMEOUT);

        emit WinnerSelected(currentRoundId, winner, prize);

        _startNewRound();
    }

    function claimPrize() external nonReentrant {
        uint256 amount = pendingPrize[msg.sender];
        if (amount == 0) revert NothingToClaim();

        delete pendingPrize[msg.sender];

        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit PrizeClaimed(msg.sender, amount);
    }

    function cancelRound() external nonReentrant {
        if (roundState != RoundState.ACTIVE) revert RoundNotActive();
        if (block.timestamp < roundStartTime + drawInterval) revert DrawNotReady();

        address[] storage roundParticipants = _participants[currentRoundId];
        if (roundParticipants.length >= minParticipants) revert NotEnoughParticipants();

        roundState = RoundState.CANCELLED;

        // Return funds (minus fee already taken)
        uint64 refundAmount = ticketPrice - (ticketPrice * ownerFeePercent) / 100;
        for (uint256 i = 0; i < roundParticipants.length; i++) {
            pendingRefund[roundParticipants[i]] += refundAmount;
        }

        emit RoundCancelled(currentRoundId);

        _startNewRound();
    }

    function claimRefund() external nonReentrant {
        uint256 amount = pendingRefund[msg.sender];
        if (amount == 0) revert NothingToClaim();

        delete pendingRefund[msg.sender];

        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit RefundClaimed(msg.sender, amount);
    }

    // ============ Owner Functions ============

    function withdrawFees() external onlyOwner nonReentrant {
        uint256 amount = ownerFees;
        if (amount == 0) revert NothingToClaim();

        delete ownerFees;

        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit FeesWithdrawn(msg.sender, amount);
    }

    function claimUnclaimedPrize(uint16 roundId, address winner) external onlyOwner nonReentrant {
        if (block.timestamp < prizeClaimDeadline[roundId]) revert TooEarlyToClaim();

        uint256 amount = pendingPrize[winner];
        if (amount == 0) revert NothingToClaim();

        delete pendingPrize[winner];

        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function updateConfig(
        uint64 _ticketPrice,
        uint32 _drawInterval,
        uint8 _minParticipants,
        uint8 _ownerFeePercent
    ) external onlyOwner {
        if (_participants[currentRoundId].length > 0) revert RoundNotActive();
        if (_ticketPrice == 0 || _ticketPrice > MAX_TICKET_PRICE) revert InvalidConfig();
        if (_minParticipants == 0) revert InvalidConfig();
        if (_ownerFeePercent > MAX_FEE_PERCENT) revert InvalidConfig();

        ticketPrice = _ticketPrice;
        drawInterval = _drawInterval;
        minParticipants = _minParticipants;
        ownerFeePercent = _ownerFeePercent;
    }

    // ============ Internal ============

    function _startNewRound() internal {
        currentRoundId++;
        roundStartTime = uint40(block.timestamp);
        prizePool = 0;
        roundState = RoundState.ACTIVE;
        roundWinner = address(0);

        emit RoundStarted(currentRoundId);
    }

    // _cleanup() removed - no longer needed with per-round mappings

    // ============ View ============

    function getParticipants() external view returns (address[] memory) {
        return _participants[currentRoundId];
    }

    function getParticipants(uint16 roundId) external view returns (address[] memory) {
        return _participants[roundId];
    }

    function getParticipantCount() external view returns (uint256) {
        return _participants[currentRoundId].length;
    }

    function hasParticipated(address participant) external view returns (bool) {
        return _hasParticipated[currentRoundId][participant];
    }

    function hasParticipated(uint16 roundId, address participant) external view returns (bool) {
        return _hasParticipated[roundId][participant];
    }

    function canDraw() external view returns (bool) {
        return roundState == RoundState.ACTIVE &&
               block.timestamp >= roundStartTime + drawInterval &&
               _participants[currentRoundId].length >= minParticipants;
    }

    function canCancel() external view returns (bool) {
        return roundState == RoundState.ACTIVE &&
               block.timestamp >= roundStartTime + drawInterval &&
               _participants[currentRoundId].length < minParticipants;
    }

    function timeUntilDraw() external view returns (uint256) {
        uint256 drawTime = roundStartTime + drawInterval;
        if (block.timestamp >= drawTime) return 0;
        return drawTime - block.timestamp;
    }
}
