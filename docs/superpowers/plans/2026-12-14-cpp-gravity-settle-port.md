# C++ gravity weights + settle port

Implemented against Cursor plan `cpp_settle_gravity_port`. Specs under `docs/superpowers/specs/2026-12-14-*-design.md`.

**Verify:** `simcore_test` OK, `simparams_test` OK (P4 mask 75), `check-fields` ok 44, `compare-slice fixtures/gravity-step.json` **slice ok** (JS↔Rust↔C++ within 1e-5).
