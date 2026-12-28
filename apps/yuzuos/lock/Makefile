# SPDX-License-Identifier: Apache-2.0
OUT := ../dist/lock
PKGS := gtk4-layer-shell-0 webkitgtk-6.0 gio-unix-2.0 wayland-client
ifneq ($(MAKECMDGOALS),check)
IDLE := $(shell pkg-config --variable=pkgdatadir wayland-protocols)/staging/ext-idle-notify/ext-idle-notify-v1.xml
endif
CFLAGS += -Wall -Wextra -Wno-unused-parameter -Werror=implicit-function-declaration
.PHONY: all check
all: $(OUT)/guard $(OUT)/pam $(OUT)/screen.js
$(OUT):
	mkdir -p $@
$(OUT)/idle.h: $(IDLE) | $(OUT)
	wayland-scanner client-header $< $@
$(OUT)/idle.c: $(IDLE) | $(OUT)
	wayland-scanner private-code $< $@
$(OUT)/guard: guard.c state.h system.c system.h $(OUT)/idle.c $(OUT)/idle.h
	$(CC) $(CFLAGS) -I$(OUT) guard.c system.c $(OUT)/idle.c $$(pkg-config --cflags --libs $(PKGS)) -o $@
$(OUT)/pam: pam.c | $(OUT)
	$(CC) $(CFLAGS) $< -lpam -o $@
$(OUT)/screen.js: ../../studio/src/locker.tsx FORCE | $(OUT)
	bun build $< --conditions=development --target=browser --format=iife --minify --outfile=$@
.PHONY: FORCE
FORCE:
check: | $(OUT)
	$(CC) $(CFLAGS) state-test.c -o $(OUT)/state-test
	$(OUT)/state-test
