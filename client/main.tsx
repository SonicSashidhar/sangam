import { Account, useAccount } from "./account";
import { render } from "preact";
import { useEffect, useRef, useState, useLayoutEffect } from "preact/hooks";
import { key, limit, type Send, type Message, type User } from "../src/chat";
import "./style.css";

function Shop() {
  return (
    <svg viewBox="0 0 180 116" aria-hidden="true">
      <ellipse cx="90" cy="108" rx="84" ry="5" fill="#dedccc" />
      <g
        stroke="#234b40"
        stroke-width="2.4"
        stroke-linejoin="round"
        stroke-linecap="round"
      >
        <path fill="#f6d58a" d="M33 35h114v72H33z" />
        <rect x="47" y="4" width="86" height="26" rx="5" fill="#195746" />
        <text
          x="90"
          y="21"
          fill="#ffedbe"
          stroke="none"
          font-size="12"
          letter-spacing="2"
          font-weight="bold"
          text-anchor="middle"
        >
          SHARMA
        </text>
        <path fill="#40796b" d="M46 58h52v30H46zM108 56h29v51h-29z" />
        <path stroke="#ffe6af" d="M48 73h48M122 75v8" />
        <path
          fill="#fffae5"
          d="M34 28h112l12 15v6q-9 11-17 0-9 11-17 0-9 11-17 0-9 11-17 0-9 11-17 0-9 11-17 0-9 11-17 0-9 11-17 0v-6z"
        />
        {[0, 2, 4, 6].map((i) => (
          <path
            fill="#ee8155"
            d={`M${34 + 14 * i} 28h14L${39 + i * 17} 43v6q-9 11-17 0v-6z`}
          />
        ))}
        <path
          fill="#fcac72"
          d="M40 85h62v7H40zM14 91h18l-3 16H17zM144 91h23l-3 16h-17z"
        />
        <path
          fill="#75ae71"
          d="M23 91Q4 86 8 75q12 0 15 16Q18 69 30 66q6 11-7 25M154 91q-17-20-7-21 8 1 7 21 3-29 18-25 0 15-18 25"
        />
        {[54, 69, 84].map((x) => (
          <rect x={x} y="76" width="8" height="8" rx="2" fill="#ffc65d" />
        ))}
      </g>
    </svg>
  );
}
const format = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
});
function App() {
  const { user, set, failed, refresh } = useAccount();
  if (user === undefined)
    return (
      <main class="account">
        {failed ? (
          <button onClick={refresh}>Retry connection</button>
        ) : (
          "Opening Sangam…"
        )}
      </main>
    );
  if (!user) return <Account done={set} />;
  return <Chat key={user.id} me={user} change={set} refresh={refresh} />;
}
function Chat({
  me,
  change,
  refresh,
}: {
  me: User;
  change: (user: User | null) => void;
  refresh: () => void;
}) {
  const [profile, show] = useState(false);
  const [messages, set] = useState<Message[]>([]);
  const [state, status] = useState("Connecting");
  const [draft, type] = useState("");
  const [pending, busy] = useState<Send | null>(null);
  const [error, fail] = useState(false);
  const [olderError, warn] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const anchor = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const stream = new EventSource("/events");
    stream.onopen = () => status("Connected");
    stream.onerror = () => {
      status("Reconnecting");
      if (stream.readyState === EventSource.CLOSED) refresh();
    };
    stream.addEventListener("logout", () => {
      stream.close();
      change(null);
    });
    stream.addEventListener("rename", (e) => {
      const { id, name } = JSON.parse(e.data);
      if (id === me.id) change({ ...me, name });
      set((prev) => prev.map((m) => (m.sender === id ? { ...m, name } : m)));
    });
    stream.addEventListener("snapshot", (e) => {
      follow.current = true;
      set(JSON.parse(e.data));
    });
    stream.onmessage = (e) => {
      const m: Message = JSON.parse(e.data);
      set((prev) =>
        prev.some((x) => key(x) === key(m)) ? prev : [...prev, m],
      );
    };
    return () => stream.close();
  }, []);
  useLayoutEffect(() => {
    const el = list.current!;
    if (anchor.current) {
      el.scrollTop += el.scrollHeight - anchor.current;
      anchor.current = 0;
    } else if (follow.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending]);
  async function older() {
    try {
      const res = await fetch("/messages?before=" + messages[0].seq);
      if (res.status === 401) {
        change(null);
        return;
      }
      if (!res.ok) throw Error();
      const batch: Message[] = await res.json();
      anchor.current = list.current!.scrollHeight;
      set((prev) => [...batch.filter((m) => m.seq < prev[0].seq), ...prev]);
      warn(false);
    } catch {
      warn(true);
    }
  }
  async function send() {
    if (!draft.trim() || (pending && !error)) return;
    const m = pending || {
      id: crypto.randomUUID(),
      text: draft.trim(),
    };
    busy(m);
    fail(false);
    follow.current = true;
    try {
      const res = await fetch("/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(m),
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 401) {
        change(null);
        return;
      }
      if (!res.ok) throw Error();
      const saved: Message = await res.json();
      set((prev) =>
        prev.some((x) => key(x) === key(saved))
          ? prev
          : [...prev, saved].sort((a, b) => a.seq - b.seq),
      );
      busy(null);
      type("");
    } catch {
      fail(true);
    }
  }
  if (profile)
    return (
      <Account
        user={me}
        back={() => show(false)}
        done={(u) => {
          show(false);
          change(u);
        }}
      />
    );
  return (
    <main>
      <header>
        <div class="avatar">
          <Shop />
        </div>
        <div>
          <h1>Sharma General Store</h1>
          <small>
            <i class={state === "Connected" ? "live" : ""} />
            {state}
          </small>
        </div>
      </header>
      <nav>
        <span>Shared demo room</span>
        <button aria-label="My profile" onClick={() => show(true)}>
          {me.name} · Profile
        </button>
      </nav>
      <div
        class="list"
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 64;
        }}
      >
        {messages[0]?.seq > 1 && (
          <button class="older" onClick={older}>
            {olderError
              ? "Retry loading earlier messages"
              : "Load earlier messages"}
          </button>
        )}
        {!messages.length && (
          <section>
            <Shop />
            <h2>Welcome, {me.name}!</h2>
            <p>Send a message to everyone in the store chat.</p>
            <button
              disabled={!!pending}
              onClick={() => {
                type("Hello everyone!");
                input.current?.focus();
              }}
            >
              👋 &nbsp; Say hello
            </button>
          </section>
        )}
        <div role="log">
          {messages.map((m, i) => (
            <div key={key(m)}>
              {(!i ||
                new Date(messages[i - 1].time).toDateString() !==
                  new Date(m.time).toDateString()) && (
                <div class="day">
                  {new Date(m.time).toLocaleDateString("en-IN", {
                    month: "short",
                    day: "numeric",
                  })}
                </div>
              )}
              <article class={m.sender === me.id ? "mine" : ""}>
                <b>{m.name}</b>
                {m.text}
                <time>{format.format(m.time)}</time>
              </article>
            </div>
          ))}
        </div>
      </div>
      <footer>
        {error && (
          <div role="alert">
            Delivery unconfirmed. Retry safely.{" "}
            <button
              onClick={() => {
                busy(null);
                fail(false);
              }}
            >
              Edit
            </button>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={input}
            rows={1}
            aria-label="Message"
            maxLength={limit}
            placeholder="Type a message…"
            value={draft}
            readOnly={!!pending}
            onInput={(e) => type(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button
            aria-label={error ? "Retry" : "Send"}
            disabled={!draft.trim() || (!!pending && !error)}
          >
            {error ? (
              "Retry"
            ) : pending ? (
              "…"
            ) : (
              <svg
                width="23"
                height="23"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linejoin="round"
              >
                <path d="M3 3l19 9-19 9 3-9zM6 12h15" />
              </svg>
            )}
          </button>
        </form>
      </footer>
    </main>
  );
}
render(<App />, document.getElementById("app")!);
