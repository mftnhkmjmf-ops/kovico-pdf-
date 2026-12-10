Unicode true
!include "FileFunc.nsh"
Name "kovico pdf"
OutFile "${OUTPUT}"
Icon "${PRODUCT_ICON}"
SilentInstall silent
RequestExecutionLevel user
ManifestDPIAware true

VIProductVersion "2.3.0.0"
VIAddVersionKey "ProductName" "kovico pdf"
VIAddVersionKey "FileDescription" "kovico pdf Desktop"
VIAddVersionKey "FileVersion" "2.3.0"
VIAddVersionKey "ProductVersion" "2.3.0"
VIAddVersionKey "LegalCopyright" " "

Section
  SetOutPath "$EXEDIR"
  ${GetParameters} $0
  ClearErrors
  Exec '"$EXEDIR\runtime\pythonw.exe" "$EXEDIR\desktop.py" $0'
  IfErrors 0 +2
    MessageBox MB_OK|MB_ICONSTOP "kovico pdf를 실행할 수 없습니다. 설치 마법사를 다시 실행해 주세요."
SectionEnd
