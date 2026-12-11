IMPERIAL TO METRIC CONVERTER (Firefox add-on)
=============================================

Converts imperial measurements on web pages to metric (in.-lbs. to N·m,
inches to mm, psi to bar, and more). Click the toolbar icon to turn it on
or off, choose which metric unit each kind of measurement converts to, or
set a kind of measurement to "Don't convert". Shortcut: Alt+Shift+U.


CONTENTS
--------

  1. Add the add-on to Firefox
       - Permanent install
       - Temporary install
  2. Update the add-on (users)
  3. Release a new version (authors)
  4. Add co-authors


1. ADD THE ADD-ON TO FIREFOX
----------------------------

Permanent install (needs the signed .xpi file)

  Download the newest .xpi from
  https://github.com/DCMk19/Imperial-Metric-Addon/releases

  1. Open Firefox.
  2. Drag the signed .xpi file into the Firefox window.
     Or: open " about:addons ", click the gear icon, choose
     "Install Add-on From File...", and pick the .xpi.
  3. Click "Add" when Firefox asks.
  4. Optional: click the puzzle-piece icon in the toolbar, then the gear
     next to "Imperial to Metric Converter", and choose "Pin to Toolbar".

  The add-on stays installed after Firefox restarts.

Temporary install (no signed file needed, for trying out changes)

  1. Open " about:debugging#/runtime/this-firefox " in Firefox.
  2. Click "Load Temporary Add-on...".
  3. Pick "manifest.json" in this folder.

  A temporary add-on is removed every time Firefox closes. Remove it before
  installing the signed .xpi, so the two copies do not clash.


2. UPDATE THE ADD-ON (USERS)
----------------------------

Versions 1.1 and later update themselves. Firefox checks about once a day
and installs the newest release from
https://github.com/DCMk19/Imperial-Metric-Addon/releases

  - To update straight away: open " about:addons ", click the gear icon,
    and choose "Check for Updates".
  - To see which version you have: open the add-on's popup; the version is
    shown next to the name.

Versions 1.0.x do NOT update themselves. If you have one of those, install
the newest .xpi from the releases page once, by hand (section 1). After
that, updates are automatic.


3. RELEASE A NEW VERSION (AUTHORS)
----------------------------------

Releases are automatic. Whenever a change to the add-on's files is pushed
to the "main" branch on GitHub, the "Sign and release" workflow
(.github/workflows/release.yml):

  1. gives the build a new version number,
  2. sends it to Mozilla to be signed (unlisted, so it stays private),
  3. publishes the signed .xpi as a GitHub release.

Installed copies pick the release up on their next update check.

One-time setup (needs the Mozilla account that owns the add-on)

  1. Sign in at  https://addons.mozilla.org/developers/addon/api/key/
     and generate API credentials.
  2. On GitHub, open the repository's
     Settings > Secrets and variables > Actions, and add two repository
     secrets:
       AMO_JWT_ISSUER  = the "JWT issuer" value
       AMO_JWT_SECRET  = the "JWT secret" value
  3. Push a change (or open the Actions tab, pick "Sign and release", and
     click "Run workflow").

Version numbers

  The version is the first two numbers of "version" in manifest.json plus
  the workflow's run number: "1.1.0" in the manifest and run 7 gives 1.1.7.
  You never need to edit it for a normal release. To start a new series
  (for example 1.2 or 2.0), change the first two numbers in manifest.json.

If a release fails

  Open the Actions tab on GitHub and read the failed step. To try again use
  "Run workflow", not "Re-run jobs": Mozilla refuses a version number it has
  already seen, and only a fresh run gets a new one.

Do not change the add-on ID ("imperial-to-metric-converter@local") or the
"update_url" in manifest.json. With a different ID Firefox treats it as a
different add-on, and without the update address copies stop updating.

Releasing by hand (if the workflow cannot be used)

  1. Raise "version" in manifest.json.
  2. Zip these seven files: manifest.json, background.js, content.js,
     convert.js, popup.html, popup.js, icon.svg. In PowerShell:

       Compress-Archive -Path manifest.json,background.js,content.js,convert.js,popup.html,popup.js,icon.svg -DestinationPath dist\imperial-to-metric-converter.zip

  3. Sign in at  https://addons.mozilla.org/developers/ , open the add-on
     from "My Add-ons", choose "Upload New Version", and upload the zip.
  4. Download the signed .xpi and share it. Copies installed this way only
     update automatically if a GitHub release with a higher version exists.


4. ADD CO-AUTHORS
-----------------

Co-authors can upload new versions from their own Mozilla accounts. Only
an owner of the add-on can add them.

  1. The new author creates a Mozilla account at
     https://addons.mozilla.org  (click "Log in", then sign up) and tells
     you the email address they used.

  2. Sign in at  https://addons.mozilla.org/developers/  and open the
     add-on from "My Add-ons".

  3. In the menu on the left, choose "Manage Authors & License".

  4. Under "Authors", enter the new author's email address and pick a role:
       Owner      - can do everything, including adding and removing
                    authors and deleting the add-on.
       Developer  - can upload new versions and edit the add-on's details.

  5. Click "Save Changes".

  6. Mozilla emails the new author an invitation. They must accept it
     before they get access.

Keep at least two owners, so the add-on can still be updated if one person
leaves.
