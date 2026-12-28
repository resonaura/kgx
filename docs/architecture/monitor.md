# Activity Monitor

`packages/components/desktop/src/programs/monitor` has the program: one `MonitorSession` behind its windows,
its widget and its icon. It reads only while one of them is in sight. Numbers come from a
`SystemMonitorBackend`; `model/derive.ts` makes rates of two readings. `null` is what the system does not
tell, and shows as `—`. Nothing is made up.

## On Linux

`@kgx/yuzu-monitor` reads `/proc` and `/sys` in a thread of its own (`collector.ts`), so no window waits.

| What                 | From                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------ |
| processor, time      | `/proc/stat`, `/proc/<pid>/stat`                                                     |
| memory of a process  | `smaps_rollup` each ten seconds; of others `RssAnon + RssShmem + VmSwap`             |
| pressure             | PSI: a tenth of the last ten seconds spent waiting is a warning, a fifth is critical |
| wake ups             | voluntary switches of all threads                                                    |
| graphics             | `fdinfo` of open `/dev/dri` files, `gpu_busy_percent` where a driver has it          |
| network of a process | `ss`: TCP only, counted from the start of the monitor, own processes                 |
| keeps awake, App Nap | `/run/systemd/inhibit`, frozen control groups                                        |
| battery              | `/sys/class/power_supply`                                                            |

A process of somebody else ends by `sudo`, which gets the password by its input and keeps nothing.
Limits: no numbers for graphics by the driver of NVIDIA or by `xe`; whether a program answers is not asked;
the dock has the live icon only on a page, because a program of another process gives it a picture.

## On a page

`page/meter.ts` stands before the frames, timers, messages and events of the page, and has to be the first
import (`apps/studio/src/metered.ts`). It tells the engine from the page by the mark of `wasm-bindgen`, and
React's `Profiler` tells the time each program takes to draw itself. With that come the memory of scripts and
of WebAssembly, what is loaded, what is kept in the storage, the battery and the load of the computer as the
browser names it.

A browser tells no page of other processes, of the graphics, or of the memory of one program, so those
stay empty. The work of promises that nothing metered started is not seen.
