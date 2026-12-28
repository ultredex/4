# Mayor candidates in Directory

Generate the separate mayor shard and pin verified portraits from a ge0r9b/v4 checkout:

    node app/tools/sync_mayor_candidates.mjs --v4 /path/to/ge0r9b-v4

Add --check to verify that the generated files are current without writing them.
The existing candidates.json shard is unchanged.

The sync first reads v4's v3/app/public/mayor-photos.json. Each portrait matches
only the listed names in its state and city. Local portraits, including
/img/people/mayor/, /people/governor/thumbs/, and /img/people/leg/, are copied
to app/public/img/cand/<sha256>.<ext> and pinned in cand-photos.json.
The source_url, license, and credit_line are retained on the mayor entry and in
cand-photos.json under mayor.sources. Previously reviewed portraits remain
available when the scoped manifest has no entry for that mayor.

Reviewed identities are in data/mayor-photo-review.json. Known wrong-person
matches are listed under blocked. When new headshots are added to v4's
member-photos.json, either:

- add a reviewed mapping to data/mayor-photo-review.json with the mayor's exact
  name, city, state, and the manifest entry's key (member), name (member_name),
  and photo_url; or
- add city and state to the new member-photos.json entry (optionally
  "office": "mayor"), or add a seat "mayor:<ST>:<city>" to its seats array.

The sync reports unverified name-only matches and leaves those mayors with the
person icon. Only public domain, CC0, CC BY, and CC BY-SA photos with credit are
included.

Fetch and verify all pinned portraits before deploying:

    node app/tools/fetch_cand_photos.mjs --v4 /path/to/ge0r9b-v4

Test:

    node app/tools/test_mayor_candidates.mjs
    node app/tools/test_candidates.mjs
    node app/tools/test_sync_mayor_photos.mjs
