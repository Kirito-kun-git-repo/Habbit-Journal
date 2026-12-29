import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreError } from "./types";

// A real supabase-js client on a fake network: the tests check the requests
// the store sends and how it reads each answer, with no server.
const net = vi.hoisted(() => ({ client: null as unknown as SupabaseClient }));
vi.mock("@/lib/supabase/client", () => ({ supabaseClient: () => net.client, isSupabaseConfigured: true }));

import { supabaseStore } from "./supabaseStore";

type Call = { method: string; url: URL; body: unknown };
const calls: Call[] = [];
let answer: (call: Call) => Response | Promise<Response>;

const USER = { id: "11111111-2222-4333-8444-555555555555", email: "ana@example.com" };
/** A user whose outbox waits on this device while USER is signed in. */
const OTHER_ID = "99999999-8888-4777-8666-555555555555";
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const userReply = () =>
  json({ ...USER, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
/** An unsigned JWT that expires in an hour. The client only decodes it. */
function accessToken() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${base64url({ alg: "none", typ: "JWT" })}.${base64url({ sub: USER.id, exp, aud: "authenticated", role: "authenticated" })}.sig`;
}

function newClient() {
  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    const call = { method: (init?.method ?? "GET").toUpperCase(), url, body };
    calls.push(call);
    return answer(call);
  };
  return createClient("http://db.test", "anon-key", {
    global: { fetch: fakeFetch as typeof fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const ENTRY = {
  id: "row-1",
  user_id: USER.id,
  habit_id: "habit-gym",
  date: "2026-12-18",
  completed: true,
  completed_subtasks: [],
  note: null,
  photo_paths: [],
  subtask_photos: {},
  amount: null,
  workout: [],
  items: [], parts: [],
  created_at: "2026-12-18T08:00:00+00:00",
  updated_at: "2026-12-18T10:00:05.123456+00:00",
};
const DRAFT = { habit_id: "habit-gym", date: "2026-12-18", completed: true, completed_subtasks: [], note: null, photo_paths: [], subtask_photos: {}, amount: null, workout: [], items: [], parts: [] };

beforeEach(async () => {
  answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json([]));
  net.client = newClient();
  await net.client.auth.setSession({ access_token: accessToken(), refresh_token: "refresh" });
  calls.length = 0;
});

afterEach(() => vi.useRealTimers());

describe("getEntry", () => {
  it("asks for one habit and day and returns the row", async () => {
    answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json([ENTRY]));
    expect(await supabaseStore.getEntry("habit-gym", "2026-12-18")).toMatchObject({ id: "row-1", updated_at: ENTRY.updated_at });
    const read = calls.find((c) => c.url.pathname === "/rest/v1/habit_entries");
    if (!read) throw new Error("getEntry sent no request for the entry");
    const { url } = read;
    expect(url.searchParams.get("user_id")).toBe(`eq.${USER.id}`);
    expect(url.searchParams.get("habit_id")).toBe("eq.habit-gym");
    expect(url.searchParams.get("date")).toBe("eq.2026-12-18");
  });

  it("returns null when the server has no row", async () => {
    answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json([]));
    expect(await supabaseStore.getEntry("habit-gym", "2026-12-18")).toBeNull();
  });
});

describe("deleteEntry", () => {
  it("deletes the signed-in user's row for one habit and day", async () => {
    answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : new Response(null, { status: 204 }));
    await supabaseStore.deleteEntry("habit-gym", "2026-12-18");
    const del = calls.find((c) => c.method === "DELETE" && c.url.pathname === "/rest/v1/habit_entries");
    if (!del) throw new Error("deleteEntry sent no delete");
    expect(del.url.searchParams.get("user_id")).toBe(`eq.${USER.id}`);
    expect(del.url.searchParams.get("habit_id")).toBe("eq.habit-gym");
    expect(del.url.searchParams.get("date")).toBe("eq.2026-12-18");
  });
});

describe("createExercise with the phone's id", () => {
  it("inserts the row under that id", async () => {
    answer = (call) => {
      if (call.url.pathname === "/auth/v1/user") return userReply();
      if (call.method === "POST") return json({ id: "ex-phone", user_id: USER.id, name: "Bench press", created_at: "x", updated_at: "x" }, 201);
      return json([]);
    };
    const exercise = await supabaseStore.createExercise("Bench press", "ex-phone");
    expect(exercise.id).toBe("ex-phone");
    const insert = calls.find((c) => c.method === "POST" && c.url.pathname === "/rest/v1/exercises");
    expect(insert?.body).toMatchObject({ id: "ex-phone", name: "Bench press", user_id: USER.id });
  });

  it("returns the server's twin when another device added the name first", async () => {
    let lists = 0;
    answer = (call) => {
      if (call.url.pathname === "/auth/v1/user") return userReply();
      if (call.method === "POST") return json({ code: "23505", message: "duplicate key value", details: null, hint: null }, 409);
      lists += 1;
      return json(lists === 1 ? [] : [{ id: "ex-server", user_id: USER.id, name: "bench press", created_at: "x", updated_at: "x" }]);
    };
    expect((await supabaseStore.createExercise("Bench press", "ex-phone")).id).toBe("ex-server");
  });
});

describe("uploadPhotoAt", () => {
  const path = `${USER.id}/habit-gym/2026-12-18-abc.jpg`;

  it("uploads to the given path", async () => {
    answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json({ Key: `habit-photos/${path}` }));
    await supabaseStore.uploadPhotoAt(path, new Blob(["x"], { type: "image/jpeg" }), "image/jpeg");
    expect(calls.some((c) => c.method === "POST" && c.url.pathname === `/storage/v1/object/habit-photos/${path}`)).toBe(true);
  });

  it("counts a file already at the path as uploaded: the first try's answer was lost", async () => {
    answer = (call) =>
      call.url.pathname === "/auth/v1/user"
        ? userReply()
        : json({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }, 400);
    await expect(supabaseStore.uploadPhotoAt(path, new Blob(["x"]), "image/jpeg")).resolves.toBeUndefined();
  });

  it("throws any other refusal with its status", async () => {
    answer = (call) =>
      call.url.pathname === "/auth/v1/user"
        ? userReply()
        : json({ statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }, 403);
    await expect(supabaseStore.uploadPhotoAt(path, new Blob(["x"]), "image/jpeg")).rejects.toMatchObject({ status: 403 });
  });
});

describe("errors keep their cause", () => {
  it("passes on the Postgres code and the HTTP status", async () => {
    answer = (call) =>
      call.url.pathname === "/auth/v1/user"
        ? userReply()
        : json({ code: "23503", message: "insert or update on table violates foreign key constraint", details: "", hint: "" }, 409);
    const error = await supabaseStore.upsertEntry(DRAFT).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StoreError);
    expect(error).toMatchObject({ code: "23503", status: 409 });
  });

  it("gives status 0 when the request never reached the server", async () => {
    answer = () => {
      throw new TypeError("Failed to fetch");
    };
    // postgrest-js retries a failed read three times, 1 s, 2 s and 4 s apart.
    vi.useFakeTimers();
    const read = expect(supabaseStore.listHabits()).rejects.toMatchObject({ status: 0 });
    await vi.advanceTimersByTimeAsync(7_000);
    await read;
    await expect(supabaseStore.upsertEntry(DRAFT)).rejects.toMatchObject({ status: 0 });
  });

  it("gives status 401 when nobody is signed in", async () => {
    net.client = newClient();
    await expect(supabaseStore.upsertEntry(DRAFT)).rejects.toMatchObject({ status: 401 });
  });

  // With no session, supabase-js sends the anon key, and RLS answers 200 with no rows:
  // a delete would look done. The store must say "signed out" before it asks.
  it.each([
    ["getEntry", () => supabaseStore.getEntry("habit-gym", "2026-12-18")],
    ["deleteEntry", () => supabaseStore.deleteEntry("habit-gym", "2026-12-18")],
    ["uploadPhotoAt", () => supabaseStore.uploadPhotoAt(`${USER.id}/habit-gym/2026-12-18-abc.jpg`, new Blob(["x"]), "image/jpeg")],
    ["removePhoto", () => supabaseStore.removePhoto(`${USER.id}/habit-gym/2026-12-18-abc.jpg`)],
  ])("gives %s status 401 when nobody is signed in, and asks the server nothing", async (_name, call) => {
    net.client = newClient();
    await expect(call()).rejects.toMatchObject({ status: 401 });
    expect(calls.filter((c) => !c.url.pathname.startsWith("/auth/"))).toEqual([]);
  });
});

describe("a sync call made for another user", () => {
  // Another tab signed in as USER: the waiting changes of OTHER_ID are not USER's to send.
  it.each([
    ["getEntry", () => supabaseStore.getEntry("habit-gym", "2026-12-18", OTHER_ID)],
    ["upsertEntry", () => supabaseStore.upsertEntry(DRAFT, OTHER_ID)],
    ["deleteEntry", () => supabaseStore.deleteEntry("habit-gym", "2026-12-18", OTHER_ID)],
    ["createExercise", () => supabaseStore.createExercise("Bench press", "ex-phone", OTHER_ID)],
    ["createItem", () => supabaseStore.createItem("habit-read", "Dune", "item-phone", OTHER_ID)],
    ["uploadPhotoAt", () => supabaseStore.uploadPhotoAt(`${OTHER_ID}/habit-gym/2026-12-18-abc.jpg`, new Blob(["x"]), "image/jpeg", OTHER_ID)],
    ["removePhoto", () => supabaseStore.removePhoto(`${OTHER_ID}/habit-gym/2026-12-18-abc.jpg`, OTHER_ID)],
  ])("refuses %s as signed out, and asks the server nothing but who is signed in", async (_name, call) => {
    await expect(call()).rejects.toMatchObject({ status: 401 });
    expect(calls.filter((c) => !c.url.pathname.startsWith("/auth/"))).toEqual([]);
  });

  it("sends a call made for the signed-in user", async () => {
    answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json([ENTRY]));
    expect(await supabaseStore.getEntry("habit-gym", "2026-12-18", USER.id)).toMatchObject({ id: "row-1" });
  });
});

describe("setItemImage", () => {
  it("writes only the cover of that one item", async () => {
    answer = () => new Response(null, { status: 204 });
    await supabaseStore.setItemImage("item-1", "u/items/dune.jpg");
    const patch = calls.find((c) => c.method === "PATCH");
    expect(patch?.url.pathname).toBe("/rest/v1/habit_items");
    expect(patch?.url.searchParams.get("id")).toBe("eq.item-1");
    expect(patch?.body).toEqual({ image_path: "u/items/dune.jpg" });
  });
});

describe("createItem with the phone's id", () => {
  const row = { id: "item-phone", habit_id: "habit-read", user_id: USER.id, name: "Dune", finished_on: null, image_path: null, created_at: "x", updated_at: "x" };

  it("inserts the row under that id", async () => {
    answer = (call) => {
      if (call.url.pathname === "/auth/v1/user") return userReply();
      return call.method === "POST" ? json(row, 201) : json([{ ...row, id: "other", habit_id: "habit-sd" }]);
    };
    expect((await supabaseStore.createItem("habit-read", " Dune ", "item-phone")).id).toBe("item-phone");
    const insert = calls.find((c) => c.method === "POST" && c.url.pathname === "/rest/v1/habit_items");
    expect(insert?.body).toEqual({ id: "item-phone", habit_id: "habit-read", name: "Dune", user_id: USER.id });
  });

  it("returns the server's twin when another device added the name first", async () => {
    let lists = 0;
    answer = (call) => {
      if (call.url.pathname === "/auth/v1/user") return userReply();
      if (call.method === "POST") return json({ code: "23505", message: "duplicate key value", details: null, hint: null }, 409);
      lists += 1;
      return json(lists === 1 ? [] : [{ ...row, id: "item-server", name: "dune" }]);
    };
    expect((await supabaseStore.createItem("habit-read", "Dune", "item-phone")).id).toBe("item-server");
  });

  it("finds its own row by id when another device renamed it since the lost answer", async () => {
    const renamed = { ...row, name: "Dune Messiah" };
    answer = (call) => (call.url.pathname === "/auth/v1/user" ? userReply() : json([{ ...row, id: "item-server" }, renamed]));
    expect(await supabaseStore.createItem("habit-read", "Dune", "item-phone")).toEqual(renamed);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("finds its own row by id after the insert hits it", async () => {
    let lists = 0;
    const renamed = { ...row, name: "Dune Messiah" };
    answer = (call) => {
      if (call.url.pathname === "/auth/v1/user") return userReply();
      if (call.method === "POST") return json({ code: "23505", message: "duplicate key value", details: null, hint: null }, 409);
      lists += 1;
      return json(lists === 1 ? [] : [renamed]);
    };
    expect(await supabaseStore.createItem("habit-read", "Dune", "item-phone")).toEqual(renamed);
  });

  it("names the clash when a rename meets another item", async () => {
    answer = () => json({ code: "23505", message: "duplicate key value", details: null, hint: null }, 409);
    await expect(supabaseStore.renameItem("item-1", "Dune")).rejects.toThrow("That name is already in the list.");
  });
});

describe("deleteExercise", () => {
  it("asks for a day that uses it, then deletes the row", async () => {
    answer = (call) => (call.method === "DELETE" ? new Response(null, { status: 204 }) : json([]));
    await supabaseStore.deleteExercise("ex-1");
    const asked = calls.find((c) => c.url.pathname === "/rest/v1/habit_entries");
    expect(asked?.url.searchParams.get("workout")).toBe('cs.[{"exercise_id":"ex-1"}]');
    const deleted = calls.find((c) => c.method === "DELETE");
    expect(deleted?.url.pathname).toBe("/rest/v1/exercises");
    expect(deleted?.url.searchParams.get("id")).toBe("eq.ex-1");
  });

  it("deletes nothing when another device logged it", async () => {
    answer = () => json([{ id: "row-1" }]);
    await expect(supabaseStore.deleteExercise("ex-1")).rejects.toThrow("An entry uses this exercise, so it stays.");
    expect(calls.filter((c) => c.method === "DELETE")).toEqual([]);
  });
});
