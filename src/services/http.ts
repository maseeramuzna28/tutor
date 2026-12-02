import { env } from "../config/env";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function http<T = any>(
  path: string,
  {
    method = "GET",
    body,
    mock,
  }: {
    method?: string;
    body?: any;
    mock?: (b?: any) => any;
  } = {}
): Promise<T> {
  if (env.useMock) {
    if (!mock) throw new Error("No demo data is defined for this request.");
    await wait(280 + Math.random() * 220);
    return structuredClone(await mock(body)) as T;
  }

  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = cleanPath.startsWith("/api")
    ? cleanPath
    : `${env.apiBaseUrl || "/api"}${cleanPath}`;

  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    credentials: "include",
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = res.status === 204 ? null : await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new Event("tuto:auth-changed"));
    }
    const serverMsg =
      (data && typeof data === "object" && (data.error || data.message)) ||
      `Request failed with status ${res.status}.`;
    throw new Error(String(serverMsg));
  }

  if (data && typeof data === "object" && "success" in data && "data" in data && !Array.isArray(data)) {
    return data.data as T;
  }
  return data as T;
}
