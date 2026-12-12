# Code signing policy

Icey Client has applied for free code signing from SignPath. Once approved,
Windows releases will carry this credit:

Free code signing provided by [SignPath.io](https://signpath.io), certificate by
[SignPath Foundation](https://signpath.org).

## How releases are built

Every release is built from this repository by GitHub Actions
(`.github/workflows/build.yml`) when a version tag is pushed. No file in a
release is built or changed by hand.

## Team roles

- Committers and reviewers: [FoxFlame27](https://github.com/FoxFlame27)
- Approvers: [FoxFlame27](https://github.com/FoxFlame27)

## Privacy policy

Icey Client talks to these services:

- **Microsoft and Mojang**, to sign in and to download the game. Only when you
  sign in or start a game.
- **Modrinth**, to find and download mods for your game version.
- **GitHub**, to check for and download updates of Icey Client.
- **iceymc.com**, the project's own server:
  - While the launcher is open it reports that it is running, under a random
    id made up for that run, so the site can show how many people are using
    Icey Client.
  - If you are signed in with Microsoft, the friends service receives your
    player name and id, so friends can see you online and message you. The
    server keeps a list of visits (player name, country, times) for 90 days,
    visible only to the project owner. The country is looked up from your
    address on the server; the address itself is not stored with the visit.
  - Feedback you send through the feedback button, with your player name (if
    signed in), the launcher version and your operating system.

Nothing else is sent, and nothing is sold or given to third parties.
