import http from "node:http";
import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { initSocketServer } from "./services/socketService.js";

async function start() {
  await connectDB(env.mongoUri);
  console.log(`Connected to MongoDB: ${env.mongoUri}`);

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer, env.clientOrigin);

  httpServer.listen(env.port, () => {
    console.log(`Inventory server listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    console.log("Shutting down gracefully...");
    httpServer.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
