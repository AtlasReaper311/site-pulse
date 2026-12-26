# Vendored worker-meta-kit files

`meta.js` and `cors.js` are byte-for-byte copies from
[worker-meta-kit](https://github.com/AtlasReaper311/worker-meta-kit) v2.0.0
(pilot adoption; the copies come from the v2 pull request head
`d66f2a3`, because the tag does not exist yet). Do not edit them here.
Change the kit, cut a release, then re-vendor from the tag and verify with
`scripts/verify_vendored.py` from the release archive.

Pinned: worker-meta-kit v2.0.0. This Worker moves to a later kit version
only in its own pull request.
