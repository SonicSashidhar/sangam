import { Notes } from "./notes";
import { useEffect, useState } from "preact/hooks";
import {
  limit,
  type InboxSignal,
  type Resolution,
  type Review,
  type Room,
} from "../src/chat";

// Load private details only while the owner has the inbox open.
export function Inbox({
  signal,
  room,
  back,
  refresh,
}: {
  signal: InboxSignal;
  room: Room;
  back: () => void;
  refresh: () => void;
}) {
  const [items, set] = useState<Review[]>();
  const [view, tab] = useState("Pending");
  const choices = signal.agents.filter((a) => room.agents.includes(a.id));
  const [selected, select] = useState("");
  const agent = choices.find((a) => a.id === selected) ?? choices[0];
  const resolved = view === "Resolved";
  const [error, fail] = useState(false);
  const [version, reload] = useState(0);
  const [notice, say] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/escalations", { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) {
          refresh();
          return;
        }
        if (!res.ok) throw Error();
        const rows = await res.json();
        if (!controller.signal.aborted) {
          set(rows);
          fail(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [signal, version]);
  const shown = items?.filter(
    (row) => row.status === (resolved ? "CLOSED" : "OPEN"),
  );
  return (
    <main class="inbox">
      <header>
        <button onClick={back} aria-label="Back to chat">
          ←
        </button>
        <div>
          <h1>Admin Inbox</h1>
          <small>Reviews across your chats</small>
        </div>
      </header>
      <nav>
        {(agent
          ? ["Pending", "Resolved", "Notes"]
          : ["Pending", "Resolved"]
        ).map((name) => (
          <button
            aria-pressed={name === view}
            onClick={() => {
              tab(name);
              say("");
            }}
          >
            {name === "Pending" ? "Pending · " + signal.count : name}
          </button>
        ))}
      </nav>
      {view === "Notes" && agent ? (
        <>
          <Notes
            key={agent.id}
            room={room}
            agent={agent}
            choices={choices}
            select={select}
            refresh={refresh}
          />
        </>
      ) : (
        <div class="reviews">
          {notice && <div role="status">{notice}</div>}
          {error ? (
            <button onClick={() => reload((v) => v + 1)}>
              Couldn’t load requests. Retry
            </button>
          ) : !shown ? (
            "Loading…"
          ) : shown.length ? (
            shown.map((item) => (
              <Card
                key={item.id}
                item={item}
                onSent={(msg) => {
                  say(msg);
                  reload((v) => v + 1);
                }}
              />
            ))
          ) : (
            <p>
              {resolved ? "No resolved requests yet." : "No pending requests."}
            </p>
          )}
        </div>
      )}
    </main>
  );
}

// Keep the suggested text separate from the owner’s unsent edits.
function Card({
  item: r,
  onSent,
}: {
  item: Review;
  onSent: (msg: string) => void;
}) {
  const [mode, choose] = useState<"REPLY" | "DECLINE">();
  const [draft, edit] = useState(r.draft || "");
  const edited = draft !== r.draft;
  const [text, type] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  // A conflict means another session already published the response.
  async function send(body: Resolution) {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      const res = await fetch("/escalations/" + r.id + "/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 409) onSent("Already resolved in another session.");
      else if (res.ok) onSent("Reply sent to the chat.");
      else throw Error();
    } catch {
      fail(true);
      wait(false);
    }
  }
  return (
    <div class="review">
      <div class="reason">
        {r.reason === "APPROVAL_REQUIRED"
          ? "Approval required"
          : "Information needed"}
      </div>
      <h2>{r.requester}</h2>
      {r.chatRef && <small>Chat reference · {r.chatRef}</small>}
      <small>
        {r.roomName} · {r.agent} ·{" "}
        {new Date(r.created).toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })}
      </small>
      <blockquote>{r.question}</blockquote>
      {r.details.map((detail) => (
        <blockquote>{detail}</blockquote>
      ))}
      <b>Conversation summary</b>
      {r.summary || r.question}
      {r.status === "CLOSED" ? (
        <>
          <b>
            {r.action === "DECLINE"
              ? "Declined"
              : r.action === "REPLY"
                ? "Written"
                : r.action === "EDIT"
                  ? "Edited and approved"
                  : "Approved"}{" "}
            by {r.actor}
          </b>
          <div class="draft">{r.sent}</div>
        </>
      ) : (
        <>
          <label>
            {!mode
              ? "Suggested reply"
              : mode === "DECLINE"
                ? "Decline request as " + r.agent
                : "Reply as yourself"}
            <textarea
              key={mode || "draft"}
              maxLength={limit}
              rows={mode ? 4 : 2}
              autoFocus={!!mode}
              value={mode ? text : draft}
              disabled={busy}
              onInput={(e) => (mode ? type : edit)(e.currentTarget.value)}
            />
          </label>
          {mode ? (
            <>
              <div class="reviewActions">
                <button
                  class={mode === "DECLINE" ? "declined" : "primary"}
                  disabled={busy || !text.trim()}
                  onClick={() => send({ action: mode, reply: text })}
                >
                  {mode === "DECLINE" ? "Decline & send" : "Send reply"}
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    choose(undefined);
                    fail(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <div class="reviewActions">
                <button
                  class="primary"
                  disabled={busy || !draft.trim()}
                  onClick={() =>
                    send(
                      edited
                        ? { action: "EDIT", reply: draft }
                        : { action: "APPROVE" },
                    )
                  }
                >
                  {edited ? "Approve & send" : "Approve"}
                </button>
                {r.reason === "APPROVAL_REQUIRED" && (
                  <button
                    class="declined"
                    disabled={busy}
                    onClick={() => {
                      choose("DECLINE");
                      type(
                        "Sorry, we can’t approve this request at the moment.",
                      );
                    }}
                  >
                    Decline
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => {
                    choose("REPLY");
                    type("");
                  }}
                >
                  Reply
                </button>
              </div>
            </>
          )}
          {error && (
            <div role="alert">Delivery unconfirmed. Reconnect and retry.</div>
          )}
        </>
      )}
    </div>
  );
}
