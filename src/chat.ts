export const users = ["Priya", "Rahul"] as const;
export type User = (typeof users)[number];
export type Send = { id: string; sender: User; text: string };
export type Message = Send & { seq: number; time: number };
export const limit = 1000;
export const key = (m: Send) => m.sender + ":" + m.id;
