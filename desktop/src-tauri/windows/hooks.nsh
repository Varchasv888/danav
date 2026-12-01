!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Manav\Installations\{B72F6DF8-4303-43CE-BD0D-29655D645313}" "Path" "$INSTDIR"
  ; Prepare only a fresh Standalone profile. Publish it atomically after the child exits.
  IfFileExists "$INSTDIR\runtime\postgres\bin\initdb.exe" 0 manav_prepare_done
  IfFileExists "$LOCALAPPDATA\Manav\." manav_prepare_done
  Push $0
  Push $1
  ClearErrors
  GetTempFileName $0 "$LOCALAPPDATA"
  IfErrors manav_prepare_pop
  Delete "$0"
  DetailPrint "Preparing the local Manav database and startup pages..."
  nsExec::ExecToLog '"$INSTDIR\runtime\node\node.exe" "$INSTDIR\runtime\supervisor.mjs" "$0" --prepare'
  Pop $1
  StrCmp $1 "0" 0 manav_prepare_failed
  IfFileExists "$0\schema-build.txt" 0 manav_prepare_failed
  ClearErrors
  Rename "$0" "$LOCALAPPDATA\Manav"
  IfErrors manav_prepare_failed manav_prepare_pop
  manav_prepare_failed:
  DetailPrint "Manav will prepare the database on first launch if needed."
  IfFileExists "$0\postgres\postmaster.pid" manav_prepare_pop
  RMDir /r "$0"
  manav_prepare_pop:
  Pop $1
  Pop $0
  manav_prepare_done:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Manav"
  DeleteRegKey HKCU "Software\Manav\Installations\{B72F6DF8-4303-43CE-BD0D-29655D645313}"
!macroend
