import { Icon, Portrait, chatDate } from "./chat-ui";
import { MyAgents, AgentChatButton } from "./agents";
import { useState, useEffect } from "preact/hooks";
import { ExternalInvite, submit } from "./invites";
import {
  type AgentSummary,
  type Room,
  type RoomInfo,
  type User,
} from "../src/chat";

// Start a private conversation with an agent available to the signed-in user.
export function AgentButtons({
  agents,
  open,
}: {
  agents: AgentSummary[];
  open: (id: string) => void;
}) {
  if (!agents.length) return null;
  return (
    <div class="review">
      <strong>Message an agent</strong>
      <small>Private chat · No @mention needed</small>
      <div class="reviewActions">
        {agents
          .filter((a, i) => agents.findIndex((b) => b.id === a.id) === i)
          .map((a) => (
            <AgentChatButton
              key={a.id}
              id={a.id}
              open={open}
              label={"Chat with " + a.handle}
            />
          ))}
      </div>
    </div>
  );
}
// Let residents switch conversations or create an empty room they own.
export function RoomList({
  rooms,
  active,
  open,
  refresh,
  profile,
  me,
}: {
  rooms: Room[];
  active?: string;
  open: (id: string) => void;
  refresh: () => void;
  profile: () => void;
  me: User;
}) {
  const [creating, create] = useState<"group" | "dm" | null>(null);
  const [manage, show] = useState(false);
  const [search, find] = useState("");
  const [filter, choose] = useState("All");
  const visible = rooms.filter((r) => {
    const kind = r.agentChat ? "Agents" : r.direct ? "People" : "Groups";
    return (
      (filter === "All" || filter === kind) &&
      r.name.toLowerCase().includes(search.trim().toLowerCase())
    );
  });
  const dm = creating === "dm";
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [shared, list] = useState<AgentSummary[]>([]);
  useEffect(() => {
    if (!dm) return;
    const controller = new AbortController();
    fetch("/agents?shared=1", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const rows = await res.json();
        if (!controller.signal.aborted) list(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail("Couldn’t load shared agents.");
      });
    return () => controller.abort();
  }, [dm]);
  // Reset the creation form when the user enters a chat.
  function enter(id: string) {
    show(false);
    create(null);
    fail("");
    open(id);
  }
  if (manage)
    return (
      <MyAgents
        open={enter}
        back={() => {
          show(false);
          refresh();
        }}
      />
    );
  return (
    <main class="inbox rooms chats">
      <header>
        <h1>Chats</h1>
        <button
          class="round"
          aria-label="Refresh chats"
          title="Refresh chats"
          onClick={refresh}
        >
          <Icon name="refresh" />
        </button>
        <button
          class="round"
          aria-label="My profile"
          title={me.name + " · Profile"}
          onClick={profile}
        >
          <Portrait name={me.name} />
        </button>
      </header>
      <div class="finder">
        <Icon name="search" />
        <input
          type="search"
          aria-label="Search chats"
          value={search}
          placeholder="Search chats"
          onInput={(e) => find(e.currentTarget.value)}
        />
      </div>
      <div class="filters">
        {["All", "Groups", "People", "Agents"].map((f) => (
          <button aria-pressed={filter === f} onClick={() => choose(f)}>
            {f}
          </button>
        ))}
      </div>
      <div class="shortcuts">
        <button
          onClick={() => {
            fail("");
            create(dm ? null : "dm");
          }}
        >
          <Icon name="new" />
          {dm ? "Cancel" : "New chat"}
        </button>
        <button
          onClick={() => {
            fail("");
            create(creating === "group" ? null : "group");
          }}
        >
          <Icon name="group" />
          {creating === "group" ? "Cancel" : "New group"}
        </button>
        <button
          onClick={() => {
            create(null);
            show(true);
          }}
        >
          <Icon name="bot" />
          My agents
        </button>
      </div>
      <div class="reviews chatRows">
        {dm && (
          <AgentButtons
            agents={[...shared, ...rooms.flatMap((r) => r.directory)]}
            open={enter}
          />
        )}
        {creating && (
          <form
            key={creating}
            class="review notes"
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              fail("");
              try {
                const result = dm
                  ? await submit("/direct", {
                      phone: new FormData(e.currentTarget).get("phone"),
                    })
                  : await submit("/rooms", {
                      name: new FormData(e.currentTarget).get("name"),
                    });
                enter(result.id);
              } catch (err) {
                fail((err as Error).message);
              } finally {
                wait(false);
              }
            }}
          >
            {dm ? (
              <>
                <label>
                  Recipient mobile number
                  <input
                    name="phone"
                    type="tel"
                    pattern="[6-9][0-9]{9}"
                    required
                    maxLength={10}
                    placeholder="10 digits"
                    autoFocus
                  />
                </label>
                <small>
                  Start a private chat with another registered user.
                </small>
              </>
            ) : (
              <>
                <label>
                  Group name
                  <input
                    name="name"
                    required
                    maxLength={60}
                    placeholder="Festival Committee"
                    autoFocus
                  />
                </label>
                <small>
                  You’ll be the first group admin. Tap the group name to add
                  people and agents.
                </small>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div class="reviewActions">
              <button disabled={busy} class="primary">
                {dm ? "Start chat" : "Create group"}
              </button>
            </div>
          </form>
        )}
        {!rooms.length && !creating && (
          <p>
            No chats yet. Start a private chat, create a group, or open an
            invitation.
          </p>
        )}
        {rooms.length > 0 && !visible.length && !creating && (
          <p>No chats match this search or filter.</p>
        )}
        {visible.map((r) => (
          <button
            class="roomRow"
            key={r.id}
            aria-current={r.id === active ? "true" : undefined}
            onClick={() => enter(r.id)}
          >
            <Portrait name={r.name} />
            <span class="rowDetails">
              <span class="rowTop">
                <strong>{r.name}</strong>
                {r.agentChat && <em>AI</em>}
                {r.lastTime && <time>{chatDate(r.lastTime, true)}</time>}
              </span>
              <span class="snippet">
                {r.lastSender === me.id
                  ? "You: "
                  : !r.agentChat && !r.direct && r.lastName
                    ? r.lastName + ": "
                    : ""}
                {r.last?.includes("#/join/")
                  ? "Group invitation"
                  : r.last ||
                    (r.agentChat
                      ? "Private agent chat"
                      : r.direct
                        ? "Direct message"
                        : r.people + (r.people === 1 ? " member" : " members"))}
              </span>
            </span>
          </button>
        ))}
      </div>
    </main>
  );
}

// Manage people and the signed-in owner's agents for a single room.
export function RoomSettings({
  room,
  me,
  back,
  refresh,
  leave,
  open,
}: {
  room: Room;
  me: User;
  back: () => void;
  refresh: () => void;
  leave: () => void;
  open: (id: string) => void;
}) {
  const [info, set] = useState<RoomInfo>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const path = "/rooms/" + room.id;
  const owner = room.role === "owner";
  // Fetch current roles after any update from another owner.
  async function load() {
    const res = await fetch(path);
    if (!res.ok) throw Error("Couldn’t load members.");
    set(await res.json());
  }
  useEffect(() => {
    load().catch(() =>
      fail("Couldn’t load members. Reopen group info to retry."),
    );
  }, [room.directory]);
  // Ask for confirmation on changes that remove access or grant ownership.
  async function change(action: string, value?: string, prompt?: string) {
    if (busy || (prompt && !confirm(prompt))) return;
    wait(true);
    fail("");
    try {
      await submit(path, { action, value });
      if (action === "leave") {
        leave();
        return;
      }
      refresh();
      await load();
      return true;
    } catch (err) {
      fail((err as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main class="inbox rooms">
      <header>
        <button onClick={back} aria-label="Back to chat">
          <Icon name="back" />
        </button>
        <div>
          <h1>Group info</h1>
          <small>{room.name}</small>
        </div>
      </header>
      {error && (
        <div class="roomError" role="alert">
          {error}
        </div>
      )}
      <div class="reviews">
        {info && (
          <>
            <h3>People · {info.members.length}</h3>
            {owner && (
              <div class="review notes">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    if (
                      await change(
                        "add",
                        String(new FormData(form).get("phone")),
                      )
                    )
                      form.reset();
                  }}
                >
                  <label>
                    Member mobile number
                    <input
                      name="phone"
                      type="tel"
                      inputMode="numeric"
                      pattern="[6-9][0-9]{9}"
                      required
                      maxLength={10}
                      placeholder="10 digits"
                    />
                  </label>
                  <button disabled={busy}>Add</button>
                </form>
                <small>New members can read earlier messages.</small>
              </div>
            )}
            <div class="review">
              {info.members.map((person) => (
                <div class="person" key={person.id}>
                  <div>
                    <strong>
                      {person.name}
                      {person.id === me.id ? " (you)" : ""}
                    </strong>
                    <small>
                      {person.role === "owner" ? "Group admin" : "Member"}
                    </small>
                  </div>
                  {owner && person.role === "member" && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() =>
                          change(
                            "promote",
                            person.id,
                            "Make " +
                              person.name +
                              " a group admin? Only they can step down.",
                          )
                        }
                      >
                        Make admin
                      </button>
                      <button
                        class="danger"
                        disabled={busy}
                        onClick={() =>
                          change(
                            "remove",
                            person.id,
                            "Remove " + person.name + " from this group?",
                          )
                        }
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
            {owner && <ExternalInvite room={room} />}
            <h3>Agents · {info.agents.length}</h3>
            <div class="review">
              <small>
                {info.agents.length
                  ? "Mention an agent to ask it something. It sees recent messages here and your earlier questions to it."
                  : "No agents in this group."}
              </small>
              {[
                ...info.directory,
                ...info.ownAgents.filter((a) => !info.agents.includes(a.id)),
              ].map((a) => {
                const present = info.agents.includes(a.id);
                const manage =
                  owner && info.ownAgents.some((b) => b.id === a.id);
                if (!present && !manage) return null;
                return (
                  <div class="person" key={a.id}>
                    <div>
                      <strong>{a.handle}</strong>
                      <small>
                        {a.name}
                        {manage ? " · Yours" : ""}
                      </small>
                    </div>
                    {manage && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          change(
                            present ? "removeAgent" : "addAgent",
                            a.id,
                            present
                              ? "Remove " + a.handle + " from this group?"
                              : undefined,
                          )
                        }
                      >
                        {present ? "Remove agent" : "Add agent"}
                      </button>
                    )}
                  </div>
                );
              })}
              {owner && !info.ownAgents.length && (
                <small>
                  Each group admin can add their own agent. Promote its owner to
                  bring another agent here.
                </small>
              )}
            </div>
            {room.agents.length > 0 && (
              <AgentButtons agents={room.directory} open={open} />
            )}
            {owner && (
              <div class="review notes">
                <form
                  key={room.name}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void change(
                      "rename",
                      String(new FormData(e.currentTarget).get("name")),
                    );
                  }}
                >
                  <label>
                    Group name
                    <input
                      name="name"
                      required
                      maxLength={60}
                      defaultValue={room.name}
                    />
                  </label>
                  <button disabled={busy}>Rename</button>
                </form>
              </div>
            )}
            <div class="reviewActions">
              {owner && (
                <button
                  disabled={busy}
                  onClick={() =>
                    change(
                      "stepDown",
                      undefined,
                      "Step down as admin and remove your agents from this group?",
                    )
                  }
                >
                  Step down as admin
                </button>
              )}
              <button
                class="declined"
                disabled={busy}
                onClick={() =>
                  change(
                    "leave",
                    undefined,
                    "Exit this group and remove any agents you own here?",
                  )
                }
              >
                Exit group
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
