import { readFile, readdir } from "node:fs/promises";
let failures = 0;
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) await scan(path);
    else if (/\.(css|tsx?|jsx?)$/.test(entry.name)) {
      const content = await readFile(path, "utf8");
      if (/tracking-|letter-spacing\s*:/.test(content)) {
        console.error(`Forbidden letter spacing: ${path}`);
        failures++;
      }
      if (/@radix-ui\//.test(content)) {
        console.error(`Radix UI is not allowed: ${path}`);
        failures++;
      }
    }
  }
}
await scan("src");
const manifest = JSON.parse(await readFile("package.json", "utf8"));
for (const [name, value] of Object.entries({
  ...manifest.dependencies,
  ...manifest.devDependencies,
})) {
  if (value !== "latest") {
    console.error(`Dependency must use latest: ${name}`);
    failures++;
  }
}
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
for (const name of Object.keys({
  ...manifest.dependencies,
  ...manifest.devDependencies,
})) {
  const version = lock.packages[`node_modules/${name}`]?.version;
  if (!version || version.includes("-")) {
    console.error(`Stable release required: ${name} (${version})`);
    failures++;
  }
}
if (!lock.packages["node_modules/tailwindcss"].version.startsWith("4.")) {
  console.error("Tailwind must be v4");
  failures++;
}
if (
  Object.keys(lock.packages).some((name) =>
    /node_modules\/@radix-ui\//.test(name),
  )
) {
  console.error("Radix dependency found; use Base UI");
  failures++;
}
if (failures) process.exit(1);
console.log(
  "Latest manifests, Tailwind v4, Base UI and typography rules passed",
);
