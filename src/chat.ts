export type User = { id: string; name: string; phone: string };
export type Send = { id: string; text: string; detailFor?: number };
export type Message = Send & {
  room: string;
  sender: string;
  name: string;
  agent: string | null;
  replyTo: number | null;
  declined: number;
  reviewer: string | null;
  waiting: string | null;
  quote: string | null;
  seq: number;
  time: number;
};
export const limit = 1000;
// Scope client message IDs to their sender when merging chat updates.
export const key = (m: Message) => m.sender + ":" + m.id;

export type Resolution =
  | { action: "APPROVE" }
  | { action: "EDIT" | "REPLY" | "DECLINE"; reply: string };
export type Review = {
  chatRef: string | null;
  roomName: string;
  id: number;
  status: "OPEN" | "CLOSED";
  agent: string;
  requester: string;
  question: string;
  reason: string;
  created: number;
  summary: string;
  draft: string;
  details: string[];
  sent: string | null;
  actor: string | null;
  action: Resolution["action"] | null;
};

export type Note = {
  id: number;
  scope: "agent" | "room";
  text: string;
  created: number;
  expires: number | null;
};

export const agents = [
  { id: "society", handle: "@Society", name: "Society Sahayak" },
  { id: "maintenance", handle: "@Maintenance", name: "Maintenance Helpdesk" },
] as const;
export type AgentId = (typeof agents)[number]["id"];
export type InboxSignal = { count: number; agent: AgentId };

// Use the same boundaries for routing and removing the addressed handle.
export function mentionPattern(handle: string) {
  return new RegExp("(?:^|\\s)" + handle + "(?=$|[\\s,.!?:;])", "gi");
}

// Match complete room handles, ignoring emails, unknown names and repeated mentions.
export function targets(text: string) {
  return agents.filter((a) => mentionPattern(a.handle).test(text));
}

export const demoRoom = "sharma-general-store";
export type Room = {
  direct: boolean;
  agentChat: AgentId | null;
  id: string;
  name: string;
  role: "owner" | "member";
  agents: AgentId[];
  people: number;
  last: string | null;
};
export type Person = { id: string; name: string; role: Room["role"] };
export type RoomInfo = {
  members: Person[];
  agents: AgentId[];
  ownAgent?: AgentId;
};
