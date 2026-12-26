# Vendored worker-meta-kit files

`meta.js` and `cors.js` are byte-for-byte copies from
[worker-meta-kit](https://github.com/AtlasReaper311/worker-meta-kit) v2.0.0
(pilot adoption; copied from worker-meta-kit main commit `ada4660`, the
commit v2.0.0 is to be tagged on; the git tag itself is still to be created). Do not edit them here. CI checks them against `kit/worker-meta-kit-2.0.0.release-manifest.json`.
Change the kit, cut a release, then re-vendor from the tag and verify with
`scripts/verify_vendored.py` from the release archive.

Pinned: worker-meta-kit v2.0.0. This Worker moves to a later kit version
only in its own pull request.
