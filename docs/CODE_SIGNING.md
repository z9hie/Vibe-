# Code signing policy

[← VibePlayer](../README.md)

## Current status

VibePlayer is MIT-licensed, but **current Windows downloads are unsigned**. SignPath Foundation approval has not been obtained, and no production signing certificate or active signing pipeline is configured. This page describes the proposed process, not an existing certification or partnership.

The unsigned build workflow is [Windows build (unsigned)](../.github/workflows/windows-build.yml). It runs manually on `main`, on a GitHub-hosted Windows runner, tests the source, packages the application, and stores artifacts with their commit and SHA-256 checksums. It does not publish releases, request signatures, or use signing credentials.

## Maintainers and roles

- Author / committer: [z9hie](https://github.com/z9hie).
- Reviewer of external contributions: [z9hie](https://github.com/z9hie).
- Proposed release signing approver: [z9hie](https://github.com/z9hie).

Signing requests must be approved manually by the maintainer. Before onboarding, the maintainer must enable MFA for GitHub and SignPath. No automatic signing of pull requests, fork artifacts, arbitrary uploaded binaries, or third-party projects is permitted.

## SignPath onboarding checklist

1. Read [SignPath Foundation conditions](https://signpath.org/terms) and [apply](https://signpath.org/apply). Approval is discretionary and is not guaranteed merely by adding an open-source license.
2. Project name: **VibePlayer**. Repository: **https://github.com/z9hie/Vibe-**. Homepage: **https://vibecodrs.tech**. License: **MIT**.
3. Describe the application accurately: a Windows Electron music player using yt-dlp for user-requested YouTube Music searches and playback. Include the bundled upstream executable and its provenance; do not hide dependencies.
4. Provide a successful GitHub Actions run as build evidence. Builds must use GitHub-hosted runners.
5. After approval, install the [SignPath GitHub App](https://github.com/apps/signpath), restricted to this repository. Connect the GitHub trusted build system and configure project, artifact configurations and a manual-approval production policy in SignPath.
6. Keep submitter API tokens only in a protected GitHub Actions environment secret, never in source, workflow text or chat. Supply organization ID, project slug and policy slug using environment variables. Production signing should only be available from approved `main`/release refs. Review and pin the official SignPath action to a commit.
7. Review `build/signpath/application.xml` and `distribution.xml` with SignPath. They are drafts, not validated server-side configurations. Verify actual PE metadata on every version change.
8. Integrate and test the entire signing chain before enabling release publishing, as described below.

If approved and once signing actually goes live, add the required credit to the homepage and release/download pages: “Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org)”. **Do not claim this before approval.**

## Electron signing chain — remaining integration

Signing a finished NSIS installer or portable wrapper does **not** sign the application inside it. The final integration must:

1. Build and upload the unpacked app from reviewed source.
2. Request and verify a signature for the project-owned `VibePlayer.exe` before packaging. Preserve third-party files and signatures. Do not sign `yt-dlp.exe`, Electron DLLs or other upstream binaries as if we authored them.
3. Package the signed app without modifying the signed executable. Arrange the Electron Builder signing hook for the generated NSIS uninstaller and outer installer/portable executables, coordinated with the SignPath policy. This requires an approved SignPath configuration; it is not currently implemented.
4. Download signed outputs to a separate directory and verify all expected signatures and timestamps with Windows Authenticode/SignTool. Verify the extracted application and uninstaller as well, not only the outer `.exe` files.
5. Recompute published checksums **after signing**. Never reuse unsigned block maps, update metadata or hashes for signed bytes.
6. Only then publish a new, explicitly signed release. Do not silently overwrite existing unsigned release assets.

If any required signature is missing or invalid, stop release publication. Do not label an unsigned fallback or a test-certificate build as trusted/signed production output.

Current workflow artifacts deliberately retain `unsigned` in their names. They are preparation for this integration, not a workaround for Windows protection.

## Verify signatures locally

```powershell
Get-AuthenticodeSignature '.\release\VibePlayer Setup 0.1.2.exe' |
  Format-List Status, StatusMessage, SignerCertificate, TimeStamperCertificate
```

`NotSigned` means no Authenticode signature. For production outputs require `Valid`, an expected trusted publisher, and a valid timestamp. A test/self-signed certificate is not a substitute for a publicly trusted signing certificate.

A signature identifies the publisher and detects file modifications; it does not prove software is free from bugs or malware. Microsoft SmartScreen also uses reputation and can warn about newly signed builds. We never ask users to disable Defender or SmartScreen.

## Privacy and dependencies

See [PRIVACY.md](PRIVACY.md) for application and website network interactions and local data. Upstream dependencies retain their own licenses; MIT on this repository does not relicense them.

## Official references

- [SignPath Foundation conditions](https://signpath.org/terms)
- [SignPath GitHub trusted builds](https://docs.signpath.io/trusted-build-systems/github)
- [SignPath artifact configuration reference](https://docs.signpath.io/artifact-configuration/reference)
