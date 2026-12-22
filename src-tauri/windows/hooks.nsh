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

; Nutzungsbedingungen in der Sprache des Installers. Die Vorlage von Tauri kennt nur eine Lizenzdatei, deshalb wird
; die Lizenzseite hier auf den Text je Sprache umgeleitet (Dateien: scripts/license-txt.mjs, Nummern: Windows-Sprachkennung).
LicenseLangString InkoraLizenz 1033 "${__FILEDIR__}\license\en.txt"
LicenseLangString InkoraLizenz 1031 "${__FILEDIR__}\license\de.txt"
LicenseLangString InkoraLizenz 1036 "${__FILEDIR__}\license\fr.txt"
LicenseLangString InkoraLizenz 1034 "${__FILEDIR__}\license\es.txt"
LicenseLangString InkoraLizenz 1040 "${__FILEDIR__}\license\it.txt"
LicenseLangString InkoraLizenz 1046 "${__FILEDIR__}\license\pt.txt"
LicenseLangString InkoraLizenz 1043 "${__FILEDIR__}\license\nl.txt"
LicenseLangString InkoraLizenz 1045 "${__FILEDIR__}\license\pl.txt"
LicenseLangString InkoraLizenz 1055 "${__FILEDIR__}\license\tr.txt"
LicenseLangString InkoraLizenz 1049 "${__FILEDIR__}\license\ru.txt"
LicenseLangString InkoraLizenz 1058 "${__FILEDIR__}\license\uk.txt"
LicenseLangString InkoraLizenz 2052 "${__FILEDIR__}\license\zh.txt"
LicenseLangString InkoraLizenz 1041 "${__FILEDIR__}\license\ja.txt"
LicenseLangString InkoraLizenz 1042 "${__FILEDIR__}\license\ko.txt"
!macroundef MUI_PAGE_LICENSE
!macro MUI_PAGE_LICENSE DATEI
  !insertmacro MUI_PAGE_INIT
  !insertmacro MUI_PAGEDECLARATION_LICENSE "$(InkoraLizenz)"
!macroend

; fehlt in der polnischen Sprachdatei von Tauri (sonst leere Meldung)
LangString noPermissionToCloseApp 1045 "Brak uprawnień do zamknięcia programu {{product_name}}. Zamknij go ręcznie i spróbuj ponownie."
