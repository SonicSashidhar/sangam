import { useState, useEffect } from "preact/hooks";
import type { AgentSummary } from "../src/chat";
import { Icon } from "./chat-ui";
import { submit } from "./invites";

// Open one private thread per person and agent from a card, the directory or My agents.
export function AgentChatButton({
  id,
  open,
  label = "Chat with agent",
}: {
  id: string;
  open: (id: string) => void;
  label?: string;
}) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  return (
    <>
      <button
        disabled={busy}
        onClick={async () => {
          wait(true);
          fail("");
          try {
            open((await submit("/direct/agent", { agent: id })).id);
          } catch (e) {
            fail((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        {label}
      </button>
      {error && <small role="alert">{error}</small>}
    </>
  );
}

// Reuse the human DM and the same message ID if a share acknowledgement is lost.
function ShareAgent({
  agent,
  open,
  cancel,
}: {
  agent: AgentSummary;
  open: (id: string) => void;
  cancel: () => void;
}) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [id] = useState(() => crypto.randomUUID());
  return (
    <form
      class="notes"
      onSubmit={async (e) => {
        e.preventDefault();
        const phone = String(new FormData(e.currentTarget).get("phone"));
        wait(true);
        fail("");
        try {
          const direct = await submit("/direct", { phone });
          await submit("/messages?room=" + direct.id, {
            id,
            text: "Shared " + agent.handle,
            shareAgent: agent.id,
          });
          open(direct.id);
        } catch (e) {
          fail((e as Error).message);
        } finally {
          wait(false);
        }
      }}
    >
      <label>
        Recipient mobile number
        <input
          name="phone"
          type="tel"
          required
          pattern="[6-9][0-9]{9}"
          maxLength={10}
          disabled={busy}
        />
      </label>
      <small>
        Send {agent.handle} in a DM. This gives the recipient ongoing access to
        chat with the agent privately. You can’t revoke this share yet.
      </small>
      {error && <p role="alert">{error}</p>}
      <div class="reviewActions">
        <button disabled={busy}>Send agent</button>
        <button type="button" disabled={busy} onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// Give owners private access before publishing to a group or sharing with someone.
export function MyAgents({
  back,
  open,
}: {
  back: () => void;
  open: (id: string) => void;
}) {
  const [items, set] = useState<AgentSummary[]>([]);
  const [sharing, share] = useState<string>();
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
        <button aria-label="Back to chats" onClick={back}>
          <Icon name="back" />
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
          Agents start private. Chat, share with one person or add an agent to a
          group you own from Group info.
        </small>
        {items.map((a) => (
          <div class="review" key={a.id}>
            <strong>{a.name}</strong>
            <small>{a.handle}</small>
            {sharing === a.id ? (
              <ShareAgent
                agent={a}
                open={open}
                cancel={() => share(undefined)}
              />
            ) : (
              <div class="reviewActions">
                <AgentChatButton id={a.id} label="Chat" open={open} />
                <button disabled={creating} onClick={() => share(a.id)}>
                  Share
                </button>
                <button
                  disabled={creating}
                  aria-label={"Configure " + a.handle}
                  onClick={() => edit(a)}
                >
                  Configure
                </button>
              </div>
            )}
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
  const [saved, keep] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    fetch(path)
      .then(async (r) => {
        if (!r.ok) throw Error();
        const { handle, ...data } = await r.json();
        set(data);
        keep(JSON.stringify(data));
      })
      .catch(() => fail("Couldn’t open agent settings."));
  }, []);
  // Ask before leaving with edits that were never saved.
  function leave() {
    if (
      !config ||
      JSON.stringify(config) === saved ||
      confirm("Discard your changes to " + agent.handle + "?")
    )
      finish();
  }
  return (
    <main class="inbox rooms">
      <header>
        <button disabled={busy} aria-label="Back to my agents" onClick={leave}>
          <Icon name="back" />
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
              <textarea
                required
                rows={2}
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
                  class="quiet danger"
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
                class="quiet"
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
            <div class="reviewActions saveBar">
              <button class="primary" disabled={busy}>
                Save changes
              </button>
              <button type="button" disabled={busy} onClick={leave}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
