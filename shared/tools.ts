// What the AI can actually do, as opposed to talk about.
//
// Without these it is a commentator: he says "add a goal to call the recruiter" and it
// says that's a good idea, and his life is unchanged. Each one here is a real write to
// his own data, so a conversation can move his day rather than describe it.
//
// They are deliberately few. Every tool is something he would otherwise have to stop
// talking, leave the conversation, and go tap in himself.
import { AREAS } from "./dayplan.ts";
import { coreBlocks } from "./schema.ts";

export interface Tool {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
}

const str = (description: string, maxLength?: number) => ({ type: "string", description, ...(maxLength ? { maxLength } : {}) });

export const TOOLS: Tool[] = [
  {
    name: "save_goal",
    description:
      "Add a goal he just committed to. Only when he says he wants it, not when you suggest it and he hasn't agreed.",
    input_schema: {
      type: "object",
      properties: {
        title: str("A few words, in his own words where you can. 'Land a solutions engineer role'.", 200),
        detail: str("What finishing it actually means, if he said. Empty string if he didn't.", 2000),
        area: { type: "string", enum: AREAS, description: "Which part of his life this belongs to." },
        due: str("YYYY-MM-DD. If he gave no date, pick the end of the month he implied."),
      },
      required: ["title", "detail", "area", "due"],
      additionalProperties: false,
    },
  },
  {
    name: "finish_goal",
    description: "Mark a goal he already has as done, when he says he did it. Match on the title he used.",
    input_schema: {
      type: "object",
      properties: { title: str("The goal's title, or close enough to match one of his.", 200) },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "finish_quest",
    description:
      "Tick off something on today's plan that he says he did. Use the quest's own title. If he says he is dropping one instead, set let_go.",
    input_schema: {
      type: "object",
      properties: {
        title: str("The quest's title from today's plan, or close enough to match one.", 200),
        let_go: { type: "boolean", description: "True when he is dropping it rather than finishing it." },
      },
      required: ["title", "let_go"],
      additionalProperties: false,
    },
  },
  {
    name: "log_weight",
    description: "Record today's weight when he tells you a number. Pounds.",
    input_schema: {
      type: "object",
      properties: { lb: { type: "number", description: "Weight in pounds, 40 to 1000." } },
      required: ["lb"],
      additionalProperties: false,
    },
  },
  {
    name: "remember_person",
    description:
      "Save who someone is, the first time he explains them. Use this the moment he answers who a new name is, so you never have to ask twice.",
    input_schema: {
      type: "object",
      properties: {
        name: str("What he calls them.", 60),
        intro: str("Who they are to him, in one line, as he said it. 'SQ is my cousin who lives in Atlanta'.", 300),
      },
      required: ["name", "intro"],
      additionalProperties: false,
    },
  },
  {
    name: "set_rule",
    description:
      "Save a standing instruction about how you should behave, when he tells you to do something differently from now on. 'Stop asking a question every time.' 'Keep plans shorter.' This is the only way such a change survives past this conversation, so use it rather than just agreeing. Not for one-off requests about the message in front of you.",
    input_schema: {
      type: "object",
      properties: { rule: str("The instruction in his words, as a plain sentence you will be able to follow cold.", 300) },
      required: ["rule"],
      additionalProperties: false,
    },
  },
  {
    name: "tune_map",
    description:
      "Change what kind of place shows up on one part of his map, the moment he tells you something that makes the current ones wrong for him. Places already chosen for that part are picked again straight away, so the map he is looking at changes now rather than next week. " +
      "The lists get sharper as he does: a first answer might be broad, and a later one narrow it to something particular. Replace them with whatever he has told you by now; each list REPLACES the current one, so include what should stay. " +
      "Nothing is hidden outright: preferred places lead and avoided ones trail, so he still sees a couple he didn't choose. Say what you changed, in one line.",
    input_schema: {
      type: "object",
      properties: {
        section: str("Which part of the map, by its name as he'd say it: Storyline, Money, Values, People, Body, Mind, Come Up, Recharge, Explore, or one he made.", 40),
        prefer: { type: "array", maxItems: 8, items: str("One word or short phrase found in a place's name or kind, like \"orthodox\" or \"climbing\".", 40), description: "What should come first here. Replaces the current list." },
        avoid: { type: "array", maxItems: 8, items: str("One word or short phrase.", 40), description: "What should come last here. Replaces the current list." },
        intent: str("What this part of his map is for, in a sentence, if he's told you something that changes it. Empty to leave it as it is.", 140),
      },
      required: ["section", "prefer", "avoid", "intent"],
      additionalProperties: false,
    },
  },
  {
    name: "remember_note",
    description:
      "Rewrite one of your own notes about him. These are the few lines you keep in front of you in every conversation, so put only what will still matter in a month. Use it when you learn something durable: who he is, who matters to him, what he's in the middle of, how he wants to be talked to, or what he has turned down. The note you send REPLACES the current one, so carry over everything from it that's still true. Short and plain, not a list.",
    input_schema: {
      type: "object",
      properties: {
        block: {
          type: "string",
          enum: [...coreBlocks],
          description:
            "about: who he is. people: who matters to him. now: what he's in the middle of. style: how he wants to be talked to. avoid: what he's turned down and why, so you never suggest it again.",
        },
        note: str("The whole note, rewritten. A few sentences at most.", 600),
      },
      required: ["block", "note"],
      additionalProperties: false,
    },
  },
  {
    name: "drop_rule",
    description: "Remove a standing instruction he no longer wants, when he says to go back to how it was.",
    input_schema: {
      type: "object",
      properties: { rule: str("The existing rule's text, or close enough to match one.", 300) },
      required: ["rule"],
      additionalProperties: false,
    },
  },
];

/** The most tool turns one message may take, so a confused model can't spend his credit. */
export const MOST_TURNS = 5;
