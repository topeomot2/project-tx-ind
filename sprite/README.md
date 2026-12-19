# Factory box

Builds the Fly.io Sprite that Factory v2 runs on, from this repo alone.

| Script           | Runs on      | Does                                                                                                                     |
| ---------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `bootstrap.sh`   | the Sprite   | Installs Docker, Node, pnpm and the Playwright browser, clones the repo, pulls the container images. Safe to run again.  |
| `scrub.sh --yes` | the Sprite   | Deletes credentials, git identity, task state, worktrees, containers, logs. No undo.                                     |
| `check-clean.sh` | the Sprite   | Fails if any of that is left. Changes nothing, and never prints a value.                                                 |
| `golden.sh`      | your machine | All of it on an existing Sprite: bootstrap, `pnpm check` and `pnpm test:integration`, scrub, check, then the checkpoint. |

```sh
sprite/golden.sh <sprite>                           # make a golden checkpoint
fly sprites checkpoint list --sprite <sprite>       # find its version
fly sprites restore --sprite <sprite> <version>     # go back to it
fly sprites fork <sprite> --checkpoint <version>    # or copy it to a new one
```

Run `golden.sh` again after a change to `.nvmrc`, `packageManager`,
`compose.yaml` or the Playwright version. No version is written in these
scripts: they read them from the repo.

## What to know

- **Node:** the Sprite image has its own, older Node. The pinned one is in
  `/opt/node-v<version>-linux-<arch>`, linked from `~/.local/bin` (ahead of
  the image's in every session) and `/usr/local/bin`. A systemd unit sets its
  own `PATH`, so put one of those first there.
- **Docker group:** `docker` works without `sudo` from the next session on.
- **Checkout:** `~/project-tx-ind` is a detached HEAD, so any branch is free
  for a worktree.
- **Git identity:** none, on purpose. Whatever commits on the box sets its own.
- **Secrets:** none belong on this box. `check-clean.sh` skips registry
  packages, image layers and the Sprite image's own tools, which hold example
  keys. It is a check on a box that was never given a secret, not a way to
  make one safe that was: for that, go back to the golden checkpoint.
