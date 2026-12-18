# P0 upstream source acquisitions

These entries are pinned Git submodules, not copied or merged application code. A recursive submodule checkout retrieves complete upstream source at the exact commit recorded in the parent tree.

| Upstream | Pinned commit | Licence | Intended study |
|---|---|---|---|
| Mika | b524369f11a7f215c864af778e7ebbad8d71a4cd | Apache-2.0 | Android companion and app interaction |
| OpenPhoneUse | de9fb5dd645c2c9c1ef338f6e4e2f95019bb44ad | MIT | Android accessibility phone control |
| CUA | 2afa50dc61564ebc4ea2c7cdb273303c52044c7b | MIT | Cross-OS computer-use drivers and evaluation |
| Agent S | 0e6270afcc0d74dff3701818a8a28e099b573d26 | Apache-2.0 | Desktop GUI planning and execution |
| Freefall | 8fc22dd0255aebf05d1aa777dd2920ebdcdd472a | MIT | Voice and screen desktop agent; macOS-focused |
| Screen Relay | https://github.com/vercel-labs/screen-relay (protocol adapter; not a submodule) | Apache-2.0 package; engine/x264 notices apply | H.264 desktop stream and input protocol adapter in `src/agents/screen-relay-adapter.ts` |

## Not vendored

DroidClaw (https://github.com/unitedbyai/droidclaw) is intentionally excluded because repository metadata did not expose a declared licence during this check. Review its root licence files and obtain licence clarity before redistributing or copying code.

## Integration rules

- Keep upstreams isolated; do not merge their applications into the SEDANCE runtime wholesale.
- Inspect full licence and dependency notices before extracting files.
- Preserve copyright notices and attribution for adapted code.
- Build and test each adapter independently before enabling it.
- Freefall is macOS-focused; do not treat it as an Android implementation.
- These pins are source acquisitions for inspection, not proof that capabilities are integrated or production-ready.
