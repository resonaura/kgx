/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const privacy = {
  'Hardware & Network': '硬體與網路',
  'System & Files': '系統與檔案',
  Security: '安全性',
  '1 app': '1 個 App',
  '{count} apps': '{count} 個 App',
  'Location Services': '定位服務',
  'Allow apps and system services to gather and use information based on your current location.':
    '允許 App 和系統服務依據你的目前位置收集和使用資訊。',
  Contacts: '聯絡資訊',
  'Applications that have requested access to your contacts.': '已要求取用你的聯絡資訊的 App。',
  Calendars: '行事曆',
  'Applications that have requested access to your calendars and events.':
    '已要求取用你的行事曆和行程的 App。',
  Reminders: '提醒事項',
  'Applications that have requested access to your reminders.': '已要求取用你的提醒事項的 App。',
  'Applications that have requested access to your photo library.':
    '已要求取用你的照片圖庫的 App。',
  'Allow the applications below to access your camera. Revoking access immediately stops active camera streams.':
    '允許以下 App 取用你的相機。撤銷取用權限會立即停止相機。',
  Microphone: '麥克風',
  'Allow the applications below to access your microphone. Revoking access immediately disconnects active audio inputs.':
    '允許以下 App 取用你的麥克風。撤銷取用權限會立即中斷使用中的音訊輸入。',
  'Screen & System Audio Recording': '螢幕與系統錄音',
  'Allow the applications below to record the contents of your screen and audio, even while using other applications.':
    '允許以下 App 錄製螢幕內容和音訊，即使你正在使用其他 App。',
  'Allow the applications below to use Bluetooth devices.': '允許以下 App 使用藍牙裝置。',
  'Local Network': '區域網路',
  'Allow the applications below to find and communicate with devices on your local network.':
    '允許以下 App 尋找區域網路上的裝置並與其通訊。',
  'Full Disk Access': '完全取用磁碟',
  'Allow the applications below to access data like Mail, Messages, and protected user directories across all volumes.':
    '允許以下 App 取用所有卷宗上的郵件、訊息和受保護的使用者檔案夾等資料。',
  'Files & Folders': '檔案與檔案夾',
  'Allow applications to access files and folders in specific locations on your computer.':
    '允許 App 取用電腦上特定位置的檔案和檔案夾。',
  'Allow the applications below to control your computer and synthesize UI events.':
    '允許以下 App 控制你的電腦並產生介面事件。',
  'Input Monitoring': '輸入監控',
  'Allow the applications below to monitor input from your keyboard and pointer even while using other apps.':
    '允許以下 App 監控鍵盤和指標輸入，即使你正在使用其他 App。',
  Automation: '自動化',
  'Allow the applications below to control other applications through system IPC and scripting.':
    '允許以下 App 透過系統 IPC 和工序指令控制其他 App。',
  'Desktop Folder': '「桌面」檔案夾',
  'Documents Folder': '「文件」檔案夾',
  'Downloads Folder': '「下載項目」檔案夾',
  'Removable Volumes': '可移除的卷宗',
  'Network Volumes': '網路卷宗',
  Executable: '執行檔',
  App: 'App',
  'Authorize to grant {category} access for “{app}”.': '請認證來允許「{app}」取用{category}。',
  'Authorize to revoke {category} access for “{app}”.':
    '請認證來撤銷「{app}」對{category}的取用權限。',
  'Authorize to remove “{app}” from {category}.': '請認證來從{category}移除「{app}」。',
  'Authorize to add “{app}” to {category}.': '請認證來將「{app}」加入{category}。',
  'Controls “{app}”': '控制「{app}」',
  'Expires {date}': '{date}到期',
  Indicators: '指示燈',
  'Privacy indicators are always displayed on your primary display when the camera or microphone is in use.':
    '使用相機或麥克風時，隱私權指示燈一律會顯示在主顯示器上。',
  'Privacy Indicators on External Displays': '外接顯示器上的隱私權指示燈',
  'Show the privacy dot on secondary displays while an app is in full screen.':
    '當 App 處於全螢幕時，在次要顯示器上顯示隱私權圓點。',
  Applications: '應用程式',
  'No applications have requested access to individual folders.': '沒有 App 要求取用個別檔案夾。',
  '{count} of {total} folders': '{total} 個檔案夾中的 {count} 個',
  'No applications have requested access.': '沒有 App 要求取用權限。',
  'Add application to {category}': '將 App 加入{category}',
  'Remove selected application from {category}': '從{category}移除所選的 App',
  'System Audio Recording Only': '僅系統錄音',
  'These applications can capture system audio without recording the contents of your screen.':
    '這些 App 可以錄製系統音訊，但不錄製螢幕內容。',
  'No applications have requested audio-only recording.': '沒有 App 要求僅錄製音訊。',
  'Installed App': '已安裝的 App',
  'Custom bundle ID or path…': '自訂套件 ID 或路徑…',
  'Client ID / Path': '用戶端 ID / 路徑',
  'Client identifier': '用戶端識別碼',
  'com.example.app or /usr/bin/app': 'com.example.app 或 /usr/bin/app',
  'Client Type': '用戶端類型',
  'App Bundle ID': 'App 套件 ID',
  'Flatpak ID': 'Flatpak ID',
  'Executable Path': '執行檔路徑',
  'Target App ID': '目標 App ID',
  'Target app identifier': '目標 App 識別碼',
  'Open System Settings': '打開系統設定',
  Deny: '拒絕',
  'Don’t Allow': '不允許',
  Allow: '允許',
  'Quit and reopen {app}': '結束並重新打開{app}',
  '“{app}” will not be able to apply the new permission until it is quit.':
    '「{app}」必須先結束，才能套用新的權限。',
  'You can choose to quit and reopen the application now, or do it on your own later.':
    '你可以現在結束並重新打開此 App，或稍後自行操作。',
  Later: '稍後',
  'Quit & Reopen': '結束並重新打開',
  'Incorrect password. Try again.': '密碼不正確。請再試一次。',
  'Enter your password or use Touch ID to authorize.': '請輸入密碼或使用 Touch ID 來允許此操作。',
  'Authentication failed.': '認證失敗。',
  'Biometric verification did not match. Enter your password.': '生物辨識認證不符。請輸入密碼。',
  'Biometric verification unavailable.': '無法使用生物辨識認證。',
  'System Settings Authentication': '系統設定認證',
  'Settings is trying to modify Privacy & Security.': '「設定」正在嘗試修改「隱私權與安全性」。',
  'Modify Settings': '修改設定',
  'Use Touch ID / Fingerprint': '使用 Touch ID / 指紋',
  '“{app}” would like to record this computer’s screen and audio.':
    '「{app}」想要錄製這部電腦的螢幕和音訊。',
  '“{app}” would like to record this computer’s audio.': '「{app}」想要錄製這部電腦的音訊。',
  '“{app}” would like to control this computer using accessibility features.':
    '「{app}」想要使用輔助使用功能來控制這部電腦。',
  '“{app}” would like to receive keystrokes from any application.':
    '「{app}」想要接收任何應用程式的按鍵輸入。',
  '“{app}” wants access to control “{target}”.': '「{app}」想要取得控制「{target}」的權限。',
  '“{app}” wants access to control another application.': '「{app}」想要取得控制其他 App 的權限。',
  '“{app}” would like to find devices on local networks.': '「{app}」想要尋找區域網路上的裝置。',
  '“{app}” would like to use your current location.': '「{app}」想要使用你的目前位置。',
  '“{app}” would like to use Bluetooth.': '「{app}」想要使用藍牙。',
  '“{app}” would like to access the {noun}.': '「{app}」想要取用{noun}。',
  camera: '相機',
  microphoneNoun: '麥克風',
  'all files on this computer': '這部電腦上的所有檔案',
  'files and folders': '檔案與檔案夾',
  'Desktop folder': '「桌面」檔案夾',
  'Documents folder': '「文件」檔案夾',
  'Downloads folder': '「下載項目」檔案夾',
  'files on a removable volume': '可移除卷宗上的檔案',
  'files on a network volume': '網路卷宗上的檔案',
  contacts: '聯絡資訊',
  reminders: '提醒事項',
  photos: '照片',
  'This lets the app capture photos and video from your camera.':
    '此 App 將可使用你的相機拍攝照片和影片。',
  'This lets the app record audio from your microphone.': '此 App 將可使用你的麥克風錄製音訊。',
  'Grant access to this application in Privacy & Security settings, located in System Settings.':
    '請在「系統設定」的「隱私權與安全性」中授予此 App 取用權限。',
  'Grant access to this application in Privacy & Security settings to capture audio from other apps.':
    '請在「隱私權與安全性」中授予此 App 取用權限，以錄製其他 App 的音訊。',
  'This allows the app to determine your approximate or precise geographic location.':
    '此 App 將可判定你的大約或精確地理位置。',
  'Grant access to this application in Privacy & Security settings to monitor keystrokes while using other apps.':
    '請在「隱私權與安全性」中授予此 App 取用權限，以監控其他 App 中的按鍵輸入。',
  'This allows the app to read protected user files and system data across volumes.':
    '此 App 將可讀取所有卷宗上受保護的使用者檔案和系統資料。',
  'This allows the app to read and modify files in your user folders.':
    '此 App 將可讀取和修改你的使用者檔案夾中的檔案。',
  'This allows the app to read and save files in your Desktop folder.':
    '此 App 將可讀取和儲存「桌面」檔案夾中的檔案。',
  'This allows the app to read and save files in your Documents folder.':
    '此 App 將可讀取和儲存「文件」檔案夾中的檔案。',
  'This allows the app to read and save files in your Downloads folder.':
    '此 App 將可讀取和儲存「下載項目」檔案夾中的檔案。',
  'This allows the app to access files on connected external drives.':
    '此 App 將可取用已連接外接硬碟上的檔案。',
  'This allows the app to access files on mounted network shares.':
    '此 App 將可取用已裝載網路共享上的檔案。',
  'This lets the app discover and connect to nearby Bluetooth peripherals.':
    '此 App 將可探索並連接附近的藍牙周邊設備。',
  'This lets the app discover and communicate with devices on the networks you use.':
    '此 App 將可探索你所用網路上的裝置並與其通訊。',
  'This allows the app to read and update people in your Contacts.':
    '此 App 將可讀取和更新你的聯絡資訊中的人物。',
  'This allows the app to view and edit events in your Calendars.':
    '此 App 將可檢視和編輯你的行事曆中的行程。',
  'This allows the app to view and create tasks in your Reminders.':
    '此 App 將可檢視和製作你的提醒事項中的任務。',
  'This allows the app to browse and import items from your Photos library.':
    '此 App 將可瀏覽你的照片圖庫並輸入其中的項目。',
  'Allowing control will provide access to documents and data in the target app.':
    '允許控制後，將可取用目標 App 中的文件和資料。',
};
