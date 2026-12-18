; Beim Deinstallieren: Eintrag „Neu → Inkora-Notizbuch“ im Explorer-Kontextmenü entfernen
!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\.pdf\ShellNew"
  ReadRegStr $0 HKCR ".pdf" ""
  StrCmp $0 "" +2
  DeleteRegKey HKCU "Software\Classes\.pdf\$0\ShellNew"
!macroend
