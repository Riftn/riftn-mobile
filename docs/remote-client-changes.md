# Remote mobile client changes

Start a branch from the current public main. Keep the pull request in draft while you are editing. When the change is ready, target main and mark the pull request ready for review.

The maintainer import accepts small text changes in the components, screens, hooks, navigation and other client folders. Keep dependency, infrastructure, signing and deployment changes separate. Never include credentials or private configuration.

The protected repository checks the proposed changes against its current main. A conflicting file needs reconciliation before import. Fork contributions follow the usual review process.

A successful import and a production release are separate events. Check the release status before assuming that a change is live.
