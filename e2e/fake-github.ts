// A stand-in for api.github.com. The devices of one test share one Store.
import type { BrowserContext } from "@playwright/test";

export type Store = {
  readonly files: Map<string, string>; // path -> text
  readonly requests: { readonly method: string; readonly path: string; readonly status: number }[];
};

export const REPO = "owner/name";
export const TOKEN = "test-token";

export function newStore(): Store {
  return { files: new Map(), requests: [] };
}

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, PUT" };

export async function installFakeGithub(context: BrowserContext, store: Store): Promise<void> {
  await context.route("https://api.github.com/**", async (route) => {
    const request = route.request();
    const method = request.method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors }); // CORS preflight: not a real call
    // setOffline does not stop requests that a route answers: the stand-in must act offline itself.
    if (!(await request.frame().page()!.evaluate(() => navigator.onLine))) return route.abort("internetdisconnected");
    const url = new URL(request.url());
    const send = (status: number, body: unknown) => {
      store.requests.push({ method, path: url.pathname + url.search, status });
      const text = typeof body === "string" ? body : JSON.stringify(body);
      return route.fulfill({ status, headers: cors, contentType: "text/plain", body: text });
    };
    if (request.headers()["authorization"] !== `Bearer ${TOKEN}`) return send(401, { message: "Bad credentials" });
    const prefix = `/repos/${REPO}/`;
    if (!url.pathname.startsWith(prefix)) return send(404, { message: "Not Found" });
    const rest = url.pathname.slice(prefix.length);
    if (method === "GET" && rest === "git/trees/HEAD" && url.searchParams.get("recursive") === "1") {
      if (store.files.size === 0) return send(409, { message: "Git Repository is empty." });
      return send(200, { tree: [...store.files.keys()].map((path) => ({ path, type: "blob" })) });
    }
    if (rest.startsWith("contents/")) {
      const path = decodeURIComponent(rest.slice("contents/".length));
      if (method === "GET") {
        const text = store.files.get(path);
        return text === undefined ? send(404, { message: "Not Found" }) : send(200, text);
      }
      if (method === "PUT") {
        if (store.files.has(path)) return send(422, { message: "sha wasn't supplied" });
        const body = JSON.parse(request.postData() ?? "{}") as { content: string };
        store.files.set(path, Buffer.from(body.content, "base64").toString("utf-8"));
        return send(201, { content: { path } });
      }
    }
    return send(404, { message: "Not Found" });
  });
}
