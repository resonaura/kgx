/* SPDX-License-Identifier: Apache-2.0. */
/* Live macOS C99 host: renderer disposal must close only its own native window. */
#define _POSIX_C_SOURCE 200809L
#include "kgx.h"
#include <assert.h>
#include <objc/message.h>
#include <objc/runtime.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

static id object(id target, const char *selector) {
  return ((id (*)(id, SEL))objc_msgSend)(target, sel_registerName(selector));
}

static id named(const char *title) {
  id app = object((id)objc_getClass("NSApplication"), "sharedApplication");
  id windows = object(app, "windows");
  unsigned long count = ((unsigned long (*)(id, SEL))objc_msgSend)(
      windows, sel_registerName("count"));
  for (unsigned long index = 0; index < count; index++) {
    id window = ((id (*)(id, SEL, unsigned long))objc_msgSend)(
        windows, sel_registerName("objectAtIndex:"), index);
    id name = object(window, "title");
    const char *utf8 = ((const char *(*)(id, SEL))objc_msgSend)(
        name, sel_registerName("UTF8String"));
    if (utf8 && strcmp(utf8, title) == 0) return window;
  }
  return nil;
}

static bool visible(const char *title) {
  id window = named(title);
  return window && ((BOOL (*)(id, SEL))objc_msgSend)(
                       window, sel_registerName("isVisible"));
}

static void pump(kgx_window_t *window) {
  const struct timespec delay = {0, 8000000};
  for (int frame = 0; frame < 20; frame++) {
    assert(kgx_window_tick(window) == 1);
    nanosleep(&delay, NULL);
  }
}

static kgx_window_t *open_window(const char *name) {
  char options[160];
  int length = snprintf(options, sizeof(options),
      "{\"title\":\"KGX C %s\",\"width\":320,\"height\":160,\"focus\":false}", name);
  assert(length > 0 && (size_t)length < sizeof(options));
  kgx_window_t *window = kgx_window_new(options, false);
  if (!window) fprintf(stderr, "%s\n", kgx_last_error());
  assert(window != NULL);
  assert(kgx_window_apply_batch(window,
      "[[\"createElement\",1,\"text\"],[\"setText\",1,\"C window\"],[\"setRoot\",1]]") == KGX_OK);
  pump(window);
  return window;
}

int main(void) {
  kgx_window_t *one = open_window("one");
  kgx_window_t *two = open_window("two");
  kgx_window_t *three = open_window("three");
  assert(visible("KGX C one") && visible("KGX C two") && visible("KGX C three"));
  kgx_window_free(two);
  pump(one);
  assert(!visible("KGX C two"));
  assert(visible("KGX C one") && visible("KGX C three"));
  kgx_window_t *four = open_window("four");
  kgx_window_free(four);
  pump(three);
  assert(!visible("KGX C four"));
  kgx_window_free(one);
  pump(three);
  assert(!visible("KGX C one") && visible("KGX C three"));
  ((void (*)(id, SEL, id))objc_msgSend)(
      named("KGX C three"), sel_registerName("performClose:"), nil);
  assert(kgx_window_tick(three) == 0);
  assert(!visible("KGX C three"));
  kgx_window_free(three);
  puts("PASS live C ABI windows dispose independently and shut down normally");
  return 0;
}
