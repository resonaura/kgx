cmake_minimum_required(VERSION 3.16)
project(kgx_cpp VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(kgx_cpp INTERFACE)
add_library(kgx::cpp ALIAS kgx_cpp)
target_include_directories(kgx_cpp INTERFACE
  "${CMAKE_CURRENT_SOURCE_DIR}/include"
  "${CMAKE_CURRENT_SOURCE_DIR}/../../crates/engine/packages/cabi/include"
)

find_library(KGX_C_LIBRARY NAMES kgx_c
  HINTS
    "${CMAKE_CURRENT_SOURCE_DIR}/../../target/release"
    "${CMAKE_CURRENT_SOURCE_DIR}/../../target/debug"
)

if(KGX_C_LIBRARY)
  target_link_libraries(kgx_cpp INTERFACE "${KGX_C_LIBRARY}")
endif()
