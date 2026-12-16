# CPU Architecture Lab — independent educational simulator

A self-contained browser-based simulator for the COE67-212 CPU architecture assignment. It does not require a server, account, API, npm installation, or a network connection.

## Start

Open **index.html** in a modern browser. Select a machine and example, edit the assembly if desired, and use Load / Reset before each experiment. Use Step phase (or Step clock on the pipelined machine), Step instruction, or Run program. Results board and logs show the current run; changes to settings or source mark previous results stale. Example drafts are retained during the current page session; Restore example restores the built-in template. Export run JSON saves the configuration, source, measured results, registers, memory, phase log and pipeline history of a successful run.

## Machine presets

| Machine | ISA subset | Default bus | Default memory access clocks | Default MHz | Default prefetch |
| --- | --- | ---: | ---: | ---: | --- |
| Intel 8086 | 16-bit x86 | 16 | 4 | 5 | on |
| Intel 8088 | 16-bit x86 | 8 | 4 | 4.77 | on |
| Simple RISC | RV32 | 32 | 1 | 50 | off |
| Pipelined RISC-V | RV32, five-stage | 32 | 1 | 160 | off |
| Tiny RISC-V | RV32I, no MUL | 32 | 1 | 24 | off |

The RISC preset frequencies and the sample data are independent design choices, not recovered from the instructor's original simulator. All machines permit hypothetical 8/16/32-bit buses, 1–100 memory-access clocks, and 0.01–200 MHz. Nonhistorical settings are experiments, not claims about commercially available processors. Frequency changes the reported time, not the cycle count. Time in microseconds = cycles / MHz; CPI = cycles / retired instructions.

## Supported syntax

Comments start with semicolon or hash. Labels end with a colon. A data directive has the form .data ADDRESS: VALUE, VALUE. Values may be signed decimal, 0x-prefixed hex or h-suffixed hex. Addresses are byte addresses; data is little-endian. 8086 data words are 16 bits; RV32 data words are 32 bits. Memory is a separate 64 KiB teaching data space; the code listing uses a separate address space and is not a self-modifying program memory.

8086 subset: MOV, ADD, SUB, CMP, XOR, AND, OR, INC, DEC, MUL (unsigned AX times word operand, DX:AX result), LOOP, JMP, JGE/JL/JG/JLE, JNC/JC, JZ/JNZ, JA/JB/JAE/JBE, JE/JNE, NOP, HLT. General word registers AX CX DX BX SP BP SI DI; direct and supported register-indirect addressing. CF, ZF, SF and OF are displayed; undefined MUL flags are shown as undefined. PF, AF, segment registers, interrupts and privileged/system behavior are outside scope.

RV32 subset: ADD, SUB, SLL/SRL/SRA, SLT/SLTU, XOR/AND/OR, ADDI, SLTI/SLTIU, XORI/ANDI/ORI, SLLI/SRLI/SRAI, LUI, LW/SW, BEQ/BNE/BLT/BGE/BLTU/BGEU, JAL, MUL (where enabled), NOP, EBREAK. LI/MV/J/BNEZ/BEQZ expand to encoded instructions. HALT and HLT are lab aliases for EBREAK, treated here as stopping execution rather than raising a debugger trap. LW/SW enforce 4-byte alignment as this lab's execution environment. The architectural x0 register is always zero. RV32 wraparound has no hardware OF flag.

The assembler produces real instruction encodings for its supported forms, including ModR/M and relative displacements on 8086 and RV32 instruction fields. The semantic engine executes the parsed instruction representation; it is not a general binary emulator.

## Timing model

**This is not a recovered original simulator, a cycle-exact Intel 8086/8088 emulator, or a model of any commercial RISC-V microarchitecture.** Correct architectural behavior and internally consistent pedagogical timing are separate requirements.

### Sequential 8086 and 8088

For each instruction the engine computes a fetch, one-clock decode, optional one-clock address phase, optional memory read, execute, and write-back or memory write. Fetch cost depends on instruction bytes, configured bus width and demand memory latency. Data transfers count the bus words spanned by the address range; e.g. an odd 16-bit word may require two transfers on a 16-bit bus. Core execute cost is one clock except for MUL, which uses a fixed 128-clock pedagogical microcode cost. This is within the scale of historical word multiply timing (Intel documents variable 118–133 clocks for register MUL), but it is not the historical total timing. Exact EU microcode and BIU fetch alignment/arbitration are not reproduced.

The queue has a 6-byte capacity on the 8086-style machine and 4 bytes with an 8-bit bus in this model. Fetch consumes queued bytes first. Non-bus internal clocks earn background prefetch credits; each memory-latency interval can refill up to one bus word, capped by queue capacity. Taken control transfers clear the queue. This is a simplified byte-credit queue model, not a complete concurrent bus simulator. Demand bus transfer counts exclude background queue refills.

### Simple and Tiny RISC

Each encoded instruction consumes fetch, decode, execute, and write-back clocks in the sequential model, plus optional address and data-memory phases. Each instruction fetch and LW/SW data access uses the configured number of bus transfers multiplied by memory latency. Tiny rejects MUL. RV32I does not require the M extension; the additional MUL instruction is supported only on enabled presets.

### Pipelined RISC-V

The engine advances a real in-order IF/ID/EX/MEM/WB stage-state model one clock at a time. An instruction occupies a stage until that stage can advance; forwarding uses the completed MEM value or the architectural register file. A dependent instruction immediately following a load is held in ID when the producer is in EX. Taken branches are resolved in EX and squash younger IF/ID instructions; squashed instructions do not retire or write state. Separate instruction and data memory ports are assumed; each port takes configured bus-transfer time. Slow fetch/data paths can overlap or create structural waits. The chart records actual stage occupancy and flags squashed instructions. At the default 32-bit, one-clock memory configuration the standard decomposition is retired instructions + four fill/drain clocks + load-use stalls + squashed slots. For nondefault memory timing, the residual displayed includes memory waits and overlapping effects; it is not a physical power or latency breakdown.

## Validation and compatibility

Run on the development machine:
    node tests/engine.test.js
    node tests/encoding.test.cjs
    node tests/audit.test.cjs
    node tests/browser.test.cjs

Engine tests cover all 25 question scenarios, all machine/example combinations, flags against independent arithmetic, real instruction-byte fixtures, signed/unsigned branches, little-endian memory and odd addresses, invalid assembly, reset, differential pipeline-versus-sequential execution, wrong-path suppression, configuration sweeps and cycle-by-cycle retirement. Browser tests use installed Google Chrome headless and exercise actual UI controls at multiple viewport sizes. Tests use synthetic input data, not a student's N or submission. Some test fixtures exercise assignment-like program edits; review before making a public repository or publishing test sources to students.

**Known compatibility difference — B1:** The assignment states that repeated addition wins at 12 × 10 in its original simulator. This independently selected timing model does not reproduce that premise. The multiplier sweep, fixed modeled MUL timing, equation and crossover measurement work, but the crossover differs. Historical Intel timing is operand-dependent and does not imply the original teaching model. We deliberately do not adjust cycle constants merely to force that result. The instructor should approve the alternate timing model before its measurements are used as assignment evidence.

Other original presets, code bytes, exact clock counts and visual behavior cannot be verified against the unavailable instructor simulator. Passing these tests verifies the implemented subset and model, not equivalence to that simulator or all real CPU behavior. No physical power simulation is included; B13 requires reasoning from measured latency/code size and an explicit qualitative clock-power tradeoff.

## Technical references

- Intel, *The 8086 Family User's Manual*, October 1979, instruction set reference and BIU/prefetch sections: https://www.inf.pucrs.br/~calazans/undergrad/orgcomp_EC/mat_microproc/intel-8086_family_Users_Manual.pdf
- RISC-V International, *RV32I Base Integer Instruction Set, Version 2.1*: https://docs.riscv.org/reference/isa/unpriv/rv32.html
- RISC-V International, *M extension*: https://docs.riscv.org/reference/isa/unpriv/m-st-ext.html

These references support architectural semantics and historical context, not the simulator's independent cycle formulas.

## Deployment

The runtime consists of index.html, style.css, engine.js, app.js and README.md. The app uses relative local paths and can be served by a static host such as GitHub Pages. This project has not been published. Review the validation report and known timing differences before deployment.


### Correctness audit (2026-12-17)

The second audit found and corrected three defects: non-bracketed memory operands could be interpreted as memory, effective-address displacements could be silently truncated outside the supported 16-bit range, and the pipelined retirement PC did not follow taken branches. Runtime writes are now tracked separately from data initialization so overwritten initialized words are highlighted. The new regression tests include conditional branches against independent signed/unsigned comparisons, RV32 ALU operations against a BigInt oracle, alignment traps even when the load destination is x0, and phase/instruction/run equivalence. Timing constants and the existing timing algorithm were not changed.

Sequential Step phase exposes the timing schedule; architectural register/flag and memory changes are committed at the end of an instruction, not simulated as hardware-level latch updates in each phase. The simplified prefetch model and fixed MUL cost remain limitations; no original-simulator or cycle-exact hardware equivalence is claimed. The model uses an execution environment that traps misaligned RV32 word accesses; other real RISC-V execution environments may permit them.

### Public release
The public repository contains the simulator runtime and model documentation. Local validation fixtures that contain assignment-like program edits are intentionally not published; they remain available for instructor review separately.
