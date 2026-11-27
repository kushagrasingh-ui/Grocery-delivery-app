# KushBazzar fresh rebuild

1. Preserve your existing `backend/.env`; never put service-role keys in frontend files.
2. Copy the new `backend/server.js` and five frontend files into the matching folders.
3. Existing Supabase schema expected:
   - `profiles(id, role, full_name)` with `id = auth.users.id`
   - `products(id, title, price, unit, image_url, created_at)`
   - `orders(id, user_id, total_amount, delivery_address, phone, status, created_at)`
   - `order_items(order_id, product_id, quantity, price_per_item)`
   Foreign-key relationships should connect order_items to orders and products.
4. From Terminal:
   `cd ~/Documents/GDA/backend`
   `npm install express dotenv @supabase/supabase-js`
   `PORT=5001 npm start`
5. Open `http://localhost:5001/` for the customer store.
   Open `http://localhost:5001/admin-login.html` for admin login.

The admin account must already exist in Supabase Auth and its `public.profiles.role` must be `admin`. No tables are dropped or recreated. Check schema names before using if your existing database differs.
