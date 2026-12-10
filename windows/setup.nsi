Unicode true
!include "MUI2.nsh"
!include "x64.nsh"

!ifdef NO_LOGO
  !define PRODUCT_NAME "kovico pdf (로고 없음)"
  !define PRODUCT_DIR "KovicoPDFDesktopNoLogo"
  !define PRODUCT_PROGID "KovicoPDF.NoLogo.Document"
  !define ICON_NAME "document.ico"
!else
  !define PRODUCT_NAME "kovico pdf"
  !define PRODUCT_DIR "KovicoPDFDesktop"
  !define PRODUCT_PROGID "KovicoPDF.Document"
  !define ICON_NAME "kovico-logo.ico"
!endif

Name "${PRODUCT_NAME}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\${PRODUCT_DIR}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true

!define PRODUCT_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCT_DIR}"
!define WEBVIEW_KEY "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define MUI_ICON "${BUILDROOT}/web/${ICON_NAME}"
!define MUI_UNICON "${BUILDROOT}/web/${ICON_NAME}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\KovicoPDF.exe"
!define MUI_FINISHPAGE_RUN_TEXT "kovico pdf 실행"

VIProductVersion "2.4.0.0"
VIAddVersionKey "ProductName" "${PRODUCT_NAME}"
VIAddVersionKey "FileDescription" "kovico pdf Desktop Setup"
VIAddVersionKey "FileVersion" "2.4.0"
VIAddVersionKey "ProductVersion" "2.4.0"
VIAddVersionKey "LegalCopyright" " "

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "이 설치 파일은 Windows 10/11 x64용입니다."
    Abort
  ${EndIf}
  System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "Local\${PRODUCT_DIR}") p .r0'
  ${If} $0 != 0
    System::Call 'kernel32::CloseHandle(p r0)'
    MessageBox MB_OK|MB_ICONEXCLAMATION "설치 전에 실행 중인 kovico pdf를 닫아 주세요."
    Abort
  ${EndIf}
FunctionEnd

Section "kovico pdf"
  SetShellVarContext current
  SetRegView 32
  ReadRegStr $0 HKCU "${WEBVIEW_KEY}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKLM "${WEBVIEW_KEY}" "pv"
  ${EndIf}
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    InitPluginsDir
    File /oname=$PLUGINSDIR\WebView2Setup.exe "${WEBVIEW_BOOTSTRAP}"
    ExecWait '"$PLUGINSDIR\WebView2Setup.exe" /silent /install' $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONSTOP "Microsoft WebView2 Runtime 설치에 실패했습니다. 인터넷 연결을 확인한 후 다시 실행해 주세요. (코드: $0)"
      Abort
    ${EndIf}
  ${EndIf}

  SetOutPath "$INSTDIR"
  File /r "${BUILDROOT}/*"
  SetRegView 64
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${PRODUCT_NAME}.lnk" "$INSTDIR\KovicoPDF.exe" "" "$INSTDIR\web\${ICON_NAME}"
  WriteRegStr HKCU "${PRODUCT_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${PRODUCT_KEY}" "DisplayVersion" "2.4.0"
  WriteRegStr HKCU "${PRODUCT_KEY}" "DisplayIcon" "$INSTDIR\web\${ICON_NAME}"
  WriteRegStr HKCU "${PRODUCT_KEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "${PRODUCT_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${PRODUCT_KEY}" "NoRepair" 1
  WriteRegStr HKCU "Software\Classes\${PRODUCT_PROGID}" "" "${PRODUCT_NAME} 문서"
  WriteRegStr HKCU "Software\Classes\${PRODUCT_PROGID}\DefaultIcon" "" "$INSTDIR\web\${ICON_NAME}"
  WriteRegStr HKCU "Software\Classes\${PRODUCT_PROGID}\shell\open\command" "" '$\"$INSTDIR\KovicoPDF.exe$\" $\"%1$\"'
  WriteRegStr HKCU "Software\Classes\.pdf\OpenWithProgids" "${PRODUCT_PROGID}" ""
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "Local\${PRODUCT_DIR}") p .r0'
  ${If} $0 != 0
    System::Call 'kernel32::CloseHandle(p r0)'
    MessageBox MB_OK|MB_ICONEXCLAMATION "제거 전에 실행 중인 kovico pdf를 닫아 주세요."
    Abort
  ${EndIf}
  Delete "$SMPROGRAMS\${PRODUCT_NAME}.lnk"
  DeleteRegKey HKCU "${PRODUCT_KEY}"
  DeleteRegValue HKCU "Software\Classes\.pdf\OpenWithProgids" "${PRODUCT_PROGID}"
  DeleteRegKey HKCU "Software\Classes\${PRODUCT_PROGID}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  Delete "$INSTDIR\app.py"
  Delete "$INSTDIR\document_tools.py"
  Delete "$INSTDIR\desktop.py"
  Delete "$INSTDIR\KovicoPDF.exe"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\web"
  RMDir /r "$INSTDIR\tessdata"
  RMDir /r "$INSTDIR\__pycache__"
  RMDir "$INSTDIR"
SectionEnd
