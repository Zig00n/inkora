; Explorer „Rechtsklick → Neu → PDF-Dokument“ legt ein Inkora-Notizbuch an.
; Manche Windows-Versionen lesen „Neu“ nur systemweit (HKLM): dafür einmal Administratorrechte (UAC),
; Inkora selbst bleibt ohne Adminrechte installiert. Die Vorlage schreibt Inkora beim Start nach %APPDATA%.

!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $0 HKCR ".pdf" ""
  StrCmp $0 "" inkora_new_done
  ; schon eingetragen (z. B. bei Updates): nicht erneut fragen
  ReadRegStr $1 HKLM "Software\Classes\.pdf\$0\ShellNew" "FileName"
  StrCmp $1 "" 0 inkora_new_done
  ExecShellWait "runas" "reg.exe" 'add "HKLM\Software\Classes\.pdf\$0\ShellNew" /v FileName /d "$APPDATA\app.inkora.desktop\Inkora-Notizbuch.pdf" /f /reg:64' SW_HIDE
  inkora_new_done:
!macroend

; vor dem Entfernen: dann zeigt .pdf noch auf Inkoras Dateityp
!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegKey HKCU "Software\Classes\.pdf\ShellNew"
  ReadRegStr $0 HKCR ".pdf" ""
  StrCmp $0 "" inkora_un_done
  DeleteRegKey HKCU "Software\Classes\.pdf\$0\ShellNew"
  ; nur den eigenen Eintrag entfernen, nie den eines anderen Programms
  ReadRegStr $1 HKLM "Software\Classes\.pdf\$0\ShellNew" "FileName"
  StrCmp $1 "$APPDATA\app.inkora.desktop\Inkora-Notizbuch.pdf" 0 inkora_un_done
  ExecShellWait "runas" "reg.exe" 'delete "HKLM\Software\Classes\.pdf\$0\ShellNew" /f /reg:64' SW_HIDE
  inkora_un_done:
!macroend

