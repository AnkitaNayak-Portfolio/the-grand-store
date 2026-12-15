const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
require("dotenv").config();
const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const xssClean = require("xss-clean");
const cookieParser = require("cookie-parser");
const authRoutes = require("./routes/authRoutes");
const productRoutes = require("./routes/productRoutes");
const testimonialRoutes = require("./routes/testimonialRoutes");
const attributeRoutes = require("./routes/attributeRoutes");
const glossaryRoutes = require("./routes/glossaryRoutes");
const app = express();
app.set('trust proxy', 1);

app.use((req, res, next) => {
  console.log(`[API] ${req.method} ${req.originalUrl}`);
  next();
});

// Middleware
// Parse allowed origins from .env or fallback to localhost
let allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
  : [
      "http://localhost:5173",
      "http://localhost:5174",
      "http://localhost:5175",
      "http://localhost:5176",
      "http://localhost:5177",
      "http://localhost:5178",
      "http://localhost:56842",
    ];

const productionDomains = [
  "https://grandstoreglobal.com",
  "https://www.grandstoreglobal.com",
  "http://grandstoreglobal.com",
  "http://www.grandstoreglobal.com",
  "https://grandstore.co.za",
  "https://www.grandstore.co.za",
  "http://grandstore.co.za",
  "http://www.grandstore.co.za",
  "https://cigarconnoisseurclub.com",
  "https://www.cigarconnoisseurclub.com",
  "http://cigarconnoisseurclub.com",
  "http://www.cigarconnoisseurclub.com",
  "https://millionairescollection.com",
  "https://www.millionairescollection.com",
  "http://millionairescollection.com",
  "http://www.millionairescollection.com",
];

productionDomains.forEach((domain) => {
  if (!allowedOrigins.includes(domain)) {
    allowedOrigins.push(domain);
  }
});

app.use(
  cors({
    origin: function (origin, callback) {
      // allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);

      const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

      if (
        isLocal ||
        allowedOrigins.indexOf(origin) !== -1 ||
        allowedOrigins.includes("*") ||
        process.env.NODE_ENV !== "production"
      ) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept"],
  }),
);
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" })); // Added for PayFast ITN form data

app.use(cookieParser());
// NOTE: xss-clean is currently disabled because it crashes on Express 5.x 
// due to trying to mutate the read-only req.query getter (same issue as mongo-sanitize).
// app.use(xssClean());

// Secure HTTP headers (allow cross-origin resources like Cloudinary images)
app.use(helmet({
  crossOriginResourcePolicy: false,
}));

// Sanitize MongoDB data (Express 5.x compatible NoSQL injection protection)
const mongoSanitizeExpress5 = require("./middleware/mongoSanitizeExpress5");
app.use(mongoSanitizeExpress5);

// Global Rate Limiter
const rateLimitValidateConfig = { trustProxy: false, xForwardedForHeader: false };

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: 'Too many requests from this IP, please try again after 15 minutes',
  validate: rateLimitValidateConfig,
});
app.use(globalLimiter);

// Specific limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many authentication attempts, please try again later',
  validate: rateLimitValidateConfig,
});

const paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many payment requests, please try again later',
  skip: (req) => req.path === '/itn' || req.path === '/notify' || req.originalUrl?.includes('/api/payfast/itn') || req.originalUrl?.includes('/api/payfast/notify'),
  validate: rateLimitValidateConfig,
});

app.use("/uploads", express.static("uploads"));

// Database Connection
const startAuctionCronJobs = require("./jobs/auctionJobs");
const startVendorTrustJobs = require("./jobs/vendorTrustJob");
const startReminderJobs = require("./jobs/reminderJobs");
const startEventJobs = require("./jobs/eventJobs");
const startVendorJobs = require("./jobs/vendorJobs");

// Database Connection
mongoose
  .connect(process.env.MONGO_URI, {
    maxPoolSize: 50,
    minPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  })
  .then(async () => {
    console.log("MongoDB connected successfully");
    const seedAdminStaff = require("./services/seedAdminStaff");
    await seedAdminStaff();
    const seedAdminStore = require("./services/seedAdminStore");
    await seedAdminStore();
    // Start jobs ONLY after successful DB connection to avoid Mongoose buffering timeouts
    startAuctionCronJobs();
    startVendorTrustJobs();
    startReminderJobs();
    startEventJobs();
    startVendorJobs();
    const startCrmEscalationJobs = require("./jobs/crmEscalationJob");
    startCrmEscalationJobs();
  })
  .catch((err) => console.error("MongoDB connection error:", err));

// Routes
const vendorRoutes = require("./routes/vendorRoutes");
const auctionRoutes = require("./routes/auctionRoutes");
const eventRoutes = require("./routes/eventRoutes");
const orderRoutes = require("./routes/orderRoutes");
const checkoutRoutes = require("./routes/checkoutRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const adminRoutes = require("./routes/adminRoutes");
const shopRoutes = require("./routes/shopRoutes");
const socialProofRoutes = require("./routes/socialProofRoutes");
const estateRoutes = require("./routes/estateRoutes");
const hostApplicationRoutes = require("./routes/hostApplicationRoutes");
const postnetRoutes = require("./routes/postnetRoutes");
const tcgRoutes = require("./routes/tcgRoutes");
const aramexRoutes = require("./routes/aramexRoutes");
const payfastRoutes = require("./routes/payfastRoutes");
const paypalRoutes = require("./routes/paypalRoutes");
const configRoutes = require("./routes/configRoutes");
const newsletterRoutes = require("./routes/newsletterRoutes");
const chatbotRoutes = require("./routes/chatbotRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const couponRoutes = require("./routes/couponRoutes");
const superCoinRoutes = require("./routes/superCoinRoutes");

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/vendor", vendorRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/super-coins", superCoinRoutes);
app.use("/api/auction", auctionRoutes);
app.use("/api/auctions", auctionRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/checkout", paymentLimiter, checkoutRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/shop", shopRoutes);
app.use("/api/social-proof", socialProofRoutes);
app.use("/api/estates", estateRoutes);
app.use("/api/host-applications", hostApplicationRoutes);
app.use("/api/postnet", postnetRoutes);
app.use("/api/tcg", tcgRoutes);
app.use("/api/aramex", aramexRoutes);
app.use("/api/payfast", paymentLimiter, payfastRoutes);
app.use("/api/paypal", paymentLimiter, paypalRoutes);
app.use("/api/testimonials", testimonialRoutes);
app.use("/api/attributes", attributeRoutes);
app.use("/api/glossary", glossaryRoutes);
app.use("/api/config", configRoutes);
app.use("/api/trade-enquiries", require("./routes/tradeEnquiryRoutes"));
app.use("/api/cigar-enquiries", require("./routes/cigarEnquiryRoutes"));
app.use("/api/wine-enquiries", require("./routes/wineEnquiryRoutes"));
app.use("/api/newsletter", newsletterRoutes);
app.use("/api/advertisements", require("./routes/advertisementRoutes"));
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/notifications', require("./routes/notificationRoutes"));
app.use('/api/academy', require("./routes/vendorAcademyRoutes"));
app.use('/api/partners', require("./routes/partnerDestinationRoutes"));
app.use('/api/blogs', require("./routes/blogPostRoutes"));
app.use('/api/luxury-showcase', require("./routes/luxuryShowcaseRoutes"));
app.use('/api/home-spotlight', require("./routes/homeSpotlightRoutes"));
app.use('/api/tickets', require("./routes/ticketRoutes"));
app.use('/api/crm', require("./routes/crmRoutes"));
app.use('/api/visitors', require("./routes/visitorRoutes"));
app.use('/api/stats/traffic', require("./routes/visitorRoutes"));

// Sitemap endpoints (Dynamic XML for Google and crawlers)
const sitemapRoutes = require("./routes/sitemapRoutes");
app.use("/", sitemapRoutes); // Serves /sitemap.xml at root
app.use("/api/sitemap.xml", sitemapRoutes);

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "OK", message: "API is running" });
});

// Global error handling middleware (handles JSON parse errors, uncaught route errors)
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ message: 'Malformed JSON payload provided' });
  }
  console.error('Unhandled server error:', err);
  res.status(err.status || 500).json({
    message: err.message || 'Internal Server Error'
  });
});

const PORT = process.env.PORT || 5015;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server is running on port ${PORT}`);

  // Initialize Daily Competitor Price Intelligence Cron (Norman Goodfellows at 06:00 SAST)
  try {
    const { initCompetitorPriceCron } = require('./cron/competitorPriceCron');
    initCompetitorPriceCron();
  } catch (cronErr) {
    console.warn('Competitor price cron initialization deferred:', cronErr.message);
  }

  // Auto-reverse port 5015, 5000 and 8081 for connected Android devices (local dev only)
  if (process.env.NODE_ENV !== 'production') {
    try {
      const { exec } = require('child_process');
      const autoReverse = () => {
        exec('adb reverse tcp:5015 tcp:5015', () => {});
        exec('adb reverse tcp:5000 tcp:5000', () => {});
        exec('adb reverse tcp:8081 tcp:8081', () => {});
      };
      autoReverse();
      setInterval(autoReverse, 10000);
    } catch (e) {
      // ignore if adb unavailable
    }
  }
});
// Nodemon refresh trigger - Sake images updated



