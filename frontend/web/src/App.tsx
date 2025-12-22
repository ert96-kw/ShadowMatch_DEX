import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface OrderData {
  id: string;
  name: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newOrderData, setNewOrderData] = useState({ name: "", value: "", amount: "" });
  const [selectedOrder, setSelectedOrder] = useState<OrderData | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterVerified, setFilterVerified] = useState(false);
  const [stats, setStats] = useState({ total: 0, verified: 0, averageValue: 0, recent: 0 });
  const [priceData, setPriceData] = useState<number[]>([]);
  const [volumeData, setVolumeData] = useState<number[]>([]);
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('FHEVM initialization failed:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setOrders([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const ordersList: OrderData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          ordersList.push({
            id: businessId,
            name: businessData.name,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading order data:', e);
        }
      }
      
      setOrders(ordersList);
      updateStats(ordersList);
      generateChartData(ordersList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setOrders([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (orderList: OrderData[]) => {
    const total = orderList.length;
    const verified = orderList.filter(o => o.isVerified).length;
    const averageValue = total > 0 ? orderList.reduce((sum, o) => sum + o.publicValue1, 0) / total : 0;
    const recent = orderList.filter(o => Date.now()/1000 - o.timestamp < 60 * 60 * 24).length;
    
    setStats({ total, verified, averageValue, recent });
  };

  const generateChartData = (orderList: OrderData[]) => {
    const prices: number[] = [];
    const volumes: number[] = [];
    
    orderList.slice(-10).forEach(order => {
      prices.push(order.publicValue1);
      volumes.push(order.publicValue2);
    });
    
    setPriceData(prices);
    setVolumeData(volumes);
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create orders" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createOrder = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingOrder(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating stealth order..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const orderValue = parseInt(newOrderData.value) || 0;
      const businessId = `order-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, orderValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newOrderData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newOrderData.amount) || 0,
        0,
        "ShadowMatch Order"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Order created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewOrderData({ name: "", value: "", amount: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingOrder(false); 
    }
  };

  const handleDecryptClick = async (orderId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(orderId);
  };

  const decryptData = async (orderId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(orderId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(orderId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(orderId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const result = await contract.isAvailable();
      if (result) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Contract check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredOrders = orders.filter(order => {
    const matchesSearch = order.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         order.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = !filterVerified || order.isVerified;
    return matchesSearch && matchesFilter;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing ShadowMatch DEX...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>ShadowMatch DEX</h1>
          <div className="subtitle">Stealth Order Matcher</div>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleIsAvailable} 
            className="check-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + New Order
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="left-panel">
          <div className="panel-header">
            <h3>Order Book</h3>
            <div className="search-box">
              <input 
                type="text" 
                placeholder="Search orders..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          
          <div className="filter-controls">
            <label className="filter-toggle">
              <input 
                type="checkbox" 
                checked={filterVerified}
                onChange={(e) => setFilterVerified(e.target.checked)}
              />
              <span>Verified Only</span>
            </label>
            <button 
              onClick={loadData} 
              className="refresh-btn" 
              disabled={isRefreshing}
            >
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          
          <div className="orders-list">
            {filteredOrders.length === 0 ? (
              <div className="no-orders">
                <p>No stealth orders found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Order"}
                </button>
              </div>
            ) : filteredOrders.map((order, index) => (
              <div 
                className={`order-item ${selectedOrder?.id === order.id ? "selected" : ""} ${order.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedOrder(order)}
              >
                <div className="order-title">{order.name}</div>
                <div className="order-meta">
                  <span>Size: {order.publicValue1}</span>
                  <span>{new Date(order.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="order-status">
                  {order.isVerified ? "✅ Verified" : "🔒 Encrypted"}
                  {order.isVerified && order.decryptedValue && (
                    <span className="verified-value">Value: {order.decryptedValue}</span>
                  )}
                </div>
                <div className="order-creator">By: {order.creator.substring(0, 6)}...{order.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
        
        <div className="center-panel">
          <div className="panel-header">
            <h3>Trading Panel</h3>
            <div className="panel-controls">
              <div className="fhe-status">
                FHE: {isInitialized ? "✅" : fhevmInitializing ? "⏳" : "❌"}
              </div>
            </div>
          </div>
          
          <div className="chart-container">
            <div className="chart-header">
              <h4>Price Chart</h4>
              <div className="timeframe">Live</div>
            </div>
            <div className="chart-placeholder">
              {priceData.map((price, idx) => (
                <div 
                  key={idx} 
                  className="chart-bar" 
                  style={{ height: `${Math.min(100, price * 10)}%` }}
                  title={`Price: ${price}`}
                />
              ))}
            </div>
            <div className="chart-footer">
              <div className="volume-chart">
                {volumeData.map((vol, idx) => (
                  <div 
                    key={idx} 
                    className="volume-bar" 
                    style={{ height: `${Math.min(100, vol * 5)}%` }}
                  />
                ))}
              </div>
            </div>
          </div>
          
          <div className="trading-controls">
            <div className="control-group">
              <label>Amount</label>
              <input type="number" placeholder="Enter amount" />
            </div>
            <div className="control-group">
              <label>Price</label>
              <input type="number" placeholder="Enter price" />
            </div>
            <div className="button-group">
              <button className="buy-btn">Buy</button>
              <button className="sell-btn">Sell</button>
            </div>
          </div>
        </div>
        
        <div className="right-panel">
          <div className="panel-header">
            <h3>Statistics</h3>
          </div>
          
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">Total Orders</div>
              <div className="stat-value">{stats.total}</div>
              <div className="stat-change">+{stats.recent} today</div>
            </div>
            
            <div className="stat-card">
              <div className="stat-label">Verified</div>
              <div className="stat-value">{stats.verified}</div>
              <div className="stat-change">{stats.total > 0 ? Math.round((stats.verified/stats.total)*100) : 0}%</div>
            </div>
            
            <div className="stat-card">
              <div className="stat-label">Avg Size</div>
              <div className="stat-value">{stats.averageValue.toFixed(1)}</div>
              <div className="stat-change">FHE Protected</div>
            </div>
            
            <div className="stat-card">
              <div className="stat-label">Live Volume</div>
              <div className="stat-value">24.5K</div>
              <div className="stat-change">+5.2%</div>
            </div>
          </div>
          
          <div className="data-board">
            <h4>Real-time Data</h4>
            <div className="data-stream">
              <div className="data-item">
                <span>Order Matches:</span>
                <span className="data-value">1,234</span>
              </div>
              <div className="data-item">
                <span>Active Pairs:</span>
                <span className="data-value">42</span>
              </div>
              <div className="data-item">
                <span>FHE Operations:</span>
                <span className="data-value">8,567</span>
              </div>
              <div className="data-item">
                <span>Avg Latency:</span>
                <span className="data-value">1.2s</span>
              </div>
            </div>
          </div>
          
          <div className="fhe-process">
            <h4>FHE Workflow</h4>
            <div className="process-steps">
              <div className="step">
                <div className="step-number">1</div>
                <div className="step-desc">Encrypt Intent</div>
              </div>
              <div className="step-arrow">→</div>
              <div className="step">
                <div className="step-number">2</div>
                <div className="step-desc">Stealth Match</div>
              </div>
              <div className="step-arrow">→</div>
              <div className="step">
                <div className="step-number">3</div>
                <div className="step-desc">Batch Settle</div>
              </div>
              <div className="step-arrow">→</div>
              <div className="step">
                <div className="step-number">4</div>
                <div className="step-desc">Verify</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateOrder 
          onSubmit={createOrder} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingOrder} 
          orderData={newOrderData} 
          setOrderData={setNewOrderData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedOrder && (
        <OrderDetailModal 
          order={selectedOrder} 
          onClose={() => { 
            setSelectedOrder(null); 
          }} 
          isDecrypting={fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedOrder.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateOrder: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  orderData: any;
  setOrderData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, orderData, setOrderData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'value') {
      const intValue = value.replace(/[^\d]/g, '');
      setOrderData({ ...orderData, [name]: intValue });
    } else {
      setOrderData({ ...orderData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-order-modal">
        <div className="modal-header">
          <h2>New Stealth Order</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption Active</strong>
            <p>Order value encrypted with Zama FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Order Name *</label>
            <input 
              type="text" 
              name="name" 
              value={orderData.name} 
              onChange={handleChange} 
              placeholder="Enter order name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Order Value (Integer) *</label>
            <input 
              type="number" 
              name="value" 
              value={orderData.value} 
              onChange={handleChange} 
              placeholder="Enter value..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-group">
            <label>Order Size *</label>
            <input 
              type="number" 
              min="1" 
              name="amount" 
              value={orderData.amount} 
              onChange={handleChange} 
              placeholder="Enter size..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !orderData.name || !orderData.value || !orderData.amount} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Order"}
          </button>
        </div>
      </div>
    </div>
  );
};

const OrderDetailModal: React.FC<{
  order: OrderData;
  onClose: () => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ order, onClose, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  return (
    <div className="modal-overlay">
      <div className="order-detail-modal">
        <div className="modal-header">
          <h2>Order Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="order-info">
            <div className="info-item">
              <span>Order Name:</span>
              <strong>{order.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{order.creator.substring(0, 6)}...{order.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(order.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Order Size:</span>
              <strong>{order.publicValue1}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Data</h3>
            
            <div className="data-row">
              <div className="data-label">Order Value:</div>
              <div className="data-value">
                {order.isVerified ? 
                  `${order.decryptedValue} (On-chain Verified)` : 
                  "🔒 FHE Encrypted Integer"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${order.isVerified ? 'decrypted' : ''}`}
                  onClick={decryptData} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Decrypting..."
                  ) : order.isVerified ? (
                    "✅ Verified"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE 🔐 Stealth Protection</strong>
                <p>Order value encrypted on-chain. Click to verify with FHE.checkSignatures.</p>
              </div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!order.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={decryptData} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;