import { useEffect, useState } from "preact/hooks";
import {
  type AgentSummary,
  type Note,
  type Person,
  type Room,
} from "../src/chat";

const date = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "short",
});

// Manage the current owner's private notes outside the shared chat stream.
export function Notes({
  agent,
  choices,
  select,
  room,
  refresh,
}: {
  agent: AgentSummary;
  choices: AgentSummary[];
  select: (id: string) => void;
  room: Room;
  refresh: () => void;
}) {
  const [chats, list] = useState<{ id: string; name: string }[]>([]);
  const [id, choose] = useState(room.id);
  useEffect(() => {
    fetch("/direct/agent?agent=" + agent.id)
      .then(async (res) => {
        if (res.ok) list(await res.json());
      })
      .catch(() => list([]));
  }, []);
  const [people, meet] = useState<Person[]>([]);
  useEffect(() => {
    fetch("/rooms/" + room.id)
      .then(async (res) => {
        if (res.ok) meet((await res.json()).members);
      })
      .catch(() => meet([]));
  }, []);
  const selected = chats.find((c) => c.id === id);
  return (
    <div class="reviews">
      {choices.length > 1 && (
        <label class="review notes">
          Agent
          <select
            value={agent.id}
            onChange={(e) => select(e.currentTarget.value)}
          >
            {choices.map((a) => (
              <option value={a.id}>{a.handle}</option>
            ))}
          </select>
        </label>
      )}
      {!!chats.length && (
        <div class="review notes">
          <label>
            Note destination
            <select value={id} onChange={(e) => choose(e.currentTarget.value)}>
              <option value={room.id}>Group · {room.name}</option>
              {chats.map((c) => (
                <option value={c.id}>
                  Private · {c.name} · {c.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <NoteEditor
        key={id}
        agent={agent}
        refresh={refresh}
        room={selected ?? room}
        personal={!!selected}
        people={selected ? [] : people}
      />
    </div>
  );
}

// Recreate the form when switching recipients so a draft cannot cross scopes.
function NoteEditor({
  agent,
  room,
  refresh,
  personal,
  people,
}: {
  agent: AgentSummary;
  room: { id: string; name: string };
  refresh: () => void;
  personal: boolean;
  people: Person[];
}) {
  const [notes, set] = useState<Note[]>();
  const [busy, wait] = useState(false);
  const [notice, say] = useState("");
  const [error, fail] = useState("");
  // Keep the form intact until the server confirms the change.
  async function request(path = "/notes", options?: RequestInit) {
    say("");
    wait(true);
    fail("");
    try {
      const response = await fetch(
        path + "?room=" + encodeURIComponent(room.id) + "&agent=" + agent.id,
        options,
      );
      if (response.status === 401) {
        refresh();
        return;
      }
      if (!response.ok) throw Error();
      const rows: Note[] = await response.json();
      set(personal ? rows.filter((n) => n.scope !== "agent") : rows);
      if (options)
        say(options.method === "POST" ? "Note saved." : "Note deleted.");
      return true;
    } catch {
      fail("Couldn’t update notes. Check your connection and try again.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void request();
  }, []);
  // Drop expired rows while this tab stays open.
  useEffect(() => {
    const next = Math.min(...(notes ?? []).map((n) => n.expires ?? Infinity));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () =>
        set((current) =>
          current?.filter((n) => !n.expires || n.expires > Date.now()),
        ),
      Math.min(next - Date.now(), 2147483647),
    );
    return () => clearTimeout(timer);
  }, [notes]);
  return (
    <div>
      <form
        class="review notes"
        onSubmit={async (e) => {
          e.preventDefault();
          say("");
          const form = e.currentTarget;
          const data = new FormData(form);
          const text = String(data.get("text")).trim();
          if (!text) return fail("Enter a note.");
          const scope = String(data.get("scope"));
          const until = data.get("until");
          const expires = until ? Date.parse(until + ":00+05:30") : null;
          if (expires !== null && !(expires > Date.now()))
            return fail("Choose a future time in IST.");
          if (
            await request("/notes", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...(scope.startsWith("user:")
                  ? { scope: "user", resident: scope.slice(5) }
                  : { scope }),
                text,
                expires,
              }),
            })
          )
            form.reset();
        }}
      >
        <small>{room.name}</small>
        <h2>Private notes · {agent.handle}</h2>
        {personal ? (
          <small>
            Only this resident’s private chat with this agent can use these
            facts. Avoid sensitive details.
          </small>
        ) : (
          <small>
            Only you see these notes. The agent can share facts in chat, and
            group members see its replies. Leave out personal details.
          </small>
        )}
        <label>
          Applies to
          <select name="scope">
            {!personal && <option value="agent">All conversations</option>}
            <option value="room">
              {personal ? "Private DM" : "This group"} · {room.name}
            </option>
            {people.map((p) => (
              <option value={"user:" + p.id}>
                Only {p.name} · all chats with {agent.handle}
              </option>
            ))}
          </select>
        </label>
        <label>
          Note
          <textarea
            name="text"
            required
            maxLength={500}
            rows={3}
            placeholder={
              personal
                ? "Your documents were received. Inspection is pending."
                : agent.id === "maintenance"
                  ? "The repair desk opens at 10 AM today."
                  : agent.id !== "society"
                    ? "Add a temporary update."
                    : "The clubhouse stays open until 11 PM today."
            }
          />
        </label>
        <label>
          Expires (IST, optional)
          <input name="until" type="datetime-local" />
        </label>
        {notice && <div role="status">{notice}</div>}
        {error && <p role="alert">{error}</p>}
        <div class="reviewActions">
          <button class="primary" disabled={busy || !notes}>
            Save note
          </button>
          {error && (
            <button type="button" disabled={busy} onClick={() => request()}>
              Reload
            </button>
          )}
        </div>
      </form>
      <h3>Active notes {notes && "· " + notes.length}</h3>
      {!notes
        ? "Loading…"
        : notes.length === 0
          ? "No active notes."
          : notes.map((n) => (
              <article class="review" key={n.id}>
                <strong>
                  {n.scope === "room"
                    ? personal
                      ? "Private DM"
                      : "This group"
                    : n.scope === "user"
                      ? "Only " + n.person
                      : "All conversations"}
                </strong>
                <p>{n.text}</p>
                <small>
                  {n.expires
                    ? "Expires " + date.format(n.expires) + " IST"
                    : "No expiry"}
                </small>
                <div class="reviewActions">
                  <button
                    class="declined"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Delete this note?"))
                        void request("/notes/" + n.id, { method: "DELETE" });
                    }}
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
    </div>
  );
}
