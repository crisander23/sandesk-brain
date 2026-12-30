# Sandesk Brain

A project brain for coding agents. It works with any AI agent that can run commands, and it is also a [Claude Code](https://code.claude.com) plugin. It gives the agent two things it loses between sessions:

- **Linked notes** for what the code cannot say: rules, features, decisions and why. They are normal Markdown files with `[[links]]`, so Obsidian can open them too.
- **A code map** of which file uses which. It is read from the real files each time, so it does not get old.

Everything stays on your computer. The tool has no other packages, uses no internet once it is installed, and needs no account.

## Install

You need [Node.js](https://nodejs.org) 20 or newer.

### Claude Code

```
/plugin marketplace add crisander23/sandesk-brain
/plugin install sandesk-brain@sandesk
```

Then open a project and say **"make a brain for this project"**. After that, the agent looks things up before larger work and updates the notes after a change.

### Codex, Cursor, GitHub Copilot, Gemini CLI and other agents

You also need [Git](https://git-scm.com). In the main folder of your project, run:

```
npx -y github:crisander23/sandesk-brain init
npx -y github:crisander23/sandesk-brain agents
```

Then ask your agent: **"Read AGENTS.md, then write the notes of the project brain."**

`agents` puts a copy of the tool in `brain/tool`, so it works without internet from then on. It also adds a short part to `AGENTS.md`, a file that many agents read by themselves. The rest of that file stays as it is. Gemini CLI reads `GEMINI.md`, so use `agents gemini` for it. If your agent reads neither, tell it to read `AGENTS.md`.

After an update of Sandesk Brain, run `agents` again.

## What the agent can ask

| Command | Answer |
|---|---|
| `find <words>` | Notes and code files about a topic |
| `show <name>` | One note or file, and everything it connects to |
| `impact <file>` | What may break when this file changes, and which notes to read |
| `path <a> <b>` | How two things are connected |
| `check` | Broken links, lonely notes, and notes that are older than their code |
| `ok <note>` | The note is still right after its code changed |
| `build` | Save the state and make `brain/graph.html`, a graph you can click |
| `init` | Make a brain in a new project |
| `agents` | Let any AI agent use this brain |

You can run them yourself, and so can any other agent that can use a terminal:

```
node scripts/brain.mjs find payment --root ../my-project
```

## What it adds to a project

```
brain/
  brain.json      the name, the code folders, and what to ignore
  Start Here.md   the first note
  Rules/ Features/ Decisions/
  state.json      remembers the code as it was when each note was written
  graph.html      made by "build", not saved in Git
  tool/           a copy of the tool, only if you ran "agents"
```

When a note names a file in backticks, such as `src/pay.js`, the two are connected. If that file changes later, `check` says that the note must be read again.

## Reasons in the code

Start a comment with `WHY:` to keep a reason next to the code it explains:

```js
// WHY: the bank sends the same payment twice when it is slow,
// so we check the number first. See [[Payments]].
```

`find` searches these reasons, `show` and `impact` list them with their line numbers, and `[[Payments]]` connects the file to that note. It also works in Python with `# WHY:`, and in `/* */` and `<!-- -->` comments.

## Good to know

- The code map reads JavaScript, TypeScript, Vue, Svelte and Python. Other languages can still have notes.
- It reads imports with simple patterns, not a full compiler. It can miss a connection that is only made while the program runs.
- Each connection between code files has a label. `(sure)` means one file imports the other. `(guess)` means they are old scripts without imports that only share a name, so look at the file first. In the graph, guesses are dashed lines.
- The first run on a big project can take some seconds, because it reads every code file.
- The graph shows the 400 most connected code files. The commands use all of them.
- At the start of a session, the plugin prints one line if the project has a brain. That line has only numbers, never text from the project.
- Do not write passwords or keys in the notes. They are saved with your project.

## Test

```
node --test
```

## License

[MIT](LICENSE). Free to use, change and share, also in products you sell. Keep the copyright and license text with it.
