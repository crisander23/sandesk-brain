# Sandesk Brain

**Your AI agent forgets your project after every session. Give it a brain.**

Sandesk Brain remembers your rules, features and decisions, and knows which files and functions use each other. Your agent looks things up before it changes your code, and it can warn you about what may break.

![The Neurons view of a small coffee shop project, with a switch to the Office view. The Payments note is open, and lines go to the notes and the code file it connects to.](docs/graph.png)

- **Free and open source**, with no account
- **Private:** your notes and code are read on your own computer, and nothing is uploaded by this tool
- **Reads 9 kinds of code:** JavaScript, TypeScript, Vue, Svelte, Python, PHP, Java, C# and Go
- **Works with many agents:** Claude Code, and others that can run commands, such as Codex, Cursor, GitHub Copilot and Gemini CLI

## Install

You need [Node.js](https://nodejs.org) 20 or newer. Pick your agent:

### Claude Code

**1.** Type these two lines in Claude Code, one at a time:

```
/plugin marketplace add crisander23/sandesk-brain
```

```
/plugin install sandesk-brain@sandesk
```

**2.** Start a new session in your project and say:

> Make a brain for this project

That's it. Your agent reads the project and writes the first notes.

### Codex, Cursor, GitHub Copilot and others

You also need [Git](https://git-scm.com).

**1.** Open a terminal in the main folder of your project and run:

```
npx -y github:crisander23/sandesk-brain init
```

```
npx -y github:crisander23/sandesk-brain agents
```

**2.** Tell your agent:

> Read AGENTS.md, then write the notes of the project brain

### Gemini CLI

Do the same, but use `agents gemini` in the second line, and say "Read GEMINI.md" to your agent.

## See it work

You want to change the payment code. The agent asks the brain first:

```text
> impact src/payments.js

Reasons in this file (1):
- line 4: the bank sends the same payment twice when it is slow, so we check the number first.

Uses it directly, sure (2):
- src/orders.js
- src/pages/checkout.js

Farther away, sure (2):
- src/pages/kitchen.js
- src/server.js

Notes to read:
- Orders (note, Features): An order is saved before it is paid, so nothing gets lost.
- Payments (note, Features): The bank can send the same payment twice, so we check the number first.
```

It can ask about one function too. The number is the line:

```text
> impact isPaidBefore

Uses it directly, sure (2):
- src/orders.js: finishOrder:31
- src/payments.js: pay:12
```

Now it knows why the strange check is there, and which pages to test after the change.

## Two ways to look at your brain

Open `brain/graph.html` and switch at the top left. It remembers your choice. In the sidebar you can search (press `/`), open a group to see its notes, or hide it with the eye.

- **Neurons:** a night view. Every note is a cell, every code file is a ring, and small lights travel along the connections.
- **Office:** a day view. Every folder of notes is a room, every note is a desk with an agent, and every code file is a cabinet. More papers or a taller cabinet means more connections. A red **!** means the note is older than its code.

![The office view of a small coffee shop project. Rooms for Start, Rules, Features, Decisions and Lessons have a desk for each note, two file rooms have cabinets, and trees stand around the office.](docs/office.png)

Click a desk to read its note and see what it connects to.

**The helper brings what you search for.** Type a word and press Enter. The helper in the yellow shirt walks to the right room, taps the agent at the desk, and gives you the note. For code, he takes the file out of the cabinet. He stays still if your computer is set to show less motion.

![The helper in a yellow shirt taps an agent at a desk in the Lessons room.](docs/helper.png)

## With and without the brain

![Bars that compare tokens to read. Read one function: 2,900 without the brain, 100 with it. Find out who uses a function: 26,400 with search and opening the files, 150 with search only, 125 with the brain.](docs/compare.svg)

| Tokens to read, middle value | phpMyAdmin, 617 files | npm, 109 files |
|---|---|---|
| Read one function: the whole file | 2,900 | 740 |
| Read one function: **with the brain** | **100** | **180** |
| Who uses a function: search, then open the files | 26,400 | 3,900 |
| Who uses a function: search only | 150 | 120 |
| Who uses a function: **with the brain** | **125** | **120** |

**A plain search can be just as short.** But it only shows lines with the same word. The brain also names the functions that use it, says which ones are sure, shows what is farther away, and lists the notes to read.

These numbers count text, with 40 random functions in each project. They are not a test of how well an agent works, and your project will differ. The brain's own instructions cost about 1,500 tokens in a session that uses them in Claude Code, or about 400 in `AGENTS.md`. Try it on your own code, from a copy of this repository:

```
node tests/compare.mjs path/to/your/code
```

## It learns while you work

1. **Before a change,** your agent sees lessons from before, so it does not make the same mistake again.
2. **After a change,** `changes` checks everything it edited:

```text
> changes

2 code files changed since the last commit.

Lessons from before (1):
- Two saves: Saving in two steps lost data when the disk was full, so save in one step.

Changed (2):
- src/db.js: save:1, extra (new):12

Removed (1):
- src/db.js: load. The name is still in src/api.js:1

Used by, not changed, sure (1):
- src/api.js: go:2

Tests to run (1):
- tests/api.test.js

Notes that may be wrong now (1):
- Disk (note, Features)
```

3. **At the end,** if the work made notes old, the brain reminds your agent once to correct them, and to save new rules, decisions or lessons.

The reminder at the end is automatic in Claude Code. Other agents get the same steps as an instruction in `AGENTS.md`. To turn the reminder off, add `"remind": false` to `brain/brain.json`.

## What you can say to your agent

- "What does the brain say about payments?"
- "What may break if I change this file?"
- "Which functions use this one?"
- "Remember that we only use one bank, and why."
- "Check my change with the brain."
- "Save this as a lesson, so we don't try it again."
- "Check the brain and fix old notes."
- "Build the graph." Then open `brain/graph.html` in your browser and choose **Neurons** or **Office**.

## How it works

1. **Notes** hold what the code cannot say: rules, features, decisions and why. They are normal Markdown files with `[[links]]`, so Obsidian can open them too.
2. **The code map** shows which file uses which, and which function uses which. It is read from your real files each time, so it does not get old.
3. **Old notes get noticed.** When a note names a file in backticks, such as `src/pay.js`, the two are connected. If the file changes later, `check` says that the note must be read again.

### Reasons in the code

Start a comment with `WHY:` to keep a reason next to the code it explains:

```js
// WHY: the bank sends the same payment twice when it is slow,
// so we check the number first. See [[Payments]].
```

The brain can search these reasons and shows them before a change. `[[Payments]]` connects the file to that note. It also works with `# WHY:` in Python and PHP, and in `/* */` and `<!-- -->` comments.

## Commands

Your agent runs these for you. You can also run them yourself.

| Command | Answer |
|---|---|
| `find <words>` | Notes, code files and reasons about a topic |
| `show <name>` | One note or file, and everything it connects to |
| `impact <file>` | What may break when this file changes, and which notes to read |
| `impact <function>` | Which functions use this one. If two files have it, write `impact file#function` |
| `changes` | What your edits since the last commit touch: users, removed names, tests and notes. `changes main` compares with a branch |
| `code <function>` | Only the lines of that function, not the whole file |
| `path <a> <b>` | How two things are connected |
| `check` | Broken links, lonely notes, and notes that are older than their code |
| `ok <note>` | The note is still right after its code changed |
| `build` | Save the state and make `brain/graph.html`, with the Neurons and Office views |
| `init` | Make a brain in a new project |
| `agents` | Let any AI agent use this brain |
| `connect <app>` | Which notes to copy to a note app, such as Notion |

Answers are short, so your agent uses fewer tokens. Add `--all` for the full lists.

After you run `agents`, your project has its own copy of the tool:

```
node brain/tool/brain.mjs find payment
```

## Connect your notes to Notion or Obsidian

This is optional.

- **Obsidian:** choose "Open folder as vault" and pick the `brain` folder. That's all.
- **Notion:** connect Notion to your AI agent first (in Claude, that is the Notion connector). Then say:

  > Copy the brain to Notion

  Your agent shows what it will copy and waits for your yes. Next time, it copies only the notes that changed. Other note apps work the same way, if your agent can connect to them.

The brain in your project stays the main copy. This tool never asks for your Notion password or key, and it keeps the page links in `brain/apps.json`, which is not saved in Git.

## Update

- **Claude Code:** run `claude plugin marketplace update sandesk`, then `claude plugin update sandesk-brain@sandesk` in a terminal, and restart Claude Code.
- **Other agents:** run the `agents` line from the install again.

## Good to know

<details>
<summary>What it adds to your project</summary>

```
brain/
  brain.json      the name, the code folders, and what to ignore
  Start Here.md   the first note
  Rules/ Features/ Decisions/ Lessons/
  state.json      remembers the code as it was when each note was written
  graph.html      made by "build", not saved in Git
  apps.json       links to your copies in note apps, only if you use them, not saved in Git
  tool/           a copy of the tool, only if you ran "agents"
```

`agents` also adds a short part to `AGENTS.md` or `GEMINI.md`. The rest of that file stays as it is.

</details>

<details>
<summary>What it can and cannot see</summary>

- The code map reads JavaScript, TypeScript, Vue, Svelte, Python, PHP, Java, C# and Go. Other languages can still have notes.
- "sure" means one file imports the other, or uses a name from it by the rules of the language, such as a class in the same Java package. "guess" means they are old scripts without imports that only share a name, so look at the file first. In the graph, guesses are dashed lines.
- For functions, "guess" also means that something has a method with that name, but the tool cannot tell what the thing is. Functions inside another function count as part of the outer one.
- It reads imports with simple patterns, not a full compiler. It can miss a connection that is only made while the program runs.
- The first run on a big project can take some seconds, because it reads every code file. After that it remembers the files that did not change. Add `--fresh` to read everything again.
- Both views show the 400 most connected code files. The commands use all of them.

</details>

<details>
<summary>Privacy and safety</summary>

- The tool has no other packages and uses no internet once it is installed. Your AI agent is separate: what it reads from the brain goes to its own AI service, like the rest of your code.
- To be fast, it keeps the code map of bigger projects in the cache folder of your own user, never in the project. That has names, links and `WHY:` comments, not your full code. Maps that are not used for 30 days are removed. Set `SANDESK_BRAIN_CACHE=off` to turn it off.
- Notes go to an app such as Notion only when you ask for it.
- Do not write passwords or keys in the notes. They are saved with your project.
- In Claude Code, the plugin prints one line at the start of a session if the project has a brain. At the end, it may remind your agent once about old notes. Both have only numbers, never text from the project.

</details>

## Test

```
node --test
```

## License

[MIT](LICENSE). Free to use, change and share, also in products you sell. Keep the copyright and license text with it.
