; Beim Deinstallieren: Eintrag „Neu → Inkora-Notizbuch“ im Explorer-Kontextmenü entfernen
!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\.pdf\ShellNew"
!macroend
