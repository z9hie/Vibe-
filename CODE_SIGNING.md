# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## Team roles

- **Committers and reviewers:** [z9hie](https://github.com/z9hie)
- **Approvers:** [z9hie](https://github.com/z9hie)

Changes from other contributors are reviewed before merging. Every signed release must be approved by an approver in SignPath.

## Privacy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

VibePlayer does not include analytics or advertising trackers. Music search and playback use the configured music proxy and Jamendo; cover images and audio streams are loaded from Jamendo. Favorites, queue settings and volume are stored locally on the listener's device.

## Release signing

Windows releases are built from this public repository with GitHub Actions. When SignPath signing is enabled, the release workflow submits the built `.exe` files to SignPath, waits for approval, and publishes the signed files instead of the unsigned ones.
