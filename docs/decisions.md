# Design decisions

## Stack

- **Fastify and TypeScript:** small, checks incoming data, and shares types with the client.
- **Preact and plain CSS:** adds about 5 KB compressed, against 69 KB for React. That matters on a slow phone.
- **Server-sent events:** chat mostly needs server-to-phone updates, and missed messages replay on reconnect. WebSockets would add little.
- **SQLite:** no setup, and a reply and its audit entry save together. The trade-off is one server process per database.
- **DeepSeek Flash, called directly:** about 80 lines of loop. The Claude Agent SDK got 24 of 38 test questions right against 88 of 95, at three times the cost.

## Chat

- **Save before confirming:** each message has an ID from the phone, so a retry never creates a duplicate.
- **Only the @mentioned agent answers:** routing is predictable and costs nothing. Agent replies never trigger other agents.
- **Invites work for one phone number:** safer for a society than an open link, but slower for large groups.
- **Agent DMs are private:** owners see only the requests sent to them, not the whole chat.

## Agent

- **One AI call decides and replies:** it answers, escalates or refuses. An earlier word filter blocked correct replies, so meaning is left to the model.
- **Facts need a source:** an FAQ, an active note, or a reply the owner wrote or approved. The server checks that the source exists, not that the answer matches it.
- **Newest owner reply wins:** older replies about the same request are ignored.
- **Short context:** the last 10 group messages and five exchanges with that person. This keeps cost low.
- **Up to three chat searches:** results stopped improving clearly after three. Search matches words, so it can miss synonyms.
- **Code detects the language:** more reliable than asking the model. It can miss Hinglish without common words, and treats all Devanagari as Hindi.

## Asking the owner

- **An escalation is its own record:** its state is separate from the chat, so it survives restarts and can be audited.
- **Approved text is sent exactly:** no second AI call can change it.
- **Takeover starts only from an escalation:** it pauses the agent for one person, not the group.
- **Handing back closes the request if the owner replied:** one button instead of two. Asking a question and then handing back also closes it.
- **A late request stays open:** the resident gets one message after 15 minutes, and the owner can still answer.
- **Notes beat the FAQ:** a note for one person beats a group note, which beats a note for everyone. The FAQ itself never changes.
