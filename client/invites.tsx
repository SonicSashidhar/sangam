import { useState, useEffect } from "preact/hooks";
import type { Room } from "../src/chat";

// Surface the server's feedback on room and invitation actions.
export async function submit(path: string, body: object, method = "POST") {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Couldn’t update the group.");
  return result;
}

// Preserve the invitation through sign-in using the URL fragment.
async function makeLink(
  room: string,
  recipient: { direct: string } | { phone: string },
) {
  const { token } = await submit("/invites", { room, ...recipient });
  return location.origin + "/#/join/" + token;
}

// Prepare a link for a specific mobile number without sending anything externally.
export function ExternalInvite({ room }: { room: Room }) {
  const [link, set] = useState("");
  const [notice, say] = useState("");
  const [busy, wait] = useState(false);
  return (
    <details class="review notes">
      <summary>Invite by link</summary>
      <small>Only the person signing in with this number can join.</small>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          say("");
          set("");
          try {
            set(
              await makeLink(room.id, {
                phone: String(new FormData(e.currentTarget).get("phone")),
              }),
            );
          } catch (err) {
            say((err as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          Invitee mobile number
          <input
            type="tel"
            pattern="[6-9][0-9]{9}"
            name="phone"
            required
            disabled={busy}
            onInput={() => {
              set("");
              say("");
            }}
            maxLength={10}
          />
        </label>
        <button disabled={busy}>Get link</button>
      </form>
      {link && (
        <>
          <input
            readOnly
            aria-label="Invite link"
            value={link}
            onFocus={(e) => e.currentTarget.select()}
          />
          <div class="reviewActions">
            <button
              disabled={busy}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  say("Link copied.");
                } catch {
                  say("Select the link above to copy it.");
                }
              }}
            >
              Copy link
            </button>
            <a
              class="wa"
              href={
                "https://wa.me/?text=" +
                encodeURIComponent("Join " + room.name + " on Sangam\n" + link)
              }
              target="_blank"
              rel="noreferrer"
            >
              Share on WhatsApp
            </a>
          </div>
        </>
      )}
      <button
        class="danger"
        disabled={busy}
        onClick={async () => {
          if (
            !confirm(
              "Revoke all unused invitations for this group, including those sent by other group admins?",
            )
          )
            return;
          wait(true);
          try {
            await submit("/rooms/" + room.id, { action: "revokeInvites" });
            set("");
            say("Invitations revoked.");
          } catch (err) {
            say((err as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        Revoke all links
      </button>
      {notice && <p role="status">{notice}</p>}
    </details>
  );
}

// Offer only groups owned by the sender inside a two-person conversation.
export function DirectInvite({
  groups,
  direct,
  prepare,
  disabled,
}: {
  groups: Room[];
  direct: string;
  prepare: (text: string) => void;
  disabled: boolean;
}) {
  const [expanded, show] = useState(false);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  if (!groups.length) return null;
  return (
    <div class="directInvite">
      <button
        disabled={disabled || busy}
        onClick={() => {
          show(!expanded);
          fail("");
        }}
      >
        {expanded ? "Cancel" : "Invite to group"}
      </button>
      {expanded && (
        <div class="picker">
          {groups.map((group) => (
            <button
              key={group.id}
              disabled={busy || disabled}
              onClick={async () => {
                wait(true);
                fail("");
                try {
                  const url = await makeLink(group.id, { direct });
                  prepare("Join " + group.name + " on Sangam\n" + url);
                  show(false);
                } catch (err) {
                  fail((err as Error).message);
                } finally {
                  wait(false);
                }
              }}
            >
              {group.name}
            </button>
          ))}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}

// Only turn a Sangam invite into a local action, never arbitrary message HTML.
export function MessageText({ text }: { text: string }) {
  const match = text.match(
    /(?:^|\s)https?:\/\/[^/\s]+\/(#\/join\/[a-f0-9-]{36})$/,
  );
  if (!match) return <>{text}</>;
  return (
    <>
      {text.slice(0, match.index)}
      <a class="openInvite" href={match[1]}>
        View invitation →
      </a>
    </>
  );
}

// Preview the verified group name after sign-in before joining as a member.
export function JoinInvite({
  token,
  done,
}: {
  token: string;
  done: (id?: string) => void;
}) {
  const [info, set] = useState<{ name: string; inviter: string }>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const path = "/invites/" + token;
  useEffect(() => {
    fetch(path)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw Error(data.error);
        set(data);
      })
      .catch((err) => fail(err.message));
  }, [token]);
  return (
    <main class="inbox rooms">
      <header>
        <h1>Group invitation</h1>
      </header>
      <div class="reviews">
        <div class="review">
          {info ? (
            <>
              <h2>{info.name}</h2>
              <p>
                {info.inviter} invited you to join as a member. Members can read
                earlier messages.
              </p>
            </>
          ) : (
            !error && "Checking invitation…"
          )}
          {error && <p role="alert">{error}</p>}
          <div class="reviewActions">
            <button disabled={busy} onClick={() => done()}>
              Cancel
            </button>
            {info && (
              <button
                class="primary"
                disabled={busy}
                onClick={async () => {
                  wait(true);
                  try {
                    const { id } = await submit(path, {});
                    done(id);
                  } catch (err) {
                    fail((err as Error).message);
                  } finally {
                    wait(false);
                  }
                }}
              >
                Join group
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
