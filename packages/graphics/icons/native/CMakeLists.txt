# SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

cmake_minimum_required(VERSION 3.16)
project(kgx_icons VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

find_package(Threads REQUIRED)

add_executable(
  kgx-icon-worker
  src/main.cpp
  src/outpaint.cpp
  src/preprocess.cpp
  src/segment.cpp
  src/render.cpp
  src/composite.cpp
)
target_include_directories(kgx-icon-worker PRIVATE src)
target_link_libraries(kgx-icon-worker PRIVATE Threads::Threads)
target_compile_options(kgx-icon-worker PRIVATE -Wall -Wextra -Wpedantic -O3)
