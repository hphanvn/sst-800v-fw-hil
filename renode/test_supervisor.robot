*** Settings ***
Suite Setup     Setup
Suite Teardown  Teardown
Test Teardown   Test Teardown
Resource        ${RENODEKEYWORDS}

*** Variables ***
${UART}         sysbus.usart3
${ELF}          ${CURDIR}/../build-arm/supervisor_stm32h743.elf

*** Test Cases ***
Supervisor Boots Through Init SelfTest And Standby
    Execute Command          mach create "mv_sst_800v_supervisor"
    Execute Command          machine LoadPlatformDescription @platforms/cpus/stm32h743.repl
    Execute Command          sysbus LoadELF @${ELF}
    Create Terminal Tester   ${UART}

    Start Emulation
    Wait For Line On Uart    MV-SST-800V Supervisor STM32H743 Boot
    Wait For Line On Uart    FSM: ST_INIT -> ST_SELF_TEST
    Wait For Line On Uart    FSM: ST_SELF_TEST -> ST_STANDBY
