/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { DeclarativeGrammarSpec } from './grammar-builder.js';

const w = (s: string): readonly string[] => s.trim().split(/\s+/);

/** Legacy, mainframe, classic academic, stack, array, and esoteric languages beyond core highlight.js. */
export const LEGACY_GRAMMAR_SPECS: readonly DeclarativeGrammarSpec[] = [
  {
    name: 'cobol',
    aliases: ['cbl', 'cob'],
    caseInsensitive: true,
    comments: ['cobol-star'],
    keywords: w(
      'identification environment data procedure division section working-storage linkage program-id perform until varying move to add subtract multiply divide compute if then else end-if evaluate when end-evaluate display accept open read write close call goback stop run exit pic picture value occurs redefines copy',
    ),
    types: w('comp comp-3 binary numeric alphabetic'),
    literals: w('zero zeros zeroes space spaces high-value low-value true false'),
  },
  {
    name: 'abap',
    caseInsensitive: true,
    comments: ['abap-star'],
    doubleQuoteStrings: false,
    keywords: w(
      'report program class method endmethod endclass data types constants tables select from where into table endselect loop at endloop if elseif else endif case when endcase do enddo while endwhile perform form endform call function exporting importing write return raise try catch endtry append',
    ),
    types: w('string i f p c n d t xstring abap_bool'),
    literals: w('abap_true abap_false space initial'),
  },
  {
    name: 'rpgle',
    aliases: ['rpg', 'ile-rpg'],
    caseInsensitive: true,
    comments: ['c-line', 'cobol-star'],
    keywords: w(
      'ctl-opt dcl-s dcl-ds end-ds dcl-pr end-pr dcl-pi end-pi dcl-proc end-proc begsr endsr exsr eval if elseif else endif dow dou enddo for endfor select when other endsl read reade chain setll write update delete return monitor',
    ),
    types: w('packed zoned int uns char varchar ind date time timestamp'),
    literals: w('*on *off *inlr *blank *blanks *zeros *null'),
  },
  {
    name: 'jcl',
    caseInsensitive: true,
    comments: ['jcl'],
    keywords: w('job exec dd proc pend if then else endif set include'),
    builtIns: w('dsn disp pgm sysout unit space dcb shr new catlg delete'),
  },
  {
    name: 'pli',
    aliases: ['pl1', 'pl/1'],
    caseInsensitive: true,
    comments: ['c-block'],
    keywords: w(
      'declare dcl procedure proc begin end do to by while until if then else select when otherwise call return allocate free open close get put skip list edit signal on',
    ),
    types: w('fixed float binary decimal character char varying bit pointer ptr'),
  },
  {
    name: 'algol',
    aliases: ['algol60', 'algol68'],
    caseInsensitive: true,
    comments: ['semi'],
    keywords: w(
      'begin end procedure proc comment if then else elif fi case in out esac for from by to step until while do od goto value own mode struct union ref op prio co',
    ),
    types: w('integer int real boolean bool char string array bits bytes'),
    literals: w('true false nil empty'),
  },
  {
    name: 'simula',
    caseInsensitive: true,
    comments: ['bang-semi'],
    keywords: w(
      'begin end class virtual procedure ref inspect when otherwise activate reactivate hold passivate cancel wait detach resume if then else for step until while do goto this qua in is',
    ),
    types: w('integer real long short character boolean text array'),
    builtIns: w('outtext outint outreal outimage inint inreal intext inimage'),
    literals: w('true false none'),
  },
  {
    name: 'snobol',
    aliases: ['snobol4'],
    caseInsensitive: true,
    comments: ['abap-star'],
    keywords: w('define end fend return freturn nreturn'),
    builtIns: w(
      'output input terminal len span break any notany arb arbno tab rtab pos rpos rem bal fail abort fence succeed size ident differ gt lt eq ne',
    ),
  },
  {
    name: 'mumps',
    aliases: ['m', 'gtm'],
    caseInsensitive: true,
    comments: ['semi'],
    singleQuoteStrings: false,
    keywords: w(
      'set s write w read r do d quit q for f if i else e new n kill k merge m hang h halt goto g open o close c use u lock l xecute x zwrite',
    ),
    builtIns: w(
      '$piece $p $order $o $get $g $data $d $length $l $extract $e $find $translate $horolog',
    ),
  },
  {
    name: 'rexx',
    caseInsensitive: true,
    comments: ['rexx-block'],
    keywords: w(
      'address arg call do to by for while until forever end drop exit if then else interpret iterate leave nop numeric options parse procedure expose pull push queue return say select when otherwise signal trace upper',
    ),
    builtIns: w(
      'substr word words subword pos length strip left right copies datatype translate lines linein lineout',
    ),
  },
  {
    name: 'modula2',
    aliases: ['m2', 'modula-2'],
    comments: ['pascal-paren'],
    keywords: w(
      'and array begin by case const definition div do else elsif end exit export for from if implementation import in loop mod module not of or pointer procedure qualified record repeat return set then to type until var while with',
    ),
    types: w('integer cardinal real boolean char bitset proc address word byte'),
    literals: w('true false nil'),
  },
  {
    name: 'oberon',
    aliases: ['oberon2', 'oberon-2'],
    comments: ['pascal-paren'],
    keywords: w(
      'array begin by case const div do else elsif end exit for if import in is loop mod module nil of or pointer procedure record repeat return then to type until var while with',
    ),
    types: w('BOOLEAN CHAR SHORTINT INTEGER LONGINT REAL LONGREAL SET'),
    literals: w('TRUE FALSE NIL'),
  },
  {
    name: 'eiffel',
    caseInsensitive: true,
    comments: ['dash'],
    keywords: w(
      'across agent alias all and as assign attribute check class convert create current debug deferred do else elseif end ensure expanded export external feature from frozen if implies inherit inspect invariant is like local loop not note obsolete old once only or redefine rename require rescue result retry select separate then undefine until variant when xor',
    ),
    types: w('INTEGER REAL DOUBLE BOOLEAN CHARACTER STRING ARRAY ANY'),
    literals: w('true false void'),
  },
  {
    name: 'forth',
    caseInsensitive: true,
    comments: ['forth-paren', 'forth-slash'],
    singleQuoteStrings: false,
    lexemes: /[^\s]+/,
    keywords: w(
      'if else then begin while repeat until do loop +loop case of endof endcase variable constant create does> value to',
    ),
    builtIns: w(
      'dup drop swap over rot -rot emit cr type space spaces allot here mod /mod abs min max cells fetch store',
    ),
    symbols: /[:;@!.,+\-*/=<>]+/,
  },
  {
    name: 'apl',
    aliases: ['apl2', 'dyalog'],
    comments: ['apl-lamp'],
    keywords: w(
      'if else elseif endif for in endfor while endwhile repeat until return namespace class endnamespace endclass',
    ),
    symbols: /[←→↑↓∆∇∘⋄⎕⍞⍴⍳⍵⍺⌈⌊×÷⌽⊖⍉⍋⍒⊤⊥∪∩~≠≡≢≤≥∨∧⍱⍲⊂⊃⊆⍸⍷¨⍨]/,
  },
  {
    name: 'j',
    aliases: ['jlang'],
    comments: ['c-line'],
    doubleQuoteStrings: false,
    keywords: w(
      'if. do. else. elseif. end. for. while. whilst. select. case. return. assert. try. catch. NB.',
    ),
    builtIns: w('i. i: j. r. o. p. q: x: u: a. a: e. E.'),
  },
  {
    name: 'k',
    aliases: ['q', 'kdb'],
    comments: ['forth-slash'],
    keywords: w(
      'select exec update delete from where by while do if in within like bin and or not',
    ),
    builtIns: w(
      'til count first last reverse distinct group ungroup flip raze sum avg min max med dev var cols key value type null',
    ),
    literals: w('0b 1b 0n 0N 0w 0W'),
  },
  {
    name: 'coldfusion',
    aliases: ['cfml', 'cfm', 'cfc'],
    caseInsensitive: true,
    comments: ['xml', 'c-line', 'c-block'],
    keywords: w(
      'component function property var if else for while switch case default return try catch finally throw import cfset cfif cfelse cfelseif cfloop cfquery cfoutput cfcomponent cffunction cfreturn',
    ),
    types: w('string numeric boolean array struct query any void date'),
    literals: w('true false null'),
  },
  {
    name: 'foxpro',
    aliases: ['vfp', 'clipper', 'harbour', 'xbase', 'prg'],
    caseInsensitive: true,
    comments: ['abap-star', 'c-line'],
    keywords: w(
      'local private public lparameters parameters function procedure endfunc endproc define class enddefine if else endif do case otherwise endcase while enddo for each endfor next scan endscan select from where into return with endwith try catch finally endtry',
    ),
    literals: w('.T. .F. .NULL.'),
  },
  {
    name: 'postscript',
    aliases: ['ps', 'eps'],
    comments: ['percent'],
    keywords: w(
      'def bind begin end dict if ifelse for repeat loop forall exit gsave grestore newpath moveto lineto curveto arc closepath fill stroke showpage setrgbcolor setlinewidth translate scale rotate show findfont scalefont setfont',
    ),
    builtIns: w('dup exch pop copy roll index clear add sub mul div idiv mod neg abs'),
    literals: w('true false null'),
  },
  {
    name: 'logo',
    caseInsensitive: true,
    comments: ['semi'],
    keywords: w('to end repeat if ifelse for while until make local output stop bye'),
    builtIns: w(
      'forward fd back bk left lt right rt penup pu pendown pd home clearscreen cs setxy setheading seth print pr show first last butfirst bf butlast bl fput lput word sentence se',
    ),
    literals: w('true false'),
  },
  {
    name: 'red',
    aliases: ['rebol'],
    caseInsensitive: true,
    comments: ['semi'],
    keywords: w(
      'func function has does if either unless case switch while until loop repeat foreach forall return exit break continue try catch throw make context object view layout',
    ),
    types: w('integer! float! string! block! word! logic! none! pair! tuple! map!'),
    builtIns: w(
      'print prin probe append insert remove pick poke select length? empty? head tail next back parse compose reduce',
    ),
    literals: w('true false none on off yes no'),
  },
  {
    name: 'befunge',
    comments: [],
    keywords: [],
    symbols: /[><^v?_|@.,#:+\-*/%!`pg$&~]/,
  },
  {
    name: 'lolcode',
    caseInsensitive: true,
    comments: [],
    keywords: w(
      'hai kthxbye can has btw obtw tldr i a itz r visible gimmeh o rly? ya no wai mebbe oic wtf? omg omgwtf gtfo im in yr outta upp nerf how iz found if u say so',
    ),
    literals: w('win fail noob'),
  },
  {
    name: 'intercal',
    caseInsensitive: true,
    keywords: w(
      'please do give up read out write in next resume forget stashed retrieve ignore remember abstain reinstate come from maybe',
    ),
  },
  {
    name: 'whitespace',
    keywords: w('S T L'),
  },
];
