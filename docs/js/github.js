// The GitHub edge: list, read and write files in the user's private data repo, with plain fetch.
// GitHub is a dumb file store: files are only ever added.
export function isSyncProblem(x) {
    if (typeof x !== "object" || x === null || !("kind" in x))
        return false;
    return x.kind === "auth" || x.kind === "other";
}
const KEY = "rzero.sync";
// A pairing code "owner/name token" to a config, or undefined if it does not fit.
export function parseCode(code) {
    const [repo, token, ...extra] = code.trim().split(/\s+/);
    if (repo === undefined || token === undefined || extra.length > 0)
        return undefined;
    if (token === "" || repo.split("/").length !== 2)
        return undefined;
    const [owner, name] = repo.split("/");
    if (owner === "" || name === "")
        return undefined;
    return { repo, token };
}
export function loadConfig() {
    const saved = localStorage.getItem(KEY);
    if (saved === null)
        return undefined;
    try {
        const raw = JSON.parse(saved);
        if (typeof raw !== "object" || raw === null)
            return undefined;
        const { repo, token } = raw;
        return typeof repo === "string" && typeof token === "string" ? { repo, token } : undefined;
    }
    catch {
        return undefined;
    }
}
export function saveConfig(config) {
    localStorage.setItem(KEY, JSON.stringify(config));
}
// ---------- requests ----------
function headers(config, accept) {
    return {
        Authorization: `Bearer ${config.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        Accept: accept,
    };
}
// Stop with a typed problem on a bad answer. Statuses in `fine` are not bad.
function check(response, fine) {
    if (response.ok || fine.includes(response.status))
        return;
    const problem = { kind: response.status === 401 || response.status === 403 || response.status === 404 ? "auth" : "other" };
    throw problem;
}
// "a/b c.jsonl" -> "a/b%20c.jsonl": each part encoded, the slashes kept.
function urlPath(path) {
    return path.split("/").map(encodeURIComponent).join("/");
}
function toBase64(text) {
    const bytes = new TextEncoder().encode(text);
    return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
}
// All file paths in the repo. An empty repo (409) gives []. A 404 is a wrong repo name or no access: "auth".
export async function list(config) {
    const response = await fetch(`https://api.github.com/repos/${config.repo}/git/trees/HEAD?recursive=1`, {
        headers: headers(config, "application/vnd.github+json"),
        cache: "no-store",
    });
    if (response.status === 409)
        return [];
    check(response, []);
    const body = (await response.json());
    const paths = [];
    for (const entry of body.tree ?? []) {
        if (entry.type === "blob" && typeof entry.path === "string")
            paths.push(entry.path);
    }
    return paths;
}
export async function get(config, path) {
    const response = await fetch(`https://api.github.com/repos/${config.repo}/contents/${urlPath(path)}`, {
        headers: headers(config, "application/vnd.github.raw+json"),
        cache: "no-store",
    });
    check(response, []);
    return response.text();
}
// Write a new file. If it already exists (422), that is also done.
export async function put(config, path, text) {
    const response = await fetch(`https://api.github.com/repos/${config.repo}/contents/${urlPath(path)}`, {
        method: "PUT",
        headers: headers(config, "application/vnd.github+json"),
        body: JSON.stringify({ message: path, content: toBase64(text) }),
    });
    check(response, [422]);
}
