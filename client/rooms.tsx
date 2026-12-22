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
  open,
  refresh,
  profile,
  me,
}: {
  rooms: Room[];
  open: (id: string) => void;
  refresh: () => void;
  profile: () => void;
  me: User;
}) {
  const [creating, create] = useState<"group" | "dm" | null>(null);
  const [manage, show] = useState(false);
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
  }, [dm, rooms]);
  if (manage)
    return (
      <MyAgents
        open={open}
        back={() => {
          show(false);
          refresh();
        }}
      />
    );
  return (
    <main class="inbox rooms">
      <header>
        <div>
          <h1>Rooms</h1>
          <small>Sangam</small>
        </div>
        <button aria-label="My profile" onClick={profile}>
          {me.name} · Profile
        </button>
      </header>
      <nav>
        <button
          onClick={() => {
            fail("");
            create(creating === "group" ? null : "group");
          }}
        >
          {creating === "group" ? "Cancel" : "+ New room"}
        </button>
        <button
          onClick={() => {
            fail("");
            create(dm ? null : "dm");
          }}
        >
          {dm ? "Cancel" : "New DM"}
        </button>
        <button onClick={refresh}>Refresh</button>
      </nav>
      <div class="reviews">
        {!creating && <button onClick={() => show(true)}>My agents</button>}
        {dm && (
          <AgentButtons
            agents={[...shared, ...rooms.flatMap((r) => r.directory)]}
            open={open}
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
                open(result.id);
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
                  Room name
                  <input
                    name="name"
                    required
                    maxLength={60}
                    placeholder="Festival Committee"
                    autoFocus
                  />
                </label>
                <small>
                  You’ll be the first owner. Tap the room name to add people and
                  agents.
                </small>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div class="reviewActions">
              <button disabled={busy} class="primary">
                {dm ? "Start chat" : "Create room"}
              </button>
            </div>
          </form>
        )}
        {!rooms.length && !creating && (
          <p>
            No rooms yet. Start a DM, create a group, or open an invitation.
          </p>
        )}
        {rooms.map((r) => (
          <button class="review roomRow" key={r.id} onClick={() => open(r.id)}>
            <strong>{r.name}</strong>
            <small>
              {r.agentChat ? (
                "Private agent chat"
              ) : r.direct ? (
                "Direct message"
              ) : (
                <>
                  {r.role === "owner" ? "Owner" : "Member"} · {r.people}{" "}
                  {r.people === 1 ? "person" : "people"} · {r.agents.length}{" "}
                  {r.agents.length === 1 ? "agent" : "agents"}
                </>
              )}
            </small>
            <span>
              {r.last?.includes("#/join/")
                ? "Group invitation"
                : r.last || "No messages yet"}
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
      fail("Couldn’t load members. Reopen room info to retry."),
    );
  }, [room]);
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
          ←
        </button>
        <div>
          <h1>Room info</h1>
          <small>{room.name}</small>
        </div>
      </header>
      {error && (
        <div class="roomError" role="alert">
          {error}
        </div>
      )}
      <div class="reviews">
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
                Room name
                <input
                  name="name"
                  required
                  maxLength={60}
                  defaultValue={room.name}
                />
              </label>
              <button disabled={busy}>Rename</button>
            </form>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                if (
                  await change("add", String(new FormData(form).get("phone")))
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
        {owner && <ExternalInvite room={room} />}
        {info && (
          <>
            <h3>People · {info.members.length}</h3>
            <div class="review">
              {info.members.map((person) => (
                <div class="person" key={person.id}>
                  <div>
                    <strong>
                      {person.name}
                      {person.id === me.id ? " (you)" : ""}
                    </strong>
                    <small>
                      {person.role === "owner" ? "Owner" : "Member"}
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
                              " an owner? Only they can step down.",
                          )
                        }
                      >
                        Make owner
                      </button>
                      <button
                        class="danger"
                        disabled={busy}
                        onClick={() =>
                          change(
                            "remove",
                            person.id,
                            "Remove " + person.name + " from this room?",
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
            <h3>Agents · {info.agents.length}</h3>
            <div class="review">
              {!info.agents.length && <small>No agents in this room.</small>}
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
                              ? "Remove " + a.handle + " from this room?"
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
                  Each owner can add their own agent. Promote its owner to bring
                  another agent here.
                </small>
              )}
            </div>
            <div class="reviewActions">
              {owner && (
                <button
                  disabled={busy}
                  onClick={() =>
                    change(
                      "stepDown",
                      undefined,
                      "Step down and remove your agents from this room?",
                    )
                  }
                >
                  Step down
                </button>
              )}
              <button
                class="declined"
                disabled={busy}
                onClick={() =>
                  change(
                    "leave",
                    undefined,
                    "Leave this room and remove any agents you own here?",
                  )
                }
              >
                Leave room
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
