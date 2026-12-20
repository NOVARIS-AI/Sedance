# OpenPhoneUse adaptation in SEDANCE

Status: source adapted into the Android Live View path; Android build and device verification are still required.

- Upstream: https://github.com/joungminsung/OpenPhoneUse
- Pinned upstream commit: `de9fb5dd645c2c9c1ef338f6e4e2f95019bb44ad`
- License: MIT; exact upstream license retained at `apps/android/THIRD_PARTY_LICENSES/OpenPhoneUse-MIT.txt`.
- Adapted upstream components: the Set-of-Mark geometry and drawing approach from `app/src/main/java/com/phoneuse/agent/MarkLayout.kt` and `app/src/main/java/com/phoneuse/service/MarkPainter.kt`.
- SEDANCE destination: `apps/android/app/src/main/java/ai/openclaw/app/liveview/LiveViewScreenMarkPainter.kt`.

## Integration

When the user has enabled Android Live View and the third-party Accessibility Control service is connected, `mobile.ui.observe` publishes the latest actionable accessibility-node bounds to the in-process Live View frame bus. The capture service draws bounded numbered labels onto outgoing preview frames. Labels use SEDANCE node references (`n0`, `n1`, ...) to align with the observed accessibility tree. The marks are transient in-memory metadata; no screenshots or recordings are written by this feature.

The implementation deliberately imports only the small visual-grounding component, not OpenPhoneUse's separate agent loop, provider clients, permission model, or action executor. Existing SEDANCE Gateway pairing, action confirmation, snapshot freshness, Android MediaProjection consent, and stop controls remain authoritative.

## Verification status

- Added JVM geometry tests for label mapping and frame bounds.
- Build/test execution and physical-device visual verification have not yet been run in this session.
