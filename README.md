# @ottili/foundation-tui

Ottili Foundation v2 package, stage **D0**.

Runtime support (declared): `- / N / - / T` (B/N/S/T).
Runtime support proven by the D0 packed-consumer harness: `N, T`.

Public subpaths: `.`, `./text`, `./screen`, `./input`, `./stream`, `./primitives`.

D0 contains no domain logic and no service behavior. It fixes the package identity,
export surface and dependency edges so consumers can be tested against real artifacts.
