import { Icon, Portrait, chatDate } from "./chat-ui";
import { AgentChatButton } from "./agents";
import { RoomList, RoomSettings } from "./rooms";
import { DirectInvite, MessageText, JoinInvite } from "./invites";
import { Inbox } from "./inbox";
import { Account, useAccount } from "./account";
import { render } from "preact";
import { useEffect, useRef, useState, useLayoutEffect } from "preact/hooks";
import {
  demoRoom,
  type Room,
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
  return <Workspace key={user.id} me={user} change={set} refresh={refresh} />;
}
type ChatPreview = Pick<
  Message,
  "room" | "seq" | "time" | "sender" | "name" | "text"
>;
type Session = {
  me: User;
  change: (user: User | null) => void;
  refresh: () => void;
};
// Remember the selected room per account and replace the entire chat on a switch.
function Workspace(props: Session) {
  const { me, change } = props;
  const storage = "room:" + me.id;
  // Handle invitation links opened directly or from an existing DM.
  const readToken = () =>
    location.hash.match(/^#\/join\/([a-f0-9-]{36})$/)?.[1];
  const [invite, preview] = useState(readToken);
  useEffect(() => {
    const update = () => preview(readToken());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const [wide, resize] = useState(
    () => matchMedia("(min-width: 900px)").matches,
  );
  useEffect(() => {
    const media = matchMedia("(min-width: 900px)");
    const update = () => resize(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [selected, select] = useState(
    sessionStorage.getItem(storage) ?? demoRoom,
  );
  const [rooms, set] = useState<Room[]>();
  const [version, bump] = useState(0);
  const [failed, fail] = useState(false);
  const [profile, show] = useState(false);
  // Reload after changes, including those made by a different owner.
  const reload = () => bump((v) => v + 1);
  const room = rooms?.find((r) => r.id === selected);
  const listOnly = !!rooms && !room && !profile && !invite && !failed;
  // Read only previews when no chat is open and refresh on reconnection.
  useEffect(() => {
    if (!listOnly) return;
    const stream = new EventSource("/events?list=1");
    stream.addEventListener("preview", (e) =>
      updatePreview(JSON.parse(e.data)),
    );
    stream.addEventListener("logout", () => change(null));
    let connected = false;
    stream.onopen = () => {
      if (connected) reload();
      connected = true;
    };
    stream.onerror = () => {
      if (stream.readyState === EventSource.CLOSED) props.refresh();
    };
    return () => stream.close();
  }, [listOnly]);
  // Refresh the directory only for a newly discovered conversation.
  const known = useRef(rooms);
  known.current = rooms;
  // Keep the most recent preview for each conversation.
  function updatePreview(m: ChatPreview) {
    if (!known.current?.some((r) => r.id === m.room)) {
      reload();
      return;
    }
    set((rows) => {
      const row = rows?.find((r) => r.id === m.room);
      if (!rows || !row || m.time < (row.lastTime ?? 0)) return rows;
      return [
        {
          ...row,
          last: m.text.slice(0, 90),
          lastTime: m.time,
          lastSender: m.sender,
          lastName: m.name,
          firstSeq: row.firstSeq ?? m.seq,
        },
        ...rows.filter((r) => r !== row),
      ];
    });
  }
  // Keep the sidebar mounted when switching between known chats.
  function open(id: string) {
    sessionStorage.setItem(storage, id);
    select(id);
    if (id && rooms?.some((r) => r.id === id)) return;
    if (id) set(undefined);
    reload();
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/rooms", { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) {
          change(null);
          return;
        }
        if (!res.ok) throw Error();
        const rows: Room[] = await res.json();
        if (!controller.signal.aborted) {
          set(rows);
          fail(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [version]);
  if (failed)
    return (
      <main class="account">
        <button onClick={reload}>Retry loading chats</button>
      </main>
    );
  if (!rooms) return <main class="account">Opening chats…</main>;
  if (invite)
    return (
      <JoinInvite
        key={invite}
        token={invite}
        done={(id) => {
          history.replaceState(null, "", location.pathname + location.search);
          preview(undefined);
          if (id) open(id);
        }}
      />
    );
  const sidebar = profile ? (
    <Account
      user={me}
      back={() => show(false)}
      done={(u) => {
        show(false);
        change(u);
      }}
    />
  ) : (
    <RoomList
      active={room?.id}
      rooms={rooms}
      me={me}
      open={open}
      refresh={reload}
      profile={() => show(true)}
    />
  );
  const conversation = room ? (
    <Chat
      wide={wide}
      updatePreview={updatePreview}
      {...props}
      key={room.id}
      room={room}
      owned={rooms.filter((r) => r.role === "owner")}
      open={open}
      reload={reload}
      home={() => open("")}
    />
  ) : null;
  return (
    <div class={wide ? "workspace" : "singlePane"}>
      {(wide || !conversation) && <aside>{sidebar}</aside>}
      {conversation ??
        (wide && (
          <section class="welcome">
            <Portrait name="Sangam" />
            <h2>Sangam</h2>
            <p>Select a chat or start a new one.</p>
          </section>
        ))}
    </div>
  );
}
// Keep the room history, draft and live connection together for one resident.
function Chat({
  me,
  change,
  refresh,
  room,
  owned,
  updatePreview,
  wide,
  open,
  reload,
  home,
}: Session & {
  room: Room;
  owned: Room[];
  wide: boolean;
  updatePreview: (m: ChatPreview) => void;
  open: (id: string) => void;
  reload: () => void;
  home: () => void;
}) {
  const agents = room.directory;
  const suffix =
    room.id === demoRoom ? "" : "?room=" + encodeURIComponent(room.id);
  const [settings, manage] = useState(false);
  const [signal, signalInbox] = useState<InboxSignal>();
  const [inbox, openInbox] = useState("");
  const [live, setLive] = useState(0);
  const [closedDetail, markClosed] = useState(false);
  const [inviteError, reportInvite] = useState("");
  const [detail, attach] = useState<Message | null>(null);
  const [messages, set] = useState<Message[]>([]);
  const [state, status] = useState("Connecting");
  const [draft, type] = useState("");
  const [pending, busy] = useState<Send | null>(null);
  const [error, fail] = useState(false);
  const [olderError, warn] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [away, scrollAway] = useState(false);
  const anchor = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  // Subscribe to room events for the lifetime of this chat.
  useEffect(() => {
    const stream = new EventSource(
      "/events" + suffix + (wide ? (suffix ? "&" : "?") + "previews=1" : ""),
    );
    stream.addEventListener("preview", (e) =>
      updatePreview(JSON.parse(e.data)),
    );
    stream.addEventListener("room", reload);
    stream.addEventListener("removed", () => {
      stream.close();
      home();
    });
    stream.addEventListener("live", (e) => setLive(Number(e.data)));
    stream.addEventListener("inbox", (e) => signalInbox(JSON.parse(e.data)));
    // Refresh membership when a dropped stream reconnects.
    let connected = false;
    stream.onopen = () => {
      status("Connected");
      if (connected) reload();
      connected = true;
    };
    // Recheck the session if the browser stops reconnecting.
    stream.onerror = () => {
      status("Reconnecting");
      if (stream.readyState === EventSource.CLOSED) {
        refresh();
        reload();
      }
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
      else if (room.direct) reload();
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
      if (wide) updatePreview(m);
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
  }, [wide]);
  // Keep the reading position stable when earlier messages load.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (anchor.current) {
      el.scrollTop += el.scrollHeight - anchor.current;
      anchor.current = 0;
    } else if (follow.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending, inbox, settings, draft]);
  // Fetch the page preceding the oldest visible message.
  async function older() {
    try {
      const res = await fetch(
        "/messages?room=" +
          encodeURIComponent(room.id) +
          "&before=" +
          messages[0].seq,
      );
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
  const addressed = targets(draft, agents);
  const multiple = !detail && addressed.length > 1;
  const suggestions = multiple
    ? addressed
    : partial && !detail && !pending
      ? agents.filter(
          (a) =>
            a.handle.toLowerCase().startsWith(partial.toLowerCase()) &&
            draft.length - partial.length + a.handle.length + 1 <= limit,
        )
      : [];
  // Complete a partial handle or switch the addressed agent without losing the question.
  function mention(handle: string) {
    if (!multiple && !partial) return;
    const next = multiple
      ? handle +
        " " +
        addressed
          .reduce(
            (text, a) => text.replace(mentionPattern(a.handle), " "),
            draft,
          )
          .trimStart()
      : draft.slice(0, -partial!.length) + handle + " ";
    if (next.length <= limit) type(next);
    input.current?.focus();
  }
  // Send the draft and reuse its message ID if delivery needs a retry.
  async function send() {
    if (multiple || !draft.trim() || (pending && !error)) return;
    const m = pending || {
      id: crypto.randomUUID(),
      text: draft.trim(),
      live: room.agentChat ? live : undefined,
      detailFor: detail?.replyTo ?? undefined,
    };
    markClosed(false);
    busy(m);
    reportInvite("");
    fail(false);
    follow.current = true;
    try {
      const res = await fetch("/messages" + suffix, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(m),
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 401) {
        change(null);
        return;
      }
      if (res.status === 403 && room.agentChat) {
        busy(null);
        reportInvite(
          m.text.includes("#/join/")
            ? "Invites are for human DMs only."
            : "Ask the owner to share this agent or join a group with it.",
        );
        return;
      }
      if (res.status === 403 && m.text.includes("#/join/")) {
        busy(null);
        reportInvite(
          "Only a group admin can send an active invite in the intended recipient’s DM.",
        );
        return;
      }
      if (res.status === 409 && m.detailFor) {
        attach(null);
        busy(null);
        markClosed(true);
        return;
      }
      if (res.status === 409 && room.agentChat) {
        busy(null);
        reportInvite(
          "Chat handler changed. Check who is replying and send again.",
        );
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
  // Offer takeover on the newest reply to each resident from an agent this account owns.
  const latest = new Map<string, number>();
  if (!room.direct && !room.agentChat)
    for (const m of messages) {
      const asked = messages.find((q) => q.seq === m.replyTo);
      if (!asked) continue;
      if (m.agent && signal?.agents.some((a) => a.id === m.agent))
        latest.set(asked.sender + " " + m.agent, m.reviewer ? 0 : m.seq);
      // A marker carries only the original question, so match it to that question's reply.
      if (m.event === "JOIN")
        for (const [slot, seq] of latest)
          if (messages.some((r) => r.seq === seq && r.replyTo === m.replyTo))
            latest.set(slot, 0);
    }
  const takeable = new Set(latest.values());
  // Pause the agent for one resident and open the conversation in the inbox.
  async function takeOver(message: number) {
    reportInvite("");
    try {
      const res = await fetch("/escalations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw Error();
      openInbox("Active");
    } catch {
      reportInvite("Couldn’t take over. Check the inbox and try again.");
    }
  }
  if (settings)
    return (
      <RoomSettings
        room={room}
        me={me}
        back={() => manage(false)}
        refresh={reload}
        leave={home}
        open={open}
      />
    );
  if (inbox && signal)
    return (
      <Inbox
        room={room}
        signal={signal}
        start={inbox}
        back={() => openInbox("")}
        refresh={refresh}
      />
    );
  return (
    <main class="conversation">
      <header>
        <button class="toRooms" aria-label="Chats" onClick={home}>
          <Icon name="back" />
        </button>
        <Portrait name={room.name} />
        <div class="roomTitle">
          <h1>
            {room.agentChat || room.direct ? (
              room.name
            ) : (
              <button onClick={() => manage(true)} title="Group info">
                {room.name}
              </button>
            )}
          </h1>
          <small>
            <i class={state === "Connected" ? "live" : ""} />
            <span>{state}</span> ·{" "}
            {room.agentChat ? (
              "Private AI chat"
            ) : room.direct ? (
              "Direct message"
            ) : (
              <button class="infoLink" onClick={() => manage(true)}>
                Group info
              </button>
            )}
          </small>
        </div>
        {signal && (
          <button
            class="inboxLink"
            aria-live="polite"
            onClick={() => openInbox("Pending")}
          >
            Inbox <strong>{signal.count}</strong>
          </button>
        )}
      </header>
      {room.direct && owned.length > 0 && (
        <nav>
          <DirectInvite
            groups={owned}
            direct={room.id}
            disabled={!!pending || !!draft.trim()}
            prepare={(text) => {
              type((existing) => (existing.trim() ? existing : text));
              input.current?.focus();
            }}
          />
        </nav>
      )}
      <div
        class="list"
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 64;
          scrollAway(!follow.current);
        }}
      >
        {room.firstSeq != null && messages[0]?.seq > room.firstSeq && (
          <button class="older" onClick={older}>
            {olderError
              ? "Retry loading earlier messages"
              : "Load earlier messages"}
          </button>
        )}
        {!messages.length && (
          <section>
            <Portrait name={room.name} />
            <h2>
              {room.direct || room.agentChat
                ? "Start a conversation"
                : "Welcome, " + me.name + "!"}
            </h2>
            <p>
              {room.agentChat
                ? "Ask a question here without an @mention."
                : room.direct
                  ? "Only the two of you can see this chat."
                  : agents.length
                    ? "Chat with members or ask " +
                      agents.map((a) => a.handle).join(" or ") +
                      "."
                    : room.role === "owner"
                      ? "Open Group info to add people and agents."
                      : "Say hello to your group."}
            </p>
            <button
              disabled={!!pending}
              onClick={() => {
                type(
                  room.agentChat
                    ? room.agentChat === "society"
                      ? "When is the gym open?"
                      : room.agentChat === "maintenance"
                        ? "When is the repair desk open?"
                        : "What can you help with?"
                    : room.direct
                      ? "Hello!"
                      : "Hello everyone!",
                );
                input.current?.focus();
              }}
            >
              {room.agentChat ? "Try a question" : "👋  Say hello"}
            </button>
          </section>
        )}
        <div role="log">
          {messages.map((m, i) =>
            m.event && m.event !== "SAY" ? (
              <div key={key(m)} class="day">
                {m.text}
              </div>
            ) : (
              <div key={key(m)}>
                {(!i ||
                  new Date(messages[i - 1].time).toDateString() !==
                    new Date(m.time).toDateString()) && (
                  <div class="day">{chatDate(m.time)}</div>
                )}
                <article
                  tabIndex={-1}
                  id={"msg-" + m.seq}
                  class={m.agent ? "agent" : m.sender === me.id ? "mine" : ""}
                >
                  {(m.agent ||
                    (!room.direct && !room.agentChat && m.sender !== me.id) ||
                    m.event ||
                    m.reviewer) && (
                    <b>
                      {m.name}
                      {m.agent && <em>AI</em>}
                    </b>
                  )}
                  {m.replyTo && (
                    <button
                      class="quote"
                      disabled={!messages.some((q) => q.seq === m.replyTo)}
                      title="Go to original message"
                      onClick={() => {
                        const original = document.getElementById(
                          "msg-" + m.replyTo,
                        );
                        original?.scrollIntoView({ block: "center" });
                        original?.focus({ preventScroll: true });
                      }}
                    >
                      {messages.find((q) => q.seq === m.replyTo)?.text ||
                        m.quote ||
                        "Earlier question"}
                    </button>
                  )}
                  <MessageText text={m.text} />
                  {room.direct && m.shareAgent && (
                    <div class="sharedAgent">
                      <AgentChatButton id={m.shareAgent} open={open} />
                    </div>
                  )}
                  {m.waiting && (m.event !== "SAY" || me.id === m.waiting) && (
                    <div class="waiting">
                      {m.event === "SAY"
                        ? ""
                        : signal?.agents.some((a) => a.id === m.agent)
                          ? "Waiting for you "
                          : "Waiting for the owner "}
                      {me.id === m.waiting && (
                        <button
                          disabled={!!pending}
                          onClick={() => {
                            markClosed(false);
                            attach(m);
                            input.current?.focus();
                          }}
                        >
                          {m.event === "SAY"
                            ? "Reply to " + m.name
                            : "Add details"}
                        </button>
                      )}
                      {takeable.has(m.seq) && (
                        <button onClick={() => takeOver(m.replyTo!)}>
                          Take over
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
                  {takeable.has(m.seq) && !m.waiting && (
                    <button
                      class="takeOver"
                      onClick={() => takeOver(m.replyTo!)}
                    >
                      Take over
                    </button>
                  )}
                  <time>{format.format(m.time)}</time>
                </article>
              </div>
            ),
          )}
        </div>
      </div>
      <footer>
        {away && (
          <button
            class="down"
            aria-label="Jump to latest message"
            onClick={() => {
              const el = list.current;
              if (el) el.scrollTop = el.scrollHeight;
            }}
          >
            <Icon name="down" />
          </button>
        )}
        {room.agentChat && (
          <div class="groupHint">
            {live ? (
              <strong>Owner assisting · Messages go to the owner.</strong>
            ) : (
              "The owner sees your name and requests sent for review."
            )}{" "}
            Chat reference · {room.id.slice(0, 8)}
          </div>
        )}
        {!detail && (addressed.length > 0 || suggestions.length > 0) && (
          <div class="groupHint">
            Agents see recent messages and your past questions.
          </div>
        )}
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
        {inviteError && <div role="alert">{inviteError}</div>}
        {multiple && <div role="alert">Mention one agent at a time.</div>}
        {!!suggestions.length && (
          <div class="suggestions">
            {suggestions.map((a) => (
              <button class="suggest" onClick={() => mention(a.handle)}>
                {multiple ? a.handle : a.handle + " · " + a.name}
              </button>
            ))}
          </div>
        )}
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
              detail
                ? "Add details to this request"
                : agents.length
                  ? "Message or @agent"
                  : "Message"
            }
            value={draft}
            readOnly={!!pending}
            onInput={(e) => {
              markClosed(false);
              type(e.currentTarget.value);
              reportInvite("");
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
