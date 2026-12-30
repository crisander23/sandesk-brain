# Sandesk Brain

A project brain for coding agents. It is a [Claude Code](https://code.claude.com) plugin that gives the agent two things it loses between sessions:

- **Linked notes** for what the code cannot say: rules, features, decisions and why. They are normal Markdown files with `[[links]]`, so Obsidian can open them too.
- **A code map** of which file uses which. It is read from the real files each time, so it does not get old.

Everything stays on your computer. The tool has no packages to install, uses no internet, and needs no account.

## Install

You need [Node.js](https://nodejs.org) 20 or newer. In Claude Code:

```
/plugin marketplace add crisander23/sandesk-brain
/plugin install sandesk-brain@sandesk
```

Then open a project and say **"make a brain for this project"**. After that, the agent looks things up before larger work and updates the notes after a change.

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
```

When a note names a file in backticks, such as `src/pay.js`, the two are connected. If that file changes later, `check` says that the note must be read again.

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
