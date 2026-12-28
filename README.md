<p align="center">
  <img src="./assets/g3code/g3code-web-icon-192x192.png" width="80" height="80" alt="G3code logo" />
</p>

<h1 align="center">G3code</h1>

<p align="center">A custom view for <a href="https://t3.codes">T3 Code</a>, and an optional server beside it. Your sessions, your agents, a sidebar built for many projects.</p>

<p align="center">
  <a href="https://github.com/gsemet/g3code/releases"><strong>Releases</strong></a> ·
  <a href="#use-it-inside-t3-code">Use it inside T3 Code</a> ·
  <a href="#what-g3code-adds">What it adds</a> ·
  <a href="./GSEMET_FORK.md">Fork guide</a>
</p>

<p align="center">
  <img src="./.github/readme/g3code-overview.png" width="640" alt="The G3code sidebar, numbered: 1 realm switcher, 2 compact Virtual Folders, 3 highlighted pinned threads, 4 custom colors and icons, 5 the Inbox with large pinned cards, 6 the toolbar below" />
</p>

> **G3code is an unofficial personal fork of [T3 Code](https://github.com/pingdotgg/t3code).** It is not affiliated with or endorsed by T3 Tools, Inc. See [Trademarks and forks](#trademarks-and-forks).

## What this is

T3 Code is the reference. It owns your sessions, your sign-ins, your providers and your agents. G3code does not replace any of that. It is a **different interface, drawn on top of the T3 Code you already have installed**, plus a small desktop app of its own.

It stays close to upstream on purpose. Every feature is one commit above `upstream/main`, behind its own switch in **Settings → Labs**, and stored on your device, so the T3 server and its database are never touched. Turn every switch off and you have T3 Code's interface again.

## Use it inside T3 Code

This is the way most people should run it. T3 Code loads G3code's interface through its **Custom Frontend** feature ([docs](./docs/user/custom-frontends.md)). Your sessions, sign-ins and connections stay T3 Code's own.

Launchers sit at the root of this repository. Each one downloads the newest release, then opens T3 Code with G3code's interface:

| System  | Launcher                                         | How                                                    |
| ------- | ------------------------------------------------ | ------------------------------------------------------ |
| Windows | [`g3.cmd`](./g3.cmd) (runs [`g3.ps1`](./g3.ps1)) | Double-click `g3.cmd`, or run `.\g3.ps1` in PowerShell |
| macOS   | [`g3.command`](./g3.command) (runs `g3.sh`)      | Double-click `g3.command`                              |
| Linux   | [`g3.sh`](./g3.sh)                               | Run `./g3.sh`                                          |

Clone the repository, or download the launcher you need and keep it beside its helper. On macOS or Linux, `g3.sh` also works alone:

```bash
mkdir -p ~/.g3code
curl -fsSL https://raw.githubusercontent.com/gsemet/g3code/main/g3.sh -o ~/.g3code/g3
chmod +x ~/.g3code/g3
~/.g3code/g3
```

On Windows, `g3.ps1` also works alone:

```powershell
irm https://raw.githubusercontent.com/gsemet/g3code/main/g3.ps1 -OutFile "$env:USERPROFILE\g3.ps1"
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\g3.ps1"
```

Each run:

1. looks for a newer G3code interface in the latest [release](https://github.com/gsemet/g3code/releases) (at most once an hour), checks its SHA-256 and puts it in `~/.g3code/frontend`,
2. opens T3 Code.

The first time, in T3 Code choose **View → Use Custom Frontend…** (tap **Alt** to show the menu on Windows and Linux) and paste the folder the launcher prints. It is already in your clipboard on macOS and Windows. **View → Restore Bundled Frontend** takes you back to the stock interface. Send your drafts before you reload: T3 Code refreshes the window.

> A custom frontend runs with your desktop permissions. Only use code you trust. A G3code interface newer than your T3 Code may expect features the app does not have yet, so keep T3 Code up to date.

## The G3code desktop app

Each [release](https://github.com/gsemet/g3code/releases) also has installers: macOS (arm64 `.dmg`), Windows (x64 `.exe`) and Linux (x64 `.AppImage`).

This is a separate app. It runs its own server and keeps everything in `~/.g3code`, so it can run at the same time as T3 Code and never opens `~/.t3`. It shows none of T3 Code's sessions until you pair it: in T3 Code turn on **Settings → Sharing & access → Network access**, create a pairing link, and paste it in G3code under **Settings → Connections → Add environment**. Do not click the link, since `t3code://` links open T3 Code.

## What G3code adds

Every item below is off by default and lives in **Settings → Labs → Sidebar**. That section opens with a live preview of the sidebar, so you see each switch at work. Switches that cannot work together (for example Virtual Folders and Boring sidebar) switch each other off, with a tooltip that says why.

### Realms

Isolated workspaces for your projects, such as _Work_, _Open source_ and _Home_. The switcher is one line at the top of the sidebar: `Realm: Work`. Each entry shows its project count and a dot when something in it is active. Pick **Projects without Realms** or **All projects** to widen the view.

<p align="center">
  <img src="./.github/readme/g3code-realms.png" width="320" alt="The realm switcher open, with each realm's project count and activity dot" />
</p>

<p align="center">
  <img src="./.github/readme/g3code-realm-sorted.png" width="720" alt="The sidebar in the Work, Personal and Association realms, each with only its own projects" />
</p>

<p align="center">
  <img src="./.github/readme/g3code-realm-add.png" width="720" alt="Adding a realm and choosing its projects, or moving a project with Move to realm" />
</p>

- Notifications from other realms stay quiet while you work in one. Tick **All realms** on the Inbox line to hear them all, and G3code switches realm for you when you open one of their threads.
- Move any thread, including chats that belong to no project, to a realm from its right-click menu (**Move to realm**).

### Virtual Folders

Nested folders for your projects, with their own icon and color. They never touch your files on disk.

- Drag projects, threads and folders to reorganize. Right-click for icons, colors and **Move to folder**, including **Add virtual folder…** with a parent.
- Split a project between folders: select threads (Ctrl or Cmd + click), right-click, **Move to folder**. The project then shows in both folders, each with its own threads, and **+** there starts a thread in that folder.
- A project with no open thread is hidden, so the tree shows what you are working on.
- **Pinned threads in their folders** keeps pinned threads at the top of their folder instead of a separate section.
- The same tree appears in the **New thread** palette and in **Settings → Projects**.
- Turn on **Group color background** (Settings → Labs) and virtual folders, and projects with a colored icon, get a soft tint. Right-click a project, then **Change icon and color…**, to pick one.

<p align="center">
  <img src="./.github/readme/g3code-virtual-folders.png" width="320" alt="Colored Virtual Folders holding projects and threads" />
</p>

<p align="center">
  <img src="./.github/readme/g3code-project-menu.png" width="360" alt="The project menu: Move to folder, Move to realm with Add new realm, Change icon and color" />
</p>

<p align="center">
  <img src="./.github/readme/g3code-projects-settings.png" width="640" alt="Settings, Projects: the same folders group the project list" />
</p>

### Inbox and shelves

The Inbox is where things that wait on you appear: blocked threads (approvals, questions) and threads that finished while you were away (**To review**). Once you open one, it moves to **Done**, folded by default. **Top** jumps to the first blocked one. **Hide working**, on by default, leaves running threads out; untick it to list them under **Working**. **Snoozed** and **Settled** sit at the foot of the sidebar, as in T3 Code. Opening a thread selects it in the folders and in the Inbox, and scrolls both to it.

<p align="center">
  <img src="./.github/readme/g3code-inbox.png" width="320" alt="The Inbox with All realms and Hide working checkboxes, a Top button, and the Needs input, To review, Done and Settled groups" />
</p>

### Pinned threads

Pinned threads can be highlighted, and each gets its own icon (people and role emojis first), chosen from the thread's right-click menu.

<p align="center">
  <img src="./.github/readme/g3code-thread-menu.png" width="360" alt="A pinned thread's right-click menu with Change icon and Reset icon" />
</p>

### Bots

Turn a thread into a bot from its right-click menu (**Turn into bot**). It leaves the lists and shows at the top of the sidebar, under the realm switcher, with a robot or human avatar. The avatar rocks while the thread works, a **?** shows when it needs you, and a dot when it has something new. A thread is normal, pinned or a bot; the same menu switches between them, and **Change avatar…** picks the face and its color. Drag bots to put them in the order you want.

<p align="center">
  <img src="./.github/readme/g3code-bots.png" width="392" alt="Four bots with a robot or human avatar and a name on two lines: two ask for you with a question mark, two show their batch progress in a ring" />
</p>

Each realm shows its own bots. To T3 Code a bot is a pinned thread, so your other devices list it under Pinned. Avatars are kept on this device. **Settings → Labs → Bots** turns the feature off.

### Batch progress

A thread that works on a [Chantier](https://github.com/gsemet/chantier) batch shows how far it is: a ring and a percentage on the bot, or beside the thread in the lists. Point at it for the change requests done, in progress, to review and blocked, and the time left at the pace so far. A thread can follow one project, or all of them for the total and the share of each.

<p align="center">
  <img src="./.github/readme/g3code-progress.png" width="345" alt="A bot with a 53% ring, and its tooltip with the total, three projects and the time left" />
</p>

There is nothing to set up: the agent declares where its progress is, and G3code follows it by itself, even in a thread you have not opened. The agent writes the address of the Board's page in a message, with the **read-only** key, the project (`*` for all) and a closing word:

```text
http://192.168.1.20:8765/?k=<read-only key>&p=<project, or *>#t3progress
```

In the conversation the address is replaced by the live progress, with **Stop following** next to it (also in the thread's menu). The browser asks the Board itself each minute, at that address or at the one by which it reaches the T3 Code machine. Set `board.host: network` in `chantier.yaml` to see it from another computer. Only private network addresses are followed, a key that can act is refused, and a page on HTTPS cannot read a Board on HTTP.

### Conversation resources

A paperclip above the message box, on the right, opens a bubble that lists the files and pages it produced, plus links you add yourself. Turn it on in **Settings → Labs → Beta → Conversation resources**. It is not the paperclip of the message box, which sends files to the agent. Kept on your device: agents cannot attach links, since that would need a server change.

<p align="center">
  <img src="./.github/readme/g3code-resources.png" width="560" alt="The resources bubble above a conversation, with links added by hand" />
</p>

### Pinned browser tabs

Right-click a tab of T3 Code's integrated browser and choose **Pin**. After a restart the tab opens again in the same thread, at the same position, on the page you left, with the same browser profile so logins stay. Closing the tab unpins it. Scroll position is not restored.

### Project instructions

Instructions sent with the first message of every new thread you start, for all projects or one project. Set them in **Settings → Projects**. Kept on your device, so threads started by agents, schedules or another client do not get them.

<p align="center">
  <img src="./.github/readme/g3code-project-instructions.png" width="640" alt="Settings, Projects: the Instructions for every project box" />
</p>

<p align="center">
  <img src="./.github/readme/g3code-project-instructions-per-project.png" width="640" alt="A project's own page in Settings, Projects, with its Project instructions box" />
</p>

### Markdown Studio

<p align="center">
  <img src="./.github/readme/g3code-markdown-studio.png" width="800" alt="A design note open in the Markdown Studio: a table, a diagram, task boxes, and an open comment thread where the agent has replied" />
</p>

Markdown files get a third view next to the source and the rendered page: the [Markdown OKF-Schema Studio](https://github.com/gsemet/markdown-okf-schema-studio), a reading and editing surface with diagrams, tables, task lists and comments. Turn it on in **Settings → Labs → Beta → Markdown Studio**, then pick **Open in the Studio** in the file toolbar. A switch of three buttons moves between source, rendered and Studio, and in the Studio you choose **Edit** or **Comment only** (reading, comments, task boxes and radios, no edit mode). Files you cannot write open read-only. Your comments carry the name in your git config; to use another one, type it next to the switch in the settings.

Tick **Notify agent on annotation** at the top of the Studio and every new comment you save is sent to the thread as a message, queued behind the running turn, so the agent can answer in the same comment thread. Comments already in the file and the agent's own replies never trigger it. The box needs a thread that has started, and the choice is kept on the device.

It runs inside the web app and reads, lists and saves files through the same calls as the built-in editor, so it works on remote environments too. Experimental: proved in the desktop app (Chromium) only. Images next to the document load, except those written with a leading `/`. The Studio re-reads the file every second while it is on screen, so a change made elsewhere shows up right away. It loads on demand, so it costs nothing until you open one.

### One Labs section for the sidebar

<p align="center">
  <img src="./.github/readme/g3code-labs.png" width="640" alt="Settings, Labs: the Sidebar section with its live preview and the G3code switches" />
</p>

## Where your data lives

| What                                                       | Where                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Sessions, sign-ins, providers, agents                      | T3 Code (`~/.t3`), untouched                                                    |
| Realms, folders, icons, colors, links, pinned browser tabs | This device's browser storage (`localStorage`), never the server                |
| The G3code desktop app                                     | `~/.g3code` and its own Electron profile, so it never mixes with T3 Code's data |

Realms, folders and the other settings above are not synced between devices yet.

## How it is built

- `main` is a stack of commits on top of `pingdotgg/t3code`, rebased regularly. One feature is one commit, so each can become its own upstream pull request.
- Fork-only code sits in its own files. Upstream files only get small hooks, so rebases stay cheap.
- Every push to `main` builds the installers and the web interface, then publishes a pre-release with the exact diff against upstream.

The rules are in the [fork guide](./GSEMET_FORK.md). T3 Code's own documentation is in [docs](./docs/README.md), and the code is upstream's: see the [T3 Code README](https://github.com/pingdotgg/t3code#readme) for the product itself.

## Keeping this README current

This page describes what the fork adds. Every commit that adds, changes or removes a fork feature updates this README (and its screenshots) in the same change. The rule is in the [fork guide](./GSEMET_FORK.md).

## License

The source code is licensed under the [MIT License](./LICENSE).

## Trademarks and forks

The MIT license applies **only to the source code**. It does not grant any rights to T3 Tools, Inc.'s trademarks, branding, or trade dress, including the **T3 Code** name, wordmark, logos, and application icons.

G3code is an **unofficial** project. It is not affiliated with or endorsed by T3 Tools, Inc., and it uses its own name and icons. See [TRADEMARK.md](./TRADEMARK.md) for the full policy.
