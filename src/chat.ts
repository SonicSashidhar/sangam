export type User = { id: string; name: string; phone: string };
export type Send = { id: string; text: string };
export type Message = Send & {
  sender: string;
  name: string;
  agent: string | null;
  replyTo: number | null;
  seq: number;
  time: number;
};
export const limit = 1000;
export const key = (m: Message) => m.sender + ":" + m.id;
