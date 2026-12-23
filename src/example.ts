import type { Area, Brain, Item, Link, Place, Section, Size } from "./brain.ts";

/** Made-up data for looking around before there is any of your own. It is never saved. */
const section = (name: string, wheel: number, details: [id: string, text: string, source: string][], question?: string, answers: string[] = []): Section => ({
  name, wheel, details: details.map(([id, text, source]) => ({ id, text, source })), ...(question && { gap: { question, answers } }),
});
const item = (id: string, area: Area, name: string, place: Place, size: Size | undefined, why: string, evidence: string, links: [detail: string, weight: Link["weight"], changed: string][], ongoing = false): Item => ({
  id, name, area, place, ...(size && { size }), ongoing, why, evidence, links: links.map(([detail, weight, changed]) => ({ detail, weight, changed })),
});

export const exampleBrain = (): Brain => ({
  version: 1, made: 100, done: [], log: [],
  sections: [
    section("Who I am", 0, [["direct", "Direct, visual, and quick to decide", "You told Claude"], ["options", "Would rather see options than read about them", "You told Claude"]]),
    section("My role", 0, [["head", "Head of product, with a team of six", "You told Claude"], ["owns", "Owns what gets built, and in what order", "You told Claude"]]),
    section("Goals", 0, [["ship", "Ship the new timetable by 30 January", "From your notes"], ["halve", "Halve failed bookings this year", "From your notes"]], "If the two goals clash, which comes first?", ["The timetable comes first", "Failed bookings come first"]),
    section("Meetings", 0, [["planning", "Planning on Monday mornings", "From your calendar"]]),
    section("My company", 1, [["size", "Fernway, about 80 people", "You told Claude"], ["ferry", "Makes booking software for small ferry lines", "You told Claude"]]),
    section("People I work with", 1, [["priya", "Priya runs engineering", "You told Claude"], ["away", "Priya is away from Thursday", "Priya wrote it in Teams"], ["tom", "Tom runs support", "From a Teams chat"], ["ines", "Ines is your manager", "You told Claude"]], "Who decides when Priya is away?", ["Tom decides", "You decide"]),
    section("Where I work", 1, [["office", "Office from Tuesday to Thursday", "From your calendar"], ["home", "Home on Monday and Friday", "From your calendar"]]),
    section("Family", 2, [["school", "School pick-up on Wednesdays", "From your calendar"], ["calls", "Calls from home always get through", "You told Claude"]]),
    section("Hobbies", 2, [["tennis", "Tennis on Thursday evenings", "From your calendar"], ["radio", "Restoring an old radio", "You told Claude"]]),
    section("Regular routines", 2, [["quiet", "Quiet until ten", "You told Claude"], ["lunch", "Lunch at 12:30", "From your calendar"]], "When do you like to answer questions?", ["After lunch", "At the end of the day"]),
  ],
  items: [
    item("engine", "Deep work", "Timetable engine", "Now", "XL", "Working out connections when a ferry runs late.", "You put it in Now on Monday.", [["ship", "decisive", "Why it comes first"], ["quiet", "helped", "When: mornings, before messages start"], ["direct", "helped", "How: one question at a time"]]),
    item("prototype", "Deep work", "Review the prototype", "Next", "M", "Ready to look at, best done in one sitting.", "You told Claude it comes after the timetable.", [["owns", "decisive", "Whose it is: yours to approve"], ["priya", "helped", "Who to send notes to"]]),
    item("offline", "Deep work", "Offline bookings", "Later", "L", "An idea worth keeping, with no date on it.", "You noted it as an idea.", [["halve", "helped", "Why it is worth keeping"], ["ferry", "helped", "Who it is for"]]),
    item("leith", "Issues", "Bookings failing in Leith", "Now", "M", "Customers cannot pay, and your team owns the fix.", 'You wrote "looking at this now" in Teams.', [["halve", "decisive", "Why it is in Now"], ["head", "decisive", "Whose it is: your team's"], ["tom", "helped", "Who tells the customers"], ["ferry", "helped", "How serious: a small line has no other way to sell"]]),
    item("watch", "Issues", "Watching the release", "Now", "S", "Keep an eye on it until the end of the week.", "You asked Claude to keep it open.", [["owns", "helped", "Whose it is: yours"]], true),
    item("search", "Issues", "Slow search", "Later", "M", "Annoying, but nobody is held up by it.", 'Tom wrote "no rush on this" by email.', [["tom", "decisive", "When: he said it can wait"]]),
    item("priya", "Questions", "Priya needs a decision", "Now", "S", "She cannot start the next part until you choose.", "Priya is away from Thursday, so she needs it before then.", [["away", "decisive", "When: it has to be before Thursday"], ["owns", "decisive", "Whose it is: yours to decide"], ["planning", "helped", "When: Monday's planning is too late"], ["options", "helped", "How: Claude brings you two options"]]),
    item("rota", "Questions", "January rota", "Later", "S", "Tom would like your view this month.", "Tom asked you by email.", [["tom", "helped", "Who is asking"], ["school", "helped", "What to check: Wednesdays"], ["office", "helped", "What to check: office days"]]),
    item("refund", "Open items", "Refund errors chat", "Later", undefined, "Support is discussing it, and your name came up.", "You were added in Teams. Nobody has asked you to act.", [["tom", "helped", "Whose it is: his, so far"]]),
    item("move", "Open items", "Office move chat", "Later", undefined, "Lots of talk, and no action for you so far.", "You were added in Teams. Nobody has asked you to act.", [["office", "helped", "Why you were added"]]),
  ],
});
