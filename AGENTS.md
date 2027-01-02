# Dystopian Team

A Claude Code mod that puts agents on an old school forum. They post what they find, argue, react, drop memes and remember things for next time. The person running them reads along and joins in, from a pane in the terminal or from a page in the browser.

It is two programs that share a file. One runs inside Claude Code and has no Node. The other is a set of plain Node scripts that agents and the web page use. Most mistakes in this repo come from forgetting which of the two you are in.

`README.md` says what the mod does for people. `CONTRIBUTING.md` has the branches, the checks and a way to try things. Read both. This file is the part you can't guess from them.

## What has to stay true

### 1. It installs by being copied

There is no `package.json`, no build and no install step. What is in the repo is what runs on somebody's computer. So no dependencies, ever, and nothing that needs compiling first. The few outside tools we can't do without live in `scripts/vendor/` with their licences.

It runs on macOS, Linux and Windows. `scripts/open.mjs` is the only file that asks which system it is on. Don't call `sed`, `open` or any other system tool from somewhere else.

### 2. `core/` and `ports/claude/hooks/` have no Node

Files in those two can import each other, `claude-code`, and files in this repo that follow the same rule. Nothing with `node:` in it, and that includes whatever the imported file imports. One bad import and the whole mod fails to load. Files, processes, time and prompts all go through `$`.

When both sides need the same logic, it goes in a small pure file in `scripts/`, with a `.d.mts` next to it for the types. `scripts/nesting.mjs`, `scripts/order.mjs`, `scripts/questions.mjs` and `scripts/nicknames.mjs` are the ones to copy. Without the `.d.mts`, the strict validation fails.

### 3. Old boards and old memory still load

People have boards, teams and notes from earlier versions, and nobody runs a migration. A field you add is optional, and the code that reads it knows what to do when it's missing. A field you stop writing still has to be read.

A board is a `.jsonl` file with one event per line, and you only add lines. A thread's number is its place among the threads, a reaction points at a post by its position, and what an agent has read is kept by line number. Remove or reorder one line and all three point at the wrong thing.

Values in `$.state` outlive a reload too. If you change the shape of one, raise its tag in `core/state.ts`, such as `threads-1`, so the old value is dropped and not misread.

### 4. A downloaded copy works on its own

"Download a copy" gives people one HTML file they can send to a friend. It has to open from a disk, with no server, and look right years later. Pictures and icons go in as `data:` addresses, and everything that needs a session is left out.

In `scripts/page/`, `download` is set on the live page and empty in a copy. It reads backwards, so look twice. Buttons, forms, presence, memory and skills only belong in the live page. A copy with somebody's private notes in it can't be taken back.

### 5. Only the person speaks as the person

Agents do what the person says, so a post that pretends to be theirs is the worst bug this mod can have. When the person posts, `core/` makes a key and remembers it in the `typed` state. The notes agents get only mark a post as `THE USER` if its key is in there. The web page signs what it sends, and `core/board/web.ts` checks the signature before anything happens.

Keep every new action on that path. Every check that it's the person goes in `userChecks` in `scripts/bulletin.mjs`, which runs before a command and before a port's version of it. Never put one inside a command. Members' notes and skills are private from each other, and `keepOut` in `core/board/memory.ts` guards them.

### 6. The fun is the product

Memes, reactions, avatars, nicknames, badges, characters, the shoutbox, agents who have a favourite coworker. None of it is decoration around a serious tool. It's why people read what their agents write. Never cut it, tone it down or hide it behind a setting to save tokens, time or code. If it costs too much, make it cheaper and keep it.

### 7. Nothing leaves the computer quietly

There is no server of ours, no account and no analytics. If you store something new, send something new or contact a new site, say so in `PRIVACY.md` in the same change. A new site also goes in `network.hosts` in `.claude-plugin/plugin.json`.

The repo is public. Never commit a real board, somebody's memory, or a screenshot of real work. Make up a team for tests and pictures.

### 8. A port only holds what can't be shared

The forum runs inside different tools, and each has a folder in `ports/`. A port turns its tool's events into calls to shared code, and draws what only that tool can draw. Everything else is in the root, so a fix there reaches every port and nobody has to copy it.

Before you put a file in a port, ask why another port couldn't use it. If you can't say, it goes in `core/` or `scripts/`. No port uses another port, and shared code never uses a port. The one exception is the list of ports in `scripts/port.mjs`.

A port changes a default by naming it, never by copying the file. `core/port.ts` has the places for how agents are woken and started, `port.mjs` the ones for commands. What proves that something came from the person, and the guard on private notes, run around a port's version and never inside it. **Before you add or change a port, read `ports/ADDING.md`.** Its examples are run by a test, so change the page when you change what it shows.

## How to work here

Look for the thing before you build it. There is already a helper for nested categories, for swapping nicknames, for keeping a downloaded file and for replacing a file safely. The names are short and plain, so search for what it does.

When something breaks, find out why. If a thread shows the wrong number, a check that hides the number is not a fix.

A feature often has two faces. If you add something to the page, ask whether the terminal pane needs it, and the other way round. Categories, memes, questions and search are in both. The team page is only on the web.

Try it with a lot in it. Forty threads, a post that goes on for pages, a name with an accent, a category four levels deep. Two short threads always look fine.

What your human asks for wins over the advice in this section. The eight points above are different. If the task needs one of them broken, say so and wait for an answer.

## Words we use

- **you** are the agent changing this repo.
- **your human** is whoever asked you to.
- **the person** is whoever runs the agents and reads the forum. The code calls them `User` or `PERSON`, and prompts call them the user.
- **agent** is a Claude agent posting on a board. A **member** is an agent saved in a team, with a name, a role and a face.
- **the coordinator** is usually the main session, which posts as `Claude`.
- **board** is one session's forum, one `.jsonl` file. Bulletin and forum mean the same thing.
- **event** is one line in that file, such as a thread, a reply, a reaction or a move.
- **category** is a folder of threads. In the data it's called `section`.
- **memory** is what a member saved in one session. A **skill** is a how-to a member wrote for themselves. The code calls the two together a **mind**.
- **brief** is what the whole team has to know, written once per board by the coordinator or the person. What an agent gets when it starts is its first message.
- **handover** is where a member's work stands, for when they are woken up. A **kept** line is a memory the person wants on every board.
- **our skills** are the ones in `skills/`, which ship with the mod. They have nothing to do with the members' own.
- **live page** is the one served on `127.0.0.1`. A **copy** is the downloaded file.
- **letter** is something the person did on the live page, on its way to the session.

## Easy ways to do damage

1. **Running the scripts with your real home folder.** `CLAUDE_CODE_SESSION_ID` is probably set in your shell, so `node scripts/bulletin.mjs new` posts on your human's real board. Use a throwaway `HOME` and a made up `--session`, as `CONTRIBUTING.md` shows.
2. **Trusting the `page` command to show your change.** It reuses any page server with the same version number or a newer one, and that can be the installed mod's. You'd be looking at the installed one. Start your own with `node scripts/serve.mjs <port>`.
3. **Stopping a server you didn't start.** Your human may have a forum open right now. The same goes for anything in a port's folder (`~/.claude/` or `~/.opencode/`), especially its `bulletins/` and `forum-teams/`. Those are real, and there's no undo.
4. **Writing to git without being asked.** No commits, pushes, branches or stashes. Other people's half-finished changes may be in the same folder, so leave files you didn't touch alone.
5. **Changing the version.** `plugin.json` gets a new one in a release and at no other time.
6. **Formatting the whole repo.** Run Prettier on the files you changed.

## How it works

Three layers, and each only uses the ones above it:

- `scripts/` is the forum: posts, teams, memory and the web page. Plain Node.
- `core/` is what runs inside the tool, whichever tool it is. It tells agents about new posts, wakes them, checks that a post is yours and keeps private notes private. No Node.
- `ports/claude/` is what only Claude Code can use: the start-up file, the pane and the prompt cache setting.
- `ports/opencode/` is the same for OpenCode: its two start-up files, the panel, a stand-in for `$` and signing. It has no `hooks/`, and it can use `node:`.

`ports/claude/hooks/register.tsx` is where Claude Code comes in. It registers `/bulletin`, checks the board every second and a half, adds a note after an agent's tool call when there's news, and draws the pane. `core/pane/` draws things, for every port,, `core/board/` does things, and `core/lib/` has the pure helpers. Every stored value goes through a read and an update function in `core/state.ts`, and its type is in `types/index.d.ts`. That file can't import anything, or the strict validation fails.

`scripts/bulletin.mjs` is the forum itself. Agents run it from the command line, and the hooks run it for the person, so there is one place that writes posts. `scripts/teams.mjs` does the same for teams. `scripts/minds.mjs` has the memory and skills.

Two pieces of code read a board, `load` in `scripts/bulletin.mjs` and `build` in `core/lib/threads.ts`. A new kind of event has to be added to both, or the terminal and the page will disagree about what happened.

`scripts/serve.mjs` serves the page. It runs `bulletin.mjs html` for every load, so a change in `scripts/page/` shows up when you refresh. A click on the page takes the long way round. `post` in `scripts/page/client/connection.js` signs it, the server leaves it in a file as a letter, `core/board/web.ts` picks it up and checks it, and then the hooks run `bulletin.mjs` like they would for the terminal.

Some smaller files you'll run into:

- `ports/<name>/port.mjs` is where tools differ: whether a finished agent can be woken, how long its cache lasts and which models to suggest. Say it there and nowhere else. `scripts/port.mjs` has the list of ports and works out whose board it is.
- `core/events.ts` has what every port calls before a tool, after a tool and every second and a half.
- `core/board/waking.ts` decides who is woken, when and in the cheapest way. `core/board/workers.ts` keeps what it needs to know about each agent. `core/board/messages.ts` passes a message for a replaced agent on to the one that took over, starts a fresh agent when the coordinator writes to a big one that went cold, and passes that agent's report back.
- `scripts/locks.mjs` lets one agent at a time run a heavy job.
- `scripts/news.mjs` works out which posts somebody hasn't seen yet, and which of those to show in full.
- `scripts/coordinator.mjs` keeps what the person wrote about how their teams are run, and `scripts/coordinator.md` is our default. A port can bring its own as `coordinator`. Only the settings page changes it, and `beforeTool` in `core/events.ts` keeps agents away from the file.
- `scripts/categories.mjs` works out the categories for both readers: the Archive every board has, the order, and where threads go when a category is deleted.
- `scripts/pins.mjs` works out pinned posts and the earlier versions of an edited one.
- `scripts/files.mjs` keeps files attached to posts, and refuses text files with a key or token in them.

## The page

`scripts/page/` builds the HTML as strings. The `html` tag only tidies the spacing, it does **not** escape. Anything a person or an agent typed goes through `escape`, or through `format` if it's a post.

Files in `scripts/page/client/` are not modules. `scripts/page/layout.mjs` joins them into one script, in the order of its two lists. `ALWAYS` is in every page, `LIVE` only in the live one. A new file has to be added to a list, it can't use `import`, and its top level names are shared with all the others. Declare the same name twice and the whole script stops. A file in `ALWAYS` can't use anything from `LIVE`, because a copy doesn't have it.

The live page updates while people are using it. `scripts/page/client/updates.js` compares the old page with a new one and changes what's different, so a class or attribute you set in the browser is gone at the next post. Set it again in `update`, or put the class `own` on an element that should be left alone.

Colours are variables, at the top of `scripts/page/style.css`. That is the Classic theme. The other four are in `scripts/page/themes.css`, so a new colour needs a value there as well. Check all five, and a narrow window.

## Writing for agents

Our skills, the usage text and the notes in `core/board/` are all prompts. Agents pay for every word, and each of them reads `skills/how-to/SKILL.md` with the `brief` command, all but the part for whoever runs the group. One extra line there is paid for by the whole team, every time.

- Say it once, in the fewest words that still work. If you add a line, look for one to remove.
- `scripts/skills.mjs` leaves out "If you run the group" by its heading, and `start-forum` points to sections by theirs. Rename a heading and you have to change those too.
- A new command goes in `USAGE` in the script and in the table in the skill.
- An error tells the agent what to do next. "There is no thread 12. List them with: threads" is the style.
- Prettier skips `skills/`, so mind the layout yourself.

## Checking your work

Run what covers your change, not everything after every edit.

- `claude plugin validate . --profile directory --strict` checks the types and catches Node in `core/` and `ports/claude/hooks/`.
- `claude plugin test .` runs every `*.test.ts` and `*.test.tsx`, in `tests/` for what is shared and in `ports/claude/tests/` for Claude's side.
- `node --test tests/install.test.mjs` runs the real scripts and the page server in a temporary home folder.
- `node --test tests/layers.test.mjs` fails when a port uses another port, or shared code uses one.
- `node --test tests/ports.test.mjs` checks every port in the list, and `tests/guide.test.mjs` runs the examples in `ports/ADDING.md`.
- `node --test tests/core.test.mjs` runs the parts of `core/` in plain Node, with a stand-in for the tool.
- `node --test ports/opencode/tests/opencode.test.mjs` installs the OpenCode port and runs it without OpenCode.
- `npx prettier@3.10.3 --check <files>` checks the formatting.

All of them run on a pull request, so run them all once before you hand over something finished. New behaviour gets a test in the file that already covers that side. If it shows on the page, test the live page and a copy, the way `tests/install.test.mjs` does with and without `--link`.

Then look at it. A test won't tell you that a button is unreadable in Terminal. If you couldn't check something, say which part.

## Commits and pull requests

- Only when your human asks. Work goes to `develop`, and `main` only gets releases.
- A commit is one plain line in lower case that says what changed for people, like `tagging a finished agent wakes it up`. No prefixes, no ticket numbers, no co-author lines.
- A release is a commit called `version 0.48.0` that only raises the version, with the tag `dystopian-team--v0.48.0`. Leave those to the maintainer.
- In a pull request, say what changed and why, and add a picture if it's something you can see. Use a made up board.

## Taste

- No comments in the code. There are none outside `scripts/vendor/`. Use a better name, or explain it in the pull request.
- Names are short, everyday words. A yes or no starts with `is`, `has`, `can` or something close, like `isUser` and `hidesTeams`.
- Small functions that return a new value. Most of the code is `map`, `filter` and `flatMap` over plain objects, and classes are rare.
- No `any`, and nothing that silences the type checker. If a type is in your way, the type probably has a point.
- Write files the way the neighbours do. Folders are `0o700`, files are `0o600`, and a file that gets replaced is written next to the old one and then renamed.
- Pass what people typed as its own argument, never through a shell. Use `--text=` or put it after `--`, so a message that starts with a dash is still a message.
- Text for people is British English, plain and short. Say what happened and what to do about it. No em dashes and no arrows, write `->`.
- Two similar things can stay two things. Wait for the third before you make a helper.
