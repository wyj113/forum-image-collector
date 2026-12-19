# Publishing on GitHub

This directory is the public source tree. Upload this project, not a personal workspace or an unrelated project archive.

## Verify locally

```sh
npm ci
npm test
npm run check
python tools/package.py
git status --short
```

`dist/` contains extension, source and Mac handoff ZIPs, plus SHA-256 checksums. They use explicit source file lists and exclude `.git`, `node_modules`, local previews, environment files and unrelated archives. The handoff includes the newly built extension ZIP. Update the source list in `tools/package.py` when adding project files. Do not commit generated releases into the source tree; attach the extension ZIP to a GitHub Release instead.

## Create a repository

Create an empty repository named `forum-image-collector` on your own GitHub account. Set the description, visibility and repository URL yourself. This project does not contain a configured remote or an invented account name.

If using the local Git directory, review `git diff --cached` before the first commit, then commit using your own Git identity. Add the remote URL provided by GitHub and push `main`. Alternatively, upload the clean source ZIP contents through GitHub's interface, preserving the `.github` directory and other dotfiles.

## Release

Create a `v2.1.0` release, use the matching changelog entry, and attach `dist/forum-image-collector-v2.1.0.zip`. A user installs its `extension/` directory using Chrome's “Load unpacked” option.

Check the license choice and attribution before public release. The included MIT license uses a neutral contributor attribution; no personal name or email is required by this source tree. Enable private vulnerability reporting if you want to accept private reports through GitHub.

GitHub publication, a successful Actions run and Chrome Web Store approval are separate events. Preparing this directory does not publish it to GitHub or the Chrome Web Store.
