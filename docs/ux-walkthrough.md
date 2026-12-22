# UX walkthrough, v0.15

Nine changes to existing screens. No new features, no server or database changes. Every option was judged at 360 × 640 with the demo data. "Chosen" pictures come from the finished app, so they include the other changes too.

**Undo everything:** `git switch codex/v0.14`

**Undo one change:** run the command under it. Each command was tried in a spare copy of the project. If you undo several, go from the last change to the first.

## 1. One header style everywhere

![Header options](ux/1-header.png)

- **Problem:** chats had a white header, while Inbox, Group info and My agents had a dark green one. Opening them felt like leaving the app.
- **Options:** A, white header with the old tabs. B, underlined tabs. C, tabs that match the filter chips in the chat list.
- **Chosen: C.** People have already used those chips on the first screen. A left two green tab styles in the app, and B added a third.
- **Undo:** `git revert a1ed255 7af5ab2 2771db6 4f9f918`. This also undoes change 5, because they share a line.

## 2. Approve comes first

![Review button options](ux/2-review-buttons.png)

- **Problem:** Take over, the rarer choice, sat above Approve.
- **Options:** A, Take over as a link below. B, a 2 × 2 grid. C, Approve on its own row with the rest below.
- **Chosen: C.** The usual answer is the largest target, and Decline is far from it. A hid a key human-in-the-loop action. B gave Decline the same weight as Approve, right beside it.
- **Undo:** `git revert 94a6bb4`

## 3. Say who a request is waiting for

![Waiting options](ux/3-waiting.png)

- **Problem:** "Awaiting review" doesn't say who has to act, and it looked like part of the message.
- **Options:** A, tighter lines. B, a divider with the status below the time. C, one tinted strip.
- **Chosen: C.** It reads "Waiting for the owner", or "Waiting for you" for the owner, with the action beside it. It is easy to spot while scrolling. A kept the vague words, and B looked like a second message.
- **Undo:** `git revert d5fa12f`

## 4. Show the agent hint when it matters

![Agent hint](ux/4-agent-hint.png)

- **Problem:** every group had a permanent line saying agents can search the group's messages. It took space and overstated it: agents get recent messages plus that person's own past questions.
- **Options (compared without mock-ups):** keep it and correct it, move it to Group info only, or show it while mentioning an agent.
- **Chosen:** show it while mentioning, with a longer version in Group info. You see it just before you share something. The newest message now also stays visible as the message box grows.
- **Trade-off:** people who never mention an agent only see it in Group info.
- **Undo:** `git revert a91d32e`

## 5. Agent settings: Save always in reach

![Agent form options](ux/5-agent-form.png)

- **Problem:** Remove FAQ looked like the main button, and Save was below up to twelve FAQs. Going back lost edits without a warning.
- **Options:** A, a fixed Save bar. B, Save in the header. C, Remove beside each label.
- **Chosen: A.** Save sits near the thumb with Cancel beside it. B is harder to reach one-handed. C put Remove almost on top of the field.
- **Also:** long purpose text wraps, and leaving with unsaved edits asks first. No field is covered when the phone keyboard is open.
- **Undo:** `git revert a1ed255 7af5ab2 2771db6`

## 6. Compact notes

![Notes options](ux/6-notes.png)

- **Problem:** note cards had different widths, and Delete was bigger than the note.
- **Options:** A, full width with the large button. B, one row with a quiet Delete. C, B with the list above the form.
- **Chosen: B.** More notes fit on a screen. C pushes the form further down with every note, and adding one is the main job here.
- **Undo:** `git revert d4e863e`

## 7. Editable boxes look editable

![Fields](ux/7-fields.png)
![Desktop](ux/7-desktop.png)

- **Problem:** the suggested reply was grey, like a locked field, so an owner might not realise they can edit it. On a computer, cards stretched across the whole screen.
- **Options (compared without mock-ups):** add an "Edit" label, or make all fields white with one border.
- **Chosen:** white fields. No extra words, and it matches the sign-in form. Cards are now 640 px wide at most.
- **Undo:** `git revert 72fbd89`

## 8. People first in Group info

![Group info options](ux/8-group-info.png)

- **Problem:** you had to scroll past Rename and other forms to see who is in the group.
- **Options:** A, people first, then the forms. B, people and agents first, all forms last.
- **Chosen: a mix.** Adding a person sits with People, and Rename moves to the end. A kept Rename too high. B hid Add, the first thing you need in a new group. "Make group admin" is now "Make admin", so it fits on one line.
- **Undo:** `git revert fef77d5`

## 9. Sign-in describes the app

![Sign-in](ux/9-sign-in.png)

- **Problem:** it said "Join the society chat" and named Gulmohar Heights, but the app also hosts shops, classes and clinics.
- **Options (wording only):** name every kind of group, or describe the app in one line.
- **Chosen:** one line. It also explains that a new number creates an account.
- **Undo:** `git revert d5fc6a2`

## Left alone

- **Chat list:** search, filters and shortcuts take about a third of a small screen. Hiding any of them makes a common action harder to find.
- **Working indicator while an agent replies:** useful, but it is a new feature.

## Checks

After each change: type check, build and the browser tests for the screens (17 of 18). On the final version: all 18 browser tests, including a new check for the unsaved-edits prompt, and all 42 server tests. No paid evals were run, because prompts and server code did not change.
