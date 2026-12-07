#ifndef MyAppVersion
#define MyAppVersion "0.2.0"
#endif
#ifndef BinaryPath
#error BinaryPath must point to the compiled linden.exe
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
UninstallDisplayIcon={app}\linden.exe
SetupLogging=yes
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "{#BinaryPath}"; DestDir: "{app}"; Flags: ignoreversion
#ifdef GeckoDirectory
Source: "{#GeckoDirectory}\\*"; DestDir: "{app}\\gecko"; Flags: ignoreversion recursesubdirs createallsubdirs
#endif

[Icons]
Name: "{autoprograms}\Linden"; Filename: "{app}\linden.exe"; WorkingDir: "{app}"
Name: "{autodesktop}\Linden"; Filename: "{app}\linden.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\linden.exe"; Description: "Launch Linden"; Flags: postinstall nowait skipifsilent
