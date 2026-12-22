import { useState, useEffect } from "preact/hooks";
import type { AgentSummary } from "../src/chat";
import { submit } from "./invites";

// Keep unpublished agents in a private list until the owner adds them from Room info.
export function MyAgents({ back }: { back: () => void }) {
  const [items, set] = useState<AgentSummary[]>([]);
  const [editing, edit] = useState<AgentSummary>();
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
  if (editing)
    return (
      <Editor
        agent={editing}
        finish={(name) => {
          if (name)
            set((rows) =>
              rows.map((a) => (a.id === editing.id ? { ...a, name } : a)),
            );
          edit(undefined);
        }}
      />
    );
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
            <button
              disabled={creating}
              aria-label={"Configure " + a.handle}
              onClick={() => edit(a)}
            >
              Configure
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}

type Config = {
  name: string;
  purpose: string;
  behaviour: string;
  escalation_rules: string;
  faqs: { question: string; answer: string }[];
};
// Load only the selected agent and keep edits local until the owner saves.
function Editor({
  agent,
  finish,
}: {
  agent: AgentSummary;
  finish: (name?: string) => void;
}) {
  const path = "/agents/" + agent.id;
  const [config, set] = useState<Config>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    fetch(path)
      .then(async (r) => {
        if (!r.ok) throw Error();
        const { handle, ...data } = await r.json();
        set(data);
      })
      .catch(() => fail("Couldn’t open agent settings."));
  }, []);
  return (
    <main class="inbox rooms">
      <header>
        <button
          disabled={busy}
          aria-label="Back to my agents"
          onClick={() => finish()}
        >
          ←
        </button>
        <div>
          <h1>Configure agent</h1>
          <small>{agent.handle} · Permanent handle</small>
        </div>
      </header>
      <div class="reviews">
        {!config && <p>{error || "Loading…"}</p>}
        {config && (
          <form
            class="review notes agentForm"
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              fail("");
              try {
                const result = await submit(path, config, "PUT");
                finish(result.name);
              } catch (e) {
                fail((e as Error).message);
              } finally {
                wait(false);
              }
            }}
          >
            <label>
              Name
              <input
                required
                maxLength={60}
                value={config.name}
                onInput={(e) => set({ ...config, name: e.currentTarget.value })}
              />
            </label>
            <label>
              Purpose
              <input
                required
                maxLength={400}
                value={config.purpose}
                onInput={(e) =>
                  set({ ...config, purpose: e.currentTarget.value })
                }
              />
            </label>
            <label>
              Behaviour
              <textarea
                maxLength={500}
                rows={3}
                value={config.behaviour}
                placeholder="Use short, friendly answers."
                onInput={(e) =>
                  set({ ...config, behaviour: e.currentTarget.value })
                }
              />
            </label>
            <label>
              Escalation rules
              <textarea
                maxLength={500}
                rows={3}
                value={config.escalation_rules}
                placeholder="Ask me before changing a class time."
                onInput={(e) =>
                  set({ ...config, escalation_rules: e.currentTarget.value })
                }
              />
            </label>
            <h2>FAQs · {config.faqs.length}/12</h2>
            <small>
              Active notes take priority. Missing facts go to you for review.
            </small>
            {config.faqs.map((faq, i) => (
              <div class="faq">
                <label>
                  Question {i + 1}
                  <input
                    required
                    maxLength={120}
                    value={faq.question}
                    onInput={(e) => {
                      const question = e.currentTarget.value;
                      set({
                        ...config,
                        faqs: config.faqs.map((f) =>
                          f === faq ? { ...f, question } : f,
                        ),
                      });
                    }}
                  />
                </label>
                <label>
                  Answer {i + 1}
                  <textarea
                    required
                    rows={3}
                    maxLength={500}
                    value={faq.answer}
                    onInput={(e) => {
                      const answer = e.currentTarget.value;
                      set({
                        ...config,
                        faqs: config.faqs.map((f) =>
                          f === faq ? { ...f, answer } : f,
                        ),
                      });
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    set({
                      ...config,
                      faqs: config.faqs.filter((f) => f !== faq),
                    })
                  }
                >
                  Remove FAQ {i + 1}
                </button>
              </div>
            ))}
            {config.faqs.length < 12 && (
              <button
                type="button"
                onClick={() =>
                  set({
                    ...config,
                    faqs: [...config.faqs, { question: "", answer: "" }],
                  })
                }
              >
                + Add FAQ
              </button>
            )}
            {error && <p role="alert">{error}</p>}
            <div class="reviewActions">
              <button disabled={busy}>Save changes</button>
              <button type="button" disabled={busy} onClick={() => finish()}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
