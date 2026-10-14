import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const updateUserById = vi.fn();
const deleteUser = vi.fn();
const from = vi.fn();
const withRateLimit = vi.fn();

vi.mock("@/lib/ratelimit", () => ({
  withRateLimit: (...args: unknown[]) => withRateLimit(...args),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser,
      admin: { updateUserById, deleteUser },
    },
    from,
  }),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: null } })) },
  }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
  }),
}));

function mockQuery(result: { data?: unknown; error?: unknown } = { data: null, error: null }) {
  const query: Record<string, unknown> = {};
  const api = {
    select: vi.fn(() => api),
    update: vi.fn(() => api),
    delete: vi.fn(() => api),
    eq: vi.fn(() => api),
    not: vi.fn(() => api),
    is: vi.fn(() => api),
    limit: vi.fn(() => api),
    maybeSingle: vi.fn(async () => result),
  };
  Object.assign(query, api);
  return api;
}

describe("POST /api/account/delete", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";

    withRateLimit.mockResolvedValue({
      success: true,
      response: null,
      result: { remaining: 4, limit: 5, reset: Date.now() + 60_000 },
    });

    from.mockImplementation(() => mockQuery({ data: null, error: null }));
    updateUserById.mockResolvedValue({ data: {}, error: null });
    deleteUser.mockResolvedValue({ data: {}, error: null });
  });

  it("rejects unauthenticated requests", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      }) as any,
    );
    expect(res.status).toBe(401);
  });

  it("requires explicit DELETE confirmation", async () => {
    getUser.mockResolvedValue({
      data: { user: { id: "user-1", user_metadata: {} } },
      error: null,
    });
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: {
          Authorization: "Bearer tok",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      }) as any,
    );
    expect(res.status).toBe(400);
  });

  it("anonymizes and deletes when confirmed", async () => {
    getUser.mockResolvedValue({
      data: { user: { id: "user-1", user_metadata: {} } },
      error: null,
    });
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: {
          Authorization: "Bearer tok",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ confirm: "DELETE" }),
      }) as any,
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(updateUserById).toHaveBeenCalled();
    expect(deleteUser).toHaveBeenCalledWith("user-1");
    expect(from).toHaveBeenCalled();
  });

  it("blocks deletion while a shift is in progress", async () => {
    getUser.mockResolvedValue({
      data: { user: { id: "user-1", user_metadata: {} } },
      error: null,
    });

    from.mockImplementation((table: string) => {
      if (table === "personnel") {
        return mockQuery({ data: { id: "p1" }, error: null });
      }
      if (table === "shifts") {
        return mockQuery({ data: { id: "s1" }, error: null });
      }
      return mockQuery({ data: null, error: null });
    });

    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: {
          Authorization: "Bearer tok",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ confirm: "DELETE" }),
      }) as any,
    );
    expect(res.status).toBe(409);
    expect(deleteUser).not.toHaveBeenCalled();
  });
});
