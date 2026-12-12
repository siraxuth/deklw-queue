import { randomBytes, createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
const schoolCode = randomBytes(8).toString("hex").toUpperCase();
const template = await readFile(
  new URL("../.env.example", import.meta.url),
  "utf8",
);
const content = template
  .replace(
    "replace-with-at-least-32-random-characters",
    randomBytes(48).toString("base64url"),
  )
  .replace(
    "replace-with-sha256-school-code",
    createHash("sha256").update(schoolCode).digest("hex"),
  );
try {
  await writeFile(new URL("../.env", import.meta.url), content, {
    flag: "wx",
    mode: 0o600,
  });
  console.log(
    `Created private .env. School code (save privately): ${schoolCode}\nSet DATABASE_URL, APP_URL and YOUTUBE_API_KEY before starting. For localhost HTTP only, set COOKIE_SECURE=false.`,
  );
} catch (error) {
  if ((error as NodeJS.ErrnoException).code === "EEXIST")
    console.error(".env already exists; left unchanged.");
  else throw error;
}
