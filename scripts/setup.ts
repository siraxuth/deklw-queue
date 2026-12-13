import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
const template = await readFile(
  new URL("../.env.example", import.meta.url),
  "utf8",
);
const content = template.replace(
  "replace-with-at-least-32-random-characters",
  randomBytes(48).toString("base64url"),
);
try {
  await writeFile(new URL("../.env", import.meta.url), content, {
    flag: "wx",
    mode: 0o600,
  });
  console.log(
    "Created private .env. Set DATABASE_URL and APP_URL before starting. No school code or YouTube API key required. For localhost HTTP only, set COOKIE_SECURE=false.",
  );
} catch (error) {
  if ((error as NodeJS.ErrnoException).code === "EEXIST")
    console.error(".env already exists; left unchanged.");
  else throw error;
}
