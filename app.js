
"use strict";

/* =========================================
   SabziBazzar - CUSTOMER APPLICATION
   Backend API: /api
========================================= */

const API = "/api";

const state = {
  products: [],
  cart: {},
  category: "All",
  search: "",
  user: null,
  token: null,
  modalMode: "login",
  busy: false
};

const $ = (id) => document.getElementById(id);

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  }).format(Number(value) || 0);

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function showToast(message) {
  const toast = $("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2800);
}

async function apiRequest(endpoint, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (options.auth && state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(`${API}${endpoint}`, {
    ...options,
    headers
  });

  const text = await response.text();
  let data = {};

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("Server returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(data.error || data.message || "Something went wrong.");
  }

  return data;
} 
// 

/* =========================================
   CUSTOMER SESSION
========================================= */

function restoreSession() {
  try {
    const savedUser = sessionStorage.getItem("kb_user");
    const savedToken = sessionStorage.getItem("kb_token");

    if (savedUser && savedToken) {
      state.user = JSON.parse(savedUser);
      state.token = savedToken;
    }
  } catch {
    clearSession();
  }

  updateAccountButton();
}

function saveSession(user, token) {
  state.user = user;
  state.token = token;

  sessionStorage.setItem("kb_user", JSON.stringify(user));
  sessionStorage.setItem("kb_token", token);

  updateAccountButton();
}

function clearSession() {
  state.user = null;
  state.token = null;

  sessionStorage.removeItem("kb_user");
  sessionStorage.removeItem("kb_token");

  updateAccountButton();
}

function updateAccountButton() {
  const button = $("accountButton");
  if (!button) return;

  if (state.user) {
    const name = state.user.full_name || state.user.email || "My account";
    button.textContent = name.length > 15 ? `${name.slice(0, 13)}…` : name;
    button.title = "Click to manage your account";
  } else {
    button.textContent = "Sign in";
    button.title = "Sign in or create an account";
  }
}

/* =========================================
   PRODUCT LOADING
========================================= */

async function loadProducts() {
  const grid = $("productGrid");
  const loading = $("loadingState");
  const error = $("productError");

  loading.hidden = false;
  error.hidden = true;
  grid.innerHTML = "";

  try {
    const data = await apiRequest("/products");
    state.products = Array.isArray(data) ? data : data.products || [];

    loading.hidden = true;
    renderProducts();
  } catch (err) {
    loading.hidden = true;
    error.hidden = false;
    error.textContent =
      `${err.message} Please make sure the backend server is running.`;

    $("productCount").textContent = "Unavailable";
  }
}

function getProductCategory(product) {
  const text = `${product.category || ""} ${product.title || ""}`.toLowerCase();

  if (/milk|curd|yogurt|cheese|paneer|butter|ghee/.test(text)) {
    return "Dairy";
  }

  if (/chips|biscuit|cookie|snack|chocolate|namkeen|popcorn/.test(text)) {
    return "Snacks";
  }

  if (/rice|atta|flour|dal|lentil|sugar|salt|oil|pulses|spice/.test(text)) {
    return "Staples";
  }

  if (/apple|banana|mango|orange|grape|fruit|papaya|watermelon|guava|pear/.test(text)) {
    return "Fruits";
  }

  if (/potato|tomato|onion|spinach|carrot|cabbage|cauliflower|broccoli|vegetable|cucumber|chilli/.test(text)) {
    return "Vegetables";
  }

  return product.category || "Groceries";
}

function renderProducts() {
  const grid = $("productGrid");
  const empty = $("emptyState");
  const query = state.search.trim().toLowerCase();

  const filtered = state.products.filter((product) => {
    const title = String(product.title || "").toLowerCase();
    const unit = String(product.unit || "").toLowerCase();
    const category = String(getProductCategory(product)).toLowerCase();

    const matchesSearch =
      !query ||
      title.includes(query) ||
      unit.includes(query) ||
      category.includes(query);

    const matchesCategory =
      state.category === "All" ||
      category === state.category.toLowerCase() ||
      String(product.category || "").toLowerCase() === state.category.toLowerCase();

    return matchesSearch && matchesCategory;
  });

  $("productCount").textContent =
    `${filtered.length} ${filtered.length === 1 ? "product" : "products"}`;

  empty.hidden = filtered.length !== 0;
  grid.hidden = filtered.length === 0;

  if (filtered.length === 0) {
    grid.innerHTML = "";
    return;
  }

  grid.innerHTML = filtered.map((product) => {
    const id = String(product.id);
    const quantity = state.cart[id]?.quantity || 0;
    const image = product.image_url;

    return `
      <article class="product-card">
        <div class="product-image-wrap">
          ${
            image
              ? `<img
                   class="product-image"
                   src="${escapeHTML(image)}"
                   alt="${escapeHTML(product.title)}"
                   loading="lazy"
                   onerror="this.style.display='none';this.nextElementSibling.hidden=false"
                 >`
              : ""
          }
          <span
            class="product-placeholder"
            ${image ? "hidden" : ""}
            aria-hidden="true"
          >${getProductEmoji(product)}</span>
        </div>

        <div class="product-info">
          <span class="product-category">
            ${escapeHTML(getProductCategory(product))}
          </span>

          <h3 class="product-name">${escapeHTML(product.title)}</h3>
          <p class="product-unit">${escapeHTML(product.unit || "Per item")}</p>

          <div class="product-bottom">
            <span class="product-price">${money(product.price)}</span>

            ${
              quantity > 0
                ? `
                  <div class="quantity-control">
                    <button type="button" data-action="decrease" data-id="${escapeHTML(id)}" aria-label="Decrease quantity">−</button>
                    <span>${quantity}</span>
                    <button type="button" data-action="increase" data-id="${escapeHTML(id)}" aria-label="Increase quantity">+</button>
                  </div>
                `
                : `
                  <button
                    type="button"
                    class="add-button"
                    data-action="add"
                    data-id="${escapeHTML(id)}"
                    aria-label="Add ${escapeHTML(product.title)} to cart"
                  >+ Add</button>
                `
            }
          </div>
        </div>
      </article>
    `;
  }).join("");
}

function getProductEmoji(product) {
  const category = getProductCategory(product);

  const emojis = {
    Fruits: "🍎",
    Vegetables: "🥦",
    Dairy: "🥛",
    Snacks: "🍪",
    Staples: "🌾",
    Groceries: "🛒"
  };

  return emojis[category] || "🛍️";
}

/* =========================================
   SEARCH AND CATEGORY FILTERS
========================================= */

function setSearch() {
  state.search = $("searchInput").value;
  renderProducts();
}

$("searchInput").addEventListener("input", setSearch);

$("searchButton").addEventListener("click", setSearch);

$("searchInput").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    setSearch();
    $("products").scrollIntoView({ behavior: "smooth" });
  }
});

document.querySelectorAll("[data-category]").forEach((button) => {
  button.addEventListener("click", () => {
    state.category = button.dataset.category;

    document.querySelectorAll("[data-category]").forEach((item) => {
      item.classList.toggle("active", item === button);
    });

    renderProducts();
    $("products").scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

$("resetFilters").addEventListener("click", () => {
  state.category = "All";
  state.search = "";
  $("searchInput").value = "";

  document.querySelectorAll("[data-category]").forEach((button) => {
    button.classList.toggle("active", button.dataset.category === "All");
  });

  renderProducts();
});

/* =========================================
   SHOPPING CART
========================================= */

function addToCart(productId, amount = 1) {
  const product = state.products.find((item) => String(item.id) === String(productId));

  if (!product) {
    showToast("This product is no longer available.");
    return;
  }

  const id = String(product.id);
  const currentQuantity = state.cart[id]?.quantity || 0;
  const nextQuantity = currentQuantity + amount;

  if (nextQuantity <= 0) {
    delete state.cart[id];
  } else {
    state.cart[id] = {
      productId: product.id,
      quantity: nextQuantity
    };
  }

  renderProducts();
  renderCart();
}

function getCartEntries() {
  return Object.values(state.cart).map((entry) => {
    const product = state.products.find(
      (item) => String(item.id) === String(entry.productId)
    );

    if (!product) return null;

    return {
      ...entry,
      product,
      subtotal: Number(product.price) * entry.quantity
    };
  }).filter(Boolean);
}

function getCartTotal() {
  return getCartEntries().reduce((total, entry) => total + entry.subtotal, 0);
}

function getCartCount() {
  return Object.values(state.cart).reduce(
    (total, entry) => total + entry.quantity,
    0
  );
}

function renderCart() {
  const entries = getCartEntries();
  const count = getCartCount();

  $("cartCount").textContent = count;
  $("drawerCartCount").textContent = `(${count})`;
  $("cartSubtotal").textContent = money(getCartTotal());

  if (entries.length === 0) {
    $("cartItems").innerHTML = `
      <div class="cart-empty">
        <span>🛍️</span>
        <h3>Your basket is waiting</h3>
        <p>Add a few favourites to get started.</p>
      </div>
    `;

    $("checkoutButton").disabled = true;
    $("checkoutButton").style.opacity = "0.55";
    return;
  }

  $("checkoutButton").disabled = false;
  $("checkoutButton").style.opacity = "1";

  $("cartItems").innerHTML = entries.map((entry) => {
    const product = entry.product;

    return `
      <div class="cart-item">
        <div class="cart-item-image">
          ${
            product.image_url
              ? `<img src="${escapeHTML(product.image_url)}" alt="${escapeHTML(product.title)}" onerror="this.style.display='none'">`
              : getProductEmoji(product)
          }
        </div>

        <div>
          <p class="cart-item-name">${escapeHTML(product.title)}</p>
          <span class="cart-item-price">${money(entry.subtotal)}</span>
        </div>

        <div class="quantity-control">
          <button type="button" data-action="decrease" data-id="${escapeHTML(product.id)}" aria-label="Decrease quantity">−</button>
          <span>${entry.quantity}</span>
          <button type="button" data-action="increase" data-id="${escapeHTML(product.id)}" aria-label="Increase quantity">+</button>
        </div>
      </div>
    `;
  }).join("");
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const id = button.dataset.id;
  const action = button.dataset.action;

  if (action === "add" || action === "increase") {
    addToCart(id, 1);
  } else if (action === "decrease") {
    addToCart(id, -1);
  }
});

function openCart() {
  $("cartOverlay").hidden = false;
  $("cartDrawer").classList.add("open");
  $("cartDrawer").setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeCart() {
  $("cartDrawer").classList.remove("open");
  $("cartDrawer").setAttribute("aria-hidden", "true");
  $("cartOverlay").hidden = true;

  if ($("modalOverlay").hidden) {
    document.body.classList.remove("modal-open");
  }
}

$("cartButton").addEventListener("click", openCart);
$("closeCart").addEventListener("click", closeCart);
$("cartOverlay").addEventListener("click", closeCart);

/* =========================================
   MODAL HELPERS
========================================= */

function openModal(content) {
  closeCart();

  $("modalContent").innerHTML = content;
  $("modalOverlay").hidden = false;
  document.body.classList.add("modal-open");

  const firstInput = $("modalContent").querySelector("input, textarea");
  if (firstInput) {
    setTimeout(() => firstInput.focus(), 50);
  }
}

function closeModal() {
  $("modalOverlay").hidden = true;
  document.body.classList.remove("modal-open");
  $("modalContent").innerHTML = "";
}

$("closeModal").addEventListener("click", closeModal);

$("modalOverlay").addEventListener("click", (event) => {
  if (event.target === $("modalOverlay")) closeModal();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    closeCart();
  }
});

/* =========================================
   SIGN IN / SIGN UP
========================================= */

function showAuthModal(mode = "login", message = "") {
  state.modalMode = mode;

  const isSignup = mode === "signup";

  openModal(`
    <span class="eyebrow">WELCOME TO SabziBazzar</span>
    <h2 id="modalTitle" class="modal-title">
      ${isSignup ? "Create your account" : "Welcome back"}
    </h2>
    <p class="modal-description">
      ${isSignup
        ? "Join us to make your grocery shopping easier."
        : "Sign in to continue shopping and place your order."}
    </p>

    <form id="authForm">
      ${
        isSignup
          ? `
            <div class="form-field">
              <label for="authName">Full name</label>
              <input id="authName" name="full_name" type="text" autocomplete="name" required maxlength="100" placeholder="Enter your full name">
            </div>
          `
          : ""
      }

      <div class="form-field">
        <label for="authEmail">Email address</label>
        <input id="authEmail" name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com">
      </div>

      <div class="form-field">
        <label for="authPassword">Password</label>
        <input id="authPassword" name="password" type="password" autocomplete="${isSignup ? "new-password" : "current-password"}" required minlength="6" maxlength="128" placeholder="Enter your password">
      </div>

      <p id="authMessage" class="${message ? "form-error" : ""}" role="status">${escapeHTML(message)}</p>

      <button id="authSubmit" class="primary-button form-submit" type="submit">
        ${isSignup ? "Create account →" : "Sign in →"}
      </button>
    </form>

    <p class="form-switch">
      ${isSignup ? "Already have an account?" : "New to SabziBazzar?"}
      <button type="button" id="authSwitch">
        ${isSignup ? "Sign in" : "Create account"}
      </button>
    </p>
  `);

  $("authSwitch").addEventListener("click", () => {
    showAuthModal(isSignup ? "login" : "signup");
  });

  $("authForm").addEventListener("submit", handleAuthSubmit);
}

async function handleAuthSubmit(event) {
  event.preventDefault();

  if (state.busy) return;

  const form = event.currentTarget;
  const formData = new FormData(form);
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const fullName = String(formData.get("full_name") || "").trim();

  const isSignup = state.modalMode === "signup";
  const submit = $("authSubmit");
  const message = $("authMessage");

  state.busy = true;
  submit.disabled = true;
  submit.textContent = isSignup ? "Creating account..." : "Signing in...";
  message.textContent = "";
  message.className = "";

  try {
    const endpoint = isSignup ? "/auth/signup" : "/auth/login";

    const payload = isSignup
      ? { email, password, full_name: fullName }
      : { email, password };

    const data = await apiRequest(endpoint, {
      method: "POST",
      body: JSON.stringify(payload)
    });

    if (data.token || data.session?.access_token) {
      saveSession(data.user, data.token || data.session.access_token);
      closeModal();
      showToast(`Welcome${data.user?.full_name ? `, ${data.user.full_name}` : ""}!`);
    } else if (isSignup) {
      message.className = "form-success";
      message.textContent =
        data.message ||
        "Account created. Check your email if verification is required, then sign in.";

      submit.disabled = false;
      submit.textContent = "Sign in";
      submit.onclick = () => showAuthModal("login");
    } else {
      throw new Error("Login succeeded without a session token. Please try again.");
    }
  } catch (err) {
    message.className = "form-error";
    message.textContent = err.message;
  } finally {
    state.busy = false;

    if ($("authSubmit")) {
      $("authSubmit").disabled = false;

      if ($("authSubmit").textContent.includes("...")) {
        $("authSubmit").textContent = isSignup
          ? "Create account →"
          : "Sign in →";
      }
    }
  }
}

$("accountButton").addEventListener("click", () => {
  if (state.user) {
    openModal(`
      <span class="eyebrow">YOUR ACCOUNT</span>
      <h2 id="modalTitle" class="modal-title">Hello${state.user.full_name ? `, ${escapeHTML(state.user.full_name)}` : ""}!</h2>
      <p class="modal-description">${escapeHTML(state.user.email || "")}</p>
      <button id="logoutButton" class="primary-button form-submit" type="button">Sign out</button>
    `);

    $("logoutButton").addEventListener("click", () => {
      clearSession();
      closeModal();
      showToast("You have signed out.");
    });
  } else {
    showAuthModal("login");
  }
});

/* =========================================
   CHECKOUT
========================================= */

$("checkoutButton").addEventListener("click", () => {
  if (getCartEntries().length === 0) {
    showToast("Your cart is empty.");
    return;
  }

  if (!state.user || !state.token) {
    closeCart();
    showAuthModal("login", "Please sign in before placing your order.");
    return;
  }

  showCheckoutModal();
});

function showCheckoutModal(message = "") {
  const entries = getCartEntries();

  if (entries.length === 0) {
    closeModal();
    showToast("Your cart is empty.");
    return;
  }

  const total = getCartTotal();

  openModal(`
    <span class="eyebrow">ALMOST THERE</span>
    <h2 id="modalTitle" class="modal-title">Delivery details</h2>
    <p class="modal-description">Where should we deliver your groceries?</p>

    <form id="checkoutForm">
      <div class="form-field">
        <label for="deliveryName">Full name</label>
        <input id="deliveryName" name="name" type="text" required maxlength="100" autocomplete="name" value="${escapeHTML(state.user?.full_name || "")}" placeholder="Your full name">
      </div>

      <div class="form-field">
        <label for="deliveryPhone">Mobile number</label>
        <input id="deliveryPhone" name="phone" type="tel" required maxlength="20" autocomplete="tel" pattern="[+0-9() -]{10,20}" placeholder="Enter your mobile number">
      </div>

      <div class="form-field">
        <label for="deliveryAddress">Complete delivery address</label>
        <textarea id="deliveryAddress" name="address" required maxlength="1000" autocomplete="street-address" placeholder="House number, street, area, city and PIN code"></textarea>
      </div>

      <div class="checkout-total">
        <span>Order total (${getCartCount()} items)</span>
        <strong>${money(total)}</strong>
      </div>

      <p class="${message ? "form-error" : ""}" id="checkoutMessage" role="status">${escapeHTML(message)}</p>

      <button id="placeOrderButton" class="primary-button form-submit" type="submit">
        Place order · ${money(total)}
      </button>
    </form>
  `);

  $("checkoutForm").addEventListener("submit", submitOrder);
}

async function submitOrder(event) {
  event.preventDefault();

  if (state.busy) return;

  const button = $("placeOrderButton");
  const message = $("checkoutMessage");
  const formData = new FormData(event.currentTarget);

  const address = String(formData.get("address") || "").trim();
  const phone = String(formData.get("phone") || "").trim();

  if (!address || !phone) {
    message.className = "form-error";
    message.textContent = "Please enter your delivery address and phone number.";
    return;
  }

  const items = getCartEntries().map((entry) => ({
    id: entry.product.id,
    quantity: entry.quantity
  }));

  state.busy = true;
  button.disabled = true;
  button.textContent = "Placing your order...";
  message.textContent = "";
  message.className = "";

  try {
    await apiRequest("/orders", {
      method: "POST",
      auth: true,
      body: JSON.stringify({ address, phone, items })
    });

    state.cart = {};
    renderCart();
    renderProducts();
    closeModal();

    showToast("Order placed successfully! Thank you for shopping with us.");
  } catch (err) {
    message.className = "form-error";
    message.textContent = err.message;

    if (/token|unauthorized|session|authentication/i.test(err.message)) {
      clearSession();
    }
  } finally {
    state.busy = false;

    if ($("placeOrderButton")) {
      $("placeOrderButton").disabled = false;
      $("placeOrderButton").textContent =
        `Place order · ${money(getCartTotal())}`;
    }
  }
}

/* =========================================
   INITIALIZE APP
========================================= */

restoreSession();
renderCart();
loadProducts();
