import { Inbox } from "./inbox";
import { Account, useAccount } from "./account";
import { render } from "preact";
import { useEffect, useRef, useState, useLayoutEffect } from "preact/hooks";
import {
  agents,
  targets,
  mentionPattern,
  type InboxSignal,
  key,
  limit,
  type Send,
  type Message,
  type User,
} from "../src/chat";
import "./style.css";

// Draw the society illustration without downloading an image.
function Society() {
  return (
    <svg viewBox="0 0 180 116" aria-hidden="true">
      <ellipse cx="90" cy="108" rx="84" ry="5" fill="#dedccc" />
      <circle cx="132" cy="26" r="20" fill="#ffc45d" />
      <g
        stroke="#234b40"
        stroke-width="2.4"
        stroke-linejoin="round"
        stroke-linecap="round"
      >
        {[30, 100, 65].map((x, i) => {
          const top = i === 2 ? 12 : 36;
          return (
            <g key={x}>
              <rect
                x={x}
                y={top}
                width="50"
                height={106 - top}
                fill={i === 2 ? "#ffdfa4" : "#f9b084"}
              />
              <rect
                x={x - 3}
                y={top - 3}
                width="56"
                height="7"
                rx="2"
                fill="#fff5d7"
              />
              {[0, 1, 2].map((row) => (
                <g key={row}>
                  {[10, 30].map((dx) => (
                    <rect
                      key={dx}
                      x={x + dx}
                      y={top + 12 + row * 20}
                      width="10"
                      height="11"
                      rx="1"
                      fill="#519688"
                    />
                  ))}
                </g>
              ))}
            </g>
          );
        })}
        <path d="M80 106V84h20v22M90 84v22" fill="#267361" />
        <path d="M74 79h32v7H74z" fill="#ee8155" />
        {[23, 157].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="76" rx="15" ry="22" fill="#91be70" />
            <path d={"M" + x + " 77v29m0-17 6-7"} />
          </g>
        ))}
        <path d="M9 106h162" />
      </g>
    </svg>
  );
}
const format = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
});
// Show the appropriate screen for the current session.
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
// Keep the room history, draft and live connection together for one resident.
function Chat({
  me,
  change,
  refresh,
}: {
  me: User;
  change: (user: User | null) => void;
  refresh: () => void;
}) {
  const [signal, signalInbox] = useState<InboxSignal>();
  const [inbox, openInbox] = useState(false);
  const [closedDetail, markClosed] = useState(false);
  const [detail, attach] = useState<Message | null>(null);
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
  // Subscribe to room events for the lifetime of this chat.
  useEffect(() => {
    const stream = new EventSource("/events");
    stream.addEventListener("inbox", (e) => signalInbox(JSON.parse(e.data)));
    // Mark the room connected when the event stream opens.
    stream.onopen = () => status("Connected");
    // Recheck the session if the browser stops reconnecting.
    stream.onerror = () => {
      status("Reconnecting");
      if (stream.readyState === EventSource.CLOSED) refresh();
    };
    // Clear the chat when another tab signs out of this session.
    stream.addEventListener("logout", () => {
      stream.close();
      change(null);
    });
    // Apply a name change to the profile and previously loaded messages.
    stream.addEventListener("rename", (e) => {
      const { id, name } = JSON.parse(e.data);
      if (id === me.id) change({ ...me, name });
      set((prev) => prev.map((m) => (m.sender === id ? { ...m, name } : m)));
    });
    // Replace local history when the server sends a fresh snapshot.
    stream.addEventListener("snapshot", (e) => {
      follow.current = true;
      set(JSON.parse(e.data));
    });
    // Merge live messages without duplicating a send acknowledgement.
    stream.onmessage = (e) => {
      const m: Message = JSON.parse(e.data);
      set((prev) =>
        prev.some((x) => key(x) === key(m))
          ? prev
          : [
              ...prev.map((x) =>
                m.reviewer && x.waiting && x.replyTo === m.replyTo
                  ? { ...x, waiting: null }
                  : x,
              ),
              m,
            ],
      );
    };
    return () => stream.close();
  }, []);
  // Keep the reading position stable when earlier messages load.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (anchor.current) {
      el.scrollTop += el.scrollHeight - anchor.current;
      anchor.current = 0;
    } else if (follow.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending, inbox, profile]);
  // Fetch the page preceding the oldest visible message.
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
  const partial = draft.match(/(?:^|\s)(@\w*)$/)?.[1];
  const addressed = targets(draft);
  const multiple = !detail && addressed.length > 1;
  const suggestions =
    partial && !detail && !pending
      ? agents.filter(
          (a) =>
            a.handle.toLowerCase().startsWith(partial.toLowerCase()) &&
            draft.length - partial.length + a.handle.length + 1 <= limit,
        )
      : [];
  // Complete a partial handle or switch the addressed agent without losing the question.
  function mention(handle: string) {
    const next = multiple
      ? handle +
        " " +
        addressed
          .reduce(
            (text, a) => text.replace(mentionPattern(a.handle), " "),
            draft,
          )
          .trimStart()
      : partial
        ? draft.slice(0, -partial.length) + handle + " "
        : addressed.length === 1
          ? draft.replace(mentionPattern(addressed[0].handle), (m) =>
              m.replace(/@\w+/, handle),
            )
          : handle + " " + draft;
    if (next.length <= limit) type(next);
    input.current?.focus();
  }
  // Send the draft and reuse its message ID if delivery needs a retry.
  async function send() {
    if (multiple || !draft.trim() || (pending && !error)) return;
    const m = pending || {
      id: crypto.randomUUID(),
      text: draft.trim(),
      detailFor: detail?.replyTo ?? undefined,
    };
    markClosed(false);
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
      if (res.status === 409 && m.detailFor) {
        attach(null);
        busy(null);
        markClosed(true);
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
      attach(null);
      type("");
    } catch {
      fail(true);
    }
  }
  if (inbox && signal)
    return (
      <Inbox signal={signal} back={() => openInbox(false)} refresh={refresh} />
    );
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
          <Society />
        </div>
        <div>
          <h1>Gulmohar Heights</h1>
          <small>
            <i class={state === "Connected" ? "live" : ""} />
            {state}
          </small>
        </div>
        {signal && (
          <button
            class="inboxLink"
            aria-live="polite"
            onClick={() => openInbox(true)}
          >
            Inbox <strong>{signal.count}</strong>
          </button>
        )}
      </header>
      <nav>
        {agents.map((a) => (
          <button
            class="ask"
            disabled={!!pending || !!detail}
            onClick={() => mention(a.handle)}
          >
            {a.handle}
          </button>
        ))}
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
            <Society />
            <h2>Welcome, {me.name}!</h2>
            <p>Ask @Society about facilities or @Maintenance about repairs.</p>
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
              <article
                class={m.agent ? "agent" : m.sender === me.id ? "mine" : ""}
              >
                <b>
                  {m.name}
                  {m.agent && <em>AI</em>}
                </b>
                {m.replyTo && (
                  <div class="quote">
                    {messages.find((q) => q.seq === m.replyTo)?.text ||
                      m.quote ||
                      "Earlier question"}
                  </div>
                )}
                {m.text}
                {m.waiting && (
                  <div class="waiting">
                    Awaiting review{" "}
                    {me.id === m.waiting && (
                      <button
                        disabled={!!pending}
                        onClick={() => {
                          markClosed(false);
                          attach(m);
                          input.current?.focus();
                        }}
                      >
                        Add details
                      </button>
                    )}
                  </div>
                )}
                {m.reviewer && (
                  <div class={m.declined ? "approval declined" : "approval"}>
                    {m.declined
                      ? "Declined by " + m.reviewer
                      : m.agent
                        ? "✓ Approved by " + m.reviewer
                        : "✓ Human admin reply"}
                  </div>
                )}
                <time>{format.format(m.time)}</time>
              </article>
            </div>
          ))}
        </div>
      </div>
      <footer>
        {closedDetail && (
          <div role="alert">
            This request has closed. Your draft is now a regular chat message.
          </div>
        )}
        {detail && (
          <div class="attach">
            <span>Adding to {detail.quote}</span>
            <button disabled={!!pending} onClick={() => attach(null)}>
              Cancel
            </button>
          </div>
        )}
        {multiple && <div role="alert">Mention one agent at a time.</div>}
        {suggestions.map((a) => (
          <button class="suggest" onClick={() => mention(a.handle)}>
            {a.handle} · {a.name}
          </button>
        ))}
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
            placeholder={
              detail ? "Add details to this request" : "Message or @agent"
            }
            value={draft}
            readOnly={!!pending}
            onInput={(e) => {
              markClosed(false);
              type(e.currentTarget.value);
            }}
            onKeyDown={(e) => {
              if (e.isComposing || e.shiftKey) return;
              if (
                !detail &&
                suggestions.length > 0 &&
                (e.key === "Tab" || e.key === "Enter") &&
                !e.ctrlKey &&
                !e.altKey &&
                !e.metaKey
              ) {
                e.preventDefault();
                mention(suggestions[0].handle);
              } else if (e.key === "Enter") {
                e.preventDefault();
                send();
              }
            }}
          />
          <button
            aria-label={error ? "Retry" : "Send"}
            disabled={multiple || !draft.trim() || (!!pending && !error)}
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
