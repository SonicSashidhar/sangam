export type User = { id: string; name: string; phone: string };
export type Send = { id: string; text: string; detailFor?: number };
export type Message = Send & {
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
