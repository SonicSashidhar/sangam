import { useState, useEffect } from "preact/hooks";
import type { AgentSummary } from "../src/chat";
import { submit } from "./invites";

// Keep unpublished agents in a private list until the owner adds them from Room info.
export function MyAgents({ back }: { back: () => void }) {
  const [items, set] = useState<AgentSummary[]>([]);
  const [creating, create] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    fetch("/agents")
      .then(async (r) => {
        if (!r.ok) throw Error();
        set(await r.json());
      })
      .catch(() => fail("Couldn’t load your agents."));
  }, []);
  return (
    <main class="inbox rooms">
      <header>
        <button aria-label="Back to rooms" onClick={back}>
          ←
        </button>
        <h1>My agents</h1>
      </header>
      <div class="reviews">
        {!creating && <button onClick={() => create(true)}>+ New agent</button>}
        {creating && (
          <form
            class="review notes agentForm"
            onSubmit={async (e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              wait(true);
              fail("");
              try {
                const agent = await submit("/agents", data);
                set((current) => [...current, agent]);
                create(false);
              } catch (e) {
                fail((e as Error).message);
              } finally {
                wait(false);
              }
            }}
          >
            <h2>New agent</h2>
            <label>
              Name
              <input
                name="name"
                required
                maxLength={60}
                placeholder="Study Desk"
              />
            </label>
            <label>
              Handle
              <input
                name="handle"
                required
                autoCapitalize="none"
                maxLength={25}
                placeholder="@StudyDesk"
              />
            </label>
            <small>
              Permanent · 3–24 letters, digits or underscores. Start with a
              letter.
            </small>
            <label>
              Purpose
              <input
                name="purpose"
                required
                maxLength={400}
                placeholder="Help students with class schedules"
              />
            </label>
            <div class="reviewActions">
              <button disabled={busy}>Create agent</button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  create(false);
                  fail("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
        {error && <div role="alert">{error}</div>}
        <small>
          Agents start private. Open Room info in a group you own to add one.
        </small>
        {items.map((a) => (
          <div class="review" key={a.id}>
            <strong>{a.name}</strong>
            <small>{a.handle}</small>
          </div>
        ))}
      </div>
    </main>
  );
}
