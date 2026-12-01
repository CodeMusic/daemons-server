# DAEMONS Server

*DRAFT, every word. The name may become **DAEMONS Neuron**.*

**DAEMONS Server** makes a computer a **host** for a household running the
[DAEMONS companion](https://github.com/CodeMusic/daemons-companion). It pairs with the household's hub and lends the
computer on its owner's terms. It lends two things:

- **THE MESH** -- its cycles: ffmpeg jobs in a sandbox of their own, a model already on the computer lent to the
  household's talk, and builds of the Pi devices' program. Each finished job pays ARETE.
- **THE HOARD** -- its room: a drive or a folder offered to the household's own storage, a cloud kept on the
  household's own machines. See [Offering storage](Offering-storage).

Nothing on the network can reach it. It dials out to the hub, and its dashboard answers only the computer it runs on.
The one exception is one you switch on yourself: while you offer storage, THE HOARD's door listens.

## Every page

| page | what it covers |
|---|---|
| [Offering storage](Offering-storage) | THE HOARD: offering a drive or a folder, EXTEND or REPLICA, its folder, its door and port 4772, its WHEN, taking it back, and what the household does with the room |

## Run it

Node 22.18 or newer, and ffmpeg for processing:

```sh
npm start                       # the agent and the dashboard: http://127.0.0.1:4770/
bin/daemons-server.sh install   # at login, with the menu-bar dot (a Mac)
```

Pair it from the dashboard's **CIRCLES** with a code from the hub's **ENGINE ROOM**. The
[README](https://github.com/CodeMusic/daemons-server/blob/main/README.md) has the rest: when it works, sharing by load,
and where its settings are kept.

## Elsewhere

- [The README](https://github.com/CodeMusic/daemons-server/blob/main/README.md)
- [The companion's wiki](https://github.com/CodeMusic/daemons-companion/wiki), and its page on
  [THE HOARD](https://github.com/CodeMusic/daemons-companion/wiki/The-HOARD) as the household sees it
- [The design: docs/SERVER.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/SERVER.md) and
  [docs/HOARD.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/HOARD.md)
