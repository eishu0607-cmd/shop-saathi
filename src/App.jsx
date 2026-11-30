import { useState, useEffect, useMemo, useRef } from "react";
import {
  LayoutDashboard, Users, IndianRupee, Package,
  History, Mic, MicOff, Search, Bell, Plus,
  Trash2, Pencil, Check, X, ArrowUpRight,
  TrendingUp, Wallet, ShoppingBag, AlertTriangle,
  Volume2, Menu, ChevronRight, RefreshCw
} from "lucide-react";

import "./App.css";

const STORAGE_KEY = "shopSaathi.transactions.v2";

function loadTransactions() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved) return JSON.parse(saved);

    const old = JSON.parse(
      localStorage.getItem("shopTransactions") || "[]"
    );

    return old.map(t => ({
      ...t,
      type: t.type === "Udhaar" ? "Udhaar" : t.type,
      timestamp: t.timestamp || new Date().toISOString()
    }));
  } catch {
    return [];
  }
}

function App() {
  const [activeTab, setActiveTab] = useState("Dashboard");
  const [transactions, setTransactions] = useState(loadTransactions);
  const [command, setCommand] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(null);
  const [listening, setListening] = useState(false);
  const [language, setLanguage] = useState("hi-IN");
  const [search, setSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [editing, setEditing] = useState(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  }, [transactions]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
    };
  }, []);

  const today = new Date().toDateString();

  const todayTransactions = transactions.filter(
    t => new Date(t.timestamp).toDateString() === today
  );

  const todaySales = todayTransactions
    .filter(t => t.type === "Sale")
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const totalSales = transactions
    .filter(t => t.type === "Sale")
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const customers = useMemo(() => {
    const map = {};

    transactions.forEach(t => {
      if (t.type !== "Udhaar" && t.type !== "Repayment") return;

      const key = t.name.toLowerCase();

      if (!map[key]) {
        map[key] = {
          name: t.name,
          balance: 0,
          transactions: []
        };
      }

      if (t.type === "Udhaar") {
        map[key].balance += Number(t.amount);
      } else {
        map[key].balance -= Number(t.amount);
      }

      map[key].transactions.push(t);
    });

    return Object.values(map)
      .map(c => ({ ...c, balance: Math.max(0, c.balance) }))
      .filter(c => c.transactions.length > 0)
      .sort((a, b) => b.balance - a.balance);
  }, [transactions]);

  const pendingAmount = customers.reduce(
    (sum, c) => sum + c.balance, 0
  );

  const stock = useMemo(() => {
    const map = {};

    transactions.forEach(t => {
      if (t.type !== "Stock") return;

      const key = t.name.toLowerCase();

      if (!map[key]) {
        map[key] = { name: t.name, quantity: 0 };
      }

      map[key].quantity += Number(t.amount);
    });

    return Object.values(map).filter(item => item.quantity > 0);
  }, [transactions]);

  const lowStock = stock.filter(item => item.quantity <= 5);

  const speak = (text) => {
    if (!("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    utterance.rate = 0.95;

    window.speechSynthesis.speak(utterance);
  };

  const showMessage = (text) => {
    setMessage(text);
  };

  const getAmount = (text) => {
    const match = text.match(/\d[\d,]*(?:\.\d+)?/);
    if (!match) return null;

    const amount = Number(match[0].replace(/,/g, ""));

    return amount > 0 && Number.isFinite(amount) ? amount : null;
  };

  const parseCommand = (input) => {
    const text = input.trim();
    const lower = text.toLowerCase();

    if (!text) {
      showMessage("Please enter a command first.");
      return;
    }

    const amount = getAmount(text);

    if (!amount) {
      showMessage("Please mention the amount or quantity using numbers.");
      return;
    }

    const repaymentPattern =
      /\b(wapas|jama|repay|repayment|paid|payment|returned|received|collected|receive)\b|वापस|जमा|भुगतान|मिले/;

    const creditPattern =
      /\b(udhaar|udhar|udhhar|credit|borrowed|borrow|lent|owe)\b|उधार/;

    const salePattern =
      /\b(sale|sales|sold|sell|cash|bikri|bika|becha)\b|बिक्री|बेचा/;

    const stockPattern =
      /\b(stock|inventory|packet|packets|quantity|add|added|units|unit)\b|स्टॉक|पैकेट/;

    const stopWords = [
      "ne", "ka", "ki", "ke", "ko", "mein", "me",
      "rupaye", "rupees", "rupee", "rs", "inr",
      "udhaar", "udhar", "credit", "liya", "liye",
      "diya", "diye", "wapas", "jama", "paid",
      "payment", "received", "sale", "sales",
      "sold", "sell", "cash", "bikri", "bika",
      "becha", "stock", "inventory", "packet",
      "packets", "add", "added", "units", "unit",
      "karo", "kar", "do", "hai", "tha", "the",
      "to", "in", "on", "my", "a", "an", "the",
      "of", "for", "give", "gave", "customer"
    ];

    const cleaned = text
      .replace(/\d[\d,]*(?:\.\d+)?/g, " ")
      .replace(/[.,!?₹]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const words = cleaned.split(" ");

    const usefulWords = words.filter(word =>
      !stopWords.includes(word.toLowerCase())
    );

    const customerName = usefulWords[0] || "Customer";

    const itemName = usefulWords.join(" ") || "New Item";

    let type = null;
    let name = customerName;

    if (stockPattern.test(lower)) {
      type = "Stock";
      name = itemName;
    } else if (repaymentPattern.test(lower)) {
      type = "Repayment";
    } else if (creditPattern.test(lower)) {
      type = "Udhaar";
    } else if (salePattern.test(lower)) {
      type = "Sale";
      name = "Cash Sale";
    }

    if (!type) {
      showMessage(
        "I couldn't identify the transaction. Try udhaar, repayment, sale or stock."
      );
      return;
    }

    if (
      (type === "Udhaar" || type === "Repayment") &&
      (!usefulWords.length || customerName === "Customer")
    ) {
      showMessage("Please mention the customer's name.");
      return;
    }

    if (type === "Stock" && itemName === "New Item") {
      showMessage("Please mention the product name.");
      return;
    }

    setPending({
      type,
      name,
      amount,
      timestamp: new Date().toISOString()
    });

    setMessage("");
  };

  const startListening = () => {
    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      showMessage(
        "Your browser does not support speech recognition. Please use the latest Google Chrome or type your command."
      );
      return;
    }

    try {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }

      const recognition = new SpeechRecognition();

      recognition.lang = language;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      recognitionRef.current = recognition;

      recognition.onstart = () => {
        setListening(true);
        showMessage("Listening... Speak clearly.");
      };

      recognition.onresult = (event) => {
        let transcript = "";

        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }

        setCommand(transcript);

        if (event.results[event.results.length - 1].isFinal) {
          setListening(false);
          showMessage("I heard: " + transcript);
          parseCommand(transcript);
        }
      };

      recognition.onerror = (event) => {
        setListening(false);

        const errors = {
          "not-allowed": "Microphone permission denied. Allow microphone access in Chrome.",
          "no-speech": "No speech detected. Please try again.",
          "network": "Speech recognition needs an internet connection. Please check your internet.",
          "audio-capture": "No microphone detected. Check your microphone.",
          "service-not-allowed": "Speech recognition service is unavailable."
        };

        showMessage(errors[event.error] || "Voice recognition failed. Please try again or type your command.");
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognition.start();
    } catch {
      setListening(false);
      showMessage("Could not start microphone. Please try again.");
    }
  };

  const confirmTransaction = () => {
    if (!pending) return;

    const { type, name, amount, timestamp } = pending;

    if (type === "Repayment") {
      const customer = customers.find(
        c => c.name.toLowerCase() === name.toLowerCase()
      );

      if (!customer) {
        showMessage(`Customer ${name} was not found.`);
        setPending(null);
        return;
      }

      if (amount > customer.balance) {
        showMessage(
          `Pending balance is only ₹${customer.balance}. Please correct the repayment.`
        );
        return;
      }
    }

    const transaction = {
      id: Date.now(),
      type,
      name,
      amount,
      timestamp
    };

    setTransactions(old => [transaction, ...old]);

    setPending(null);
    setCommand("");

    const success = {
      Udhaar: `${name}, ₹${amount} udhaar successfully recorded.`,
      Repayment: `₹${amount} repayment received from ${name}.`,
      Sale: `Cash sale of ₹${amount} recorded.`,
      Stock: `${amount} units of ${name} added to stock.`
    };

    showMessage(success[type]);
    speak(success[type]);
  };

  const deleteTransaction = (id) => {
    if (!window.confirm("Delete this transaction? The related balances will also update.")) {
      return;
    }

    setTransactions(old => old.filter(t => t.id !== id));
  };

  const editTransaction = (transaction) => {
    const newName = window.prompt(
      "Enter customer or product name:",
      transaction.name
    );

    if (newName === null || !newName.trim()) return;

    const newAmount = window.prompt(
      "Enter corrected amount or quantity:",
      String(transaction.amount)
    );

    if (newAmount === null) return;

    const amount = Number(newAmount.replace(/,/g, ""));

    if (!Number.isFinite(amount) || amount <= 0) {
      alert("Please enter a valid positive number.");
      return;
    }

    if (transaction.type === "Repayment") {
      const balanceWithoutThis = customers.find(
        c => c.name.toLowerCase() === transaction.name.toLowerCase()
      )?.balance || 0;

      const availableBalance = balanceWithoutThis + transaction.amount;

      const otherCustomer = customers.find(
        c => c.name.toLowerCase() === newName.trim().toLowerCase()
      );

      if (
        amount > availableBalance &&
        newName.trim().toLowerCase() === transaction.name.toLowerCase()
      ) {
        alert("Repayment cannot exceed the customer's balance.");
        return;
      }

      if (
        newName.trim().toLowerCase() !== transaction.name.toLowerCase() &&
        (!otherCustomer || amount > otherCustomer.balance)
      ) {
        alert("The selected customer does not have enough pending balance.");
        return;
      }
    }

    setTransactions(old => old.map(t =>
      t.id === transaction.id
        ? { ...t, name: newName.trim(), amount }
        : t
    ));

    showMessage("Transaction updated successfully.");
  };

  const addManualTransaction = (type) => {
    const name = window.prompt(
      type === "Sale" ? "Enter sale description:" :
      type === "Stock" ? "Enter product name:" :
      "Enter customer name:"
    );

    if (name === null || !name.trim()) return;

    const amountText = window.prompt(
      type === "Stock" ? "Enter quantity:" : "Enter amount in rupees:"
    );

    if (amountText === null) return;

    const amount = Number(amountText.replace(/,/g, ""));

    if (!Number.isFinite(amount) || amount <= 0) {
      alert("Enter a valid positive number.");
      return;
    }

    if (type === "Repayment") {
      const customer = customers.find(
        c => c.name.toLowerCase() === name.trim().toLowerCase()
      );

      if (!customer || amount > customer.balance) {
        alert("Customer not found or repayment exceeds pending balance.");
        return;
      }
    }

    const transaction = {
      id: Date.now(),
      type,
      name: type === "Sale" ? name.trim() : name.trim(),
      amount,
      timestamp: new Date().toISOString()
    };

    setTransactions(old => [transaction, ...old]);
    showMessage(`${type} recorded successfully.`);
  };

  const navigation = [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "Customers", icon: Users },
    { name: "Sales", icon: IndianRupee },
    { name: "Stock", icon: Package },
    { name: "History", icon: History }
  ];

  const filteredCustomers = customers.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  const filteredTransactions = transactions.filter(t =>
    t.name.toLowerCase().includes(search.toLowerCase()) ||
    t.type.toLowerCase().includes(search.toLowerCase())
  );

  const money = value =>
    "₹" + Number(value).toLocaleString("en-IN");

  const changeTab = (tab) => {
    setActiveTab(tab);
    setSearch("");
    setSelectedCustomer(null);
    setMobileMenu(false);
    setMessage("");
  };

  return (
    <div className="app-shell">

      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>

        <div className="brand">
          <div className="brand-logo">S</div>
          <div>
            <h2>Shop Saathi</h2>
            <span>SMART SHOP MANAGEMENT</span>
          </div>
        </div>

        <div className="nav-label">MENU</div>

        <nav className="navigation">
          {navigation.map(item => {
            const Icon = item.icon;

            return (
              <button
                key={item.name}
                className={`nav-item ${activeTab === item.name ? "active" : ""}`}
                onClick={() => changeTab(item.name)}
              >
                <Icon size={19} />
                <span>{item.name}</span>
                {activeTab === item.name && (
                  <ChevronRight size={16} className="nav-arrow" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help-icon">✦</div>
          <p>Made for India's local shops.</p>
          <strong>Your business. Your Saathi.</strong>
        </div>
      </aside>

      <main className="main-content">

        <header className="topbar">

          <button
            className="mobile-menu-button"
            onClick={() => setMobileMenu(!mobileMenu)}
          >
            <Menu />
          </button>

          <div className="topbar-title">
            <span className="date-label">
              {new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
              })}
            </span>
            <h1>{activeTab === "Dashboard" ? "Overview" : activeTab}</h1>
          </div>

          <div className="topbar-actions">
            <div className="notification">
              <Bell size={19} />
              {lowStock.length > 0 && <span className="notification-dot" />}
            </div>
            <div className="avatar">S</div>
          </div>

        </header>

        <div className="page-content" key={activeTab}>

          {activeTab === "Dashboard" && (
            <>

              <section className="welcome-banner">
                <div>
                  <span className="banner-tag">YOUR DIGITAL SHOP ASSISTANT</span>
                  <h2>Namaste! Welcome back 👋</h2>
                  <p>Manage your shop easily. Let Shop Saathi handle the hisaab.</p>
                </div>
                <div className="banner-decoration">₹</div>
              </section>

              <section className="stats-grid">

                <div className="stat-card">
                  <div className="stat-heading">
                    <span>Today's Sales</span>
                    <div className="stat-icon orange">
                      <TrendingUp size={20} />
                    </div>
                  </div>
                  <h2>{money(todaySales)}</h2>
                  <span className="stat-note">Cash sales recorded today</span>
                </div>

                <div className="stat-card">
                  <div className="stat-heading">
                    <span>Pending Udhaar</span>
                    <div className="stat-icon blue">
                      <Wallet size={20} />
                    </div>
                  </div>
                  <h2>{money(pendingAmount)}</h2>
                  <span className="stat-note">Total customer dues</span>
                </div>

                <div className="stat-card">
                  <div className="stat-heading">
                    <span>Total Customers</span>
                    <div className="stat-icon purple">
                      <Users size={20} />
                    </div>
                  </div>
                  <h2>{customers.length}</h2>
                  <span className="stat-note">Customer records</span>
                </div>

                <div className="stat-card">
                  <div className="stat-heading">
                    <span>Stock Products</span>
                    <div className="stat-icon green">
                      <Package size={20} />
                    </div>
                  </div>
                  <h2>{stock.length}</h2>
                  <span className="stat-note">{lowStock.length} low-stock alerts</span>
                </div>

              </section>

              <section className="assistant-card">

                <div className="assistant-header">
                  <div>
                    <span className="section-tag">VOICE ASSISTANT</span>
                    <h2>How can I help your shop today?</h2>
                    <p>Speak naturally or type your command below.</p>
                  </div>

                  <div className="assistant-status">
                    <span className="status-dot" />
                    Ready to help
                  </div>
                </div>

                <div className="language-row">
                  <label htmlFor="language">Voice language</label>

                  <select
                    id="language"
                    value={language}
                    onChange={e => setLanguage(e.target.value)}
                  >
                    <option value="hi-IN">Hindi</option>
                    <option value="en-IN">English (India)</option>
                    <option value="en-US">English (US)</option>
                  </select>
                </div>

                <button
                  className={`microphone-button ${listening ? "listening" : ""}`}
                  onClick={listening ? () => recognitionRef.current?.stop() : startListening}
                  aria-label="Start voice command"
                >
                  {listening ? <MicOff size={30} /> : <Mic size={30} />}
                </button>

                <p className="mic-caption">
                  {listening ? "Listening... Tap to stop" : "Tap the microphone and speak"}
                </p>

                <div className="command-input">
                  <input
                    value={command}
                    onChange={e => setCommand(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") parseCommand(command);
                    }}
                    placeholder="Example: Ramesh ne 500 rupaye udhaar liye"
                  />

                  <button onClick={() => parseCommand(command)}>
                    Continue <ArrowUpRight size={17} />
                  </button>
                </div>

                {message && (
                  <div className="message-box">
                    <span>{message}</span>
                    <button onClick={() => setMessage("")}><X size={15} /></button>
                  </div>
                )}

                {pending && (
                  <div className="confirmation-card">
                    <div className="confirmation-heading">
                      <h3>Review transaction</h3>
                      <span>Not saved yet</span>
                    </div>

                    <div className="confirmation-details">
                      <div>
                        <span>Transaction</span>
                        <strong>{pending.type}</strong>
                      </div>

                      <div>
                        <span>Name / Product</span>
                        <strong>{pending.name}</strong>
                      </div>

                      <div>
                        <span>{pending.type === "Stock" ? "Quantity" : "Amount"}</span>
                        <strong>{pending.type === "Stock" ? pending.amount + " units" : money(pending.amount)}</strong>
                      </div>
                    </div>

                    <div className="confirmation-actions">
                      <button className="confirm-button" onClick={confirmTransaction}>
                        <Check size={17} /> Confirm & Save
                      </button>

                      <button className="cancel-button" onClick={() => setPending(null)}>
                        <X size={17} /> Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="command-examples">
                  <span>TRY SAYING</span>
                  <div>
                    <button onClick={() => setCommand("Ramesh ne 500 rupaye udhaar liye")}>
                      Udhaar
                    </button>
                    <button onClick={() => setCommand("Ramesh ne 200 rupaye wapas diye")}>
                      Repayment
                    </button>
                    <button onClick={() => setCommand("50 rupaye ki sale hui")}>
                      Sale
                    </button>
                    <button onClick={() => setCommand("Doodh ke 10 packet stock mein add karo")}>
                      Stock
                    </button>
                  </div>
                </div>

              </section>

              {lowStock.length > 0 && (
                <section className="alert-card">
                  <AlertTriangle size={21} />
                  <div>
                    <strong>Low stock alert</strong>
                    <p>
                      {lowStock.map(item =>
                        `${item.name} (${item.quantity} left)`
                      ).join(", ")}
                    </p>
                  </div>
                  <button onClick={() => changeTab("Stock")}>View stock</button>
                </section>
              )}

              <section className="bottom-grid">

                <div className="panel">
                  <div className="panel-heading">
                    <h3>Recent Transactions</h3>
                    <button onClick={() => changeTab("History")}>View all</button>
                  </div>

                  {transactions.slice(0, 5).length === 0 ? (
                    <div className="empty-state">
                      <ShoppingBag size={30} />
                      <p>No transactions yet.</p>
                    </div>
                  ) : (
                    transactions.slice(0, 5).map(t => (
                      <div className="transaction-row" key={t.id}>
                        <div className="transaction-icon">
                          {t.type === "Sale" ? <IndianRupee /> :
                            t.type === "Stock" ? <Package /> :
                            <Users />}
                        </div>

                        <div className="transaction-info">
                          <strong>{t.name}</strong>
                          <span>{t.type} · {new Date(t.timestamp).toLocaleTimeString()}</span>
                        </div>

                        <strong className="transaction-amount">
                          {t.type === "Stock" ? `${t.amount} units` : money(t.amount)}
                        </strong>
                      </div>
                    ))
                  )}
                </div>

                <div className="panel">
                  <div className="panel-heading">
                    <h3>Customers with dues</h3>
                    <button onClick={() => changeTab("Customers")}>View all</button>
                  </div>

                  {customers.filter(c => c.balance > 0).slice(0, 5).map(c => (
                    <div className="customer-row" key={c.name}>
                      <div className="customer-avatar">
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="transaction-info">
                        <strong>{c.name}</strong>
                        <span>Pending payment</span>
                      </div>
                      <strong>{money(c.balance)}</strong>
                    </div>
                  ))}

                  {customers.filter(c => c.balance > 0).length === 0 && (
                    <div className="empty-state">
                      <Users size={30} />
                      <p>No pending customers.</p>
                    </div>
                  )}
                </div>

              </section>

            </>
          )}

          {activeTab === "Customers" && (
            <section className="panel full-panel">

              {selectedCustomer ? (
                <>
                  <button className="back-button" onClick={() => setSelectedCustomer(null)}>
                    ← Back to customers
                  </button>

                  <h2>{selectedCustomer.name}</h2>

                  <div className="customer-balance">
                    <span>Current pending balance</span>
                    <strong>{money(
                      customers.find(c => c.name === selectedCustomer.name)?.balance || 0
                    )}</strong>
                  </div>

                  <h3>Customer transaction history</h3>

                  {transactions.filter(t =>
                    t.name.toLowerCase() === selectedCustomer.name.toLowerCase()
                  ).map(t => (
                    <div className="transaction-row" key={t.id}>
                      <div className="transaction-info">
                        <strong>{t.type}</strong>
                        <span>{new Date(t.timestamp).toLocaleString()}</span>
                      </div>
                      <strong>{money(t.amount)}</strong>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <div className="panel-heading">
                    <div>
                      <h2>Customers</h2>
                      <p>Manage customer credit and payments.</p>
                    </div>

                    <button className="primary-button" onClick={() => addManualTransaction("Udhaar")}>
                      <Plus size={17} /> Add Udhaar
                    </button>
                  </div>

                  <div className="search-box">
                    <Search size={18} />
                    <input
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Search customers..."
                    />
                  </div>

                  {filteredCustomers.map(c => (
                    <div className="customer-row clickable" key={c.name}
                      onClick={() => setSelectedCustomer(c)}>
                      <div className="customer-avatar">
                        {c.name.charAt(0).toUpperCase()}
                      </div>

                      <div className="transaction-info">
                        <strong>{c.name}</strong>
                        <span>View transaction history</span>
                      </div>

                      <strong>{money(c.balance)}</strong>
                      <ChevronRight size={18} />
                    </div>
                  ))}

                  {filteredCustomers.length === 0 && (
                    <div className="empty-state">
                      <Users size={30} />
                      <p>No customers found.</p>
                    </div>
                  )}
                </>
              )}

            </section>
          )}

          {activeTab === "Sales" && (
            <section className="panel full-panel">

              <div className="panel-heading">
                <div>
                  <h2>Sales Overview</h2>
                  <p>Track your shop's cash sales.</p>
                </div>

                <button className="primary-button" onClick={() => addManualTransaction("Sale")}>
                  <Plus size={17} /> Add Sale
                </button>
              </div>

              <div className="sales-highlight">
                <span>Today's cash sales</span>
                <h1>{money(todaySales)}</h1>
                <p>All-time recorded sales: {money(totalSales)}</p>
              </div>

              <h3>Today's sales transactions</h3>

              {todayTransactions.filter(t => t.type === "Sale").map(t => (
                <div className="transaction-row" key={t.id}>
                  <div className="transaction-icon"><IndianRupee /></div>
                  <div className="transaction-info">
                    <strong>{t.name}</strong>
                    <span>{new Date(t.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <strong>{money(t.amount)}</strong>
                </div>
              ))}

              {todayTransactions.filter(t => t.type === "Sale").length === 0 && (
                <div className="empty-state">
                  <IndianRupee size={30} />
                  <p>No sales recorded today.</p>
                </div>
              )}

            </section>
          )}

          {activeTab === "Stock" && (
            <section className="panel full-panel">

              <div className="panel-heading">
                <div>
                  <h2>Inventory Management</h2>
                  <p>Keep track of products in your shop.</p>
                </div>

                <button className="primary-button" onClick={() => addManualTransaction("Stock")}>
                  <Plus size={17} /> Add Stock
                </button>
              </div>

              <div className="stock-summary">
                <div>
                  <Package size={22} />
                  <span>Total products</span>
                  <strong>{stock.length}</strong>
                </div>

                <div>
                  <AlertTriangle size={22} />
                  <span>Low stock products</span>
                  <strong>{lowStock.length}</strong>
                </div>
              </div>

              <h3>Available products</h3>

              {stock.map(item => (
                <div className="stock-row" key={item.name}>
                  <div className="stock-product-icon"><Package /></div>

                  <div className="transaction-info">
                    <strong>{item.name}</strong>
                    <span>{item.quantity} units available</span>
                  </div>

                  <span className={`stock-badge ${item.quantity <= 5 ? "low" : "good"}`}>
                    {item.quantity <= 5 ? "Low stock" : "In stock"}
                  </span>
                </div>
              ))}

              {stock.length === 0 && (
                <div className="empty-state">
                  <Package size={30} />
                  <p>No products added yet.</p>
                </div>
              )}

            </section>
          )}

          {activeTab === "History" && (
            <section className="panel full-panel">

              <div className="panel-heading">
                <div>
                  <h2>Transaction History</h2>
                  <p>View, correct or delete recorded transactions.</p>
                </div>

                <button className="secondary-button" onClick={() => setSearch("")}>
                  <RefreshCw size={16} /> Reset search
                </button>
              </div>

              <div className="search-box">
                <Search size={18} />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search transactions..."
                />
              </div>

              {filteredTransactions.map(t => (
                <div className="history-row" key={t.id}>
                  <div className="transaction-icon">
                    {t.type === "Sale" ? <IndianRupee /> :
                      t.type === "Stock" ? <Package /> :
                      <Users />}
                  </div>

                  <div className="transaction-info">
                    <strong>{t.name}</strong>
                    <span>{t.type} · {new Date(t.timestamp).toLocaleString()}</span>
                  </div>

                  <strong>
                    {t.type === "Stock" ? `${t.amount} units` : money(t.amount)}
                  </strong>

                  <div className="history-actions">
                    <button title="Edit" onClick={() => editTransaction(t)}>
                      <Pencil size={16} />
                    </button>

                    <button title="Delete" onClick={() => deleteTransaction(t.id)}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}

              {filteredTransactions.length === 0 && (
                <div className="empty-state">
                  <History size={30} />
                  <p>No transactions found.</p>
                </div>
              )}

            </section>
          )}

        </div>

        <footer className="footer">
          <span>Shop Saathi © 2026</span>
          <span>Simple. Smart. Your Saathi.</span>
        </footer>

      </main>
    </div>
  );
}

export default App;