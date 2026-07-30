# Setup on a new laptop

Five minutes, no API key, no accounts to create.

## 1. Prerequisites

**Node.js 20 or newer.**

```bash
node --version      # must print v20.x or higher
```

If it doesn't, install it from [nodejs.org](https://nodejs.org) (take the LTS build).

**Claude Code**, logged in with your Max subscription. This is what the app uses
instead of an API key.

```bash
npm install -g @anthropic-ai/claude-code
claude          # opens a browser to log in; then type /exit
claude --version
```

## 2. Get the code

```bash
git clone https://github.com/ClaudioCahs/portfolio.git
cd portfolio
git checkout feedback-loop
```

## 3. Install and build

```bash
npm install
npm run build:packages
```

Takes a couple of minutes the first time.

## 4. Check the Claude connection

```bash
npm run smoke:agent
```

You want `ALL CHECKS PASSED`. If it fails, see Troubleshooting below.

## 5. Run it

```bash
npm start
```

Open **http://localhost:3000** and upload a CV.

That's it — there's no `.env` to create for local use.

`npm start` builds once and serves. Use `npm run dev` only if you're editing the
code and want hot reload — on Linux it can hit the file-watcher limit (see
Troubleshooting).

---

## What to expect

A full run takes about **8 minutes**: reading the CV ~1 min, four rounds of
questions ~1 min each, then the theme and build. Each feedback change afterwards
takes roughly a minute. It looks slow because every step is a real Claude call on
your subscription rather than an API request.

Everything is stored in a `.data/` folder inside the project — uploads, the
database, the built sites. Delete that folder to start completely fresh.

---

## Troubleshooting

**`smoke:agent` says the `claude` CLI was not found**
Claude Code isn't installed or isn't on your PATH. Run `claude --version` in a
new terminal; if that fails, reinstall with the command in step 1.

**`smoke:agent` fails with an authentication error**
Run `claude` on its own, log in, then try again. If you have an old
`ANTHROPIC_API_KEY` set in your shell, unset it — the CLI prefers it over your
subscription login and will fail if it's expired or a placeholder:

```bash
unset ANTHROPIC_API_KEY
```

**Port 3000 is already in use**

```bash
npm start -- -p 3001
```

Or find what's on it: `ss -lptn 'sport = :3000'`

**Linux: "ENOSPC: System limit for number of file watchers reached"**

Only affects `npm run dev`. Linux caps how many files a process can watch, and
Next's dev mode watches everything.

Use `npm start` instead — it doesn't watch files at all, and it's faster. If you
specifically want hot reload, raise the limit permanently (needs sudo):

```bash
echo fs.inotify.max_user_watches=524288 | sudo tee -a /etc/sysctl.conf
sudo sysctl -p
```

The errors are noisy but not fatal — the server usually still starts and works.

**A step hangs for several minutes**
Normal for the interview and the final site generation. If it's genuinely stuck,
reload the page — every step is saved, so you continue from where you were.

**Something went wrong and I want to start over**

```bash
rm -rf .data
```

---

## Optional: use an API key instead

Only needed if you want the faster path or you're deploying somewhere other
people will use. Create a `.env` file in the project root:

```
ANTHROPIC_API_KEY=sk-ant-...
```

It switches automatically — key present means API, no key means your Claude Code
subscription. Roughly $1 per portfolio and about 4× faster.

## Optional: try it without the AI

Builds a sample site from bundled data, so you can see the output without waiting
for anything:

```bash
node packages/builder/dist/cli.js --data fixtures/claudio --out .out/demo
```

Then open `.out/demo/index.html`.
