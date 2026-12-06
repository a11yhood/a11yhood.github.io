# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Releases are tagged `vX.Y.Z`.

This file starts from the change below; prior history is not backfilled.

## [Unreleased]

### Added

- Anyone signed in can appeal a product ban from the banned product's page (#509). Moderators and admins review appeals in the user requests panel, which shows the product, its ban reason and the appeal; approving an appeal unbans the product. Your appeals and their outcome appear on your requests page and on the product page. Needs a backend with ban appeals (a11yhood/backend `ban-appeal` requests).
- Reviewers can add an optional note when approving or rejecting a request; the requester sees it with the request.

### Changed

- The banned-product notice now says the product is banned, not "banned from updates", and explains that banned products are hidden from search and can't be edited.

### Fixed

- Product page rating, signed out: the "Sign in to rate this product" button wrapped five star radio buttons, and a second button showed "Rate this product" but was named "Sign in to rate this product". Voice control offered the stars as targets that did nothing, and "click Rate this product" did not match (WCAG 4.1.2, 2.5.3). It is now one button named "Rate this product (sign in required)", with decorative stars. See #73.
- Read-only star ratings are announced once as "Rated 3.5 out of 5 stars" (or "Not yet rated") instead of as five unchecked radio buttons, and the rating buttons say "Rate 1 star" rather than "Rate 1 stars".
- Header: the signed-in user menu button shows the username but was named "User menu", so a voice control user saying "click <username>" got no match (WCAG 2.5.3 Label in Name). Its name now starts with the username ("alice, user menu"). See #73.
- Tests: regression tests check the header links' accessible names with Tailwind's `hidden` and `sr-only` CSS applied (jsdom does not load Tailwind), so a label hidden with `hidden` again would fail.

## [0.6.8] - 2026-12-04

### Fixed

- Blog post titles on `/blog` are now real links, so keyboard and screen-reader users can open posts; titles in the blog manager table link to the post too.
- Pressing Enter or Space on a button or link inside a product card or list item no longer navigates to the product page instead.
- The About, Blog, Collections and Products header links keep their accessible names on narrow screens and at 400% zoom, and mark the current page with `aria-current`.
- Notification live regions are now always present on the page, so screen readers announce the first alert or status message.
- Saving a collection change on a product page is no longer overwritten by a slower, older collections request.

## [0.6.7] - 2026-12-03

### Changed

- The admin scraper controls list only the scrapers the backend reports (new `GET /api/scrapers/available`), instead of every approved website, and use the backend's authorization status instead of per-site checks. Needs backend 0.6.11 or later.
- Removed the unused legacy OAuth2 scraper module.

## [0.6.6] - 2026-12-02

### Security

- The Ravelry and Thingiverse sign-in code is sent to the backend in a request body instead of the address, so it stays out of access logs. Needs backend 0.6.10 or later.
- The local dev sign-in cannot be switched on for the live site: the release workflow sets it off, a Vercel production build fails if it is on, and it is ignored on a11yhood.org.

### Fixed

- The footer shows the release version instead of "Version unknown" on the live site. The build reads it from this changelog when no tag is available.

## [0.6.5] - 2026-12-02

### Security

- OAuth credentials for scraper sources are kept by the backend only. Values saved in the browser by earlier versions are deleted when the app loads, and diagnostics no longer show secrets. Release together with the matching backend.

## [0.6.4] - 2026-11-30

### Changed

- Asking to edit a product that nobody owns now makes you its editor right away.

## [0.6.3] - 2026-11-30

### Changed

- Local development, CI and Vercel use Node.js 24. Node.js 20 reached end of life in April 2026. See a11yhood/a11yhood.github.io#599.
- CI: documentation-only PRs no longer need the full backend suite, and adding an unrelated label no longer reports a passing `test-with-backend` check.
- The old `a11yhood.github.io` address redirects to `a11yhood.org` once the **Publish GitHub Pages redirect** workflow has run.

### Security

- Hardened how page metadata is inserted for link previews.

### Fixed

- CI: the `run-full-backend` label is now cleared on new commits. The workflow lacked permission to remove it.

### Removed

- Unused Jekyll tasks and files, and the `install-node` pixi task and extra Linux package installs in CI (`npm ci` installs those packages from the lockfile).

## [0.6.2] - 2026-11-28

### Added

- Signed-out visitors now see account-only actions (Submit Product, add to collection, join a discussion, create a collection). Choosing one starts sign-in and returns to the same page. See a11yhood/a11yhood.github.io#104.
- Accessibility statement (`ACCESSIBILITY.md`) and an accessibility report form for GitHub issues. See a11yhood/a11yhood.github.io#582 and a11yhood/a11yhood.github.io#583.
- Vercel Speed Insights, to measure page performance.

### Fixed

- Blog summaries on the home page and blog list show readable text instead of raw Markdown, and no longer end partway through ordinary words. See a11yhood/a11yhood.github.io#589.

### Removed

- The unused featured blog carousel component.

## [0.6.1] - 2026-11-01

### Changed

- Products page: paging, sort and filter clicks now fetch faster instead of waiting out the 400 ms search-typing debounce (the debounce still applies while the search text changes), and product card and list images load lazily, so a page no longer requests all of its images at once through the backend. See a11yhood/a11yhood.github.io#441.

### Fixed

- Products page: clicking "Previous" back to page 1 on the default view (no filters or sort change) no longer leaves page 2's products on screen under a "Page 1" label. The "reuse the initial load's products" shortcut now applies only until the view first moves off them, so returning to the default view refetches. Covered by a regression test in `App.pagination.filters.test.tsx`. See a11yhood/a11yhood.github.io#441.
- Products page: clicking "Next" with a source, tag, type, rating, search or date filter active no longer snaps back to page 1. The page now resets only when the filters themselves change, instead of after every fetch. See a11yhood/a11yhood.github.io#521.
- Collection write calls (`APIService.updateCollection`, `deleteCollection`, `addProductToCollection`, `removeProductFromCollection`, `addMultipleProductsToCollection`, `addCollectionEditor`, `removeCollectionEditor`) now send the collection's and product's UUID `id` instead of a slug, matching the backend's write-endpoint contract (a11yhood/backend#288). A slug on these calls now returns `404`. Reads are unaffected. See a11yhood/a11yhood.github.io#524.
