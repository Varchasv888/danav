!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Manav\Installations\{B72F6DF8-4303-43CE-BD0D-29655D645313}" "Path" "$INSTDIR"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Manav"
  DeleteRegKey HKCU "Software\Manav\Installations\{B72F6DF8-4303-43CE-BD0D-29655D645313}"
!macroend
