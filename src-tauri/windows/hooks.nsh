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

; Seite „Sprachen“ nach der Installation: gewählte Sprachen landen in %APPDATA%\app.inkora.desktop\install-langs.txt,
; Inkora liest die Datei beim ersten Start und löscht sie. Vorausgewählt: Englisch + Windows-Sprache.
; Bei Updates und /P (passiv) übersprungen – dann bleibt die Auswahl in der App unverändert.
!include nsDialogs.nsh

!macro InkoraLangBox VAR CODE LABEL X Y
  ${NSD_CreateCheckbox} ${X} ${Y} 140u 12u "${LABEL}"
  Pop ${VAR}
  ${If} "${CODE}" == "en"
  ${OrIf} "${CODE}" == $InkoraSysLang
    ${NSD_Check} ${VAR}
  ${EndIf}
!macroend

!macro InkoraLangGet VAR CODE
  ${NSD_GetState} ${VAR} $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $InkoraLangList "$InkoraLangList${CODE},"
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREFINISHPAGE
  Var InkoraSysLang
  Var InkoraLangList
  Var InkoraLde
  Var InkoraLen
  Var InkoraLfr
  Var InkoraLes
  Var InkoraLit
  Var InkoraLpt
  Var InkoraLnl
  Var InkoraLpl
  Var InkoraLtr
  Var InkoraLru
  Var InkoraLuk
  Var InkoraLzh
  Var InkoraLja
  Var InkoraLko

  Page custom InkoraLangPage InkoraLangLeave

  Function InkoraLangPage
    ${If} $PassiveMode = 1
    ${OrIf} $UpdateMode = 1
      Abort
    ${EndIf}
    ${If} $LANGUAGE = 1031
      !insertmacro MUI_HEADER_TEXT "Sprachen" "Welche Sprachen soll Inkora anbieten?"
    ${Else}
      !insertmacro MUI_HEADER_TEXT "Languages" "Which languages should Inkora offer?"
    ${EndIf}
    ; Windows-Anzeigesprache → Sprachcode (primäre Sprach-ID)
    System::Call 'kernel32::GetUserDefaultUILanguage() i .r0'
    IntOp $0 $0 & 0x3FF
    StrCpy $InkoraSysLang ""
    ${Select} $0
      ${Case} 0x07
        StrCpy $InkoraSysLang "de"
      ${Case} 0x0C
        StrCpy $InkoraSysLang "fr"
      ${Case} 0x0A
        StrCpy $InkoraSysLang "es"
      ${Case} 0x10
        StrCpy $InkoraSysLang "it"
      ${Case} 0x16
        StrCpy $InkoraSysLang "pt"
      ${Case} 0x13
        StrCpy $InkoraSysLang "nl"
      ${Case} 0x15
        StrCpy $InkoraSysLang "pl"
      ${Case} 0x1F
        StrCpy $InkoraSysLang "tr"
      ${Case} 0x19
        StrCpy $InkoraSysLang "ru"
      ${Case} 0x22
        StrCpy $InkoraSysLang "uk"
      ${Case} 0x04
        StrCpy $InkoraSysLang "zh"
      ${Case} 0x11
        StrCpy $InkoraSysLang "ja"
      ${Case} 0x12
        StrCpy $InkoraSysLang "ko"
    ${EndSelect}

    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    ${If} $LANGUAGE = 1031
      ${NSD_CreateLabel} 0 0 100% 20u "Weitere Sprachen kannst du jederzeit in Inkora unter Einstellungen → Allgemein → Sprachen verwalten hinzufügen."
    ${Else}
      ${NSD_CreateLabel} 0 0 100% 20u "You can add more languages at any time in Inkora under Settings → General → Manage languages."
    ${EndIf}
    Pop $0
    !insertmacro InkoraLangBox $InkoraLen "en" "English" 0 24u
    !insertmacro InkoraLangBox $InkoraLde "de" "Deutsch" 150u 24u
    !insertmacro InkoraLangBox $InkoraLfr "fr" "Français" 0 38u
    !insertmacro InkoraLangBox $InkoraLes "es" "Español" 150u 38u
    !insertmacro InkoraLangBox $InkoraLit "it" "Italiano" 0 52u
    !insertmacro InkoraLangBox $InkoraLpt "pt" "Português (Brasil)" 150u 52u
    !insertmacro InkoraLangBox $InkoraLnl "nl" "Nederlands" 0 66u
    !insertmacro InkoraLangBox $InkoraLpl "pl" "Polski" 150u 66u
    !insertmacro InkoraLangBox $InkoraLtr "tr" "Türkçe" 0 80u
    !insertmacro InkoraLangBox $InkoraLru "ru" "Русский" 150u 80u
    !insertmacro InkoraLangBox $InkoraLuk "uk" "Українська" 0 94u
    !insertmacro InkoraLangBox $InkoraLzh "zh" "中文（简体）" 150u 94u
    !insertmacro InkoraLangBox $InkoraLja "ja" "日本語" 0 108u
    !insertmacro InkoraLangBox $InkoraLko "ko" "한국어" 150u 108u
    nsDialogs::Show
  FunctionEnd

  Function InkoraLangLeave
    StrCpy $InkoraLangList ""
    !insertmacro InkoraLangGet $InkoraLen "en"
    !insertmacro InkoraLangGet $InkoraLde "de"
    !insertmacro InkoraLangGet $InkoraLfr "fr"
    !insertmacro InkoraLangGet $InkoraLes "es"
    !insertmacro InkoraLangGet $InkoraLit "it"
    !insertmacro InkoraLangGet $InkoraLpt "pt"
    !insertmacro InkoraLangGet $InkoraLnl "nl"
    !insertmacro InkoraLangGet $InkoraLpl "pl"
    !insertmacro InkoraLangGet $InkoraLtr "tr"
    !insertmacro InkoraLangGet $InkoraLru "ru"
    !insertmacro InkoraLangGet $InkoraLuk "uk"
    !insertmacro InkoraLangGet $InkoraLzh "zh"
    !insertmacro InkoraLangGet $InkoraLja "ja"
    !insertmacro InkoraLangGet $InkoraLko "ko"
    ; mindestens eine Sprache
    StrCmp $InkoraLangList "" 0 +2
      StrCpy $InkoraLangList "en,"
    CreateDirectory "$APPDATA\app.inkora.desktop"
    FileOpen $0 "$APPDATA\app.inkora.desktop\install-langs.txt" w
    FileWrite $0 $InkoraLangList
    FileClose $0
  FunctionEnd
!macroend
