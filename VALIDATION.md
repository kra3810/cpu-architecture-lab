# Validation status

- Engine: 35 test groups passed; 0 assertion failures. Includes 25 assignment scenarios and 4,000 randomized 16-bit arithmetic flag cases.
- Encoding: 28-byte x86 instruction stream matched GNU as/objcopy byte for byte. 14 independent RV32 encoding fixtures passed. No independent RV32 assembler was installed.
- Browser: 21 checks passed at each of three Chrome viewport configurations (actual widths 1440, 800, 500 CSS px); 63 checks total. The requested 430px headless window was clamped to 500px by Chrome. Desktop screenshot reviewed in .validation/desktop.png.
- Known mismatch: B1's original repeated-addition-versus-MUL premise is not reproduced. The independent timing model was not modified to force the expected conclusion.
- Browser tests exercised control interactions, responsive layout and the error path. Cross-browser behavior, device-touch interaction, JSON download completion and real hardware cycle equivalence have not been independently validated.
- Original instructor simulator unavailable. Its exact data, encodings and timing cannot be recovered or compared. The implemented subset and model are reproducible; no claim of full CPU emulation or assignment acceptance.

Reproduce:
    node tests/engine.test.js
    node tests/encoding.test.cjs
    node tests/browser.test.cjs


## Re-audit after UX revision (2026-12-17)
- Original engine suite: 35 groups passed.
- Additional audit: 7 groups passed; includes 490 signed/unsigned 8086 branch comparisons and 60 independent RV32 BigInt input pairs across three execution configurations.
- Encoding checks: original GNU assembler comparison and 14 RV32 reference fixtures passed.
- Browser: 35 checks at each of 3 viewport sizes, 105 total, passed.
- Fixed invalid memory operand acceptance, out-of-range displacement truncation, missing supported base/index + displacement forms, pipelined retired PC after taken branches, and runtime-write highlighting of overwritten initialized data.
- No changes to timing formulas; B1 compatibility difference remains. Other timing/physical CPU limitations documented in README.
- UI layout unchanged.
