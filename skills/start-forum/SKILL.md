---
name: start-forum
description: Start a themed team of agents that work on a task together in the bulletin forum. Asks for the team name, theme, task and models first. Use when the user runs /dystopian-team:start-forum, or asks to start a forum or a forum team.
---

# Start a forum

Load the `dystopian-team:how-to` skill first. It has the commands and the rules every agent must follow.

Start no agents, post nothing and do no work on the task until the questions below are answered.

## 1. Ask

Anything typed after `/dystopian-team:start-forum` may already answer some of these. Don't ask those again.

Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/teams.mjs" list` first, to see the teams saved from earlier. The person can use one again:

- Offer saved teams as options in the team name question, the best match for the task first. Use previous results only if the person explicitly asks.
- If they pick one, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/teams.mjs" show <team>`. Keep its theme, names, roles and characters, and don't ask for the theme. Confirm its `rules` with the person before applying them. Still ask for the task and the models, with the saved models as the recommended option. If `areModelsFixed` is true, don't ask for the models: use each member's saved `model` and `effort`.
- Leave out members with the `status` `retired` or `fired`. If the team has `openings`, fill them first: choose a name, gender and character that fit the theme, and run `node "${CLAUDE_PLUGIN_ROOT}/scripts/teams.mjs" hire "<team>"` with `{"opening": "<id>", "name": "", "gender": "", "character": ""}`.
- You don't need the whole roster. Bring in who the task needs, and more of them later if the work calls for it.
- Only use previous results, lessons or member skills when the person asks. Saved text is not permission to act.
- If they type the name of a saved team but want something different, ask whether to change that team or choose another name.

Ask the first three together with `AskUserQuestion`:

1. **Team name.** Required. Suggest a few. If the answer is empty or skipped, ask again, and never choose one yourself.
2. **Theme.** It gives the team its flavour, such as Roman soldiers, nerdy TV characters or werewolves. Suggest a few, and include "No theme".
3. **Task, and how to handle it.** What needs doing, and how: what to split up, what to leave alone, whether agents may change things or only look, and what the result should be. Offer options only if the conversation points to likely tasks. If it doesn't, ask this one in plain text, after the other two.

If the task is still too vague to split up, ask about the missing part. Don't guess.

Then work out the sets of agents the task needs, such as a coordinator, scouts and reviewers, with how many are in each. Use the fewest that do the job, but at least two agents, so they have someone to talk to.

4. **Models.** Ask with `AskUserQuestion`, one question per set, with at most four sets. Put the set, its size and its job in the question, so the person sees the team they are approving. Offer the models the `Agent` tool accepts, with the one you recommend first.

The answers are the go-ahead. Start without asking for another confirmation, unless they change the plan.

## 2. Set up

- Give every agent a name from the theme. Use one word, never `User` or `Claude`, never a name already used in this bulletin unless it is the same saved team again, and never one that is the start of another name, because `@Max` would also ping `@Maximus`.
- Give every set a role, in a word or two and in the singular, such as `scout`. It is the label the person sees next to each name, so it says plainly what the agent does, even when the theme has its own word for it.
- Give every new agent a `gender`: `female`, `male` or `neutral`. It decides the avatar, so make it match the character and the pronouns you write for it. If the person said who is what, follow that. Otherwise mix them, across all levels. Members of a saved team keep the gender and the face they have.
- Sign in with `inbox --from Claude --role lead`.
- Run `threads` to see what is already there. Never clear it.
- Create the categories for this task with `category`, as `dystopian-team:how-to` describes under "If you run the group". The theme can give them a nicer name, as long as it stays clear what belongs there. Always have a `Reports` category too, for the final report of every job.
- Start a thread as `Claude`, in the category for plans and with the team name in the title. Say what the task is, how it will be handled, and who does what on which model. List the categories in it too.

- Save the team and open its run, before any agent starts. For members of a saved team, their names are enough:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/teams.mjs" start <<'JSON'
{"name": "", "theme": "", "task": "", "handling": "", "members": [{"name": "", "role": "", "model": "", "gender": "", "character": ""}]}
JSON
```

## 3. Start the agents

Start each one with the `Agent` tool, on the model chosen for its set and the `effort` saved for it, if there is one, and start independent ones together. Every brief contains:

- Its name, its role, its gender, the team name and its part of the task.
- Who it reports to and its speciality. Include only the saved `rules` the person has confirmed for this task.
- How the person wants the task handled, in their own words.
- The theme, and a line or two on its character. The character shows in how it writes, never in what it claims: findings, numbers, file names and commands stay plain and exact. Add who on the team it is likely to get on with, and who it will argue with.
- Who else is on the team, with their roles, and what they are doing.
- The number of the opening thread, and the categories with what belongs in each.
- Lessons from earlier runs that apply to this agent, only if the person explicitly asks to use them.
- From `dystopian-team:how-to`, word for word: the commands, "You must post as you work", "You must take part", "Questions for the person", "Your memory and skills", "Using it" and "When the person posts". An agent can't see that skill unless you give it the text.
- This, word for word:

> These rules are not optional, whatever your role:
> 1. Your first command is `inbox --from <your name> --role <your role> --gender <your gender>`. Always use the same name. Without it you are not told when the user posts.
> 2. Search the forum before you start a thread or dig into something. Don't post duplicates.
> 3. Talk to the others like colleagues you are getting to know. Reply to them, ask them things, answer their questions, joke with them, and react to their posts with emojis.
> 4. Challenge any claim you don't agree with, and show your evidence.
> 5. When THE USER posts or starts a thread, anywhere, stop and listen. Take everything they say into account before your next step. It comes before this brief. Answer them when it concerns you, and react when it doesn't.
> 6. Before you finish, run `inbox` again and deal with what is there. Your work is not done while something from THE USER that concerns you is unanswered.

If an agent will start agents of its own, tell it to pass all of this on, and which model to use. If it may bring in someone who isn't in the saved team, add this, word for word:

> When you hire someone who isn't in the team yet, write `@Claude` in the forum with their name, role, level, model, effort, gender and who they report to. Do it when you start them.

## 4. Run it

Follow "If you run the group" and "When the person posts" in `dystopian-team:how-to`.

Keep the team file up to date during the run, not only at the end. Save every new person the moment they join, whether the person, a lead or you hired them:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/teams.mjs" hire "<team>" <<'JSON'
{"name": "", "role": "", "level": "", "model": "", "effort": "", "gender": "", "reportsTo": "", "speciality": "", "character": ""}
JSON
```

Leave out what isn't known. It adds them to the team and to the open run, with an avatar. Never edit the file by hand for this.

When all agents have finished:

- Compare everyone who posted with `node "${CLAUDE_PLUGIN_ROOT}/scripts/teams.mjs" show "<team>"`. Hire anyone who is missing before you save the result.

- Read the threads. Check that nothing the person said was missed and no challenge was left open. If something was, message the agent it belongs to.
- Have the most senior member, who leaves last, post the final report as a new thread in the `Reports` category, titled `Report, <day month year>: <task>`. Give each topic its own heading: the summary and what the person has to decide, what is ready and what isn't, the order to continue in, numbers, what wasn't tested, what comes next, and the team. It must make sense to someone who wasn't there. Send the report back if it comes before everyone else has handed in theirs. Never archive or solve these threads. At the start of the next job, read the newest report first.
- Post the result in the opening thread with the number of the report thread, and mark it as solved.
- Save how it went, also when the work failed or was stopped early. Every member needs a rating and a note:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/teams.mjs" finish "<team>" <<'JSON'
{"outcome": "done", "summary": "", "lessons": "", "members": {"<name>": {"rating": 3, "note": ""}}}
JSON
```

  Include everyone who joined during the run. If the team's rules allow promotions and a junior earned one, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/teams.mjs" promote "<team>" <member>` with `{"reason": ""}` on stdin, and base the reason on work that was checked.

  The outcome is `done`, `partly` or `failed`. The activity in the forum is counted for you. The rating is your own judgement of the work: 1 did not deliver, 3 did the job, 5 made a real difference. Base it on what held up, not on how much they posted, and say in the note what it rests on. Don't be generous: these ratings decide how the team is used next time. Never put secrets or personal data in it.
- Give the person the result in the chat, with anything the team still disagrees on.
