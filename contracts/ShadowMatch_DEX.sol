pragma solidity ^08.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract ShadowMatch_DEX is ZamaEthereumConfig {
    
    struct Order {
        euint32 encryptedAmount;
        euint32 encryptedPrice;
        uint256 publicNonce;
        address creator;
        uint256 timestamp;
        bool isMatched;
    }
    
    mapping(bytes32 => Order) public orderBook;
    bytes32[] public orderIds;
    
    event OrderCreated(bytes32 indexed orderId, address indexed creator);
    event OrderMatched(bytes32 indexed orderId1, bytes32 indexed orderId2, uint256 amount, uint256 price);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createOrder(
        externalEuint32 encryptedAmount,
        bytes calldata amountProof,
        externalEuint32 encryptedPrice,
        bytes calldata priceProof,
        uint256 publicNonce
    ) external {
        // Generate unique order ID
        bytes32 orderId = keccak256(abi.encodePacked(msg.sender, block.timestamp, publicNonce));
        require(orderBook[orderId].creator == address(0), "Order already exists");
        
        // Validate encrypted inputs
        require(FHE.isInitialized(FHE.fromExternal(encryptedAmount, amountProof)), "Invalid encrypted amount");
        require(FHE.isInitialized(FHE.fromExternal(encryptedPrice, priceProof)), "Invalid encrypted price");
        
        // Store order in order book
        orderBook[orderId] = Order({
            encryptedAmount: FHE.fromExternal(encryptedAmount, amountProof),
            encryptedPrice: FHE.fromExternal(encryptedPrice, priceProof),
            publicNonce: publicNonce,
            creator: msg.sender,
            timestamp: block.timestamp,
            isMatched: false
        });
        
        // Allow contract to use encrypted values
        FHE.allowThis(orderBook[orderId].encryptedAmount);
        FHE.allowThis(orderBook[orderId].encryptedPrice);
        
        // Make encrypted values publicly decryptable
        FHE.makePubliclyDecryptable(orderBook[orderId].encryptedAmount);
        FHE.makePubliclyDecryptable(orderBook[orderId].encryptedPrice);
        
        orderIds.push(orderId);
        emit OrderCreated(orderId, msg.sender);
    }
    
    function matchOrders(
        bytes32 orderId1, 
        bytes32 orderId2,
        bytes memory amountProof,
        bytes memory priceProof
    ) external {
        require(orderBook[orderId1].creator != address(0), "Order 1 does not exist");
        require(orderBook[orderId2].creator != address(0), "Order 2 does not exist");
        require(!orderBook[orderId1].isMatched, "Order 1 already matched");
        require(!orderBook[orderId2].isMatched, "Order 2 already matched");
        
        // Perform encrypted matching logic
        euint32 encryptedAmount1 = orderBook[orderId1].encryptedAmount;
        euint32 encryptedAmount2 = orderBook[orderId2].encryptedAmount;
        euint32 encryptedPrice1 = orderBook[orderId1].encryptedPrice;
        euint32 encryptedPrice2 = orderBook[orderId2].encryptedPrice;
        
        // Homomorphic comparison of encrypted prices
        bool pricesMatch = FHE.eq(encryptedPrice1, encryptedPrice2);
        require(pricesMatch, "Prices do not match");
        
        // Homomorphic addition of encrypted amounts
        euint32 totalAmount = FHE.add(encryptedAmount1, encryptedAmount2);
        
        // Set orders as matched
        orderBook[orderId1].isMatched = true;
        orderBook[orderId2].isMatched = true;
        
        emit OrderMatched(orderId1, orderId2, FHE.toUint(totalAmount), FHE.toUint(encryptedPrice1));
    }
    
    function getOrder(bytes32 orderId) external view returns (
        euint32 encryptedAmount,
        euint32 encryptedPrice,
        uint256 publicNonce,
        address creator,
        uint256 timestamp,
        bool isMatched
    ) {
        require(orderBook[orderId].creator != address(0), "Order does not exist");
        Order storage order = orderBook[orderId];
        
        return (
            order.encryptedAmount,
            order.encryptedPrice,
            order.publicNonce,
            order.creator,
            order.timestamp,
            order.isMatched
        );
    }
    
    function getAllOrderIds() external view returns (bytes32[] memory) {
        return orderIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}