; ====================================================================
; RoboBackup Studio - Inno Setup 6 Installation Script
; High Performance Robocopy GUI & C# WPF Generator
; Developer: AhBiYout
; Blog: https://ahbiyoutvibe.blogspot.com/
; ====================================================================

#define MyAppName "RoboBackup Studio"
#define MyAppVersion "v2.28.5"
#define MyAppPublisher "AhBiYout"
#define MyAppURL "https://ahbiyoutvibe.blogspot.com/"
#define MyAppExeName "RoboBackupStudio.exe"
#define MyAppOutputName "RoboBackupStudio_" + MyAppVersion + "_Setup"

[Setup]
; AppId uniquely identifies this application in Windows Registry
AppId={{8B237C9F-3F1E-4E2F-A5C0-9A2E12F3D9A1}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
LicenseFile=docs\LICENSE.txt
OutputDir=publish
OutputBaseFilename={#MyAppOutputName}
SetupIconFile=robocopy.ico
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\{#MyAppExeName}

[Languages]
#if FileExists(AddBackslash(CompilerPath) + "Languages\Korean.isl")
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"
#endif
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; Install all application binaries and dependencies unpacked in {app} (폴더 풀림 설치)
Source: "publish\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; Documentation files
Source: "docs\PATCH_NOTES.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "docs\LICENSE.txt"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
; Launch GUI App directly with the installer's elevated administrator token (matches requireAdministrator in app.manifest)
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
; Cleanup legacy v2.23.x Windows Service registrations if upgrading from an older version
Filename: "{sys}\sc.exe"; Parameters: "stop RoboBackupService"; Flags: runhidden; RunOnceId: "StopRoboBackupService"
Filename: "{sys}\sc.exe"; Parameters: "delete RoboBackupService"; Flags: runhidden; RunOnceId: "DeleteRoboBackupService"
