/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Windows 95 RTM non-IOCP (`wsock32.dll` + `rustls::StreamOwned`) networking stack.

pub mod backend;
pub mod http_sync;
#[cfg(not(target_os = "windows"))]
mod posix;
mod workers;
pub mod wsock;

pub use backend::{Win95NetBackend, Win95TimerWheel};
pub use http_sync::{Win95HttpClient, Win95HttpResponse, Win95WebSocketClient, Win95WsMessage};
pub use wsock::{Win95TcpStream, Win95UdpSocket, win95_list_interfaces};
