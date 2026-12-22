import { Icon } from "./chat-ui";
import { Notes } from "./notes";
import { useEffect, useState } from "preact/hooks";
import {
  limit,
  type InboxSignal,
  type ReviewCommand,
  type Review,
  type Room,
} from "../src/chat";

// Load private details only while the owner has the inbox open.
export function Inbox({
  signal,
  room,
  start,
  back,
  refresh,
}: {
  signal: InboxSignal;
  room: Room;
  start: string;
  back: () => void;
  refresh: () => void;
}) {
  const [items, set] = useState<Review[]>();
  const [view, tab] = useState(start);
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
  const shown = items?.filter((row) =>
    resolved
      ? row.status === "CLOSED"
      : view === "Active"
        ? row.status === "TAKEN_OVER"
        : row.status === "OPEN" || row.status === "TIMED_OUT",
  );
  return (
    <main class="inbox">
      <header>
        <button onClick={back} aria-label="Back to chat">
          <Icon name="back" />
        </button>
        <div>
          <h1>Admin Inbox</h1>
          <small>Reviews across your chats</small>
        </div>
      </header>
      <nav>
        {(agent
          ? ["Pending", "Active", "Resolved", "Notes"]
          : ["Pending", "Active", "Resolved"]
        ).map((name) => (
          <button
            aria-pressed={name === view}
            onClick={() => {
              tab(name);
              say("");
            }}
          >
            {name === "Pending"
              ? "Pending · " +
                (items?.filter(
                  (r) => r.status === "OPEN" || r.status === "TIMED_OUT",
                ).length ?? signal.count)
              : name}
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
                onSent={(msg, next) => {
                  if (next) tab(next);
                  say(msg);
                  reload((v) => v + 1);
                }}
              />
            ))
          ) : (
            <p>
              {resolved
                ? "No resolved requests yet."
                : view === "Active"
                  ? "No active takeovers."
                  : "No pending requests."}
            </p>
          )}
        </div>
      )}
    </main>
  );
}

// Describe each audited decision in the order it happened.
const done: Record<string, string> = {
  JOIN: "took over",
  BACK: "handed back to AI",
  APPROVE: "approved the suggestion",
  EDIT: "edited and approved",
  REPLY: "replied",
  DECLINE: "declined",
};
// Keep the suggested text separate from the owner’s unsent edits.
function Card({
  item: r,
  onSent,
}: {
  item: Review;
  onSent: (msg: string, next?: string) => void;
}) {
  const [mode, choose] = useState<"REPLY" | "DECLINE">();
  const [draft, edit] = useState(r.draft || "");
  const edited = draft !== r.draft;
  const [text, type] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [checked, ack] = useState(0);
  // Submit against the exact version of the review the owner read.
  async function send(body: ReviewCommand) {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      const res = await fetch("/escalations/" + r.id + "/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, revision: r.revision }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 412)
        onSent("New details arrived. Review them before sending.");
      else if (res.status === 409)
        onSent(
          "Review changed or agent busy. Check the active conversation and retry.",
        );
      else if (res.ok) {
        if (body.action === "JOIN")
          onSent("You’re assisting " + r.requester + ".", "Active");
        else if (body.action === "BACK")
          onSent(
            r.draft ? "AI resumed. Review still pending." : "AI resumed.",
            "Pending",
          );
        else {
          type("");
          onSent("Reply sent to the chat.");
        }
      } else throw Error();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <div class="review">
      <div class="reason">
        {!r.draft
          ? "You stepped in"
          : r.reason === "APPROVAL_REQUIRED"
            ? "Approval required"
            : "Information needed"}
      </div>
      {r.status === "TIMED_OUT" && (
        <div class="overdue">
          Overdue · {r.requester} was told you haven’t replied yet
        </div>
      )}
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
      {r.history.map((h) => (
        <small>
          {h.actor} {done[h.action]} ·{" "}
          {new Date(h.time).toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
          })}
        </small>
      ))}
      {r.status === "TAKEN_OVER" ? (
        <>
          <label>
            Reply as yourself
            <textarea
              value={text}
              maxLength={limit}
              onInput={(e) => type(e.currentTarget.value)}
              disabled={busy}
            />
          </label>
          <div class="reviewActions">
            <button
              class="primary"
              disabled={busy || !text.trim()}
              onClick={() => send({ action: "SAY", reply: text })}
            >
              Send
            </button>
            <button
              disabled={busy || !text.trim()}
              onClick={() => send({ action: "REPLY", reply: text })}
            >
              Send & finish
            </button>
          </div>
          <small>
            Finish sends your answer and resumes AI.{" "}
            {r.draft
              ? "Hand back alone keeps the review pending."
              : "Hand back resumes AI without another message."}
          </small>
          <button
            disabled={busy || !!text.trim()}
            onClick={() => send({ action: "BACK" })}
          >
            Hand back to AI
          </button>
          {error && (
            <div role="alert">Delivery unconfirmed. Check before retrying.</div>
          )}
        </>
      ) : r.status === "CLOSED" ? (
        <>
          <b>
            {!r.action
              ? "Handed back"
              : r.action === "DECLINE"
                ? "Declined"
                : r.action === "REPLY"
                  ? "Written"
                  : r.action === "EDIT"
                    ? "Edited and approved"
                    : "Approved"}{" "}
            by {r.actor ?? r.history.at(-1)?.actor}
          </b>
          {r.sent && <div class="draft">{r.sent}</div>}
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
              {!!r.revision && (
                <label>
                  <input
                    type="checkbox"
                    checked={checked === r.revision}
                    onChange={(e) =>
                      ack(e.currentTarget.checked ? r.revision : 0)
                    }
                  />{" "}
                  I checked the original draft against new details
                </label>
              )}
              <div class="reviewActions decide">
                <button
                  class="primary"
                  disabled={busy || !draft.trim() || checked !== r.revision}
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
                <button
                  disabled={busy}
                  onClick={() => {
                    choose("REPLY");
                    type("");
                  }}
                >
                  Reply
                </button>
                <button
                  disabled={busy}
                  onClick={() => send({ action: "JOIN" })}
                >
                  Take over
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
