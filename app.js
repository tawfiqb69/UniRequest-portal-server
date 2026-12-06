import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import meRoutes from "./routes/me.js";
import usersRoutes from "./routes/users.js";
import uploadPhotoRoutes from "./routes/uploadPhoto.js";
import categoriesRoutes from "./routes/categories.js";
import { verifyToken } from "./middleware/verifyToken.js"; 
import { verifyAdmin, verifyReviewer } from "./middleware/verifyRole.js";
import adminCategoriesRoutes from "./routes/adminCategories.js";
import uploadsRoutes from "./routes/uploads.js";
import requestsRoutes from "./routes/requests.js";
import reviewerRoutes from "./routes/reviewer.js";
import adminUsersRoutes from "./routes/adminUsers.js";
import adminStatsRoutes from "./routes/adminStats.js";
import adminRequestsRoutes from "./routes/adminRequests.js";

const app = express();

// Only our own client website may call this server
app.use(cors({ origin: env.clientUrl }));

// Express 5: without this line, req.body is undefined
app.use(express.json());

// Health check: used to test that the server is alive
app.get("/health", (req, res) => {
  res.json({ success: true, message: "Server is running", data: null });
});

app.use("/api/me", meRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/upload-photo", uploadPhotoRoutes);
app.use("/api/categories", categoriesRoutes);
// Everything under /api/admin needs a valid token AND the admin role
app.use("/api/admin", verifyToken, verifyAdmin);
app.use("/api/admin/requests", adminRequestsRoutes);
app.use("/api/admin/stats", adminStatsRoutes);
app.use("/api/admin/users", adminUsersRoutes);
app.use("/api/admin/categories", adminCategoriesRoutes);
app.use("/api/uploads", uploadsRoutes);
app.use("/api/requests", requestsRoutes);
// Reviewer routes: token first, then the reviewer role check.
app.use("/api/reviewer", verifyToken, verifyReviewer, reviewerRoutes);

// Any route that does not exist
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Error handler (it must have 4 parameters, so Express knows it is an error handler)
app.use((err, req, res, next) => {
  // Bad JSON sent by the client is the client's mistake: 400
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Invalid JSON body" });
  }
  console.error(err.message);
  res.status(500).json({ success: false, message: "Something went wrong on the server" });
});

export default app;