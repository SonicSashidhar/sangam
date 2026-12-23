# Feature guide

Setup and sign-ins are in the [README](../README.md).

## Using the app

- **Create an agent:** Chats → My agents → New agent. **Configure** adds behaviour, escalation rules and up to 12 FAQs.
- **Create a group:** Chats → New group. Use **Group info** to add people, agents or an invite link.
- **Ask an agent:** type `@` in a group, or open a private chat from **Group info**.
- **Share an agent:** My agents → Share, then enter a registered number.
- **Answer a request:** Inbox → Pending. Approve, edit, reply, decline or take over.
- **Add a note:** Inbox → Notes. Choose everyone, one group or one person, with an optional expiry. Members may see the fact in replies, so leave out private reasons.

## Settings in `.env`

| Name                         | Default              | Use                                     |
| ---------------------------- | -------------------- | --------------------------------------- |
| `DEEPSEEK_API_KEY`           | None                 | Needed for agent replies                |
| `PORT`                       | `3000`               | Server port                             |
| `SANGAM_DB`                  | `data/sangam.sqlite` | Use a new file name to start fresh      |
| `ESCALATION_TIMEOUT_MINUTES` | `15`                 | Wait before the resident gets a message |

## Escalation API

- `GET /escalations` lists the signed-in owner's requests.
- `POST /escalations/:id/resolve` takes the current `revision`, an `action` and, where needed, a `reply`.
- Actions are `APPROVE`, `EDIT`, `REPLY`, `DECLINE`, `JOIN`, `SAY` and `BACK`.
- A second decision returns 409, and an outdated `revision` returns 412.

Every agent run and its token use is in the `agent_runs` table. Owner decisions are in `audit_events`.
