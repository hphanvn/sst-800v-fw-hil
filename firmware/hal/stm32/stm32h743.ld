ENTRY(Reset_Handler)

MEMORY
{
    FLASH   (rx)  : ORIGIN = 0x08000000, LENGTH = 2048K
    ITCMRAM (xrw) : ORIGIN = 0x00000000, LENGTH = 64K
    DTCMRAM (rw)  : ORIGIN = 0x20000000, LENGTH = 128K
    RAM_D1  (xrw) : ORIGIN = 0x24000000, LENGTH = 512K
    RAM_D2  (rw)  : ORIGIN = 0x30000000, LENGTH = 288K
}

_estack = ORIGIN(DTCMRAM) + LENGTH(DTCMRAM);

SECTIONS
{
    .isr_vector :
    {
        . = ALIGN(4);
        KEEP(*(.isr_vector))
        . = ALIGN(4);
    } > FLASH

    .text :
    {
        . = ALIGN(4);
        *(.text*)
        *(.rodata*)
        . = ALIGN(4);
        _etext = .;
    } > FLASH

    .itcmram :
    {
        . = ALIGN(4);
        _sitcm = .;
        *(.itcmram*)
        . = ALIGN(4);
        _eitcm = .;
    } > ITCMRAM AT > FLASH
    _siitcm = LOADADDR(.itcmram);

    .data :
    {
        . = ALIGN(4);
        _sdata = .;
        *(.data*)
        . = ALIGN(4);
        _edata = .;
    } > DTCMRAM AT > FLASH
    _sidata = LOADADDR(.data);

    .bss :
    {
        . = ALIGN(4);
        _sbss = .;
        *(.bss*)
        *(COMMON)
        . = ALIGN(4);
        _ebss = .;
    } > DTCMRAM

    .dtcmram (NOLOAD) :
    {
        . = ALIGN(4);
        *(.dtcmram*)
    } > DTCMRAM

    .ram_d2_dma (NOLOAD) :
    {
        . = ALIGN(32);
        *(.ram_d2_dma*)
        . = ALIGN(32);
    } > RAM_D2
}
