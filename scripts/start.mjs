import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
process.env.HOSTNAME = process.env.QUEUE_BIND_HOST || "127.0.0.1";
process.env.NODE_ENV = "production";
await import("../.next/standalone/server.js");
