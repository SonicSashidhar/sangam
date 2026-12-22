import { useEffect, useState } from "preact/hooks";
import type { User } from "../src/chat";
import { languages, type Language } from "../src/language";

// Send an account request and treat a 401 as a signed-out session.
async function request(path: string, data?: object) {
  const res = await fetch(
    path,
    data
      ? {
          method: path === "/users/me" ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  if (res.status === 401) return null;
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Try again.");
  return result;
}

// Track the current account separately from connection failures.
export function useAccount() {
  const [user, set] = useState<User | null>();
  const [failed, fail] = useState(false);
  // Reload the session after startup or a lost connection.
  const refresh = () =>
    request("/auth/me")
      .then((u) => {
        set(u);
        fail(false);
      })
      .catch(() => fail(true));
  useEffect(() => {
    refresh();
  }, []);
  return { user, set, failed, refresh };
}

// Show phone verification, registration or profile editing for the current step.
export function Account({
  user,
  done,
  back,
}: {
  user?: User;
  done: (user: User | null) => void;
  back?: () => void;
}) {
  const [step, go] = useState<"phone" | "otp" | "name">(
    user ? "name" : "phone",
  );
  const [phone, number] = useState(user?.phone || "");
  const [otp, code] = useState("");
  const [name, edit] = useState(user?.name || "");
  const [language, speak] = useState<Language>(user?.language || "en");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  // Submit the current account step and prevent duplicate requests.
  async function submit(logout = false) {
    if (busy) return;
    fail("");
    wait(true);
    try {
      if (logout) {
        await request("/auth/logout", {});
        done(null);
      } else if (step === "phone") {
        const result = await request("/auth/request-otp", { phone });
        number(result.phone);
        code("");
        go("otp");
      } else if (step === "otp") {
        const result = await request("/auth/verify-otp", { otp });
        if (result.needsProfile) go("name");
        else done(result);
      } else
        done(
          await request(user ? "/users/me" : "/auth/complete-profile", {
            name,
            language,
          }),
        );
    } catch (e) {
      fail(
        e instanceof TypeError
          ? "Check your connection and try again."
          : (e as Error).message,
      );
    } finally {
      wait(false);
    }
  }
  return (
    <main class="account">
      <div class="brand">
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <path
            fill="#f3b762"
            d="M4 9Q4 4 10 4H24Q30 4 30 10V18Q30 24 24 24H15L5 30Z"
          />
          <path
            fill="#167057"
            d="M11 19Q11 13 17 13H31Q37 13 37 19V35L28 30H17Q11 30 11 24Z"
          />
          <path
            stroke="white"
            stroke-width="3"
            stroke-linecap="round"
            d="M19 22h.1m5 0h.1m5 0h.1"
          />
        </svg>
        Sangam
      </div>
      <div class="card">
        <h1>
          {user
            ? "My profile"
            : step === "phone"
              ? "Welcome to Sangam"
              : step === "otp"
                ? "Verify your number"
                : "What’s your name?"}
        </h1>
        <p>
          {step === "phone"
            ? "Chat with your groups and their AI agents. New here? Your number creates your account."
            : step === "otp"
              ? "Use the demo code for +91 " + phone + "."
              : user
                ? "Your name appears on all your messages."
                : "People in your chats will see this name."}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {step === "phone" ? (
            <label>
              Mobile number
              <div class="field">
                <span>+91</span>
                <input
                  aria-label="Mobile number"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="10 digits"
                  required
                  value={phone}
                  onInput={(e) => number(e.currentTarget.value)}
                />
              </div>
            </label>
          ) : step === "otp" ? (
            <label>
              Verification code
              <input
                autoFocus
                key="otp"
                inputMode="numeric"
                required
                maxLength={6}
                autoComplete="one-time-code"
                value={otp}
                onInput={(e) => code(e.currentTarget.value)}
              />
            </label>
          ) : (
            <>
              {user && (
                <label>
                  Mobile number
                  <input readOnly value={"+91 " + phone} />
                </label>
              )}
              <label>
                Display name
                <input
                  key="name"
                  autoFocus={!user}
                  required
                  maxLength={40}
                  autoComplete="nickname"
                  value={name}
                  onInput={(e) => edit(e.currentTarget.value)}
                />
              </label>
              <label>
                Preferred language
                <select
                  value={language}
                  onChange={(e) => speak(e.currentTarget.value as Language)}
                >
                  {Object.entries(languages).map(([id, label]) => (
                    <option value={id}>{label}</option>
                  ))}
                </select>
              </label>
              <small>
                Agents reply in the language you write in. They use this one
                when a message is too short to tell.
              </small>
            </>
          )}
          {error && <div role="alert">{error}</div>}
          <button disabled={busy}>
            {busy
              ? "Please wait…"
              : user
                ? "Save changes"
                : step === "phone"
                  ? "Continue"
                  : step === "otp"
                    ? "Verify"
                    : "Enter chat"}
          </button>
        </form>
        {step === "phone" ? (
          <aside>
            Demo only · No SMS is sent.
            <br />
            Try Priya (9000000001), Rahul (9000000002) or Arjun (9000000004).
            Use test numbers only.
          </aside>
        ) : user ? (
          <div class="actions">
            <button disabled={busy} onClick={back}>
              Cancel
            </button>
            <button disabled={busy} onClick={() => submit(true)}>
              Log out
            </button>
          </div>
        ) : (
          <>
            {step === "otp" && (
              <aside>
                Demo code <strong>123456</strong> · Valid for 5 minutes
              </aside>
            )}
            <button
              disabled={busy}
              onClick={() => {
                go("phone");
                fail("");
              }}
            >
              Change mobile number
            </button>
          </>
        )}
      </div>
    </main>
  );
}
