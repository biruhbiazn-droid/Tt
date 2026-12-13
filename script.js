"use strict";

/* SUPABASE CONNECTION */
const SUPABASE_URL = "https://rgiljxgbkplgocyukooz.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4rCIbIioIP7MQNycgSI86A_dQiz1h_L";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

/* GAME CONFIGURATION */
const TOTAL_CARDS = 600;
const MAX_MY_CARDS = 3;
const STARTING_BALANCE = 1000;
const REFERRAL_BONUS = 100;
const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "Admin123!";
const STORAGE = {
  accounts: "bingo_admin_accounts_v2",
  currentUser: "bingo_admin_current_v2",
  history: "bingo_admin_history_v2",
  house: "bingo_admin_house_v2",
  settings: "bingo_admin_settings_v2",
  requests: "bingo_money_requests_v1",
  applied: "bingo_applied_remote_requests_v1"
};
const DEFAULT_SETTINGS = {
  simulatedPlayers: 300,
  simulatedBet: 10,
  countdown: 15,
  drawInterval: 2000,
  nextGameDelay: 5000,
  winnerPercent: 80,
  housePercent: 20,
  bet: 10
};

function readStore(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) {
    return fallback;
  }
}
function money(n) {
  return Math.floor(Number(n) || 0).toLocaleString("en-US");
}
function safe(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("show");
}
function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("show");
}

/* DATA & DOM REFERENCES */
let accounts = readStore(STORAGE.accounts, {});
let currentUser = localStorage.getItem(STORAGE.currentUser) || null;
let gameHistory = readStore(STORAGE.history, []);
let houseBalance = Number(localStorage.getItem(STORAGE.house) || 0);
let settings = { ...DEFAULT_SETTINGS, ...readStore(STORAGE.settings, {}) };
let moneyRequests = [];
let myCards = [];
let cardBets = {};
let fakeCards = new Set();
let fakePlayerCards = [];
let drawnNumbers = [];
let drawnSet = new Set();

const drawnNumbersContainer = document.getElementById("drawnNumbers");
const registerFields = document.getElementById("registerFields");
const accountReferralId = document.getElementById("accountReferralId");

/* COUNTDOWN & GAME STATE */
let countdownSeconds = Number(settings.countdown);
const countdownDisplay = document.getElementById("countdown");

let countdownInterval = null;
let drawInterval = null;
let nextGameTimeout = null;
let gameRunning = false;
let winnerFound = false;
let activePool = 0;
let activeUserPool = 0;
let activeSimPool = 0;
let soundEnabled = true;
let adminAuthenticated = false;
let accountMode = "login";
let moneyRequestType = "deposit";
let previousGame = null;
let currentAdminTab = "overview";
let currentWinner = null;

/* GAME NUMBER */
function calculateGameNumber() {
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  return Math.max(1, Math.floor((Date.now() - start) / 180000) + 1);
}

/* PERSISTENT GAME NUMBER */
const GAME_NUMBER_STORAGE = "bingo_arena_game_number_v1";

function loadGameNumber() {
  const saved = Number(localStorage.getItem(GAME_NUMBER_STORAGE));
  if (Number.isSafeInteger(saved) && saved >= 1) {
    return saved;
  }
  const initial = calculateGameNumber();
  localStorage.setItem(GAME_NUMBER_STORAGE, String(initial));
  return initial;
}

let gameNumber = loadGameNumber();

function saveAccounts() {
  localStorage.setItem(STORAGE.accounts, JSON.stringify(accounts));
}
function saveHistory() {
  localStorage.setItem(STORAGE.history, JSON.stringify(gameHistory));
}
function saveFinancials() {
  localStorage.setItem(STORAGE.house, String(houseBalance));
}
function saveSettings() {
  localStorage.setItem(STORAGE.settings, JSON.stringify(settings));
}
function getAccount() {
  return currentUser && accounts[currentUser] ? accounts[currentUser] : null;
}
function addTransaction(user, type, amount, description) {
  if (!user.transactions) user.transactions = [];
  user.transactions.unshift({
    type,
    amount: Number(amount),
    description,
    date: new Date().toISOString()
  });
  user.transactions = user.transactions.slice(0, 300);
}

/* UNIQUE PLAYER ID GENERATOR */
function generateUniquePlayerId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = "BA-";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (Object.values(accounts).some(acc => acc.uniqueId === code));
  return code;
}

/* HEADER REFERENCE DISPLAY */
function updateHeaderReference(refValue = null) {
  const refEl = document.getElementById("headerRefNumber");
  if (!refEl) return;

  if (refValue !== null && String(refValue).trim() !== "") {
    refEl.textContent = String(refValue).trim();
    return;
  }

  const user = getAccount();
  if (!user) {
    refEl.textContent = "NONE";
    return;
  }

  if (!user.uniqueId) {
    user.uniqueId = generateUniquePlayerId();
    saveAccounts();
  }

  refEl.textContent = user.uniqueId;
}
/* RGB THEME */
const THEME_STORAGE = "bingo_arena_rgb_theme_v1";
const DEFAULT_THEME = { red: 54, green: 214, blue: 154 };
let currentTheme = readStore(THEME_STORAGE, DEFAULT_THEME);

function applyTheme(theme) {
  const r = Math.max(0, Math.min(255, Number(theme.red) || 0));
  const g = Math.max(0, Math.min(255, Number(theme.green) || 0));
  const b = Math.max(0, Math.min(255, Number(theme.blue) || 0));
  const color = `rgb(${r},${g},${b})`;
  const rgb = `${r},${g},${b}`;

  document.documentElement.style.setProperty("--green", color);
  document.documentElement.style.setProperty("--blue", color);

  let style = document.getElementById("customRgbThemeStyle");
  if (!style) {
    style = document.createElement("style");
    style.id = "customRgbThemeStyle";
    document.head.appendChild(style);
  }

  style.textContent = `
  .logo,.admin-logo{background:${color}!important}
  .btn.green,.tabs .active{background:${color}!important;border-color:${color}!important}
  .balance strong,.bingo th,.status,.positive,.status-approved{color:${color}!important}
  .balance{border-color:rgba(${rgb},.55)!important}
  .tile.selected,.bingo td.marked{background:rgba(${rgb},.72)!important;border-color:${color}!important}
  .ball.latest{background:${color}!important}
  .current-ball{background:linear-gradient(145deg,${color},rgba(${rgb},.65))!important}
  .admin-navigation button.active{background:rgba(${rgb},.25)!important;border-color:${color}!important}
  .rgb-range{accent-color:${color}!important}`;

  currentTheme = { red: r, green: g, blue: b };
}
function openTheme() {
  openModal("themeModal");
  redSlider.value = currentTheme.red;
  greenSlider.value = currentTheme.green;
  blueSlider.value = currentTheme.blue;
  updateThemePreview();
}
function updateThemePreview() {
  const r = Number(redSlider.value);
  const g = Number(greenSlider.value);
  const b = Number(blueSlider.value);
  const color = `rgb(${r},${g},${b})`;

  redValue.textContent = r;
  greenValue.textContent = g;
  blueValue.textContent = b;
  rgbValue.textContent = `RGB (${r}, ${g}, ${b})`;
  themePreview.style.background = color;
  themePreview.style.color = (r * .299 + g * .587 + b * .114) > 150 ? "#101827" : "white";
}
function saveTheme() {
  const theme = {
    red: Number(redSlider.value),
    green: Number(greenSlider.value),
    blue: Number(blueSlider.value)
  };
  applyTheme(theme);
  localStorage.setItem(THEME_STORAGE, JSON.stringify(theme));
  closeModal("themeModal");
}
function resetTheme() {
  applyTheme(DEFAULT_THEME);
  localStorage.setItem(THEME_STORAGE, JSON.stringify(DEFAULT_THEME));
  openTheme();
}

/* ACCOUNT UI & REFERRAL BONUS REGISTRATION */
function updateAccountUI() {
  const u = getAccount();
  if (typeof userName !== "undefined" && userName) {
    userName.textContent = u ? u.username : "Guest";
  }
  if (typeof balanceDisplay !== "undefined" && balanceDisplay) {
    balanceDisplay.textContent = u ? money(u.balance) + " CR" : "0 CR";
  }
  updateHeaderReference();
  updateStats();
}
async function hashPassword(password) {
  const bytes = new TextEncoder().encode(password);
  if (crypto.subtle) {
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash))
      .map(x => x.toString(16).padStart(2, "0")).join("");
  }
  return "demo-" + btoa(unescape(encodeURIComponent(password)));
}
function openAccount() {
  openModal("accountModal");
  const u = getAccount();
  accountMessage.textContent = "";

  if (u) {
    if (!u.uniqueId) {
      u.uniqueId = generateUniquePlayerId();
      saveAccounts();
    }

    accountTitle.textContent = "Your Account";
    accountUsername.value = u.username;
    accountUsername.disabled = true;
    accountPassword.classList.add("hidden");
    if (registerFields) registerFields.classList.add("hidden");
    accountSubmit.classList.add("hidden");
    loggedInActions.classList.remove("hidden");
    loginTab.classList.add("hidden");
    registerTab.classList.add("hidden");

    const myIdEl = document.getElementById("myUniqueId");
    if (myIdEl) myIdEl.textContent = u.uniqueId;

    accountDetails.textContent = "Account: " + u.username + " · ID: " + u.uniqueId;
    renderAccountDetails();
  } else {
    accountTitle.textContent = "Welcome to Bingo Arena";
    accountUsername.disabled = false;
    accountPassword.value = "";
    if (accountReferralId) accountReferralId.value = "";
    accountPassword.classList.remove("hidden");
    accountSubmit.classList.remove("hidden");
    loggedInActions.classList.add("hidden");
    loginTab.classList.remove("hidden");
    registerTab.classList.remove("hidden");
    setAccountMode("login");
  }
}
function setAccountMode(mode) {
  accountMode = mode;
  loginTab.classList.toggle("active", mode === "login");
  registerTab.classList.toggle("active", mode === "register");
  if (registerFields) {
    registerFields.classList.toggle("hidden", mode !== "register");
  }
  accountSubmit.textContent = mode === "login" ? "LOGIN" : "CREATE ACCOUNT";
  accountMessage.textContent = "";
}
async function submitAccount() {
  const name = accountUsername.value.trim();
  const pass = accountPassword.value;
  const referralCode = accountReferralId ? accountReferralId.value.trim().toUpperCase() : "";
  const msg = accountMessage;

  if (!/^[a-zA-Z0-9_]{3,20}$/.test(name)) {
    msg.textContent = "Username: 3–20 letters, numbers or underscores.";
    return;
  }

  if (pass.length < 4) {
    msg.textContent = "Password must have at least 4 characters.";
    return;
  }

  const key = name.toLowerCase();
  const hash = await hashPassword(pass);

  if (accountMode === "register") {
    if (accounts[key]) {
      msg.textContent = "Username already exists.";
      return;
    }

    let referrerAccount = null;
    if (referralCode) {
      referrerAccount = Object.values(accounts).find(
        acc => String(acc.uniqueId || "").toUpperCase() === referralCode
      );
      if (!referrerAccount) {
        msg.textContent = "Invalid Referral / Bonus ID. Check the code or leave it blank.";
        return;
      }
    }

    const newUniqueId = generateUniquePlayerId();
    // New user starts with STARTING_BALANCE only; the referrer gets the +100 CR bonus
    const initialCredits = STARTING_BALANCE;

    accountSubmit.disabled = true;
    try {
      const { error: insertError } = await db
        .from("bingo_users")
        .insert([{
          username: name,
          unique_id: newUniqueId,
          referred_by: referrerAccount ? referrerAccount.uniqueId : null,
          password_hash: hash,
          balance: initialCredits
        }]);

      if (insertError) {
        console.error("Supabase bingo_users insert error:", insertError);
        msg.textContent = "Could not save user to Supabase: " + insertError.message;
        return;
      }
    } catch (err) {
      console.error("Supabase error:", err);
      msg.textContent = "Could not save user to Supabase: " + (err.message || "Network error");
      return;
    } finally {
      accountSubmit.disabled = false;
    }

    accounts[key] = {
      username: name,
      uniqueId: newUniqueId,
      referredBy: referrerAccount ? referrerAccount.uniqueId : null,
      passwordHash: hash,
      balance: initialCredits,
      suspended: false,
      transactions: []
    };

    addTransaction(accounts[key], "WELCOME BONUS", STARTING_BALANCE, "Starting virtual credits");

    if (referrerAccount) {
      referrerAccount.balance = Number(referrerAccount.balance || 0) + REFERRAL_BONUS;
      addTransaction(
        referrerAccount,
        "REFERRAL REWARD",
        REFERRAL_BONUS,
        "Bonus for referring " + name
      );

      // Sync updated referrer balance to Supabase if possible
      try {
        await db
          .from("bingo_users")
          .update({ balance: referrerAccount.balance })
          .eq("unique_id", referrerAccount.uniqueId);
      } catch (err) {
        console.warn("Could not sync referrer balance to Supabase:", err);
      }
    }

    currentUser = key;
    saveAccounts();
    localStorage.setItem(STORAGE.currentUser, key);
    updateHeaderReference(newUniqueId);

    alert(
      "Account created!\nYour Unique ID: " + newUniqueId +
      (referrerAccount ? "\nReferral ID " + referrerAccount.uniqueId + " received +" + REFERRAL_BONUS + " CR!" : "")
    );
  } else {
    if (!accounts[key] || accounts[key].passwordHash !== hash) {
      msg.textContent = "Incorrect username or password.";
      return;
    }

    if (accounts[key].suspended) {
      msg.textContent = "This account is suspended.";
      return;
    }

    if (!accounts[key].uniqueId) {
      accounts[key].uniqueId = generateUniquePlayerId();
      saveAccounts();
    }

    currentUser = key;
    localStorage.setItem(STORAGE.currentUser, key);
    updateHeaderReference(accounts[key].uniqueId);
  }

  updateAccountUI();
  closeModal("accountModal");
  beginLobby();
}
function logout() {
  if (gameRunning) {
    alert("Wait until the game finishes.");
    return;
  }

  currentUser = null;
  localStorage.removeItem(STORAGE.currentUser);
  myCards = [];
  cardBets = {};
  updateHeaderReference("NONE");
  updateAccountUI();
  stopLobby();
  renderMyCards();
  renderBoard();
  openAccount();
}

/* SUPABASE WALLET REQUESTS */
let requestsLoading = false;
let requestsError = "";

async function loadRemoteRequests(username = null) {
  if (requestsLoading) return moneyRequests;

  requestsLoading = true;

  try {
    let q = db.from("bingo_wallet_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (username) q = q.eq("username", username);

    const { data, error } = await q;
    if (error) throw error;

    moneyRequests = (data || []).map(r => ({
      id: r.id,
      username: r.username,
      type: r.request_type,
      amount: Number(r.amount),
      note: r.note || "",
      status: r.status,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at,
      adminNote: r.admin_note || ""
    }));

    requestsError = "";
  } catch (e) {
    requestsError = e.message || "Unable to load wallet requests.";
    console.error("Wallet request error:", e);
  }

  requestsLoading = false;
  updateHeaderReference();
  return moneyRequests;
}
function getAppliedRequestIds() {
  return readStore(STORAGE.applied, []);
}
function saveAppliedRequestIds(ids) {
  localStorage.setItem(STORAGE.applied, JSON.stringify(ids));
}
async function syncApprovedRequests() {
  const user = getAccount();
  if (!user) return;

  await loadRemoteRequests(user.username);

  const applied = getAppliedRequestIds();
  let changed = false;

  for (const req of moneyRequests) {
    if (req.username.toLowerCase() !== user.username.toLowerCase()) continue;
    if (req.status !== "approved" || applied.includes(req.id)) continue;

    if (req.type === "deposit") {
      user.balance = Number(user.balance || 0) + req.amount;
      addTransaction(user, "DEPOSIT APPROVED", req.amount, "Approved request " + req.id);
      applied.push(req.id);
      changed = true;
    } else if (req.type === "withdraw" && Number(user.balance) >= req.amount) {
      user.balance -= req.amount;
      addTransaction(user, "WITHDRAWAL APPROVED", -req.amount, "Approved request " + req.id);
      applied.push(req.id);
      changed = true;
    }
  }

  if (changed) {
    saveAppliedRequestIds(applied);
    saveAccounts();
    updateAccountUI();
  }
}
function getPendingWithdrawals(username) {
  return moneyRequests.filter(r =>
    r.username.toLowerCase() === String(username).toLowerCase() &&
    r.type === "withdraw" && r.status === "pending"
  ).reduce((sum, r) => sum + Number(r.amount), 0);
}
function getAvailableBalance(user) {
  return Math.max(0, Number(user?.balance || 0) - getPendingWithdrawals(user?.username || ""));
}
function openMoneyRequest(type) {
  const user = getAccount();
  if (!user) {
    openAccount();
    return;
  }

  moneyRequestType = type;
  const isWithdraw = type === "withdraw";

  moneyRequestTitle.textContent = isWithdraw ? "Withdraw credits" : "Deposit credits";
  moneyRequestDescription.textContent = isWithdraw
    ? "Enter the amount and your phone number for withdrawal."
    : "Enter the amount and your payment reference number for deposit.";

  const detailLabel = document.getElementById("moneyRequestDetailLabel");
  if (detailLabel) {
    detailLabel.textContent = isWithdraw ? "Phone Number *" : "Reference Number *";
  }

  moneyRequestNote.type = isWithdraw ? "tel" : "text";
  moneyRequestNote.placeholder = isWithdraw
    ? "Enter phone number (e.g. +251 911 234 567)"
    : "Enter payment reference number";

  moneyRequestAmount.value = "";
  moneyRequestNote.value = "";
  moneyRequestMessage.textContent = "";
  openModal("moneyRequestModal");
}
async function submitMoneyRequest() {
  const user = getAccount();
  if (!user) {
    alert("Please log in first.");
    return;
  }

  const amount = Number(moneyRequestAmount.value);
  const detailValue = moneyRequestNote.value.trim();
  const isWithdraw = moneyRequestType === "withdraw";

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    moneyRequestMessage.textContent = "Enter a valid whole-number amount.";
    return;
  }

  if (isWithdraw) {
    const digitsOnly = detailValue.replace(/\D/g, "");
    if (!detailValue || digitsOnly.length < 7) {
      moneyRequestMessage.textContent = "Please enter a valid phone number for withdrawal.";
      return;
    }
    if (amount > getAvailableBalance(user)) {
      moneyRequestMessage.textContent = "Insufficient available balance.";
      return;
    }
  } else {
    if (!detailValue) {
      moneyRequestMessage.textContent = "Please enter a reference number for deposit.";
      return;
    }
  }

  const formattedNote = isWithdraw
    ? "Phone: " + detailValue
    : "Ref: " + detailValue;

  if (!isWithdraw) {
    updateHeaderReference(detailValue);
  }

  submitMoneyRequestButton.disabled = true;
  submitMoneyRequestButton.textContent = "SENDING...";

  try {
    const { error } = await db.from("bingo_wallet_requests").insert({
      username: user.username,
      request_type: moneyRequestType,
      amount,
      note: formattedNote,
      status: "pending"
    });

    if (error) throw error;

    await loadRemoteRequests(user.username);
    closeModal("moneyRequestModal");
    await renderAccountDetails();
    refreshAdminIfOpen();
    alert("Your request was submitted.");
  } catch (e) {
    moneyRequestMessage.textContent = "Could not submit: " + (e.message || "Unknown error");
  } finally {
    submitMoneyRequestButton.disabled = false;
    submitMoneyRequestButton.textContent = "SUBMIT REQUEST";
  }
}
async function renderAccountDetails() {
  const user = getAccount();
  if (!user) return;

  await syncApprovedRequests();
  await loadRemoteRequests(user.username);

  const reserved = getPendingWithdrawals(user.username);

  walletBalance.textContent = money(user.balance) + " CR";
  reservedBalance.textContent = money(reserved) + " CR";
  availableBalance.textContent = money(getAvailableBalance(user)) + " CR";

  const mine = moneyRequests.filter(r =>
    r.username.toLowerCase() === user.username.toLowerCase()
  );

  myRequestHistory.innerHTML = mine.length ? mine.map(r => `
  <div class="request-card">
  <h4>${r.type.toUpperCase()} · ${money(r.amount)} CR</h4>
  <p>Status: <strong class="status-${safe(r.status)}">${safe(r.status.toUpperCase())}</strong></p>
  <p>Submitted: ${new Date(r.createdAt).toLocaleString()}</p>
  ${r.note ? `<p>${safe(r.note)}</p>` : ""}
  ${r.adminNote ? `<p>Admin note: ${safe(r.adminNote)}</p>` : ""}
  </div>`).join("") : '<div class="empty">No requests yet.</div>';

  const tx = user.transactions || [];

  myAccountTransactions.innerHTML = tx.length ? tx.slice(0, 20).map(t => `
  <div class="request-card">
  <p><strong>${safe(t.type)}</strong> ·
  <span class="${t.amount >= 0 ? "positive" : "negative"}">${t.amount > 0 ? "+" : ""}${money(t.amount)} CR</span></p>
  <p>${safe(t.description)}</p>
  <p>${new Date(t.date).toLocaleString()}</p>
  </div>`).join("") : '<div class="empty">No transactions yet.</div>';
}

/* BINGO CARD GENERATION */
function makeCardNumbers(cardNo) {
  let seed = cardNo * 7919 + 17;

  function rand(max) {
    seed = (seed * 9301 + 49297) % 233280;
    return Math.floor((seed / 233280) * max);
  }

  const ranges = [[1, 15], [16, 30], [31, 45], [46, 60], [61, 75]];
  const columns = [];

  for (let c = 0; c < 5; c++) {
    const nums = [];
    while (nums.length < 5) {
      const n = ranges[c][0] + rand(15);
      if (!nums.includes(n)) nums.push(n);
    }
    columns.push(nums.sort((a, b) => a - b));
  }

  const rows = [];
  for (let r = 0; r < 5; r++) {
    rows[r] = [];
    for (let c = 0; c < 5; c++) rows[r][c] = columns[c][r];
  }

  rows[2][2] = "FREE";
  return rows;
}
function cardHtml(cardNo, marked = []) {
  const nums = makeCardNumbers(cardNo);
  let html = '<table class="bingo"><thead><tr>';

  for (const l of ["B", "I", "N", "G", "O"]) html += `<th>${l}</th>`;
  html += '</tr></thead><tbody>';

  for (let r = 0; r < 5; r++) {
    html += "<tr>";
    for (let c = 0; c < 5; c++) {
      const v = nums[r][c];
      const isFree = v === "FREE";
      const isMarked = isFree || marked.includes(v);
      html += `<td class="${isFree ? "free" : isMarked ? "marked" : ""}">${v}</td>`;
    }
    html += "</tr>";
  }

  return html + "</tbody></table>";
}
function hasBingo(cardNo, numbers) {
  const nums = makeCardNumbers(cardNo);
  const marked = new Set(numbers);
  marked.add("FREE");

  for (let r = 0; r < 5; r++) {
    if (nums[r].every(v => marked.has(v))) return true;
  }

  for (let c = 0; c < 5; c++) {
    if (nums.every(row => marked.has(row[c]))) return true;
  }

  if ([0, 1, 2, 3, 4].every(i => marked.has(nums[i][i]))) return true;
  if ([0, 1, 2, 3, 4].every(i => marked.has(nums[i][4 - i]))) return true;

  return false;
}

/* CARD SELECTION */
function addCard(number = null) {
  const user = getAccount();
  if (!user) {
    openAccount();
    return;
  }

  if (gameRunning) {
    alert("You cannot change cards during a game.");
    return;
  }

  const n = Number(number ?? cardInput.value);

  if (!Number.isInteger(n) || n < 1 || n > TOTAL_CARDS) {
    alert("Enter a card number from 1 to 600.");
    return;
  }

  if (myCards.includes(n)) {
    alert("You already selected this card.");
    return;
  }

  if (myCards.length >= MAX_MY_CARDS) {
    alert("Maximum 3 cards allowed.");
    return;
  }

  if (fakeCards.has(n)) {
    alert("This card is currently selected by another player.");
    return;
  }

  myCards.push(n);
  cardBets[n] = Number(settings.bet) || 10;
  cardInput.value = "";

  renderBoard();
  renderMyCards();
  updateStats();
}
function removeCard(n) {
  if (gameRunning) return;

  myCards = myCards.filter(x => x !== n);
  delete cardBets[n];

  renderBoard();
  renderMyCards();
  updateStats();
}
function removeLastCard() {
  if (myCards.length) removeCard(myCards[myCards.length - 1]);
}
function renderBoard() {
  const board = document.getElementById("board");
  if (!board) return;

  let html = "";
  for (let i = 1; i <= TOTAL_CARDS; i++) {
    const selected = myCards.includes(i);
    const simulated = fakeCards.has(i);

    html += `<button class="tile ${selected ? "selected" : simulated ? "sim-selected" : ""}"
     ${simulated || gameRunning ? "disabled" : ""}
     onclick="addCard(${i})">${i}</button>`;
  }

  board.innerHTML = html;
  if (typeof boardStatus !== "undefined" && boardStatus) {
    boardStatus.textContent = `${TOTAL_CARDS - fakeCards.size} available`;
  }
}
function renderMyCards() {
  const box = document.getElementById("myCards");
  if (!box) return;

  if (!myCards.length) {
    box.innerHTML = '<div class="empty">Choose a card to join.</div>';
  } else {
    box.innerHTML = myCards.map(n => `
    <div class="card-box">
     <div class="card-top"><strong>CARD #${n}</strong>
     <button class="remove" onclick="removeCard(${n})">×</button></div>
     ${cardHtml(n, drawnNumbers)}
     <div class="bet-row"><label>BET</label>
     <input type="number" min="1" step="1" value="${cardBets[n] || settings.bet}"
      ${gameRunning ? "disabled" : ""} onchange="setCardBet(${n},this.value)"></div>
    </div>`).join("");
  }

  const total = myCards.reduce((s, n) => s + Number(cardBets[n] || 0), 0);
  if (typeof betTotal !== "undefined" && betTotal) {
    betTotal.textContent = "Bet: " + money(total) + " CR";
  }
}
function setCardBet(n, value) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 1) {
    alert("Enter a valid bet.");
    renderMyCards();
    return;
  }

  cardBets[n] = amount;
  renderMyCards();
  updateStats();
}
function updateStats() {
  const totalCards = Number(settings.simulatedPlayers) || 0;

  if (typeof myCardCount !== "undefined" && myCardCount) {
    myCardCount.textContent = `${myCards.length} / ${MAX_MY_CARDS}`;
  }
  if (typeof playerCount !== "undefined" && playerCount) {
    playerCount.textContent = totalCards + 1;
  }

  const totalEntries = totalCards + myCards.length;
  if (typeof oddsDisplay !== "undefined" && oddsDisplay) {
    oddsDisplay.textContent = totalEntries
      ? ((myCards.length / totalEntries) * 100).toFixed(2) + "%"
      : "0%";
  }
}

/* SIMULATED PLAYERS */
function startSimulation() {
  fakeCards.clear();
  fakePlayerCards = [];

  const wanted = Math.min(
    TOTAL_CARDS - myCards.length,
    Math.max(0, Number(settings.simulatedPlayers) || 0)
  );

  const available = [];
  for (let i = 1; i <= TOTAL_CARDS; i++) {
    if (!myCards.includes(i)) available.push(i);
  }

  for (let i = available.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [available[i], available[j]] = [available[j], available[i]];
  }

  for (let i = 0; i < wanted; i++) {
    const card = available[i];
    fakeCards.add(card);
    fakePlayerCards.push(card);
  }

  if (typeof simProgress !== "undefined" && simProgress) {
    simProgress.textContent = `${fakePlayerCards.length} simulated players joined.`;
  }

  renderBoard();
  updateStats();
}

/* COUNTDOWN AND GAME CONTROL */
function stopLobby() {
  clearInterval(countdownInterval);
  clearInterval(drawInterval);
  clearTimeout(nextGameTimeout);

  countdownInterval = null;
  drawInterval = null;
  nextGameTimeout = null;
}
function beginLobby() {
  stopLobby();

  if (!getAccount()) {
    if (typeof gameStatus !== "undefined" && gameStatus) gameStatus.textContent = "LOGIN REQUIRED";
    if (countdownDisplay) countdownDisplay.textContent = "--";
    return;
  }

  if (!fakePlayerCards.length) startSimulation();

  drawnNumbers = [];
  drawnSet.clear();

  if (typeof currentBall !== "undefined" && currentBall) currentBall.textContent = "--";
  if (typeof currentLabel !== "undefined" && currentLabel) currentLabel.textContent = "Waiting for game";

  drawnNumbersElement();

  gameRunning = false;
  winnerFound = false;

  countdownSeconds = Number(settings.countdown) || 15;

  if (typeof gameStatus !== "undefined" && gameStatus) gameStatus.textContent = "WAITING";
  if (typeof countLabel !== "undefined" && countLabel) countLabel.textContent = "NEXT GAME STARTS IN";
  if (countdownDisplay) countdownDisplay.textContent = countdownSeconds;

  renderMyCards();
  renderBoard();

  countdownInterval = setInterval(startCountdown, 1000);
}
function drawnNumbersElement() {
  if (drawnNumbersContainer) {
    drawnNumbersContainer.innerHTML = '<span class="muted">Numbers will appear here.</span>';
  }
  if (typeof drawCount !== "undefined" && drawCount) drawCount.textContent = "0 / 75";
  if (typeof drawCountMirror !== "undefined" && drawCountMirror) drawCountMirror.textContent = "0 / 75";
}
function startCountdown() {
  if (!getAccount()) {
    stopLobby();
    return;
  }

  countdownSeconds--;
  if (countdownDisplay) countdownDisplay.textContent = Math.max(0, countdownSeconds);

  if (countdownSeconds <= 0) {
    clearInterval(countdownInterval);
    countdownInterval = null;
    beginGame();
  }
}
function beginGame() {
  if (gameRunning) return;

  const user = getAccount();
  if (!user) return;

  const totalBet = myCards.reduce((s, n) => s + Number(cardBets[n] || 0), 0);

  if (totalBet > Number(user.balance || 0)) {
    alert("Your balance is insufficient for your selected bets.");
    gameStatus.textContent = "INSUFFICIENT BALANCE";
    if (countdownDisplay) countdownDisplay.textContent = "--";
    return;
  }

  gameRunning = true;
  winnerFound = false;

  drawnNumbers = [];
  drawnSet.clear();

  activeUserPool = totalBet;
  activeSimPool = fakePlayerCards.length * (Number(settings.simulatedBet) || 0);
  activePool = activeUserPool + activeSimPool;

  if (totalBet > 0) {
    user.balance -= totalBet;
    addTransaction(user, "GAME BET", -totalBet, "Bets for game " + gameNumber);
    saveAccounts();
    updateAccountUI();
  }

  gameStatus.textContent = "GAME RUNNING";
  countLabel.textContent = "GAME IN PROGRESS";
  if (countdownDisplay) countdownDisplay.textContent = "LIVE";

  currentBall.textContent = "--";
  currentLabel.textContent = "Waiting for first number";

  drawnNumbersElement();
  renderMyCards();

  drawInterval = setInterval(
    drawNumber,
    Math.max(500, Number(settings.drawInterval) || 2000)
  );
}
function drawNumber() {
  if (!gameRunning || drawnNumbers.length >= 75) return;

  let n;
  do {
    n = Math.floor(Math.random() * 75) + 1;
  } while (drawnSet.has(n));

  drawnSet.add(n);
  drawnNumbers.push(n);

  currentBall.textContent = n;
  currentLabel.textContent = "Number " + n;

  drawCount.textContent = drawnNumbers.length + " / 75";
  drawCountMirror.textContent = drawnNumbers.length + " / 75";

  if (drawnNumbersContainer) {
    drawnNumbersContainer.innerHTML = drawnNumbers.map((v, i) =>
      `<span class="ball ${i === drawnNumbers.length - 1 ? "latest" : ""}">${v}</span>`
    ).join("");
  }

  renderMyCards();

  const userWinner = myCards.find(card => hasBingo(card, drawnNumbers));
  const simWinner = fakePlayerCards.find(card => hasBingo(card, drawnNumbers));

  if (userWinner) {
    finishGame({ type: "user", card: userWinner });
    return;
  }

  if (simWinner) {
    finishGame({ type: "simulated", card: simWinner });
    return;
  }

  if (drawnNumbers.length >= 75) {
    finishGame({ type: "none", card: null });
  }
}

/* SETTLEMENT */
function finishGame(winner) {
  if (!gameRunning) return;

  gameRunning = false;
  clearInterval(drawInterval);
  drawInterval = null;

  currentWinner = winner;

  const total = activePool;
  const prize = Math.floor(total * (Number(settings.winnerPercent) || 80) / 100);
  const houseCut = total - prize;

  houseBalance += houseCut;

  const record = {
    gameNumber,
    drawnNumbers: [...drawnNumbers],
    winnerType: winner.type,
    winnerCard: winner.card,
    totalPool: total,
    prize,
    houseCut,
    date: new Date().toISOString(),
    username: winner.type === "user" ? getAccount()?.username : null
  };

  if (winner.type === "user") {
    const user = getAccount();
    if (user) {
      user.balance += prize;
      addTransaction(user, "GAME WIN", prize, "Won game " + gameNumber);
      saveAccounts();
    }
  }

  gameHistory.unshift(record);
  gameHistory = gameHistory.slice(0, 200);

  saveHistory();
  saveFinancials();
  updateAccountUI();
  renderMyCards();

  gameStatus.textContent = "GAME FINISHED";
  countLabel.textContent = "GAME COMPLETE";
  if (countdownDisplay) countdownDisplay.textContent = "DONE";

  winnerDetails.innerHTML = `
  <div class="winner-card">
  <p><strong>${winner.type === "user" ? "YOU WON!" : winner.type === "simulated" ? "SIMULATED PLAYER WON" : "NO WINNER"}</strong></p>
  <p>Game number: ${gameNumber}</p>
  <p>Winning card: ${winner.card ?? "None"}</p>
  <p>Total pool: ${money(total)} CR</p>
  <p>Prize: ${money(prize)} CR</p>
  <p>House share: ${money(houseCut)} CR</p>
  </div>
  <p>Numbers drawn: ${drawnNumbers.join(", ")}</p>`;

  openModal("winnerModal");

  /* SAVE THE NEXT GAME NUMBER */
  gameNumber++;
  localStorage.setItem(GAME_NUMBER_STORAGE, String(gameNumber));
  const gameNumberEl = document.getElementById("gameNumber");
  if (gameNumberEl) gameNumberEl.textContent = gameNumber;

  myCards = [];
  cardBets = {};

  fakeCards.clear();
  fakePlayerCards = [];

  renderMyCards();
  renderBoard();
  updateStats();

  nextGameTimeout = setTimeout(() => {
    closeModal("winnerModal");
    beginLobby();
  }, Number(settings.nextGameDelay) || 5000);
}

/* OTHER GAME UI */
function toggleSound() {
  soundEnabled = !soundEnabled;
  soundButton.textContent = "SOUND: " + (soundEnabled ? "ON" : "OFF");
}
function openBettingInfo() {
  alert("Your selected card bets are collected when the game begins. The configured prize percentage is paid to the winner. The remaining percentage goes to the house. Virtual credits only.");
}
function showHistory() {
  if (!gameHistory.length) {
    historyDetails.innerHTML = '<div class="empty">No completed games yet.</div>';
  } else {
    historyDetails.innerHTML = gameHistory.slice(0, 10).map(g => `
    <div class="history-item">
     <strong>GAME #${g.gameNumber}</strong><br>
     Date: ${new Date(g.date).toLocaleString()}<br>
     Winner: ${safe(g.username || g.winnerType || "None")}<br>
     Winning card: ${g.winnerCard ?? "None"}<br>
     Prize: ${money(g.prize)} CR<br>
     Numbers: ${safe((g.drawnNumbers || []).join(", "))}
    </div>`).join("");
  }

  openModal("historyModal");
}

/* ADMIN AUTHENTICATION */
function openAdminLogin() {
  adminLoginMessage.textContent = "";
  adminUsername.value = "";
  adminPassword.value = "";
  openModal("adminLoginModal");
}
function adminLogin() {
  if (adminUsername.value.trim() !== ADMIN_USERNAME ||
      adminPassword.value !== ADMIN_PASSWORD) {
    adminLoginMessage.textContent = "Incorrect administrator username or password.";
    return;
  }

  adminAuthenticated = true;
  closeModal("adminLoginModal");
  openModal("adminModal");
  refreshAdmin();
}
function requireAdmin() {
  if (!adminAuthenticated) {
    alert("Administrator authentication required.");
    return false;
  }
  return true;
}
function adminLogout() {
  adminAuthenticated = false;
  closeModal("adminModal");
}
function refreshAdminIfOpen() {
  if (adminAuthenticated && typeof adminModal !== "undefined" && adminModal.classList.contains("show")) {
    refreshAdmin();
  }
}

/* ADMIN DASHBOARD */
async function refreshAdmin() {
  if (!requireAdmin()) return;

  await loadRemoteRequests();

  const users = Object.values(accounts);
  const credits = users.reduce((s, u) => s + Number(u.balance || 0), 0);
  const pending = moneyRequests.filter(r => r.status === "pending").length;

  adminUsers.textContent = users.length;
  adminCredits.textContent = money(credits);
  adminHouse.textContent = money(houseBalance);
  adminPending.textContent = pending;

  renderAdminTab();
}
function adminTab(tab, button) {
  currentAdminTab = tab;

  document.querySelectorAll("#adminTabs button")
    .forEach(b => b.classList.remove("active"));

  if (button) {
    button.classList.add("active");
  } else {
    const buttons = [...document.querySelectorAll("#adminTabs button")];
    const index = ["overview", "users", "requests", "bets", "history", "finances", "settings"].indexOf(tab);
    if (buttons[index]) buttons[index].classList.add("active");
  }

  renderAdminTab();
}
function renderAdminTab() {
  if (!requireAdmin()) return;

  if (currentAdminTab === "overview") renderAdminOverview();
  else if (currentAdminTab === "users") renderAdminUsers();
  else if (currentAdminTab === "requests") renderAdminRequests();
  else if (currentAdminTab === "bets") renderAdminBets();
  else if (currentAdminTab === "history") renderAdminHistory();
  else if (currentAdminTab === "finances") renderAdminFinances();
  else if (currentAdminTab === "settings") renderAdminSettings();
}
function renderAdminOverview() {
  const users = Object.values(accounts);
  const totalCredits = users.reduce((s, u) => s + Number(u.balance || 0), 0);

  adminContent.innerHTML = `
  <div class="admin-grid">
   <div class="admin-box">
    <h3>GAME OVERVIEW</h3>
    <p>Current game number: <strong>${gameNumber}</strong></p>
    <p>Game status: <strong>${gameRunning ? "RUNNING" : "WAITING"}</strong></p>
    <p>Drawn numbers: <strong>${drawnNumbers.length} / 75</strong></p>
    <p>Selected simulated players: <strong>${fakePlayerCards.length}</strong></p>
   </div>
   <div class="admin-box">
    <h3>FINANCIAL OVERVIEW</h3>
    <p>Total registered users: <strong>${users.length}</strong></p>
    <p>Total user credits: <strong>${money(totalCredits)} CR</strong></p>
    <p>House balance: <strong>${money(houseBalance)} CR</strong></p>
    <p>Wallet requests: <strong>${moneyRequests.length}</strong></p>
   </div>
  </div>
  <div class="admin-box" style="margin-top:10px">
   <h3>ADMINISTRATOR NOTICE</h3>
   <p>This is a local demonstration game. User accounts, balances, game history and settings are stored in the browser's local storage. Wallet requests are stored in Supabase.</p>
   <p>Do not use this demonstration setup to manage real money or real payments.</p>
  </div>`;
}
function renderAdminUsers() {
  const users = Object.entries(accounts);

  adminContent.innerHTML = `
  <div class="admin-box">
  <h3>REGISTERED USERS (${users.length})</h3>
  <div style="overflow:auto">
  <table class="data-table">
  <thead><tr><th>Username</th><th>Player ID</th><th>Referred By</th><th>Balance</th><th>Status</th><th>Actions</th></tr></thead>
  <tbody>
  ${users.map(([key, u]) => `
  <tr>
  <td>${safe(u.username)}</td>
  <td>${safe(u.uniqueId || "-")}</td>
  <td>${safe(u.referredBy || "-")}</td>
  <td>${money(u.balance)} CR</td>
  <td>${u.suspended ? "Suspended" : "Active"}</td>
  <td>
  <button class="btn" onclick="adminAdjustBalance('${safe(key)}')">Balance</button>
  <button class="btn ${u.suspended ? "green" : "red"}" onclick="adminToggleSuspend('${safe(key)}')">${u.suspended ? "Activate" : "Suspend"}</button>
  </td>
  </tr>`).join("")}
  </tbody></table></div></div>`;
}
function adminAdjustBalance(key) {
  if (!requireAdmin()) return;

  const user = accounts[key];
  if (!user) return;

  const value = prompt("Enter the new balance for " + user.username, String(user.balance));
  if (value === null) return;

  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) {
    alert("Enter a valid non-negative whole number.");
    return;
  }

  const difference = amount - Number(user.balance || 0);
  user.balance = amount;

  addTransaction(
    user,
    "ADMIN BALANCE ADJUSTMENT",
    difference,
    "Balance adjusted by administrator"
  );

  saveAccounts();
  updateAccountUI();
  refreshAdmin();
}
function adminToggleSuspend(key) {
  if (!requireAdmin()) return;

  const user = accounts[key];
  if (!user) return;

  user.suspended = !user.suspended;
  saveAccounts();
  refreshAdmin();
}
function renderAdminRequests() {
  const pending = moneyRequests.filter(r => r.status === "pending");
  const other = moneyRequests.filter(r => r.status !== "pending");

  adminContent.innerHTML = `
  <div class="admin-box">
  <h3>PENDING WALLET REQUESTS (${pending.length})</h3>
  ${pending.length ? pending.map(r => `
  <div class="request-card">
  <h4>${safe(r.type.toUpperCase())} · ${money(r.amount)} CR</h4>
  <p>User: <strong>${safe(r.username)}</strong></p>
  <p>Request ID: ${safe(r.id)}</p>
  <p>Submitted: ${new Date(r.createdAt).toLocaleString()}</p>
  <p>Details: ${safe(r.note || "None")}</p>
  <div class="modal-actions">
  <button class="btn green" onclick="reviewMoneyRequest('${safe(r.id)}','approve')">APPROVE</button>
  <button class="btn red" onclick="reviewMoneyRequest('${safe(r.id)}','reject')">REJECT</button>
  </div>
  </div>`).join("") : '<div class="empty">No pending requests.</div>'}
  </div>
  <div class="admin-box" style="margin-top:10px">
  <h3>PREVIOUSLY REVIEWED (${other.length})</h3>
  ${other.slice(0, 30).map(r => `
  <div class="request-card">
  <h4>${safe(r.type.toUpperCase())} · ${money(r.amount)} CR</h4>
  <p>User: ${safe(r.username)}</p>
  <p>Status: <strong class="status-${safe(r.status)}">${safe(r.status.toUpperCase())}</strong></p>
  <p>Submitted: ${new Date(r.createdAt).toLocaleString()}</p>
  ${r.adminNote ? `<p>Admin note: ${safe(r.adminNote)}</p>` : ""}
  </div>`).join("") || '<div class="empty">No reviewed requests.</div>'}
  </div>`;
}
async function reviewMoneyRequest(id, decision) {
  if (!requireAdmin()) return;

  const req = moneyRequests.find(r => String(r.id) === String(id));
  if (!req || req.status !== "pending") {
    alert("This request is no longer pending.");
    await refreshAdmin();
    return;
  }

  const note = prompt("Optional administrator note:", "") || "";

  try {
    const { error } = await db.from("bingo_wallet_requests").update({
      status: decision === "approve" ? "approved" : "rejected",
      reviewed_at: new Date().toISOString(),
      admin_note: note
    }).eq("id", id).eq("status", "pending");

    if (error) throw error;

    await loadRemoteRequests();
    await refreshAdmin();

    alert("Request " + (decision === "approve" ? "approved" : "rejected") + ".");
  } catch (e) {
    alert("Could not update request: " + (e.message || "Unknown error"));
  }
}
function renderAdminBets() {
  const total = myCards.reduce((s, n) => s + Number(cardBets[n] || 0), 0);

  adminContent.innerHTML = `
  <div class="admin-box">
  <h3>CURRENT GAME BETTING</h3>
  <p>Game number: ${gameNumber}</p>
  <p>Game status: ${gameRunning ? "Running" : "Waiting"}</p>
  <p>Current user cards: ${myCards.length}</p>
  <p>Current user bets: ${money(total)} CR</p>
  <p>Simulated players: ${fakePlayerCards.length}</p>
  <p>Simulated bet per player: ${money(settings.simulatedBet)} CR</p>
  <p>Prize percentage: ${settings.winnerPercent}%</p>
  <p>House percentage: ${settings.housePercent}%</p>
  </div>`;
}
function renderAdminHistory() {
  adminContent.innerHTML = `
  <div class="admin-box">
  <h3>COMPLETED GAMES</h3>
  ${gameHistory.length ? gameHistory.slice(0, 50).map(g => `
  <div class="history-item">
   <strong>GAME #${g.gameNumber}</strong><br>
   Date: ${new Date(g.date).toLocaleString()}<br>
   Winner: ${safe(g.username || g.winnerType || "None")}<br>
   Winning card: ${g.winnerCard ?? "None"}<br>
   Total pool: ${money(g.totalPool)} CR<br>
   Prize: ${money(g.prize)} CR<br>
   House share: ${money(g.houseCut)} CR<br>
   Drawn: ${safe((g.drawnNumbers || []).join(", "))}
  </div>`).join("") : '<div class="empty">No completed games yet.</div>'}
  </div>`;
}
function renderAdminFinances() {
  const users = Object.values(accounts);
  const credits = users.reduce((s, u) => s + Number(u.balance || 0), 0);

  adminContent.innerHTML = `
  <div class="admin-grid">
   <div class="admin-box"><h3>USER CREDIT BALANCES</h3><p>${money(credits)} CR</p></div>
   <div class="admin-box"><h3>HOUSE BALANCE</h3><p>${money(houseBalance)} CR</p></div>
   <div class="admin-box"><h3>WALLET REQUESTS</h3><p>${moneyRequests.length} total requests</p></div>
   <div class="admin-box"><h3>PENDING REQUESTS</h3><p>${money(moneyRequests.filter(r => r.status === "pending").length)}</p></div>
  </div>
  <div class="admin-box" style="margin-top:10px">
  <h3>FINANCIAL INFORMATION</h3>
  <p>Balances are local demonstration values. They are not synchronized between devices.</p>
  </div>`;
}

/* ADMIN SETTINGS */
function renderAdminSettings() {
  adminContent.innerHTML = `
  <div class="admin-grid">
   <div class="admin-box">
    <h3>GAME SETTINGS</h3>

    <label>Simulated players</label>
    <input id="setPlayers" type="number" min="0" max="599" value="${settings.simulatedPlayers}">

    <label>Simulated bet per player</label>
    <input id="setSimBet" type="number" min="0" value="${settings.simulatedBet}">

    <label>Countdown seconds</label>
    <input id="setCountdown" type="number" min="3" value="${settings.countdown}">

    <label>Number draw interval (milliseconds)</label>
    <input id="setDrawInterval" type="number" min="500" value="${settings.drawInterval}">

    <label>Delay before next game (milliseconds)</label>
    <input id="setDelay" type="number" min="1000" value="${settings.nextGameDelay}">
   </div>

   <div class="admin-box">
    <h3>BET AND PAYOUT SETTINGS</h3>

    <label>Default user bet per card</label>
    <input id="setBet" type="number" min="1" value="${settings.bet}">

    <label>Winner percentage</label>
    <input id="setWinner" type="number" min="1" max="100" value="${settings.winnerPercent}">

    <label>House percentage</label>
    <input id="setHouse" type="number" min="0" max="99" value="${settings.housePercent}">

    <p>Winner and house percentages must total 100%.</p>

    <button class="btn green" onclick="saveAdminSettings()">SAVE SETTINGS</button>
    <button class="btn" onclick="resetAdminSettings()">RESET DEFAULTS</button>
   </div>
  </div>`;
}
function saveAdminSettings() {
  if (!requireAdmin()) return;

  const players = Number(document.getElementById("setPlayers").value);
  const simBet = Number(document.getElementById("setSimBet").value);
  const cd = Number(document.getElementById("setCountdown").value);
  const interval = Number(document.getElementById("setDrawInterval").value);
  const delay = Number(document.getElementById("setDelay").value);
  const bet = Number(document.getElementById("setBet").value);
  const winner = Number(document.getElementById("setWinner").value);
  const house = Number(document.getElementById("setHouse").value);

  if (!Number.isInteger(players) || players < 0 || players > 599 ||
      !Number.isSafeInteger(simBet) || simBet < 0 ||
      !Number.isInteger(cd) || cd < 3 ||
      !Number.isInteger(interval) || interval < 500 ||
      !Number.isInteger(delay) || delay < 1000 ||
      !Number.isSafeInteger(bet) || bet < 1 ||
      winner < 1 || winner > 100 || house < 0 || house > 99 ||
      winner + house !== 100) {
    alert("Please enter valid settings. Winner and house percentages must total 100.");
    return;
  }

  settings = {
    ...settings,
    simulatedPlayers: players,
    simulatedBet: simBet,
    countdown: cd,
    drawInterval: interval,
    nextGameDelay: delay,
    bet,
    winnerPercent: winner,
    housePercent: house
  };

  saveSettings();
  alert("Settings saved.");
  refreshAdmin();
}
function resetAdminSettings() {
  if (!requireAdmin()) return;
  if (!confirm("Reset all game settings to defaults?")) return;

  settings = { ...DEFAULT_SETTINGS };
  saveSettings();
  renderAdminSettings();
}

/* INITIALIZE THE GAME */
function initialize() {
  applyTheme(currentTheme);

  gameNumber = loadGameNumber();
  const gameNumberEl = document.getElementById("gameNumber");
  if (gameNumberEl) gameNumberEl.textContent = gameNumber;

  updateAccountUI();
  renderBoard();
  renderMyCards();
  updateStats();

  const u = getAccount();
  if (u) {
    loadRemoteRequests(u.username);
  }

  if (!document.getElementById("accountModal")) return;

  if (u) {
    beginLobby();
  } else {
    stopLobby();
    if (typeof gameStatus !== "undefined" && gameStatus) gameStatus.textContent = "LOGIN REQUIRED";
    if (countdownDisplay) countdownDisplay.textContent = "--";
    openAccount();
  }
}

/* RUN AFTER ALL HTML ELEMENTS EXIST */
document.addEventListener("DOMContentLoaded", initialize);