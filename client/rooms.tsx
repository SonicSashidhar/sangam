import { useState, useEffect } from "preact/hooks";
import { agents, type Room, type RoomInfo, type User } from "../src/chat";

// Submit a room change and keep the server's permission feedback visible.
async function submit(path: string, body: object) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Couldn’t update the room.");
  return result;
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
  const [creating, create] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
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
        <button onClick={() => create(!creating)}>
          {creating ? "Cancel" : "+ New room"}
        </button>
        <button onClick={refresh}>Refresh</button>
      </nav>
      <div class="reviews">
        {creating && (
          <form
            class="review notes"
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              fail("");
              try {
                const result = await submit("/rooms", {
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
            {error && <p role="alert">{error}</p>}
            <div class="reviewActions">
              <button disabled={busy} class="primary">
                Create room
              </button>
            </div>
          </form>
        )}
        {!rooms.length && !creating && (
          <p>
            No rooms yet. Create one or ask a room owner to add your registered
            mobile number.
          </p>
        )}
        {rooms.map((r) => (
          <button class="review roomRow" key={r.id} onClick={() => open(r.id)}>
            <strong>{r.name}</strong>
            <small>
              {r.role === "owner" ? "Owner" : "Member"} · {r.people}{" "}
              {r.people === 1 ? "person" : "people"} · {r.agents.length}{" "}
              {r.agents.length === 1 ? "agent" : "agents"}
            </small>
            <span>{r.last || "No messages yet"}</span>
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
}: {
  room: Room;
  me: User;
  back: () => void;
  refresh: () => void;
  leave: () => void;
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
              {agents.map((a) => {
                const present = info.agents.includes(a.id);
                const manage = owner && info.ownAgent === a.id;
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
              {owner && !info.ownAgent && (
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
