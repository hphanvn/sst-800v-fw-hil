cmake_minimum_required(VERSION 3.16)
project(sst_800v_fw_hil C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)
set(CMAKE_WINDOWS_EXPORT_ALL_SYMBOLS ON)

option(SST_ENABLE_SANITIZERS "Enable ASan and UBSan on GCC/Clang" OFF)
option(SST_BUILD_ARM "Build bare-metal STM32H743 Supervisor ELF" OFF)

if(SST_BUILD_ARM)
    add_compile_options(
        -mcpu=cortex-m7 -mthumb -mfpu=fpv5-d16 -mfloat-abi=hard
        -ffunction-sections -fdata-sections -Wall -Wextra -Werror -Os
    )
elseif(MSVC)
    set(CMAKE_POSITION_INDEPENDENT_CODE ON)
    add_compile_definitions(_CRT_SECURE_NO_WARNINGS)
    add_compile_options(/W4 /WX)
else()
    set(CMAKE_POSITION_INDEPENDENT_CODE ON)
    add_compile_options(-Wall -Wextra -Werror -Wpedantic)
    if(SST_ENABLE_SANITIZERS)
        add_compile_options(-fsanitize=address,undefined -fno-omit-frame-pointer -g)
        add_link_options(-fsanitize=address,undefined)
    endif()
endif()

set(FW_CORE_SOURCES
    firmware/common/crc.c
    firmware/common/mem_pool.c
    firmware/common/can_proto.c
    firmware/supervisor/hv_fsm.c
    firmware/supervisor/sso_monitor.c
    firmware/supervisor/health_wdg.c
    firmware/supervisor/ota_mgr.c
    firmware/supervisor/blackbox.c
    firmware/supervisor/comms_ao.c
    firmware/supervisor/supervisor_node.c
    firmware/power_cell/safety_clamp.c
    firmware/power_cell/control_loop.c
    firmware/power_cell/power_cell_node.c
)

add_library(sst_firmware_core STATIC ${FW_CORE_SOURCES})
target_include_directories(sst_firmware_core PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/firmware/common
    ${CMAKE_CURRENT_SOURCE_DIR}/firmware/supervisor
    ${CMAKE_CURRENT_SOURCE_DIR}/firmware/power_cell
)

if(SST_BUILD_ARM)
    add_executable(supervisor_stm32h743.elf
        firmware/hal/stm32/startup_stm32h743.c
        firmware/hal/stm32/hal_stm32h7_mpu.c
        firmware/hal/stm32/main_stm32h743.c
    )
    target_include_directories(supervisor_stm32h743.elf PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}/firmware/hal/stm32
    )
    target_link_libraries(supervisor_stm32h743.elf PRIVATE sst_firmware_core gcc)
    target_link_options(supervisor_stm32h743.elf PRIVATE
        -T${CMAKE_CURRENT_SOURCE_DIR}/firmware/hal/stm32/stm32h743.ld
        -nostdlib -Wl,--gc-sections
        -Wl,-Map=${CMAKE_BINARY_DIR}/supervisor_stm32h743.map
    )
    add_library(hal_stm32g4_obj OBJECT firmware/hal/stm32/hal_stm32g4_ll.c)
    target_include_directories(hal_stm32g4_obj PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}/firmware/hal/stm32
    )
else()
    set(SIM_SOURCES
        firmware/hal/sim/flash_sim.c
        firmware/hal/sim/hal_sim.c
        sim_plant/sst_plant.c
        sim_plant/sim_orchestrator.c
        sim_plant/sst_sim_api.c
    )

    add_library(sst_sim SHARED ${SIM_SOURCES})
    target_compile_definitions(sst_sim PRIVATE SST_SIM_EXPORTS)
    target_include_directories(sst_sim PUBLIC
        ${CMAKE_CURRENT_SOURCE_DIR}/firmware/hal/sim
        ${CMAKE_CURRENT_SOURCE_DIR}/sim_plant
    )
    target_link_libraries(sst_sim PUBLIC sst_firmware_core)
    if(UNIX)
        target_link_libraries(sst_sim PRIVATE m)
    endif()

    add_executable(sst_unit_tests tests/unit/test_unit_main.c)
    target_link_libraries(sst_unit_tests PRIVATE sst_firmware_core)
    if(UNIX)
        target_link_libraries(sst_unit_tests PRIVATE m)
    endif()
endif()
