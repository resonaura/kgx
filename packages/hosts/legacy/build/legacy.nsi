; KazumiGX — originally developed as part of Haus (haus-xp.nsi).
; Licensed under the GNU General Public License v3.0 or later; see LICENSE.
; SPDX-License-Identifier: GPL-3.0-or-later.
;
; NSIS installer for legacy Windows builds (Windows XP SP3+ / 2003 / Vista / Win7, Win2K, Win95).
; package.ts passes the product identity (products/*.json) as defines; the fallbacks below are
; KazumiGX placeholders.

!ifndef PRODUCT_NAME
  !define PRODUCT_NAME "KazumiGX App"
!endif
!ifndef PRODUCT_SHORT
  !define PRODUCT_SHORT "KazumiGX App"
!endif
!ifndef PRODUCT_PUBLISHER
  !define PRODUCT_PUBLISHER "KazumiGX contributors"
!endif
!ifndef PRODUCT_REG_KEY
  !define PRODUCT_REG_KEY "KazumiGX\App"
!endif
!ifndef PRODUCT_UNINSTALL_ID
  !define PRODUCT_UNINSTALL_ID "KazumiGXApp"
!endif
!ifndef APP_VERSION
  !define APP_VERSION "0.0.0"
!endif
!ifndef APP_ARCH
  !define APP_ARCH "x86"
!endif
!ifndef APP_EXE
  !define APP_EXE "kgx-app-xp.exe"
!endif
!ifndef APP_TARGET_LABEL
  !define APP_TARGET_LABEL "Legacy Windows"
!endif
!ifndef STAGE_DIR
  !define STAGE_DIR "."
!endif
!ifndef OUT_FILE
  !define OUT_FILE "${PRODUCT_SHORT}-Setup-${APP_VERSION}-win-${APP_ARCH}-legacy.exe"
!endif

!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCT_UNINSTALL_ID}"

Name "${PRODUCT_NAME} (${APP_ARCH} ${APP_TARGET_LABEL})"
OutFile "${OUT_FILE}"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show

!if "${APP_ARCH}" == "x64"
  InstallDir "$PROGRAMFILES64\${PRODUCT_SHORT}"
!else
  InstallDir "$PROGRAMFILES\${PRODUCT_SHORT}"
!endif

InstallDirRegKey HKLM "Software\${PRODUCT_REG_KEY}" "InstallPath"

Section "${PRODUCT_NAME}" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "${STAGE_DIR}\*"

  CreateDirectory "$SMPROGRAMS\${PRODUCT_SHORT}"
  CreateShortCut "$SMPROGRAMS\${PRODUCT_SHORT}\${PRODUCT_SHORT}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
!ifdef PRODUCT_PREVIEW_ARGS
  CreateShortCut "$SMPROGRAMS\${PRODUCT_SHORT}\${PRODUCT_SHORT} (Preview Mode).lnk" "$INSTDIR\${APP_EXE}" "${PRODUCT_PREVIEW_ARGS}" "$INSTDIR\${APP_EXE}" 0
!endif
  CreateShortCut "$SMPROGRAMS\${PRODUCT_SHORT}\Uninstall ${PRODUCT_SHORT}.lnk" "$INSTDIR\uninstall.exe"

  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKLM "Software\${PRODUCT_REG_KEY}" "InstallPath" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "${PRODUCT_NAME} (Legacy Windows)"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "Publisher" "${PRODUCT_PUBLISHER}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\${PRODUCT_SHORT}\${PRODUCT_SHORT}.lnk"
!ifdef PRODUCT_PREVIEW_ARGS
  Delete "$SMPROGRAMS\${PRODUCT_SHORT}\${PRODUCT_SHORT} (Preview Mode).lnk"
!endif
  Delete "$SMPROGRAMS\${PRODUCT_SHORT}\Uninstall ${PRODUCT_SHORT}.lnk"
  RMDir "$SMPROGRAMS\${PRODUCT_SHORT}"

  RMDir /r "$INSTDIR"
  DeleteRegKey HKLM "${UNINSTALL_KEY}"
  DeleteRegKey HKLM "Software\${PRODUCT_REG_KEY}"
SectionEnd
