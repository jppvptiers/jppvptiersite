const fs = require("node:fs");
const path = require("node:path");
const { lookupName, lookupUUID } = require("namemc");

const ROOT = path.resolve(__dirname, "..");
const PLAYERS_FILE = path.join(ROOT, "players.json");
const IDENTITIES_FILE = path.join(ROOT, "name-identities.json");
const ALIASES_FILE = path.join(ROOT, "name-aliases.json");
const WAIT_MS = 1200;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n", "utf8");
const keyOf = name => String(name || "").trim().toLowerCase();

async function resolveInitial(name) {
  const results = await lookupName(name);
  if (!Array.isArray(results) || !results.length) return null;
  const exact = results.find(user =>
    (user.currentName && keyOf(user.currentName) === keyOf(name)) ||
    (Array.isArray(user.pastNames) && user.pastNames.some(item => keyOf(item.name) === keyOf(name)))
  );
  if (!exact || !exact.uuid) return null;
  return { uuid: String(exact.uuid), currentName: String(exact.currentName || name), lastChecked: new Date().toISOString() };
}

async function refreshIdentity(identity) {
  const user = await lookupUUID(identity.uuid);
  if (!user || !user.currentName) return null;
  return { ...identity, currentName: String(user.currentName), lastChecked: new Date().toISOString() };
}

async function main() {
  if (!fs.existsSync(PLAYERS_FILE)) throw new Error("players.json が見つかりません。");
  const data = readJson(PLAYERS_FILE);
  if (!Array.isArray(data.players)) throw new Error("players.json の players 配列がありません。");
  const identities = fs.existsSync(IDENTITIES_FILE) ? readJson(IDENTITIES_FILE) : {};
  const aliases = {};
  const names = [...new Set(data.players.map(player => String(player.name || "").trim()).filter(Boolean))];

  for (const name of names) {
    const key = keyOf(name);
    try {
      let identity = identities[key];
      if (identity && identity.uuid) {
        const refreshed = await refreshIdentity(identity);
        if (refreshed) {
          identity = refreshed;
          identities[key] = refreshed;
        }
      } else {
        identity = await resolveInitial(name);
        if (identity) identities[key] = identity;
      }
      if (identity && identity.currentName) {
        aliases[name] = identity.currentName;
        aliases[key] = identity.currentName;
      }
    } catch (error) {
      console.warn("[skip] " + name + ": " + (error.message || error));
      if (identities[key] && identities[key].currentName) {
        aliases[name] = identities[key].currentName;
        aliases[key] = identities[key].currentName;
      }
    }
    await sleep(WAIT_MS);
  }
  writeJson(IDENTITIES_FILE, identities);
  writeJson(ALIASES_FILE, aliases);
  console.log("Processed " + names.length + " player names.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
