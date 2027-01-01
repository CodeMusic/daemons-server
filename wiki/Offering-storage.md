# Offering storage

*THE HOARD's words are settled (2026-12-31); this app's own name is still a DRAFT.*

**THE HOARD** is a household's own storage, kept on its own machines: the storage twin of THE MESH. The hub offers some
room, and so can any computer running DAEMONS Server. A file put in is kept on those machines, belongs to whoever put
it in, and is shared only as they say. What the household does with it -- putting files in from a phone, who may read
each one, a text read aloud, a picture made to speak -- is on the companion's wiki page,
[THE HOARD](https://github.com/CodeMusic/daemons-companion/wiki/The-HOARD).

## Offering a drive or a folder

1. Run DAEMONS Server and pair it: the dashboard (`http://127.0.0.1:4770/`), **CIRCLES**, a code from the hub's
   **ENGINE ROOM**.
2. On the dashboard's **THE HOARD** card, choose a drive or a folder, the most you will share (in GB), and how:

   | | what it does |
   |---|---|
   | **EXTEND** | adds its room to THE HOARD: a 1 TB hoard and a new 1 TB offer make 2 TB |
   | **REPLICA** | adds no room: keeps a copy of the files here, in the same house or far away, so they can still be reached while another machine is off |

3. Choose its **WHEN** (below), and give the **upload speed** of your internet if you know it.
4. Switch the offer on. The first time, the computer's firewall may ask whether `node` may accept incoming connections:
   allow it, or no other device can reach the door.

The hub's ENGINE ROOM, on its **THE HOARD** page, then lists this computer, its room, and whether every file is held,
and held twice.

## The folder

THE HOARD keeps to a folder of its own, **`daemons-hoard`**, inside the one you chose. It never reads, counts or removes
anything else there, and never keeps more than you offered, nor more than the drive has room for.

On Linux, a folder where a drive is mounted (`/mnt`, `/media`, `/run/media`) is neither offered nor used while its drive
is away, so nothing meant for the drive lands on the system's own disk. That is written and untried.

## The door

A node hands a file to whoever holds a **ticket** for it: the file's hash and an hour it ends, signed by the hub with a
secret only the hub and this node have. The hub decides who may have a ticket; the door checks the ticket and nothing
else.

- It listens on port **4772** (yours to change), on every address of the computer, and only while the offer is on.
- Like the rest of the agent, the node dials out to the hub every few seconds. The hub answers with what to fetch,
  what to let go of, and what to hand back.

## WHEN

**At any time**, **only on Wi-Fi** (or a cable: never over a phone's data), and/or **only while plugged in**. This is
storage's own WHEN, not the one THE MESH uses: a node goes on serving when you return to the keyboard. **PAUSE** rests it
too. While it rests it says so to the hub, tells no door, and moves nothing.

## Where a reader is sent

A file is kept whole on one EXTEND (the one with the most room, one at home before one away) and on every REPLICA. A
reader is sent to whichever machine would bring it soonest: how near it is, its upload speed, Ethernet or Wi-Fi, how
busy it is, its ping, and how its last deliveries went. The upload speed you give helps the hub choose for a reader
who is far away; leave it empty if you do not know it.

## Taking it back

Switch the offer off and the hub hears at once. A node that still holds files stays, offering nothing and fetching
nothing, with its door open, until the hub has moved them to other machines and had them dropped here; then its door
closes. That it is leaving is kept with its settings, so a computer started again in the middle takes it up where it
was.

**Close its door now** does not wait: the files stay in the folder, out of reach until the offer is on again.

## What is read on which computer

Whether the computer is on Ethernet or Wi-Fi, and whether it is on power, are read on a Mac and tried there. The
readings for Linux and Windows are written and untried, as is the list of drives to choose from on both. On a
metered network (a phone's hotspot, a capped plan) the node rests unless its owner lets it work there: a Mac tells
only a phone, Linux asks NetworkManager, Windows its connection cost (written, untried).
