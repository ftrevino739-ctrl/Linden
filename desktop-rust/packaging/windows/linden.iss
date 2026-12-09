#ifndef MyAppVersion
#define MyAppVersion "0.3.0"
#endif
#ifndef BinaryPath
#error BinaryPath must point to the compiled linden.exe
#endif
#ifndef SearchBinaryPath
#error SearchBinaryPath must point to the compiled linden-search.exe
#endif
#ifndef IconPath
#error IconPath must point to the generated Linden icon.
#endif

[Setup]
AppId={{B184C3D6-53AF-4D41-87A1-2C2BB5B6A2B1}
AppName=Linden
AppVersion={#MyAppVersion}
AppPublisher=Linden Project
DefaultDirName={localappdata}\Programs\Linden
DefaultGroupName=Linden
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputBaseFilename=Linden-Setup-x64
SetupIconFile={#IconPath}
UninstallDisplayIcon={app}\linden.ico
SetupLogging=yes
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "{#BinaryPath}"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SearchBinaryPath}"; DestDir: "{app}"; DestName: "linden-search.exe"; Flags: ignoreversion
Source: "{#IconPath}"; DestDir: "{app}"; DestName: "linden.ico"; Flags: ignoreversion
#ifdef GeckoDirectory
Source: "{#GeckoDirectory}\*"; DestDir: "{app}\gecko"; Flags: ignoreversion recursesubdirs createallsubdirs
#endif

; Register Linden as an available browser. Windows still asks the user
; to choose the default browser in Settings; the installer never changes it.
[Registry]
Root: HKCU; Subkey: "Software\Classes\LindenHTML"; ValueType: string; ValueName: ""; ValueData: "Linden HTML Document"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\LindenHTML\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\linden.ico,0"
Root: HKCU; Subkey: "Software\Classes\LindenHTML\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\linden.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\LindenHTTP"; ValueType: string; ValueName: ""; ValueData: "Linden HTTP URL"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\LindenHTTP"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\LindenHTTP\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\linden.exe,0"
Root: HKCU; Subkey: "Software\Classes\LindenHTTP\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\linden.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\LindenHTTPS"; ValueType: string; ValueName: ""; ValueData: "Linden HTTPS URL"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\LindenHTTPS"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\LindenHTTPS\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\linden.exe,0"
Root: HKCU; Subkey: "Software\Classes\LindenHTTPS\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\linden.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Linden\Linden\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Linden"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Linden\Linden\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "Browse the web with Linden."
Root: HKCU; Subkey: "Software\Linden\Linden\Capabilities\FileAssociations"; ValueType: string; ValueName: ".html"; ValueData: "LindenHTML"
Root: HKCU; Subkey: "Software\Linden\Linden\Capabilities\FileAssociations"; ValueType: string; ValueName: ".htm"; ValueData: "LindenHTML"
Root: HKCU; Subkey: "Software\Linden\Linden\Capabilities\FileAssociations"; ValueType: string; ValueName: ".xhtml"; ValueData: "LindenHTML"
Root: HKCU; Subkey: "Software\Linden\Linden\Capabilities\URLAssociations"; ValueType: string; ValueName: "http"; ValueData: "LindenHTTP"
Root: HKCU; Subkey: "Software\Linden\Linden\Capabilities\URLAssociations"; ValueType: string; ValueName: "https"; ValueData: "LindenHTTPS"
Root: HKCU; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "Linden"; ValueData: "Software\Linden\Linden\Capabilities"; Flags: uninsdeletevalue

[Icons]
Name: "{autoprograms}\Linden"; Filename: "{app}\linden.exe"; WorkingDir: "{app}"; IconFilename: "{app}\linden.ico"
Name: "{autodesktop}\Linden"; Filename: "{app}\linden.exe"; WorkingDir: "{app}"; IconFilename: "{app}\linden.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\linden.exe"; Description: "Launch Linden"; Flags: postinstall nowait skipifsilent
