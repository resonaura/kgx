<!-- SPDX-License-Identifier: Apache-2.0 -->

# KazumiGX Component Catalogue Architecture

All `@kgx/ui` and `@kgx/charts` components compose renderer-neutral primitives (`Box`, `Stack`,
`Row`, `Grid`, `Pressable`, `Text`, `Heading`, `ScrollView`, `VectorGraphic`, `CanvasSurface`)
and shared theme contracts (`@kgx/contracts`) so every component runs on DOM, the KazumiGX
native/WASM engine, and React Native with live theme switching (`mizu`, `aero`, `base`, `classic`,
`luna`, `metro`, and custom themes).

## Component Families

- **Layout & Containers (`primitives/layout/`, `primitives/scroll/`):** `Box`, `Stack`, `Row`,
  `Grid`, `GridRow`, `VStack`, `HStack`, `ZStack`, `Spacer`, `Group`, `GroupBox`, `Section`,
  `ControlGroup`, `LabeledContent`, `LazyVStack`, `LazyHStack`, `LazyVGrid`, `LazyHGrid`,
  `ViewThatFits`, `ForEach`, `EmptyView`, `GeometryReader`, `ScrollViewReader`, `ScrollAnchor`,
  `Color`, `Separator`, `Divider`, `TimelineView`, `Canvas`, `HSplitView`, `VSplitView`,
  `Searchable`, `ScrollView`, `ScrollArea`, `KgxScrollbar` (`Scrollbar`).
- **Buttons & Forms (`primitives/kit/`, `primitives/form/`, `primitives/date/`, `primitives/color/`):**
  `Button`, `ButtonGroup`, `ToggleButton`, `ToggleButtonGroup`, `CloseButton`, `EditButton`,
  `EditModeProvider`, `PasteButton`, `RenameButton`, `RenameActionProvider`, `PhaseAnimator`,
  `KeyframeAnimator`, `FullScreenCover`, `Form`, `Fieldset`, `Label`, `Description`, `FieldError`,
  `ErrorMessage`, `TextField`, `InputGroup`, `InputOTP`, `NumberField`, `SearchField`,
  `SecureField`, `TextEditor`, `Toggle`, `Picker`, `Checkbox`, `CheckboxGroup`, `RadioGroup`,
  `Switch`, `SwitchGroup`, `Slider`, `DateField`, `TimeField`, `DatePicker`, `DateRangePicker`,
  `MultiDatePicker`, `Calendar`, `RangeCalendar`, `ColorSwatch`, `ColorField`, `ColorArea`,
  `ColorSlider`, `ColorWheel`, `ColorPicker`, `NumberStepper`, `ValueStepper`, `PhotosPicker`,
  `FileImporter`, `FileExporter`, `TextFieldLink`, `DropZone`, `RichTextEditor`,
  `CellSelect`, `CellSlider`, `CellSwitch`, `CellColorPicker`.
- **Collections & Data (`primitives/collection/`, `primitives/pro/data/`):** `ListBox`, `Select`,
  `ComboBox`, `Autocomplete`, `Dropdown`, `TagGroup`, `Table`, `List`, `ListRow`, `OutlineGroup`,
  `DataGrid`, `Agenda`, `FileTree`, `Kanban`.
- **Navigation & Overlays (`primitives/navigation/`, `primitives/overlay/`, `primitives/pro/navigation/`):**
  `Tabs`, `TabView`, `Accordion`, `Disclosure`, `DisclosureGroup`, `Breadcrumbs`, `Link`,
  `Pagination`, `NavigationStack`, `NavigationLink`, `NavigationSplitView`, `Inspector`, `Menu`,
  `ShareLink`, `HelpLink`, `Modal`, `AlertDialog`, `ConfirmationDialog`, `Drawer`, `Sheet`,
  `Popover`, `Tooltip`, `Command`, `Navbar`, `AppLayout`, `Sidebar`, `Resizable`, `Toast`.
- **Display, Feedback, Icons, AI & Voice (`primitives/display/`, `primitives/feedback/`, `primitives/icons/`, `primitives/pro/`):**
  `Avatar`, `Badge`, `Chip`, `Card`, `Kbd`, `Typography`, `Alert`, `Meter`, `ProgressBar`,
  `ProgressCircle`, `ProgressView`, `Gauge`, `Spinner`, `Skeleton`, `EmptyState`,
  `ContentUnavailableView`, `AsyncImage`, `NumberValue`, `TrendChip`, `Rating`, `ItemCard`,
  `ListView`, `HoverCard`, `HoloCard`, `ActionBar`, `Timeline`, `Map`, `Rectangle`,
  `RoundedRectangle`, `UnevenRoundedRectangle`, `ContainerRelativeShape`, `Circle`, `Capsule`,
  `Ellipse`, `Path`, `LinearGradient`, `RadialGradient`, `EllipticalGradient`, `AngularGradient`,
  `MeshGradient`, `MaterialSurface`, `TipView`, `KgxIcon` /
  `KgxIconProvider` (23 built-in vector icon packs + custom providers), `PromptInput`,
  `ChatMessage`, `ChatAttachment`, `ModelSelector`, `PromptSuggestion`, `Reasoning`,
  `AgentProgress`, `ApprovalCard`, `AudioPlayer`, `Waveform`, `VoiceVisualizer`, `MicSelector`,
  `SpeechInput`.
- **Charts (`@kgx/charts`):** `KgxChart`, `AreaChart`, `BarChart`, `LineChart`, `ComposedChart`,
  `PieChart` (including nested multi-ring donuts), `RadarChart`, `RadialChart`, `KPI`, `KPIGroup`,
  `Widget`, `ChartTooltip`, and declarative mark composition (`Chart`, `BarMark`, `LineMark`,
  `AreaMark`, `PointMark`, `RuleMark`, `RectangleMark`, `SectorMark`, `Plot`).

## Platform Notes

- Desktop/web targets support full pointer hover, keyboard focus traversal, clipboard sharing,
  and GPU/WebGL2 shaders.
- Touch targets omit pointer hover states and use native touch scrolling with custom KGX overlay
  scrollbars when enabled.
- `ShareLink` uses `navigator.share` when available and falls back to clipboard copying.
