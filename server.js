
const express = require("express");
const path = require("path");
const dotenv = require("dotenv");
const { createClient } = require("@supabase/supabase-js");

dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
app.use(express.json({ limit: "1mb" }));

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Supabase credentials missing in backend/.env");
  process.exit(1);
}

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);

const FRONTEND = path.join(__dirname, "..", "frontend");

app.use(express.static(FRONTEND));

function errorResponse(res, status, message) {
  return res.status(status).json({ error: message });
}

// Verify a Supabase access token.
async function getAuthenticatedUser(req) {
  const authorization = req.headers.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    return null;
  }

  const token = authorization.slice(7);

  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) {
    return null;
  }

  return data.user;
}

// Protect every admin API.
async function requireAdmin(req, res, next) {
  try {
    const user = await getAuthenticatedUser(req);

    if (!user) {
      return errorResponse(res, 401, "Please sign in as admin.");
    }

    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (error || !profile || profile.role !== "admin") {
      return errorResponse(res, 403, "Admin access denied.");
    }

    req.admin = user;
    req.adminProfile = profile;

    next();
  } catch (error) {
    console.error("Admin verification:", error.message);
    return errorResponse(res, 401, "Could not verify admin session.");
  }
}

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", app: "SabziBazzar" });
});

// CUSTOMER SIGNUP
app.post("/api/auth/signup", async (req, res) => {
  try {
    const { email, password, full_name } = req.body || {};

    if (!email || !password || !full_name) {
      return errorResponse(
        res,
        400,
        "Name, email and password are required."
      );
    }

    if (String(password).length < 6) {
      return errorResponse(
        res,
        400,
        "Password must be at least 6 characters."
      );
    }

    const { data, error } = await supabase.auth.signUp({
      email: String(email).trim(),
      password,
      options: {
        data: {
          full_name: String(full_name).trim(),
          role: "customer"
        }
      }
    });

    if (error) {
      return errorResponse(res, 400, error.message);
    }

    // Never accept an admin role from customer signup.
    if (data.user) {
      const { error: profileError } = await supabase
        .from("profiles")
        .upsert(
          {
            id: data.user.id,
            full_name: String(full_name).trim(),
            role: "customer"
          },
          {
            onConflict: "id",
            ignoreDuplicates: true
          }
        );

      if (profileError) {
        console.warn("Profile note:", profileError.message);
      }
    }

    res.status(201).json({
      message:
        "Account created. Verify your email if email confirmation is enabled.",
      user: data.user,
      session: data.session
        ? { access_token: data.session.access_token }
        : null
    });
  } catch (error) {
    console.error("Signup error:", error.message);
    errorResponse(res, 500, "Could not create account.");
  }
});

// CUSTOMER LOGIN
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return errorResponse(res, 400, "Email and password are required.");
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(email).trim(),
      password
    });

    if (error) {
      return errorResponse(res, 401, "Invalid email or password.");
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", data.user.id)
      .maybeSingle();

    res.json({
      token: data.session.access_token,
      user: {
        id: data.user.id,
        email: data.user.email,
        full_name: profile?.full_name || "",
        role: profile?.role || "customer"
      }
    });
  } catch (error) {
    console.error("Login error:", error.message);
    errorResponse(res, 500, "Could not sign in.");
  }
});

// SEPARATE ADMIN LOGIN
app.post("/api/admin/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return errorResponse(res, 400, "Email and password are required.");
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(email).trim(),
      password
    });

    if (error || !data.user || !data.session) {
      return errorResponse(res, 401, "Invalid admin email or password.");
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", data.user.id)
      .maybeSingle();

    if (profileError || profile?.role !== "admin") {
      return errorResponse(
        res,
        403,
        "This account does not have admin access."
      );
    }

    res.json({
      token: data.session.access_token,
      user: {
        id: data.user.id,
        email: data.user.email,
        full_name: profile.full_name || "",
        role: "admin"
      }
    });
  } catch (error) {
    console.error("Admin login error:", error.message);
    errorResponse(res, 500, "Admin login failed.");
  }
});

// PUBLIC PRODUCT CATALOGUE
app.get("/api/products", async (req, res) => {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return errorResponse(res, 500, error.message);
  }

  res.json(data || []);
});

// ADMIN: ADD PRODUCT
app.post("/api/admin/products", requireAdmin, async (req, res) => {
  const { title, price, unit, image_url } = req.body || {};

  if (
    !String(title || "").trim() ||
    !String(unit || "").trim() ||
    !Number.isFinite(Number(price)) ||
    Number(price) <= 0
  ) {
    return errorResponse(
      res,
      400,
      "Enter a product name, valid price and unit."
    );
  }

  const { data, error } = await supabase
    .from("products")
    .insert([
      {
        title: String(title).trim(),
        price: Number(price),
        unit: String(unit).trim(),
        image_url: String(image_url || "").trim() || null
      }
    ])
    .select()
    .single();

  if (error) {
    return errorResponse(res, 400, error.message);
  }

  res.status(201).json(data);
});

// ADMIN: DELETE PRODUCT
app.delete("/api/admin/products/:id", requireAdmin, async (req, res) => {
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", req.params.id);

  if (error) {
    return errorResponse(res, 400, error.message);
  }

  res.json({ message: "Product deleted." });
});

// PLACE ORDER
// The backend calculates prices from the database, not browser-supplied prices.
app.post("/api/orders", async (req, res) => {
  try {
    const { address, phone, items } = req.body || {};

    if (
      !String(address || "").trim() ||
      !String(phone || "").trim() ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return errorResponse(
        res,
        400,
        "Delivery address, phone and cart items are required."
      );
    }

    if (
      items.length > 100 ||
      items.some(
        item =>
          !item.id ||
          !Number.isInteger(Number(item.quantity)) ||
          Number(item.quantity) < 1 ||
          Number(item.quantity) > 99
      )
    ) {
      return errorResponse(res, 400, "Invalid cart items.");
    }

    const productIds = [
      ...new Set(items.map(item => String(item.id)))
    ];

    const { data: products, error: productError } = await supabase
      .from("products")
      .select("id, price")
      .in("id", productIds);

    if (productError) {
      return errorResponse(res, 500, productError.message);
    }

    if (!products || products.length !== productIds.length) {
      return errorResponse(res, 400, "A product is unavailable.");
    }

    const productMap = new Map(
      products.map(product => [String(product.id), product])
    );

    const orderItems = items.map(item => {
      const product = productMap.get(String(item.id));

      return {
        product_id: product.id,
        quantity: Number(item.quantity),
        price_per_item: Number(product.price)
      };
    });

    const total = orderItems.reduce(
      (sum, item) => sum + item.quantity * item.price_per_item,
      0
    );

    const user = await getAuthenticatedUser(req);

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert([
        {
          user_id: user?.id || null,
          total_amount: total,
          delivery_address: String(address).trim(),
          phone: String(phone).trim(),
          status: "pending"
        }
      ])
      .select()
      .single();

    if (orderError) {
      return errorResponse(res, 400, orderError.message);
    }

    const rows = orderItems.map(item => ({
      ...item,
      order_id: order.id
    }));

    const { error: itemsError } = await supabase
      .from("order_items")
      .insert(rows);

    if (itemsError) {
      console.error("Order items error:", itemsError.message);
      return errorResponse(
        res,
        500,
        "Order was created, but its items could not be saved."
      );
    }

    res.status(201).json({
      message: "Order placed successfully.",
      orderId: order.id
    });
  } catch (error) {
    console.error("Order error:", error.message);
    errorResponse(res, 500, "Could not place order.");
  }
});

// ADMIN: VIEW ALL ORDERS
app.get("/api/admin/orders", requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*, products(*))")
    .order("created_at", { ascending: false });

  if (error) {
    return errorResponse(res, 500, error.message);
  }

  res.json(data || []);
});

// ADMIN: UPDATE ORDER STATUS
app.patch("/api/admin/orders/:id", requireAdmin, async (req, res) => {
  const allowedStatuses = [
    "pending",
    "confirmed",
    "processing",
    "out_for_delivery",
    "delivered",
    "cancelled"
  ];

  const { status } = req.body || {};

  if (!allowedStatuses.includes(status)) {
    return errorResponse(res, 400, "Invalid order status.");
  }

  const { data, error } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", req.params.id)
    .select()
    .maybeSingle();

  if (error) {
    return errorResponse(res, 400, error.message);
  }

  if (!data) {
    return errorResponse(res, 404, "Order not found.");
  }

  res.json({
    message: "Order status updated.",
    order: data
  });
});

const PORT = Number(process.env.PORT) || 5001;

/* =========================================
   ADMIN PASSWORD RESET
========================================= */

// Request a password reset email
app.post("/api/admin/forgot-password", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }

    const appUrl = (process.env.APP_URL || "http://localhost:5001")
      .replace(/\/+$/, "");

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${appUrl}/admin-reset-password.html`
    });

    if (error) {
      console.error("Password reset request failed:", error.message);
    }

    // Do not reveal whether an account exists.
    return res.json({
      message: "If this email is registered, a password reset link will be sent."
    });
  } catch (error) {
    console.error("Forgot password error:", error.message);
    return res.status(500).json({ error: "Unable to process the request right now." });
  }
});

// Set a new password using the recovery link's access token
app.post("/api/admin/reset-password", async (req, res) => {
  try {
    const accessToken = String(req.body.access_token || "");
    const password = String(req.body.password || "");

    if (!accessToken) {
      return res.status(400).json({
        error: "Reset link is missing or expired. Request a new one."
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        error: "Password must be at least 8 characters long."
      });
    }

    // Validate the recovery session with Supabase.
    const { data: authData, error: authError } =
      await supabase.auth.getUser(accessToken);

    if (authError || !authData.user) {
      return res.status(401).json({
        error: "Reset link is invalid or expired. Request a new one."
      });
    }

    // Only allow accounts whose profile role is admin.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (profileError || profile?.role !== "admin") {
      return res.status(403).json({
        error: "This account is not authorized to reset an admin password."
      });
    }

    const { error: updateError } = await supabase.auth.admin.updateUserById(
      authData.user.id,
      { password }
    );

    if (updateError) {
      console.error("Password update failed:", updateError.message);
      return res.status(400).json({
        error: "Could not update the password. Please request a new reset link."
      });
    }

    return res.json({ message: "Password updated successfully. You can now sign in." });
  } catch (error) {
    console.error("Reset password error:", error.message);
    return res.status(500).json({ error: "Unable to reset the password right now." });
  }
});

app.listen(PORT, () => {
  console.log(`SabziBazzar running at http://localhost:${PORT}`);
});
