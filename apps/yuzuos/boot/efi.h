// SPDX-License-Identifier: Apache-2.0
// Subset of the x64 UEFI 2.10 ABI used before ExitBootServices. Compile for the MS x64 ABI.
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>

typedef uint64_t Status;
typedef uint16_t Char;
typedef void *Handle;
typedef struct { uint32_t a; uint16_t b,c; uint8_t d[8]; } Guid;
typedef struct { uint64_t signature; uint32_t revision, size, crc, reserved; } Header;
typedef struct { uint16_t scan, character; } Key;
typedef struct { void *reset; Status (*read)(void *, Key *); } Input;
typedef struct File File;
struct File {
    uint64_t revision;
    Status (*open)(File *,File **,const Char *,uint64_t,uint64_t);
    Status (*close)(File *);
    void *remove;
    Status (*read)(File *,size_t *,void *);
};
typedef struct { uint64_t revision; Status (*root)(void *, File **); } Filesystem;
typedef struct {
    uint32_t revision;
    Handle parent, system, device;
    void *path,*reserved;
    uint32_t options_size;
    void *options;
} Loaded;
typedef struct { uint32_t version,width,height; } ModeInfo;
typedef struct { uint32_t count, index; ModeInfo *info; } Mode;
typedef struct {
    void *query,*set;
    Status (*blt)(void *,uint32_t *,unsigned,size_t,size_t,size_t,size_t,size_t,size_t,size_t);
    Mode *mode;
} Graphics;
typedef struct {
    uint64_t revision;
    Status (*held)(void *,uint16_t *,size_t *,uint16_t *);
} AppleKeys;
typedef struct {
    Header header;
    void *tpl_and_pages[5];
    Status (*allocate)(unsigned,size_t,void **);
    Status (*release)(void *);
    void *events_and_install[9];
    Status (*protocol)(Handle,const Guid *,void **);
    void *lookup[5];
    Status (*load)(uint8_t,Handle,void *,void *,size_t,Handle *);
    Status (*start)(Handle,size_t *,Char **);
    void *exit;
    Status (*unload)(Handle);
    void *exit_services,*monotonic;
    Status (*stall)(size_t);
    void *watchdog_and_protocols[7];
    Status (*handles)(unsigned,const Guid *,void *,size_t *,Handle **);
    Status (*locate)(const Guid *,void *,void **);
} Services;
typedef struct {
    Header header;
    Char *vendor;
    uint32_t revision;
    Handle console_in;
    Input *input;
    Handle console_out,output,err_out,err,runtime;
    Services *services;
} System;
_Static_assert(offsetof(System,services)==96,"EFI_SYSTEM_TABLE");
_Static_assert(offsetof(Services,load)==200,"EFI_BOOT_SERVICES.LoadImage");
_Static_assert(offsetof(Services,handles)==312,"EFI_BOOT_SERVICES.LocateHandleBuffer");
_Static_assert(offsetof(Loaded,options)==56,"EFI_LOADED_IMAGE_PROTOCOL");
static const Guid loaded_id={0x5b1b31a1,0x9562,0x11d2,{0x8e,0x3f,0,0xa0,0xc9,0x69,0x72,0x3b}};
static const Guid path_id={0x09576e91,0x6d3f,0x11d2,{0x8e,0x39,0,0xa0,0xc9,0x69,0x72,0x3b}};
static const Guid fs_id={0x964e5b22,0x6459,0x11d2,{0x8e,0x39,0,0xa0,0xc9,0x69,0x72,0x3b}};
static const Guid gop_id={0x9042a9de,0x23dc,0x4a38,{0x96,0xfb,0x7a,0xde,0xd0,0x80,0x51,0x6a}};
static const Guid keys_id={0x5b213447,0x6e73,0x4901,{0xa4,0xf1,0xb8,0x64,0xf3,0xb7,0xa1,0x72}};
