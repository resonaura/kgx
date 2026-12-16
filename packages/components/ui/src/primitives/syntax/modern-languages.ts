/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { DeclarativeGrammarSpec } from './grammar-builder.js';

const w = (s: string): readonly string[] => s.trim().split(/\s+/);

/** Modern systems, GPU shaders, smart-contract, theorem-proving, and config languages beyond core highlight.js. */
export const MODERN_GRAMMAR_SPECS: readonly DeclarativeGrammarSpec[] = [
  {
    name: 'zig',
    comments: ['c-line'],
    singleQuoteStrings: true,
    attributes: true,
    keywords: w(
      'const var fn pub struct enum union error errdefer defer try catch orelse comptime inline noinline export extern packed align allowzero volatile threadlocal async await suspend resume nosuspend if else switch while for break continue return unreachable usingnamespace test and or asm opaque anyframe',
    ),
    types: w(
      'bool void noreturn type anyerror anyopaque anytype comptime_int comptime_float u8 u16 u32 u64 u128 usize i8 i16 i32 i64 i128 isize f16 f32 f64 f80 f128',
    ),
    literals: w('true false null undefined'),
  },
  {
    name: 'wgsl',
    comments: ['c-line', 'c-block'],
    attributes: true,
    keywords: w(
      'fn let var const override struct type alias enable requires diagnostic if else switch case default loop for while break continue continuing return discard uniform storage workgroup private function read write read_write',
    ),
    types: w(
      'bool i32 u32 f32 f16 vec2 vec3 vec4 vec2f vec3f vec4f vec2i vec3i vec4i vec2u vec3u vec4u mat2x2 mat3x3 mat4x4 mat4x4f array ptr atomic sampler sampler_comparison texture_2d texture_storage_2d texture_depth_2d',
    ),
    builtIns: w(
      'dot cross normalize length distance mix clamp smoothstep step abs min max sin cos tan pow sqrt select textureSample textureLoad textureStore workgroupBarrier',
    ),
    literals: w('true false'),
  },
  {
    name: 'hlsl',
    comments: ['c-line', 'c-block'],
    preprocessor: true,
    keywords: w(
      'cbuffer tbuffer struct typedef register packoffset uniform static const in out inout return if else for while do switch case default break continue discard groupshared technique pass',
    ),
    types: w(
      'void bool int uint dword half float double min16float float2 float3 float4 half2 half3 half4 int2 int3 int4 float3x3 float4x4 matrix Texture2D TextureCube SamplerState RWTexture2D',
    ),
    builtIns: w('mul dot cross normalize saturate lerp clamp step smoothstep clip'),
    literals: w('true false'),
  },
  {
    name: 'metal',
    aliases: ['msl'],
    comments: ['c-line', 'c-block'],
    preprocessor: true,
    keywords: w(
      'kernel vertex fragment device constant thread threadgroup threadgroup_imageblock using namespace struct class enum template typename const constexpr static inline return if else for while switch case default break continue discard_fragment',
    ),
    types: w(
      'void bool char uchar short ushort int uint half float half2 half3 half4 float2 float3 float4 float3x3 float4x4 texture2d sampler metal::access',
    ),
    literals: w('true false nullptr'),
  },
  {
    name: 'solidity',
    aliases: ['sol'],
    comments: ['c-line', 'c-block'],
    keywords: w(
      'pragma solidity import as from contract interface library abstract is struct enum event error modifier function constructor fallback receive public external internal private view pure payable virtual override immutable constant memory storage calldata mapping returns return emit revert require assert if else for while do break continue try catch unchecked delete new using',
    ),
    types: w('address bool string bytes bytes32 uint uint8 uint64 uint256 int int256'),
    builtIns: w('msg block tx abi keccak256 sha256 ecrecover'),
    literals: w('true false wei gwei ether seconds minutes hours days'),
  },
  {
    name: 'vyper',
    aliases: ['vy'],
    comments: ['hash'],
    attributes: true,
    keywords: w(
      'def struct enum event interface implements import from as public HashMap DynArray String Bytes constant immutable if elif else for in range break continue return pass raise assert log self and or not',
    ),
    types: w('uint256 uint8 int256 address bool decimal bytes32'),
    literals: w('True False empty'),
  },
  {
    name: 'move',
    comments: ['c-line', 'c-block'],
    keywords: w(
      'module script use as public friend entry fun native struct has copy drop store key let mut const if else loop while break continue return abort acquires spec',
    ),
    types: w('u8 u16 u32 u64 u128 u256 bool address signer vector'),
    literals: w('true false'),
  },
  {
    name: 'cairo',
    comments: ['c-line'],
    attributes: true,
    keywords: w(
      'mod use pub fn struct enum trait impl of type const let mut ref if else match loop while break continue return nopanic',
    ),
    types: w('felt252 u8 u16 u32 u64 u128 u256 bool ContractAddress Array Span Option Result'),
    literals: w('true false'),
  },
  {
    name: 'gleam',
    comments: ['c-line'],
    keywords: w('import as pub fn type opaque const let case if todo panic echo use'),
    types: w('Int Float String Bool List Result Option BitArray'),
    literals: w('True False Ok Error Nil'),
  },
  {
    name: 'odin',
    comments: ['c-line', 'c-block'],
    attributes: true,
    keywords: w(
      'package import foreign when if else for switch in not_in defer return proc struct union enum bit_set bit_field map matrix dynamic distinct using context or_else or_return or_break break continue fallthrough cast transmute auto_cast',
    ),
    types: w(
      'int uint i8 i16 i32 i64 u8 u16 u32 u64 f16 f32 f64 bool b32 string cstring rune rawptr any',
    ),
    literals: w('true false nil'),
  },
  {
    name: 'mojo',
    comments: ['hash'],
    attributes: true,
    keywords: w(
      'fn def struct trait alias var let owned borrowed inout read mut raises import from as if elif else for while in not and or try except finally raise return yield pass break continue with capturing escaping',
    ),
    types: w('Int UInt Float64 Float32 Bool String SIMD DType List Dict'),
    literals: w('True False None'),
  },
  {
    name: 'hare',
    comments: ['c-line'],
    keywords: w(
      'use export type const let def fn struct union enum nullable if else for switch match case defer return break continue yield alloc free append insert delete assert abort',
    ),
    types: w('void done bool int uint i8 i16 i32 i64 u8 u16 u32 u64 size uintptr f32 f64 rune str'),
    literals: w('true false null'),
  },
  {
    name: 'roc',
    comments: ['hash'],
    keywords: w(
      'app module interface packages imports exposes provides to expect if then else when is as dbg crash and or',
    ),
    types: w('Str Bool Nat U8 U16 U32 U64 I8 I16 I32 I64 F32 F64 Dec List Dict Set Result Task'),
    literals: w('True False Ok Err'),
  },
  {
    name: 'moonbit',
    aliases: ['mbt'],
    comments: ['c-line'],
    keywords: w(
      'fn let mut const pub priv struct enum type trait impl with if else match while for loop break continue return raise try catch test derive',
    ),
    types: w('Int Int64 UInt UInt64 Double Float Bool Char String Bytes Unit Array Option Result'),
    literals: w('true false Some None Ok Err'),
  },
  {
    name: 'lean',
    aliases: ['lean4'],
    comments: ['dash', 'haskell-brace'],
    keywords: w(
      'def theorem lemma axiom inductive structure class instance where extends deriving namespace section end open import variable universe let have show by match with if then else fun forall exists do return sorry',
    ),
    types: w('Type Prop Sort Nat Int Bool String List Option IO'),
    literals: w('true false'),
  },
  {
    name: 'idris',
    aliases: ['idris2'],
    comments: ['dash', 'haskell-brace'],
    keywords: w(
      'module import public export private data record interface implementation where let in do case of if then else mutual parameters using total partial covering',
    ),
    types: w('Type Nat Int Integer Double Bool Char String List Vect Maybe Either IO'),
    literals: w('True False Just Nothing'),
  },
  {
    name: 'agda',
    comments: ['dash', 'haskell-brace'],
    keywords: w(
      'module import open public private data record field constructor where let in mutual abstract postulate rewrite with pattern infix infixl infixr',
    ),
    types: w('Set Prop Level Nat Bool List Vec'),
  },
  {
    name: 'typst',
    aliases: ['typ'],
    comments: ['c-line', 'c-block'],
    preprocessor: true,
    keywords: w(
      'let set show import include if else for while in not and or break continue return context as',
    ),
    literals: w('true false none auto'),
  },
  {
    name: 'cue',
    comments: ['c-line'],
    keywords: w('package import let for in if else close and or div mod quo rem'),
    types: w('string bytes int float number bool null'),
    literals: w('true false null'),
  },
  {
    name: 'rego',
    comments: ['hash'],
    keywords: w('package import as default if contains every in some not with else'),
    literals: w('true false null'),
  },
  {
    name: 'hcl',
    aliases: ['terraform', 'tf', 'tfvars'],
    comments: ['hash', 'c-line', 'c-block'],
    keywords: w(
      'resource data variable output locals module provider terraform required_providers backend for in if dynamic content lifecycle',
    ),
    types: w('string number bool list set map object tuple any'),
    literals: w('true false null'),
  },
  {
    name: 'bicep',
    comments: ['c-line', 'c-block'],
    attributes: true,
    keywords: w(
      'param var resource module output targetScope existing type func import using with for in if metadata assert',
    ),
    types: w('string int bool array object'),
    literals: w('true false null'),
  },
  {
    name: 'pkl',
    comments: ['c-line', 'c-block'],
    keywords: w(
      'module amends extends import open abstract class typealias function local fixed const hidden external if else for in when is as let new read throw trace',
    ),
    types: w('String Int Float Boolean Duration DataSize Listing Mapping Dynamic Any'),
    literals: w('true false null'),
  },
  {
    name: 'prisma',
    comments: ['c-line'],
    attributes: true,
    keywords: w('datasource generator model enum type view'),
    types: w('String Boolean Int BigInt Float Decimal DateTime Json Bytes'),
    literals: w('true false null'),
  },
  {
    name: 'kdl',
    comments: ['c-line', 'c-block'],
    literals: w('true false null'),
    keywords: [],
  },
  {
    name: 'just',
    aliases: ['justfile'],
    comments: ['hash'],
    attributes: true,
    keywords: w('alias export set if else import mod'),
    literals: w('true false'),
  },
  {
    name: 'nushell',
    aliases: ['nu'],
    comments: ['hash'],
    variables: true,
    keywords: w(
      'def export use module let mut const if else match for in while loop break continue return try catch where each select reject sort-by group-by alias source',
    ),
    literals: w('true false null'),
  },
  {
    name: 'fish',
    comments: ['hash'],
    variables: true,
    keywords: w(
      'function end set if else switch case for in while begin break continue return and or not command builtin exec source alias status',
    ),
    literals: w('true false'),
  },
  {
    name: 'wit',
    comments: ['c-line', 'c-block'],
    keywords: w(
      'package interface world use as import export include with type resource func record variant enum flags static constructor borrow own',
    ),
    types: w(
      'u8 u16 u32 u64 s8 s16 s32 s64 f32 f64 bool char string list option result tuple future stream',
    ),
  },
  {
    name: 'toml',
    comments: ['hash'],
    keywords: [],
    literals: w('true false'),
  },
  {
    name: 'svelte',
    comments: ['xml', 'c-line', 'c-block'],
    keywords: w(
      'script style import export from let const function if else each as await then catch key snippet render',
    ),
    literals: w('true false null undefined'),
  },
  {
    name: 'astro',
    comments: ['xml', 'c-line', 'c-block'],
    keywords: w(
      'import export from const let interface type await async function return if else map',
    ),
    literals: w('true false null undefined'),
  },
  {
    name: 'vue',
    comments: ['xml', 'c-line', 'c-block'],
    keywords: w(
      'template script style setup lang import export from const let ref reactive computed watch defineProps defineEmits return',
    ),
    literals: w('true false null undefined'),
  },
];
