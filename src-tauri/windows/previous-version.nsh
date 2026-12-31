; Autor: Nicolás Groth <ngroth@gmail.com>
; Organización: ISGROTH — Innovación y Soluciones GROTH
; Licencia: AGPL-3.0-or-later
; Descripción: Gancho del instalador .exe: antes de copiar Kongroth quita la app con su nombre anterior, instalada con
; el .exe o con el MSI. Tauri solo reconoce una versión previa por el nombre del producto, así que sin esto quedarían
; las dos, con el mismo identificador y los mismos datos. Los datos no se tocan: el desinstalador antiguo solo los borra
; si se marca su casilla, y en silencio esa página no aparece.

; Los valores se pueden definir antes de incluir el archivo para probarlo con un programa de mentira.
!ifndef OLD_PRODUCT
  !define OLD_PRODUCT "Kurra Studio"
!endif
!ifndef OLD_UPGRADE_CODE
  !define OLD_UPGRADE_CODE "{0F4F45FC-46AA-50BB-9949-1E76AAB01412}"
!endif
!define OLD_UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${OLD_PRODUCT}"
!define OLD_MANUKEY "${MANUKEY}\${OLD_PRODUCT}"
!define OLD_BINARY "kura3d.exe"

!macro AbortOldRemoval
  MessageBox MB_ICONEXCLAMATION "${OLD_PRODUCT} (the previous name of ${PRODUCTNAME}) could not be removed. Uninstall it from Windows Settings and run this installer again. Your projects and settings have not been changed." /SD IDOK
  Abort
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Instalada con el .exe: "UninstallString" es la ruta de uninstall.exe entre comillas.
  ReadRegStr $R9 HKCU "${OLD_UNINSTKEY}" "UninstallString"
  ${If} $R9 != ""
    StrCpy $R9 $R9 -1 1
    ${GetParent} "$R9" $R8
    ${If} ${FileExists} "$R9"
      !insertmacro CheckIfAppIsRunning "$R8\${OLD_BINARY}" "${OLD_PRODUCT}"
      DetailPrint "Removing ${OLD_PRODUCT}..."
      ClearErrors
      ExecWait '"$R9" /S _?=$R8' $0
      ${If} ${Errors}
      ${OrIf} $0 <> 0
      ${OrIf} ${FileExists} "$R8\${OLD_BINARY}"
        !insertmacro AbortOldRemoval
      ${EndIf}
      ; Con `_?=` el desinstalador corre en su carpeta y no puede borrarse a sí mismo.
      Delete "$R9"
      RMDir "$R8"
    ${EndIf}
    DeleteRegKey HKCU "${OLD_UNINSTKEY}"
  ${EndIf}

  ; Instalada con el MSI: Windows la encuentra por su código de actualización.
  System::Call 'msi::MsiEnumRelatedProductsW(w "${OLD_UPGRADE_CODE}", i 0, i 0, w .r9) i .r0'
  ${If} $0 = 0
    ReadRegStr $R8 HKCU "${OLD_MANUKEY}" "InstallDir"
    ${If} $R8 != ""
      !insertmacro CheckIfAppIsRunning "$R8\${OLD_BINARY}" "${OLD_PRODUCT}"
    ${EndIf}
    DetailPrint "Removing ${OLD_PRODUCT}..."
    ClearErrors
    ; Con la ruta del sistema: sin ella Windows buscaría antes en la carpeta del instalador (Descargas).
    ExecWait '"$SYSDIR\msiexec.exe" /x $9 /passive /norestart' $0
    ${If} ${Errors}
      StrCpy $0 1
    ${EndIf}
    ; 3010: quitada, falta reiniciar. 1605: ya no estaba.
    ${If} $0 <> 0
    ${AndIf} $0 <> 3010
    ${AndIf} $0 <> 1605
      !insertmacro AbortOldRemoval
    ${EndIf}
  ${EndIf}

  DeleteRegKey HKCU "${OLD_MANUKEY}"
  SetOutPath $INSTDIR
!macroend
