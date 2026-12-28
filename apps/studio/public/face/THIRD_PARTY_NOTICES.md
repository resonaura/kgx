# Local face models and runtime

The models are unmodified ONNX exports. The original filenames and SHA-256 values below identify each distribution.

| Local file | Source                                                                                                                                                                        | License    | SHA-256                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------- |
| yunet.onnx | [OpenCV YuNet 2023mar](https://huggingface.co/opencv/face_detection_yunet/blob/main/face_detection_yunet_2023mar.onnx)                                                        | MIT        | 8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4 |
| mesh.onnx  | [Google MediaPipe Face Landmarker, converted by senty-au](https://huggingface.co/senty-au/face_landmarks_detector-ONNX/blob/main/onnx/model.onnx) © Google LLC                | Apache-2.0 | 7d6e82dee82a1dca5fbddb282b3cc74571833a530de317fc22ae325c3358beeb |
| sface.onnx | [OpenCV SFace 2021dec](https://huggingface.co/opencv/face_recognition_sface/blob/main/face_recognition_sface_2021dec.onnx)                                                    | Apache-2.0 | 0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79 |
| pad.onnx   | [MiniVision Silent-Face-Anti-Spoofing, MiniFASNetV2 converted by garciafido](https://huggingface.co/garciafido/minifasnet-v2-anti-spoofing-onnx/blob/main/minifasnet_v2.onnx) | Apache-2.0 | d7b3cd9ba8a7ceb13baa8c4720902e27ca3112eff52f926c08804af6b6eecc7b |

Apache terms are in LICENSE. The files prefixed with ort are the browser WASM module, loader and runtime from [onnxruntime-web 1.22.0](https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz), MIT. [Upstream notices](https://github.com/microsoft/onnxruntime/blob/v1.22.0/ThirdPartyNotices.txt).

## MIT License

YuNet copyright (c) 2020 Shiqi Yu <shiqi.yu@gmail.com>

ONNX Runtime copyright (c) Microsoft Corporation. All rights reserved.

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
