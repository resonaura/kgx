# Third-party notices

`src/desktop/macos.ts` adapts the actuator discovery and waveform dictionary of **nospeaker** by Cody
Collier (`os6/nospeaker`, reference `390da3e7cc395727fb02870267dc661ba08bd0f3`), MIT:

```text
MIT License

Copyright (c) 2026 Cody Collier

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

`src/desktop/descriptor.ts` and `src/desktop/hidraw.ts` are written independently, using the
**KAIT2EN T2 actuator protocol research** by André Eikmeyer (`kaiT2en/KaiT2en-Fedora`, reference
`ab16bebab2e0fd35cc3747ed1bebb8905de1c2d8`) as a protocol reference. Its GPL-2.0-only kernel
implementation and captured waveform arrays are not included.
