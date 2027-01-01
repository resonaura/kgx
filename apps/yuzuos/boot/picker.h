// SPDX-License-Identifier: Apache-2.0
#pragma once
typedef struct { unsigned width,height; const unsigned *data; } Picture;
#include "screen.h"

static Graphics *graphics;
static uint32_t pixels[480*480];
static unsigned scale=1,width,height,opacity=256;
static uint32_t tint(uint32_t rgb) {
    if(opacity==256) return rgb&0xffffff;
    return ((((rgb&0xff00ff)*opacity)>>8)&0xff00ff) | ((((rgb&0xff00)*opacity)>>8)&0xff00);
}
static void clear_screen(void) {
    uint32_t black=0;
    if(graphics) graphics->blt(graphics,&black,0,0,0,0,0,width,height,0);
}

// Runs end at scanline boundaries. Paint only the changed tiles, with no per-frame allocation.
static void draw(const Picture *p,unsigned col,unsigned columns) {
    if(!graphics) return;
    unsigned w=p->width/scale,h=p->height/scale;
    if(width<w*columns || height<h) return;
    const unsigned *run=p->data;
    unsigned out=0;
    for(unsigned y=0;y<p->height;y++){
        unsigned x=0,sample=0;
        while(x<p->width){
            unsigned value=*run++,ink=tint(value);
            x+=value>>24;
            if(y%scale==0){
                while(sample<x){
                    pixels[out++]=ink;
                    sample+=scale;
                }
            }
        }
    }
    graphics->blt(graphics,pixels,2,0,0,(width-w*columns)/2+w*col,(height-h)/2,w,h,0);
}

static bool command_v(AppleKeys *keys) {
    uint16_t mods=0,codes[32];
    size_t n=COUNT(codes);
    if(!keys || keys->held(keys,&mods,&n,codes) || !(mods&0x88) || n>COUNT(codes)) return false;
    for(size_t i=0;i<n;i++) if((codes[i]&255)==0x19) return true;
    return false;
}

static int pick(Input *input,bool *verbose) {
    AppleKeys *keys=NULL;
    if(bs->locate(&keys_id,NULL,(void **)&keys)) keys=NULL;
    if(!bs->locate(&gop_id,NULL,(void **)&graphics) && graphics->mode && graphics->mode->info){
        width=graphics->mode->info->width;
        height=graphics->mode->info->height;
        if(height<1400) scale=2;
    }else graphics=NULL;
    int choices[MAX_SYSTEMS];
    unsigned n=0,pos=0;
    for(int i=0;i<MAX_SYSTEMS;i++) if(targets[i].device) choices[n++]=i;
    if(n>1 && width<tiles[0][0]->width/scale*n) scale=4;
    bool menu=graphics && n>1 && width>=tiles[0][0]->width/scale*n && height>=splash.height/scale;
    clear_screen();
    // Use the existing input loop. No extra stall, and any key can finish the fade.
    unsigned fade=menu ? 0 : 10;
    if(!menu) draw(&splash,0,1);
    for(unsigned ticks=menu?350:22;ticks>0;ticks--){
        if(command_v(keys)){*verbose=true;pos=0;break;}
        Key k={0};
        if(input && !input->read(input,&k)){
            if(k.scan==23 || k.character==27) return -1;
            if(k.character=='V'||k.character=='v'||k.character==22||k.scan==12){
                *verbose=true;
                pos=0;
                break;
            }
            if(k.character==13) break;
            if(fade<10) {
                fade=10;opacity=256;
                for(unsigned i=0;i<n;i++) draw(tiles[choices[i]][i==pos],i,n);
            }
            if(menu && k.scan>=1 && k.scan<=4){
                draw(tiles[choices[pos]][0],pos,n);
                pos=(pos+((k.scan==1||k.scan==4)?n-1:1))%n;
                draw(tiles[choices[pos]][1],pos,n);
                ticks=1000;
            }
        }
        if(fade<10){
            fade++;
            // Ease out over ten ticks. Subsequent selection changes are instantaneous.
            opacity=256-((10-fade)*(10-fade)*256)/100;
            for(unsigned i=0;i<n;i++) draw(tiles[choices[i]][i==pos],i,n);
        }
        bs->stall(10000);
    }
    opacity=256;
    if(menu || *verbose) clear_screen();
    if(menu && !*verbose && !pos) draw(&splash,0,1);
    return choices[pos];
}
