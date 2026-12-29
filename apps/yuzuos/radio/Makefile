# SPDX-License-Identifier: Apache-2.0
OUT := ../dist/radio
CFLAGS += -std=c11 -Wall -Wextra -Werror=implicit-function-declaration
.PHONY: all check
all: $(OUT)/line
$(OUT):
	mkdir -p $@
$(OUT)/line: line.c pump.c pump.h | $(OUT)
	$(CC) $(CFLAGS) line.c pump.c -o $@
check: | $(OUT)
	$(CC) $(CFLAGS) -D_DEFAULT_SOURCE -D_DARWIN_C_SOURCE pump-test.c pump.c -lpthread -o $(OUT)/pump-test
	$(OUT)/pump-test
