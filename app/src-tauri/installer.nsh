; Данные прошлой версии убираем до копирования новых: иначе лишние файлы останутся навсегда.
; Большие пакеты (фото и карты) лежат в packs\ и копируются, только если изменились: рядом с каждым записано, какой он.
!include "FileFunc.nsh"
; Файл создаёт npm run release. Без него установщик получается без пакетов
!include /NONFATAL "${__FILEDIR__}\packs.nsh"
!ifndef NEW_NAME
  !define NEW_NAME "Lost in Tarkov"
!endif

!macro PUT_PACK NAME SOURCE MARK
  StrCpy $R0 ""
  ${If} ${FileExists} "$INSTDIR\packs\${NAME}.pack"
    ClearErrors
    FileOpen $R1 "$INSTDIR\packs\${NAME}.mark" r
    ${IfNot} ${Errors}
      FileRead $R1 $R0
      FileClose $R1
    ${EndIf}
  ${EndIf}
  ${If} $R0 != "${MARK}"
    ; Сначала рядом, потом на место: прерванная установка не оставит половину файла
    Delete "$INSTDIR\packs\${NAME}.mark"
    SetOutPath "$INSTDIR\packs"
    File "/oname=${NAME}.new" "${SOURCE}"
    Delete "$INSTDIR\packs\${NAME}.pack"
    Rename "$INSTDIR\packs\${NAME}.new" "$INSTDIR\packs\${NAME}.pack"
    FileOpen $R1 "$INSTDIR\packs\${NAME}.mark" w
    FileWrite $R1 "${MARK}"
    FileClose $R1
    SetOutPath $INSTDIR
  ${EndIf}
!macroend

; До 0.10.1 программа называлась «Tarkov Info», для Windows это другая программа. Отметки и настройки лежат
; отдельно (com.tarkovinfo.desktop), их здесь не трогаем.
!ifndef OLD_NAME
  !define OLD_NAME "Tarkov Info"
  !define OLD_MAKER "tarkovinfo"
!endif
!define OLD_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${OLD_NAME}"

; Папка прежней программы или пусто
!macro OLD_DIR RESULT
  ReadRegStr ${RESULT} HKCU "${OLD_KEY}" "UninstallString"
  ${If} ${RESULT} != ""
    StrCpy ${RESULT} ${RESULT} -1 1
    ${GetParent} ${RESULT} ${RESULT}
  ${EndIf}
!macroend

; Предлагаем папку рядом с прежней: её игрок мог выбрать сам
!define MUI_CUSTOMFUNCTION_GUIINIT NextToOld
Function NextToOld
  ${If} $INSTDIR == "$LOCALAPPDATA\${NEW_NAME}"
    !insertmacro OLD_DIR $R0
    ${If} $R0 != ""
      ${GetParent} $R0 $R0
      StrCpy $INSTDIR "$R0\${NEW_NAME}"
    ${EndIf}
  ${EndIf}
FunctionEnd

; Пакет переезжает вместе с меткой, поэтому не копируется заново и не лежит на диске дважды
!macro MOVE_PACK FROM NAME
  ${IfNot} ${FileExists} "$INSTDIR\packs\${NAME}.mark"
  ${AndIf} ${FileExists} "${FROM}\packs\${NAME}.mark"
    CreateDirectory "$INSTDIR\packs"
    Delete "$INSTDIR\packs\${NAME}.pack"
    ClearErrors
    Rename "${FROM}\packs\${NAME}.pack" "$INSTDIR\packs\${NAME}.pack"
    ${IfNot} ${Errors}
      Rename "${FROM}\packs\${NAME}.mark" "$INSTDIR\packs\${NAME}.mark"
    ${EndIf}
  ${EndIf}
  ${If} "${FROM}" != $INSTDIR
    Delete "${FROM}\packs\${NAME}.pack"
    Delete "${FROM}\packs\${NAME}.mark"
    Delete "${FROM}\packs\${NAME}.new"
  ${EndIf}
!macroend

!macro REMOVE_OLD
  !insertmacro OLD_DIR $R5
  ${If} $R5 != ""
    ${If} ${FileExists} "$R5\uninstall.exe"
      !insertmacro CheckIfAppIsRunning "$R5\tarkov-info.exe" "${OLD_NAME}"
      ; Прямо из её папки: тогда пакеты остаются. Об отметках удаление без окна не спрашивает и их не трогает
      ClearErrors
      ExecWait '"$R5\uninstall.exe" /S _?=$R5' $R6
      ${If} ${Errors}
      ${OrIf} $R6 <> 0
      ${OrIf} ${FileExists} "$R5\tarkov-info.exe"
        StrCpy $R6 "Could not remove ${OLD_NAME}, the previous version of this program. Close it and run the installer again. Your quest marks are safe."
        ${IfThen} $LANGUAGE = 1049 ${|} StrCpy $R6 "Не удалось убрать прежнюю версию, «${OLD_NAME}». Закройте её и запустите установщик ещё раз. Отметки квестов на месте." ${|}
        ${IfNot} ${Silent}
          MessageBox MB_ICONEXCLAMATION "$R6"
        ${EndIf}
        SetErrorLevel 2
        Abort "$R6"
      ${EndIf}
      !insertmacro MOVE_PACK "$R5" "tarkov-info-photos"
      !insertmacro MOVE_PACK "$R5" "tarkov-info-maps"
      ; Только своё и пустое: в этой папке могло лежать чужое
      Delete "$R5\uninstall.exe"
      SetOutPath $INSTDIR
      RMDir "$R5\packs"
      RMDir "$R5"
    ${EndIf}
    DeleteRegKey HKCU "${OLD_KEY}"
  ${EndIf}
  DeleteRegKey HKCU "Software\${OLD_MAKER}\${OLD_NAME}"
  DeleteRegKey /ifempty HKCU "Software\${OLD_MAKER}"
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro REMOVE_OLD
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    RMDir /r "$INSTDIR\data\photos"
    RMDir /r "$INSTDIR\data\icons"
    RMDir /r "$INSTDIR\data\svg"
    Delete "$INSTDIR\data\*.json"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !ifdef PHOTOS_PACK
    !insertmacro PUT_PACK "tarkov-info-photos" "${PHOTOS_PACK}" "${PHOTOS_MARK}"
    !insertmacro PUT_PACK "tarkov-info-maps" "${MAPS_PACK}" "${MAPS_MARK}"
    ; Размер в «Приложениях» Windows: вместе с пакетами
    ${GetSize} "$INSTDIR" "/S=0K" $R0 $R1 $R2
    WriteRegDWORD SHCTX "${UNINSTKEY}" "EstimatedSize" "$R0"
  !endif
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; При обновлении установщик запускает удаление прямо из папки программы, тогда пакеты остаются.
  ; Настоящее удаление Windows запускает из временной папки
  ${If} $EXEDIR != $INSTDIR
    RMDir /r "$INSTDIR\packs"
  ${EndIf}
!macroend
