# Watch Collection Storefront

A 100% static, zero-backend watch showcase built with plain HTML, CSS, and vanilla JavaScript. Open `index.html` by double-clicking it, preview it on your phone over Wi-Fi, or publish the folder on any static host. Orders are placed via static UPI QR or Cash on Delivery and sent straight to your WhatsApp.

---

## 1. Set Up Your UPI ID, Payee Name & WhatsApp Number

Open `site-config.js`:

```js
window.SITE_CONFIG = {
  BRAND_NAME: "Watch Collection",
  WHATSAPP_NUMBER: "918146065407", // country code + digits only
  EMAIL: "",
  UPI_ID: "vaibhavjain7890@okaxis", // your UPI ID
  PAYEE_NAME: "Vaibhav Jain", // shown inside UPI apps
  UPI_QR_IMAGE: "images/upi-qr.jpg", // set "" to auto-generate dynamic QR
  SHIPPING_FEE: 0, // flat shipping in INR (0 = Free)
  COD_ENABLED: true, // set false to hide Cash on Delivery
  COD_FEE: 0, // extra fee for COD in INR
  ORDER_PREFIX: "ORD"
};
```

Open `watches.js`:
- Replace each watch's `"name"` with your final title (`"source"` preserves the original photo filename).
- Enter real integer INR prices in `"price"` and change `"demoPrice": true` to `"demoPrice": false` on every watch. (While any watch still has `"demoPrice": true`, the QR displays a **DEMO PRICES, DO NOT PAY** overlay and **Open UPI app** stays disabled.)
- Optional: set `"note"` and `"objectPosition"` (e.g. `"50% 45%"`).

---

## 2. Preview Locally & Test the Whole Flow

Double-click `index.html` for quick viewing, or run a lightweight static server to test on your phone over the same Wi-Fi:

```bash
python3 -m http.server 8080 --bind 0.0.0.0
```

or:

```bash
npx serve -l 8080
```

Open `http://<your-computer-IP>:8080` on your phone.

### Testing the Flow
1. Add one or more watches to your bag and open **Checkout**.
2. Fill in the Indian shipping form (`+91` mobile, state, 6-digit PIN).
3. **Online (UPI / QR)**: Select **Pay online (UPI / QR)** and click **Continue to payment** to view the QR code, UPI ID copy pill, and 12-digit UTR input (enter any 12 digits when testing with demo prices).
4. **COD**: Select **Cash on Delivery** and click **Place COD order**.
5. On `order-confirmed.html`, the bag clears automatically, a 5-second countdown runs, and **Open WhatsApp now** opens `https://wa.me/918146065407` with the full order summary prefilled.

---

## 3. Verify Before Dispatch

For every **UPI (QR)** order received on WhatsApp:
1. Ask the customer to attach their payment screenshot in the WhatsApp chat.
2. Open your UPI app or bank statement and verify that the **12-digit UTR**, **exact amount (₹)**, and **credited status** match the message before packing or dispatching the watch.
3. For **COD** orders, confirm the delivery address and amount to collect on WhatsApp before dispatch.

---

## 4. Host Online for Free (Static Hosting)

Because there is no backend, you can deploy the entire `Watch Website` folder to any static host:

- **Netlify Drop**: Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag and drop the `Watch Website` folder.
- **Cloudflare Pages**: In the Cloudflare dashboard, choose **Workers & Pages → Create → Pages → Upload assets** and upload the `Watch Website` folder.
- **GitHub Pages**: Push the folder to a GitHub repository and enable **Settings → Pages → Deploy from a branch** (`main` / root).

---

## 5. Mobile Admin CRM (`admin.html` — Manage Stock from Your Phone)

You can mark watches **In Stock / Out of Stock**, edit prices/names, or upload brand-new watches directly from your phone without touching a PC:

1. Push this folder to a **GitHub repository** and host it via **GitHub Pages**, **Cloudflare Pages**, or **Netlify** (auto-deploys on every commit).
2. In GitHub, go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**:
   - **Repository access**: Select **Only select repositories** → pick your watch store repo.
   - **Permissions → Repository permissions → Contents**: **Read and write**.
3. Open `https://<your-live-site>/admin.html` on your phone (note: `admin.html` is intentionally not linked in the site's public menu).
4. Enter `your-username/your-repo`, branch (`main`), and your token once — it stays saved in your phone's browser only.
5. Tap **In Stock / Out of Stock** for instant updates, **Edit** to change prices/names, or **+ Add watch** to upload a photo directly from your phone camera/gallery. Live customers see updates in ~30 seconds.
