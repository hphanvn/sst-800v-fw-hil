# MV-SST-800V — 1 MW 800V DC Solid-State Transformer Digital Twin & Portable Firmware Platform

Clean-room, production-grade **1 MW 800V DC Medium-Voltage Solid-State Transformer (`MV-SST-800V`)** firmware and 250 ns virtual-time Hardware-in-the-Loop (HIL) digital twin. All contactor transitions, cascaded 50 kHz Dual Active Bridge (DAB) phase-shift control, thermal derating, 22 Hz Sub-Synchronous Oscillation (SSO) monitoring, Dual-Bank A/B OTA rollback, Windowed Watchdog (WWDG), and sub-microsecond `BKIN` trips execute inside compiled C11 firmware.

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Host_SIL["Deterministic 250 ns Virtual-Time Plant (sim_plant/)"]
    GRID["1200V DC Grid + Sag/SSO"] --> PRE["Precharge 50Ω / Main 0.05Ω"]
    PRE --> DAB["2x Interleaved 500 kW SiC DAB (0° / 180°)"]
    DAB --> BUS["800V DC Bus (4 mF) + GPU Rack / Short"]
    DAB --> TH["SiC Thermal Model (Tj)"]
  end

  subgraph Firmware["Portable C11 Firmware (firmware/)"]
    PC["Power Cells #1 & #2 (50 kHz ISR + safety_clamp)"]
    SUP["Supervisor Active Objects: fsm_ao, comms_ao, ota_ao, sso_ao, blackbox_ao + WWDG"]
    PC <-->|"FDCAN CRC8+Seq4 / SPSC + DoubleBuf"| SUP
  end

  Host_SIL <-->|"250 ns BKIN + 20 us HRTIM Shadow"| Firmware
  Firmware -->|"ctypes ABI (libsst_sim.so / sst_sim.dll)"| UI["FastAPI + WebSocket 3D SCADA Bench (bench_ui/)"]
```

---

## Engineering Specifications

| Subsystem | Specification |
|---|---|
| **Rated Power / Bus** | 1 MW nominal (`2 x 500 kW` interleaved SiC DAB), `1200V DC` primary -> `800V DC` secondary |
| **Physics Sub-Step** | `dt = 250 ns` (80 ticks per `20 us` 50 kHz PWM period); Cell #1 at `0 deg` (tick 0), Cell #2 at `180 deg` (tick 40) |
| **Hardware BKIN + LEB** | `250 ns` Leading-Edge Blanking masks benign `1100 A / 200 ns` switching spikes; sustained shorts trip `BKIN` in `<= 500 ns` |
| **Supervisor Architecture** | Zero-mutex Active Objects (`fsm_ao`, `comms_ao`, `ota_ao`, `sso_ao`, `blackbox_ao`) + `[4 ms, 12 ms]` Windowed Watchdog |
| **Thermal & N+1 Derating** | `Tj >= 85 C` -> 70% cap (`700 kW`), `<= 75 C` hysteresis recovery, `>= 105 C` fault; Cell #2 loss -> `500 kW` single-cell ride-through |
| **SSO Grid Monitor** | `1 kHz` DC-blocking HPF + 5-bin Goertzel (`16–34 Hz`); `> 30 Vpp` (`> 200 ms`) -> damped derating; `> 120 Vpp` -> trip |
| **Black-Box Recorder** | 500 pre-trigger (`10 ms`) + 100 post-trigger (`2 ms`) cycles (`28,836 B`) with IEEE 802.3 CRC32 trailer |
| **Dual-Bank A/B OTA** | HV interlock (`ST_STANDBY` only), CRC32 verification, `50 ms` (5 WWDG windows) trial confirmation, automatic WWDG rollback |

---

## Honest 90/10 Real-Silicon Portability Breakdown

| Layer | Portable C11 (~90%) | Target-Specific HAL (~10%) |
|---|---|---|
| **Core Control & Safety** | `firmware/common/`, `firmware/supervisor/`, `firmware/power_cell/` — zero OS, zero `<stdlib.h>`/`<stdio.h>`, zero heap, `< 250` lines/file | `firmware/hal/sim/` (file-backed flash, virtual FDCAN/plant) vs. `firmware/hal/stm32/` (MPU D2 SRAM1, `USART3`, `FDCAN1`, `HRTIM1 PREEN`, `stm32h743.ld`) |
| **Concurrency & IPC** | `os_adapter.h`, `fw_atomic.h`, `spsc_ring.h`, `double_buf.h`, `mem_pool.c` | SIL ticks Active Objects deterministically every `1 ms`; STM32H743 FreeRTOS maps `ao_post()`/`ao_process_all()` to `xQueueSend` + `xTaskCreateStatic` |
| **Timing & Triggers** | `control_loop_step()`, `safety_clamp_phase()`, `power_cell_bkin_isr()` | SIL invokes ISRs on ticks `0` and `40`; STM32G474 triggers via `HRTIM_SYNCOUT -> HRTIM_SYNCIN` and hardware `BKIN` comparator |

---

## Quickstart

See [`PROJECT_MAP.md`](PROJECT_MAP.md) for the container map, front doors, and global invariants.

### Canonical Verification (Boundaries + CMake + Zero-Heap + Pytest)
```bash
make verify
# or directly:
python3 scripts/verify.py
```

### Linux / WSL2
```bash
cmake -B build-wsl -DCMAKE_BUILD_TYPE=Release
cmake --build build-wsl -j
./build-wsl/sst_unit_tests
python3 tests/unit/check_zero_heap.py --lib build-wsl/libsst_firmware_core.a
pytest -v tests/sil/test_fault_injection.py
```

### Windows (MSVC)
```powershell
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
.\build\Release\sst_unit_tests.exe
pytest -v tests/sil/test_fault_injection.py
```

### Launch 3D HIL SCADA Bench
```bash
pip install -r bench_ui/requirements.txt
python3 run_bench.py
```

### ARM Cross-Compile & Renode (`>= 1.16.0`)
```bash
cmake -B build-arm -DCMAKE_TOOLCHAIN_FILE=firmware/hal/stm32/arm-none-eabi.cmake -DSST_BUILD_ARM=ON
cmake --build build-arm -j
arm-none-eabi-size build-arm/supervisor_stm32h743.elf
renode --disable-gui -e "i @renode/stm32h743_supervisor.resc; start"
```
