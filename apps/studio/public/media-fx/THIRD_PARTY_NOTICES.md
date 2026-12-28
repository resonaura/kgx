# Third-Party Notices — YuzuOS Camera & Audio Media FX Models

This directory ships permissive-licensed ONNX weights for real-time camera effects
(Person Segmentation, Hand Gesture Recognition) and neural Voice Isolation fallback.
Center Stage face detection reuses `yunet.onnx` from `apps/studio/public/face/`.

| File                       | Upstream Repository                                                                                                                                   | License    | SHA-256                                                            |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------ |
| `selfie-segmentation.onnx` | https://huggingface.co/onnx-community/mediapipe_selfie_segmentation (`onnx/model.onnx`, upstream Google MediaPipe Selfie Segmentation)                | Apache-2.0 | `3241ac4ad8aa35bdaf33946776db29f7c283a413aa0b0dacb9483594b4531aad` |
| `palm-detection.onnx`      | https://huggingface.co/opencv/palm_detection_mediapipe (`palm_detection_mediapipe_2023feb.onnx`, upstream Google MediaPipe BlazePalm)                 | Apache-2.0 | `78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c` |
| `hand-pose.onnx`           | https://huggingface.co/opencv/handpose_estimation_mediapipe (`handpose_estimation_mediapipe_2023feb.onnx`, upstream Google MediaPipe Hand Landmarker) | Apache-2.0 | `db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c` |
| `deepfilter.onnx`          | https://huggingface.co/soniqo/DeepFilterNet3-ONNX (`deepfilter.onnx`, upstream DeepFilterNet3)                                                        | MIT        | `e1157049059434ae0d5857e32c812abea227b975e946b2eb64d001abbce156d3` |
