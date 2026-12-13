import { URL } from "node:url";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
const target = new URL("../.env.komodo", import.meta.url);
let local = {};
try {
  local = parseEnv(await readFile(new URL("../.env", import.meta.url), "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const values = parseEnv(
  await readFile(new URL("../.env.komodo.example", import.meta.url), "utf8"),
);
const urlFlag = process.argv.find((value) => value.startsWith("--url="));
if (urlFlag) values.APP_URL = urlFlag.slice(6);
const origin = new URL(values.APP_URL);
if (
  origin.protocol !== "https:" ||
  origin.pathname !== "/" ||
  origin.username ||
  origin.password ||
  origin.search ||
  origin.hash
)
  throw new Error("Use --url=https://your-domain.example without a path");
values.APP_URL = origin.origin;
values.POSTGRES_PASSWORD = randomBytes(32).toString("hex");
values.QUEUE_DB_PASSWORD = randomBytes(32).toString("hex");
values.SESSION_SECRET = randomBytes(48).toString("hex");
values.YOUTUBE_API_KEY = local.YOUTUBE_API_KEY || "";
const text =
  "# Private deployment env. Keep these secrets unchanged across redeploys.\n" +
  Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n") +
  "\n";
try {
  await writeFile(target, text, { flag: "wx", mode: 0o600 });
} catch (error) {
  if (error.code === "EEXIST")
    throw new Error(
      ".env.komodo already exists; keep it to preserve database credentials and host sessions",
      { cause: error },
    );
  throw error;
}
console.log(
  "Created private .env.komodo (0600). Fill CLOUDFLARE_TUNNEL_TOKEN and configure the public hostname. Secret values were not printed.",
);
