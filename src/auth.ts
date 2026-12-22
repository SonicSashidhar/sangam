import cookie from "@fastify/cookie";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { User } from "./chat.ts";
import { isLanguage } from "./language.ts";

type Identity = User & { expires: number };
declare module "fastify" {
  interface FastifyRequest {
    account: Identity | null;
  }
}
// Derive a database lookup key without storing the raw cookie.
const hash = (s = "") => createHash("sha256").update(s).digest("hex");
// Generate a fresh random secret for a challenge or session.
const token = () => randomBytes(32).toString("hex");
const options = { httpOnly: true, sameSite: "strict", path: "/" } as const;
const lifetime = 30 * 86400;
// Read a trimmed string from an untrusted request body.
const field = (body: unknown, key: string) => {
  const value = (body as Record<string, unknown> | null)?.[key];
  return typeof value === "string" ? value.trim() : "";
};
// Reject empty, oversized or control-character display names.
function nameOf(body: unknown) {
  const name = field(body, "name");
  return name.length <= 40 && !/[\x00-\x1f\x7f]/.test(name) ? name : "";
}
// Register sign-in, profile and session checks for the chat API.
export function registerAuth(
  app: FastifyInstance,
  db: DatabaseSync,
  endSession: (id: string) => void,
  rename: (user: User) => void,
) {
  app.register(cookie);
  app.decorateRequest("account", null);
  const lookup = db.prepare(
    "SELECT users.*,sessions.expires FROM sessions JOIN users ON users.id=sessions.user_id WHERE hash=? AND expires>?",
  );
  const byPhone = db.prepare("SELECT * FROM users WHERE phone=?");
  const challenge = db.prepare(
    "SELECT * FROM challenges WHERE hash=? AND expires>?",
  );
  // Revoke the current session and close its event streams.
  const forget = (req: FastifyRequest) => {
    const id = hash(req.cookies.sangam);
    db.prepare("DELETE FROM sessions WHERE hash=?").run(id);
    endSession(id);
  };
  // Consume the challenge and issue a new 30-day session cookie.
  function login(req: FastifyRequest, reply: FastifyReply, user: User) {
    forget(req);
    db.prepare("DELETE FROM challenges WHERE hash=?").run(
      hash(req.cookies.challenge),
    );
    const secret = token();
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      hash(secret),
      user.id,
      Date.now() + lifetime * 1000,
    );
    reply
      .clearCookie("challenge", options)
      .setCookie("sangam", secret, { ...options, maxAge: lifetime });
    return user;
  }
  // Check the session before granting access to protected routes.
  app.addHook("preHandler", async (req, reply) => {
    const path = req.routeOptions.url;
    if (
      !path ||
      !/^\/(auth\/|users\/|messages$|events$|(?:agents|escalations|rooms|notes|direct|invites)(?:\/|$))/.test(
        path,
      )
    )
      return;
    reply.header("Cache-Control", "no-store");
    if (req.headers["sec-fetch-site"] === "cross-site")
      return reply.code(403).send();
    if (
      [
        "/auth/request-otp",
        "/auth/verify-otp",
        "/auth/complete-profile",
      ].includes(path)
    )
      return;
    const user = lookup.get(hash(req.cookies.sangam), Date.now()) as
      Identity | undefined;
    if (!user) return reply.code(401).send({ error: "Please sign in again." });
    req.account = user;
  });
  // Start a five-minute demo challenge for a normalized mobile number.
  app.post("/auth/request-otp", async (req, reply) => {
    const phone = field(req.body, "phone")
      .replace(/[ -]/g, "")
      .replace(/^\+91/, "");
    if (!/^[6-9]\d{9}$/.test(phone))
      return reply
        .code(400)
        .send({ error: "Enter a valid 10-digit Indian mobile number." });
    db.prepare("DELETE FROM challenges WHERE expires<=? OR hash=?").run(
      Date.now(),
      hash(req.cookies.challenge),
    );
    db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
    const code = token();
    db.prepare("INSERT INTO challenges(hash,phone,expires) VALUES(?,?,?)").run(
      hash(code),
      phone,
      Date.now() + 300000,
    );
    reply.setCookie("challenge", code, { ...options, maxAge: 300 });
    return { phone };
  });
  // Verify the demo code and route new users to profile setup.
  app.post("/auth/verify-otp", async (req, reply) => {
    const id = hash(req.cookies.challenge);
    const step = challenge.get(id, Date.now());
    if (!step || step.verified)
      return reply.code(400).send({ error: "Start again with your number." });
    if (field(req.body, "otp") !== "123456")
      return reply
        .code(400)
        .send({ error: "Incorrect code. Use the demo code 123456." });
    const user = byPhone.get(String(step.phone)) as User | undefined;
    if (user) return login(req, reply, user);
    db.prepare("UPDATE challenges SET verified=1 WHERE hash=?").run(id);
    return { needsProfile: true };
  });
  // Create a profile only after verification of the challenge phone number.
  app.post("/auth/complete-profile", async (req, reply) => {
    const step = challenge.get(hash(req.cookies.challenge), Date.now());
    if (!step?.verified)
      return reply.code(403).send({ error: "Verify your number again." });
    const name = nameOf(req.body);
    if (!name)
      return reply
        .code(400)
        .send({ error: "Enter a name of 1 to 40 characters." });
    const language = (req.body as { language?: unknown }).language ?? "en";
    if (!isLanguage(language))
      return reply.code(400).send({ error: "Choose a listed language." });
    const phone = String(step.phone);
    db.prepare(
      "INSERT INTO users(id,phone,name,language) VALUES(?,?,?,?) ON CONFLICT(phone) DO NOTHING",
    ).run(randomUUID(), phone, name, language);
    return login(req, reply, byPhone.get(phone) as User);
  });
  // Return the account attached to this session.
  app.get("/auth/me", async (req) => req.account);
  // Change only the display name and language, and share a new name with connected clients.
  app.patch("/users/me", async (req, reply) => {
    const name = nameOf(req.body);
    const { id, phone, ...current } = req.account!;
    const language =
      (req.body as { language?: unknown } | null)?.language ?? current.language;
    if (
      !name ||
      !isLanguage(language) ||
      Object.keys(req.body as object).some(
        (k) => k !== "name" && k !== "language",
      )
    )
      return reply.code(400).send({
        error:
          "Only your display name and language can be changed. Use 1 to 40 characters for the name.",
      });
    db.prepare("UPDATE users SET name=?,language=? WHERE id=?").run(
      name,
      language,
      id,
    );
    const user = { id, name, phone, language };
    if (name !== current.name) rename(user);
    return user;
  });
  // Revoke the session and clear its browser cookie.
  app.post("/auth/logout", async (req, reply) => {
    forget(req);
    reply.clearCookie("sangam", options);
    return { ok: true };
  });
  // Identify the session associated with a live chat stream.
  return (req: FastifyRequest) => hash(req.cookies.sangam);
}
