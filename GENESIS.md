# The reservation ends, the observation stays

A telescope can be booked for an evening. When the booking ends, the lease expires and the instrument goes to the next person. The observation should not go with it. Which of those two things ends together, and who decides?

That is the question APERTURE carries over from [FRAME](https://github.com/blackmath88/alchemy-frame). FRAME asks it about a photograph. Here it is asked about a scientific workflow. This repository is young, so this essay is short and cannot claim more history than the repository has.

## Where it came from

I work in change management at a university, and the recurring pattern is that the person becomes the integration layer: someone has to know which pieces belong together and how to connect them. For the Alchemy question, *when the activity changes, how much of the surrounding system can change with it, and who has to do the connecting?*, I wanted a second scene that looked nothing like a party. A telescope has hardware, shared access and results that matter long after the session.

The repository started as an extraction. Its first commit, on 7 December 2026, reads "Extract APERTURE research playground, formerly PARALLAX". The [handoff](docs/HANDOFF.md) says the earlier history was not copied, so the name PARALLAX survives only in the retained historical evidence. A second commit that evening keeps nested exhibits offline.

## What exists, and what does not

The [README](README.md) is careful about its limits. APERTURE prepares local filesystem resources through the real Alchemy engine and observes the official ASCOM OmniSim simulator. It never provisions a telescope or operates physical hardware. In institutional mode a 30-second local lease means a second client cannot acquire the reserved simulator, and the README itself says this is not production identity.

There is one open pull request, a draft: "APERTURE V2 Playground". It proposes a live protocol layer generated from the official Alpaca specification, an Alchemy lifecycle whose outputs are consumed during explicit observation, and an evidence comparison against a manual Effect baseline. It is a proposal, not part of the history yet. Its own notes record an honest finding: on macOS the simulator's .NET runtime still resolves the real application-data folder, so live verification runs against a loopback test server instead.

## The open question

Apply never takes an exposure. Creating the resources an observation needs is a different act from making the observation. The lease and archive controls try to show where one stops and the other starts. What I have not answered is who should own that line: the operator, the institution, or the infrastructure that provisions the instrument.

---

*Last revised 2026-12-15. History gives context; it does not approve plans or authorise actions. Links point only to sources this repository's audience can open.*
