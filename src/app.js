const express = require("express");
const path = require("path");
const cors = require("cors");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");

const { initializeModels, setupAssociations } = require("./models");
const { User } = require("./models");
const { errorHandler } = require("./middleware/errorHandler");

const adminUserRoutes = require("./routes/adminUserRoutes");
const menuRoutes = require("./routes/menuRoutes");
const orderRoutes = require("./routes/orderRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const addressRoutes = require("./routes/addressRoutes");
const shopRoutes = require("./routes/shopRoutes");
const publicRoutes = require("./routes/publicRoutes");
const rotejoRoutes = require("./routes/rotejoRoutes");

const app = express();

// Middleware
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use(cors());

// Static file serving
const profilesUploadPath = path.join(__dirname, "..", "uploads", "profiles");
const documentsUploadPath = path.join(__dirname, "..", "uploads", "documents");
const authorsUploadPath = path.join(__dirname, "..", "uploads", "authors");
const interestGalleryUploadPath = path.join(__dirname, "..", "uploads", "interest-gallery");
const miscUploadPath = path.join(__dirname, "..", "uploads", "misc");
const postsUploadPath = path.join(__dirname, "..", "uploads", "posts");
const servicesUploadPath = path.join(__dirname, "..", "uploads", "services");
const menuUploadPath = path.join(__dirname, "..", "uploads", "menu");
const projectsUploadPath = path.join(__dirname, "..", "uploads", "projects");
const marketplaceProfilesUploadPath = path.join(__dirname, "..", "uploads", "marketplace-profiles");
const trainingEventsUploadPath = path.join(__dirname, "..", "uploads", "training-events");
const grantsUploadPath = path.join(__dirname, "..", "uploads", "grants");
const partnersUploadPath = path.join(__dirname, "..", "uploads", "partners");
const marketplaceListingsUploadPath = path.join(__dirname, "..", "uploads", "marketplace-listings");

console.log("📁 Upload Paths:");
console.log(
  "  - Profiles:",
  profilesUploadPath,
  "- Exists:",
  fs.existsSync(profilesUploadPath)
);
console.log(
  "  - Documents:",
  documentsUploadPath,
  "- Exists:",
  fs.existsSync(documentsUploadPath)
);
console.log(
  "  - Authors:",
  authorsUploadPath,
  "- Exists:",
  fs.existsSync(authorsUploadPath)
);
console.log(
  "  - Interest Gallery:",
  interestGalleryUploadPath,
  "- Exists:",
  fs.existsSync(interestGalleryUploadPath)
);
console.log(
  "  - Misc:",
  miscUploadPath,
  "- Exists:",
  fs.existsSync(miscUploadPath)
);
console.log(
  "  - Posts:",
  postsUploadPath,
  "- Exists:",
  fs.existsSync(postsUploadPath)
);
console.log(
  "  - Services:",
  servicesUploadPath,
  "- Exists:",
  fs.existsSync(servicesUploadPath)
);

// Serve static files
app.use("/uploads/profiles", express.static(profilesUploadPath));
app.use("/uploads/documents", express.static(documentsUploadPath));
app.use("/uploads/authors", express.static(authorsUploadPath));
app.use("/uploads/interest-gallery", express.static(interestGalleryUploadPath));
app.use("/uploads/misc", express.static(miscUploadPath));
app.use("/uploads/posts", express.static(postsUploadPath));
app.use("/uploads/services", express.static(servicesUploadPath));
app.use("/uploads/menu", express.static(menuUploadPath));
app.use("/uploads/projects", express.static(projectsUploadPath));
app.use("/uploads/marketplace-profiles", express.static(marketplaceProfilesUploadPath));
app.use("/uploads/training-events", express.static(trainingEventsUploadPath));
app.use("/uploads/grants", express.static(grantsUploadPath));
app.use("/uploads/partners", express.static(partnersUploadPath));
app.use("/uploads/marketplace-listings", express.static(marketplaceListingsUploadPath));
app.use("/uploads/shops", express.static(path.join(__dirname, "..", "uploads", "shops")));
app.use("/uploads/products", express.static(path.join(__dirname, "..", "uploads", "products")));

// API routes
console.log("🔗 Registering API routes...");

app.use("/api/users", adminUserRoutes);
console.log("✅ /api/users route registered");
app.use("/api/menu", menuRoutes);
console.log("✅ /api/menu route registered");
app.use("/api/orders", orderRoutes);
console.log("✅ /api/orders route registered");
app.use("/api/notifications", notificationRoutes);
console.log("✅ /api/notifications route registered");
app.use("/api/addresses", addressRoutes);
console.log("✅ /api/addresses route registered");
app.use("/api/shops", shopRoutes);
console.log("✅ /api/shops route registered");
app.use("/api/public", publicRoutes);
console.log("✅ /api/public route registered");
app.use("/api/rotejo", rotejoRoutes);
console.log("✅ /api/rotejo route registered");
app.use("/api/analytics", require("./routes/analyticsRoutes"));
console.log("✅ /api/analytics route registered");

// Forgot password: email a temporary password so the customer can sign in again.
app.post("/api/auth/forgot", async (req, res) => {
  try {
    const email = String(req.body.email || req.body.Email || "")
      .trim()
      .toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }

    const user = await User.findOne({ where: { email } });
    // Same reply whether the account exists or not, so emails can't be probed.
    if (!user || !user.is_active) {
      return res.status(200).json({
        success: true,
        message: "If an account exists for that email, a new password is on its way.",
      });
    }

    const newPassword = `Kabi${Math.floor(100000 + Math.random() * 900000)}`;
    const previousHash = user.password;
    await user.update({ password: await bcrypt.hash(newPassword, 10) });

    const smtpUser = process.env.SMTP_USER || "ongogokennedy89@gmail.com";
    const smtpPass = process.env.SMTP_PASS || "mnfj zxio cgxw zefv";
    const mailFrom = process.env.SMTP_FROM || smtpUser;

    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.sendMail({
        from: `"Kabi" <${mailFrom}>`,
        to: email,
        subject: "Your new Kabi password",
        html: `
          <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; color: #1c1916;">
            <h2 style="font-size: 28px; margin: 0 0 12px;">Karibu back to Kabi</h2>
            <p style="font-family: Arial, sans-serif; color: #3f3a34; line-height: 1.5;">
              Hello ${user.full_name || "there"}, we reset the password for your Kabi account.
            </p>
            <div style="background: #f6f1e8; border-radius: 16px; padding: 18px 20px; margin: 20px 0;">
              <p style="font-family: Arial, sans-serif; margin: 0 0 8px; color: #8a8175; font-size: 13px;">Sign in with</p>
              <p style="font-family: Arial, sans-serif; margin: 0 0 6px;"><strong>Email:</strong> ${email}</p>
              <p style="font-family: Arial, sans-serif; margin: 0;">
                <strong>New password:</strong>
                <code style="background: #fff; padding: 4px 8px; border-radius: 8px;">${newPassword}</code>
              </p>
            </div>
            <p style="font-family: Arial, sans-serif; color: #3f3a34; line-height: 1.5;">
              Sign in, then change this password in Settings as soon as you can.
            </p>
            <p style="font-family: Arial, sans-serif; color: #8a8175; font-size: 12px; margin-top: 28px;">
              If you did not ask for this, change your password after signing in and tell us.
            </p>
          </div>
        `,
      });
    } catch (emailError) {
      console.error("Forgot password email failed:", emailError.message);
      await user.update({ password: previousHash });
      return res.status(502).json({
        success: false,
        message: "We couldn't send the email right now. Please try again in a moment.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "If an account exists for that email, a new password is on its way.",
    });
  } catch (error) {
    console.error("Error in forgot password:", error);
    return res.status(500).json({
      success: false,
      message: "We couldn't reset that password right now. Please try again.",
    });
  }
});
console.log("✅ /api/auth/forgot route registered");

console.log("✅ All API routes registered");

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "API is running",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

// 404 handler for API routes (must be after all other routes)
app.use((req, res, next) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({
      success: false,
      message: "API endpoint not found",
      path: req.originalUrl,
    });
  }
  next();
});

// Error handling middleware (must be last)
app.use(errorHandler);

// Create upload directories if they don't exist
const createUploadDirectories = () => {
  const uploadDirs = [
    path.join(__dirname, "..", "uploads"),
    path.join(__dirname, "..", "uploads", "profiles"),
    path.join(__dirname, "..", "uploads", "documents"),
    path.join(__dirname, "..", "uploads", "interest-gallery"),
    path.join(__dirname, "..", "uploads", "misc"),
    path.join(__dirname, "..", "uploads", "menu"),
    path.join(__dirname, "..", "uploads", "marketplace-profiles"),
    path.join(__dirname, "..", "uploads", "training-events"),
    path.join(__dirname, "..", "uploads", "grants"),
    path.join(__dirname, "..", "uploads", "partners"),
    path.join(__dirname, "..", "uploads", "marketplace-listings"),
    path.join(__dirname, "..", "uploads", "shops"),
    path.join(__dirname, "..", "uploads", "products"),
  ];

  uploadDirs.forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      console.log(`📁 Created upload directory: ${dir}`);
    }
  });
};

// Initialize models and associations
const initializeApp = async () => {
  try {
    console.log("🚀 Initializing application...");

    // Create upload directories
    createUploadDirectories();
    console.log("✅ Upload directories ready");

    // Initialize database models
    await initializeModels();
    console.log("✅ Database models initialized");

    // Setup model associations
    setupAssociations();
    console.log("✅ Model associations configured");

    console.log("✅ Application initialized successfully");
    return true;
  } catch (error) {
    console.error("❌ Error initializing application:", error);
    console.error("❌ Full error details:", {
      name: error.name,
      message: error.message,
      stack: error.stack,
      parent: error.parent?.message,
      original: error.original?.message,
    });
    throw error;
  }
};

// Export the initialization promise
const appInitialized = initializeApp();

module.exports = { app, appInitialized };
