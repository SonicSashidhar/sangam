import type { Language } from "./language.ts";

export type User = {
  id: string;
  name: string;
  phone: string;
  language: Language;
};
export type Send = {
  id: string;
  text: string;
  live?: number;
  detailFor?: number;
  shareAgent?: string | null;
};
export type Message = Send & {
  room: string;
  sender: string;
  name: string;
  agent: string | null;
  replyTo: number | null;
  declined: number;
  event?: "JOIN" | "SAY" | "BACK";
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
export type ReviewCommand = (
  | Resolution
  | { action: "JOIN" }
  | { action: "BACK" }
  | { action: "SAY"; reply: string }
) & { revision?: number };
export type Review = {
  chatRef: string | null;
  roomName: string;
  id: number;
  status: "OPEN" | "TIMED_OUT" | "TAKEN_OVER" | "CLOSED";
  agent: string;
  handle: string;
  requester: string;
  question: string;
  reason: string;
  created: number;
  summary: string;
  draft: string;
  revision: number;
  details: { name: string; text: string; resident: boolean }[];
  sent: string | null;
  actor: string | null;
  action: Resolution["action"] | null;
  history: { actor: string; action: string; time: number }[];
};

export type Note = {
  id: number;
  scope: "agent" | "room" | "user";
  resident: string | null;
  person: string | null;
  text: string;
  created: number;
  expires: number | null;
};

export type AgentId = string;
export type AgentSummary = { id: string; handle: string; name: string };
export type InboxSignal = { count: number; agents: AgentSummary[] };

// Use the same boundaries for routing and removing the addressed handle.
export function mentionPattern(handle: string) {
  return new RegExp("(?:^|\\s)" + handle + "(?=$|[\\s,.!?:;])", "gi");
}

// Match complete room handles, ignoring emails, unknown names and repeated mentions.
export function targets(text: string, agents: AgentSummary[]) {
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
  directory: AgentSummary[];
  people: number;
  last: string | null;
  lastTime: number | null;
  lastSender: string | null;
  lastName: string | null;
  firstSeq: number | null;
};
export type Person = { id: string; name: string; role: Room["role"] };
export type RoomInfo = {
  members: Person[];
  agents: AgentId[];
  directory: AgentSummary[];
  ownAgents: AgentSummary[];
};
