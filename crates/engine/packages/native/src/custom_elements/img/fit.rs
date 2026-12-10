// SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov.
#[derive(Debug, Clone, Default)]
pub(super) enum ImgObjectFit {
    Fill,
    #[default]
    Contain,
    Cover,
    ScaleDown,
    None,
}

impl ImgObjectFit {
    pub(super) fn from_str(value: &str) -> Self {
        match value {
            "fill" => Self::Fill,
            "cover" => Self::Cover,
            "scaleDown" => Self::ScaleDown,
            "none" => Self::None,
            _ => Self::Contain,
        }
    }

    pub(super) fn as_kgx(&self) -> kgx::ObjectFit {
        match self {
            Self::Fill => kgx::ObjectFit::Fill,
            Self::Contain => kgx::ObjectFit::Contain,
            Self::Cover => kgx::ObjectFit::Cover,
            Self::ScaleDown => kgx::ObjectFit::ScaleDown,
            Self::None => kgx::ObjectFit::None,
        }
    }
}
