// SPDX-License-Identifier: Apache-2.0
#include "efi.h"

#define FAILED (0x8000000000000001ULL)
#define PATH_CAP 260
#define COUNT(a) (sizeof(a)/sizeof((a)[0]))
typedef struct { Handle device; Char path[PATH_CAP]; } Target;
enum { YUZU, MAC, WINDOWS, LINUX, MAX_SYSTEMS };
static Target targets[MAX_SYSTEMS];
static Services *bs;
static Handle self;
static Char command[2048];
static char config[1536];
static uint64_t dirent[512];

static bool append(Char *dest,size_t cap,const Char *s) {
    size_t i=0;
    while(i<cap && dest[i]) i++;
    while(i+1<cap && *s) dest[i++]=*s++;
    if(i>=cap) return false;
    dest[i]=0;
    return !*s;
}

static File *volume(Handle device) {
    Filesystem *fs=NULL;
    File *root=NULL;
    if(bs->protocol(device,&fs_id,(void **)&fs) || fs->root(fs,&root)) return NULL;
    return root;
}

static bool exists(File *root,const Char *path) {
    File *f=NULL;
    if(root->open(root,&f,path,1,0)) return false;
    f->close(f);
    return true;
}

static bool guid_folder(const Char *s) {
    for(unsigned i=0;i<36;i++){
        Char c=s[i];
        if(i==8 || i==13 || i==18 || i==23){ if(c!='-') return false; }
        else if(!((c>='0'&&c<='9') || (c>='a'&&c<='f') || (c>='A'&&c<='F'))) return false;
    }
    return s[36]==0;
}

// APFS exposes Preboot as a separate EFI volume with one UUID directory per system.
static void discover(Handle device,File *root) {
    const Char *win=L"\\EFI\\Microsoft\\Boot\\bootmgfw.efi";
    const Char *mac=L"\\System\\Library\\CoreServices\\boot.efi";
    if(!targets[WINDOWS].device && exists(root,win)){
        targets[WINDOWS].device=device;
        append(targets[WINDOWS].path,PATH_CAP,win);
    }
    // Prefer each distribution's own boot manager. The local recovery entry is not another OS.
    if(!targets[LINUX].device){
        static const Char *const managers[]={
            L"\\EFI\\ubuntu\\grubx64.efi",L"\\EFI\\debian\\grubx64.efi",
            L"\\EFI\\fedora\\grubx64.efi",L"\\EFI\\opensuse\\grubx64.efi",
            L"\\EFI\\arch\\grubx64.efi",L"\\EFI\\manjaro\\grubx64.efi",
            L"\\EFI\\grub\\grubx64.efi",L"\\EFI\\systemd\\systemd-bootx64.efi"
        };
        for(size_t i=0;i<COUNT(managers);i++){
            if(!exists(root,managers[i])) continue;
            targets[LINUX].device=device;
            append(targets[LINUX].path,PATH_CAP,managers[i]);
            break;
        }
    }
    if(targets[MAC].device) return;
    if(exists(root,mac)){
        targets[MAC].device=device;
        append(targets[MAC].path,PATH_CAP,mac);
        return;
    }
    for(unsigned i=0;i<256;i++){
        size_t size=sizeof(dirent);
        if(root->read(root,&size,dirent) || !size) break;
        if(size<80+37*2 || !(dirent[9]&0x10)) continue;
        const Char *name=(const Char *)&dirent[10];
        if(!guid_folder(name)) continue;
        Char candidate[PATH_CAP];
        candidate[0]='\\';candidate[1]=0;
        if(append(candidate,PATH_CAP,name) && append(candidate,PATH_CAP,mac) && exists(root,candidate)){
            targets[MAC].device=device;
            append(targets[MAC].path,PATH_CAP,candidate);
            break;
        }
    }
}

static bool linux_files(Handle device) {
    File *root=volume(device);
    if(!root) return false;
    File *file=NULL;
    size_t size=sizeof(config);
    bool ok=exists(root,L"\\EFI\\Yuzu\\linux.efi") && exists(root,L"\\EFI\\Yuzu\\initrd.img") &&
        !root->open(root,&file,L"\\EFI\\Yuzu\\options.txt",1,0);
    if(ok){
        ok=!file->read(file,&size,config) && size>0 && size<sizeof(config);
        file->close(file);
    }
    root->close(root);
    if(!ok) return false;
    for(size_t i=0;i<size;i++){
        if(config[i]=='\n'||config[i]=='\r') config[i]=' ';
        if(config[i]<32 || config[i]>126) return false;
        command[i]=(Char)config[i];
    }
    targets[YUZU].device=device;
    return append(targets[YUZU].path,PATH_CAP,L"\\EFI\\Yuzu\\linux.efi");
}

static Status launch(Handle device,const Char *name,Char *options) {
    uint8_t *path=NULL;
    if(bs->protocol(device,&path_id,(void **)&path)) return FAILED;
    size_t prefix=0,bytes=2;
    while(prefix<4096 && path[prefix]!=0x7f){
        size_t len=path[prefix+2]+256u*path[prefix+3];
        if(len<4) return FAILED;
        prefix+=len;
    }
    if(prefix>=4096) return FAILED;
    for(const Char *p=name;*p;p++) bytes+=2;
    uint8_t *full=NULL;
    if(bs->allocate(2,prefix+bytes+8,(void **)&full)) return FAILED;
    for(size_t i=0;i<prefix;i++) full[i]=path[i];
    uint8_t *node=full+prefix;
    node[0]=4;node[1]=4;node[2]=(uint8_t)(bytes+4);node[3]=(bytes+4)>>8;
    for(size_t i=0;i<bytes;i++) node[4+i]=((const uint8_t*)name)[i];
    node+=4+bytes;
    node[0]=0x7f;node[1]=0xff;node[2]=4;node[3]=0;
    Handle child=NULL;
    Status result=bs->load(0,self,full,NULL,0,&child);
    bs->release(full);
    if(result) return result;
    if(options){
        Loaded *app=NULL;
        if(bs->protocol(child,&loaded_id,(void **)&app)){bs->unload(child);return FAILED;}
        size_t n=0;
        while(options[n]) n++;
        app->options=options;
        app->options_size=(uint32_t)((n+1)*2);
    }
    return bs->start(child,NULL,NULL);
}

#include "picker.h"

Status efi_main(Handle image,System *st){
    self=image;
    bs=st->services;
    Loaded *app=NULL;
    if(bs->protocol(image,&loaded_id,(void **)&app))return FAILED;
    Handle home=app->device;
    if(linux_files(home)){
        Handle *devices=NULL;
        size_t count=0;
        if(!bs->handles(2,&fs_id,NULL,&count,&devices)){
            for(size_t i=0;i<count;i++){
                File *root=volume(devices[i]);
                if(root){ discover(devices[i],root);root->close(root); }
            }
            bs->release(devices);
        }
        bool verbose=false;
        int choice=pick(st->input,&verbose);
        if(choice==YUZU){
            const Char *mode=verbose
                ? L" loglevel=7 systemd.show_status=yes rd.systemd.show_status=yes plymouth.enable=0 rd.plymouth=0"
                : L" quiet splash loglevel=0 systemd.show_status=false rd.systemd.show_status=false udev.log_level=err rd.udev.log_level=err vt.global_cursor_default=0 logo.nologo";
            if(append(command,COUNT(command),L" initrd=\\EFI\\Yuzu\\initrd.img") && append(command,COUNT(command),mode))
                launch(home,targets[YUZU].path,command);
        }else if(choice>0 && choice<MAX_SYSTEMS){
            launch(targets[choice].device,targets[choice].path,NULL);
        }
    }
    // Escape, missing files and firmware errors preserve the known working recovery loader.
    return launch(home,L"\\EFI\\cachyos\\grubx64.efi",NULL);
}
