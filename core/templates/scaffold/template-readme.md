# A new project on harness-framework {{version}}

This repository was made from the template of harness-framework. Bootstrap it before any other work, in one of two ways:

- run `node harness/tools/harness.mjs init` and answer its questions; or
- ask your coding agent to follow `BOOTSTRAP.md`.

The bootstrap fills `harness-profile.json`, writes the project's files (the entry file, the profile document, the plan, the CI workflows),
commits them as the first commit of the integration branch, makes the production branch and installs the Git hooks. It replaces this README
and removes `BOOTSTRAP.md`.

Both ways ask for the default permission mode of the workers of the flows and the tools they may use, when a selected agent runtime lists its
modes; they are the roles `flows.permissions.mode` and `flows.permissions.allow` of `harness-profile.json`, and an empty answer sets neither.
